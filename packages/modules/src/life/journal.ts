import { addDays, assertCan, type Ctx, LIFE_AREAS, notFound, todayAR, validation, zDate, zOptText, zRequired } from "@agencyos/core";
import { recordEvent } from "@agencyos/core/events";
import { habitDueOn, habitMet } from "@agencyos/core/life";
import {
  type DaySignal,
  decisionCalibration,
  GRATITUDE_PROMPT,
  JOURNAL_KINDS,
  LESSON_PROMPT,
  moodPatterns,
  parseTags,
  promptFor,
} from "@agencyos/core/lifejournal";
import { schema } from "@agencyos/db";
import type { DecisionDetails, DecisionOption } from "@agencyos/db/schema";
import { and, asc, desc, eq, gte, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { decryptSecret, encryptSecret } from "../shared/crypto";
import { getDb, scoped } from "../shared/db";

/**
 * Vida → Desarrollo personal (docs/22 · Fase 3): diario cifrado, reflexiones con pregunta del día, decisiones
 * personales con revisión y patrones honestos (asociaciones, no causas; mínimo 14 días).
 * Es personal: solo el dueño (recurso `life`). En la actividad no queda el contenido, solo que hubo una entrada.
 */

const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const scale = z.preprocess(blank, z.coerce.number().int().min(1).max(5).optional());
const enc = (s: string) => encryptSecret(s);
const dec = (b: Buffer | null | undefined) => {
  if (!b) return "";
  try {
    return decryptSecret(b);
  } catch {
    return "";
  }
};

// ---------------------------------------------------------------- diario

export const entryInput = z.object({
  day: zDate,
  kind: z.enum(JOURNAL_KINDS).default("free"),
  prompt: zOptText(300),
  body: zRequired(20000, "Lo que escribiste"),
  mood: scale,
  energy: scale,
  tags: z.preprocess((v) => parseTags(v as string | string[]), z.array(z.string())).default([]),
});

export function promptsFor(day: string) {
  return { reflection: promptFor(day), gratitude: GRATITUDE_PROMPT, lesson: LESSON_PROMPT };
}

export async function createEntry(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = entryInput.parse(raw);
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.journalEntry)
      .values({
        workspaceId: ctx.workspaceId,
        createdBy: ctx.userId,
        day: v.day,
        kind: v.kind,
        prompt: v.prompt ?? null,
        bodyEnc: enc(v.body),
        mood: v.mood ?? null,
        energy: v.energy ?? null,
        tags: v.tags,
      })
      .returning({ id: schema.journalEntry.id });
    await recordEvent(t, ctx, { type: "vida.diario.escrito", entityType: "journal_entry", entityId: row?.id ?? "", summary: "Escribió en el diario" });
    return row;
  });
}

export async function updateEntry(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = entryInput.parse(raw);
  return getDb().transaction(async (t) => {
    const [row] = await t
      .update(schema.journalEntry)
      .set({ day: v.day, kind: v.kind, prompt: v.prompt ?? null, bodyEnc: enc(v.body), mood: v.mood ?? null, energy: v.energy ?? null, tags: v.tags })
      .where(and(eq(schema.journalEntry.id, id), scoped(schema.journalEntry, ctx)))
      .returning({ id: schema.journalEntry.id });
    if (!row) throw notFound("La entrada");
    await recordEvent(t, ctx, { type: "vida.diario.editado", entityType: "journal_entry", entityId: id, summary: "Editó una entrada del diario" });
    return row;
  });
}

const entryView = (r: typeof schema.journalEntry.$inferSelect) => ({
  id: r.id,
  day: r.day,
  kind: r.kind,
  prompt: r.prompt,
  body: dec(r.bodyEnc),
  mood: r.mood,
  energy: r.energy,
  tags: r.tags,
  createdAt: r.createdAt,
});
export type JournalEntryView = ReturnType<typeof entryView>;

/** Entradas descifradas, de la más nueva a la más vieja. La búsqueda es en memoria (el texto está cifrado). */
export async function listEntries(ctx: Ctx, opts: { from?: string; to?: string; q?: string; tag?: string; limit?: number } = {}) {
  assertCan(ctx, "read", "life");
  const E = schema.journalEntry;
  const rows = await getDb()
    .select()
    .from(E)
    .where(and(scoped(E, ctx), opts.from ? gte(E.day, opts.from) : undefined, opts.to ? lte(E.day, opts.to) : undefined))
    .orderBy(desc(E.day), desc(E.createdAt))
    .limit(1000);
  let list = rows.map(entryView);
  if (opts.tag) list = list.filter((e) => e.tags.includes(opts.tag as string));
  if (opts.q?.trim()) {
    const norm = (s: string) =>
      s
        .normalize("NFD")
        .replace(/\p{Diacritic}/gu, "")
        .toLowerCase();
    const q = norm(opts.q.trim());
    list = list.filter((e) => norm(`${e.body} ${e.prompt ?? ""} ${e.tags.join(" ")}`).includes(q));
  }
  return list.slice(0, opts.limit ?? 200);
}

export async function getEntry(ctx: Ctx, id: string) {
  assertCan(ctx, "read", "life");
  const [r] = await getDb()
    .select()
    .from(schema.journalEntry)
    .where(and(eq(schema.journalEntry.id, id), scoped(schema.journalEntry, ctx)));
  if (!r) throw notFound("La entrada");
  return entryView(r);
}

/** Días seguidos con al menos una entrada hasta hoy (o ayer, si hoy todavía no escribiste). */
export async function journalStats(ctx: Ctx, today = todayAR()) {
  assertCan(ctx, "read", "life");
  const E = schema.journalEntry;
  const rows = await getDb()
    .selectDistinct({ day: E.day })
    .from(E)
    .where(and(scoped(E, ctx), gte(E.day, addDays(today, -400))))
    .orderBy(desc(E.day));
  const days = new Set(rows.map((r) => String(r.day)));
  let streak = 0;
  let d = days.has(today) ? today : addDays(today, -1);
  while (days.has(d)) {
    streak++;
    d = addDays(d, -1);
  }
  const last30 = rows.filter((r) => String(r.day) > addDays(today, -30)).length;
  const tagRows = await getDb()
    .select({ tag: sql<string>`jsonb_array_elements_text(${E.tags})`, n: sql<number>`count(*)::int` })
    .from(E)
    .where(scoped(E, ctx))
    .groupBy(sql`1`)
    .orderBy(sql`2 desc`)
    .limit(12);
  return { streak, last30, writtenToday: days.has(today), tags: tagRows };
}

// ---------------------------------------------------------------- patrones

/** Arma una señal por día (ánimo, energía, hábitos, prioridades, foco, etiquetas) y busca patrones. */
export async function patterns(ctx: Ctx, today = todayAR(), windowDays = 90) {
  assertCan(ctx, "read", "life");
  const from = addDays(today, -(windowDays - 1));
  const db = getDb();
  const J = schema.journalEntry;
  const P = schema.dayPlan;
  const H = schema.habit;
  const HL = schema.habitLog;
  const F = schema.focusSession;
  const [entries, plans, habits, logs, focus] = await Promise.all([
    db
      .select({ day: J.day, mood: J.mood, energy: J.energy, tags: J.tags })
      .from(J)
      .where(and(scoped(J, ctx), gte(J.day, from), lte(J.day, today))),
    db
      .select({ day: P.day, rating: P.rating, energy: P.energy, priorities: P.priorities })
      .from(P)
      .where(and(scoped(P, ctx), gte(P.day, from), lte(P.day, today))),
    db.select().from(H).where(scoped(H, ctx)),
    db
      .select({ habitId: HL.habitId, day: HL.day, value: HL.value })
      .from(HL)
      .where(and(eq(HL.workspaceId, ctx.workspaceId), gte(HL.day, from), lte(HL.day, today))),
    db
      .select({
        day: sql<string>`to_char((${F.startedAt} at time zone 'America/Argentina/Buenos_Aires')::date, 'YYYY-MM-DD')`,
        minutes: sql<number>`coalesce(sum(${F.minutes}), 0)::int`,
      })
      .from(F)
      .where(and(eq(F.workspaceId, ctx.workspaceId), gte(F.startedAt, new Date(`${from}T00:00:00-03:00`))))
      .groupBy(sql`1`),
  ]);
  const byDay = new Map<string, { moods: number[]; energies: number[]; tags: Set<string> }>();
  for (const e of entries) {
    const k = String(e.day);
    const cur = byDay.get(k) ?? { moods: [], energies: [], tags: new Set<string>() };
    if (e.mood) cur.moods.push(e.mood);
    if (e.energy) cur.energies.push(e.energy);
    for (const t of e.tags) cur.tags.add(t);
    byDay.set(k, cur);
  }
  const planBy = new Map(plans.map((p) => [String(p.day), p]));
  const focusBy = new Map(focus.map((f) => [f.day, Number(f.minutes)]));
  const logBy = new Map<string, Map<string, number>>();
  for (const l of logs) {
    const k = String(l.day);
    const m = logBy.get(k) ?? new Map<string, number>();
    m.set(l.habitId, Number(l.value));
    logBy.set(k, m);
  }
  const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
  const signals: DaySignal[] = [];
  for (let d = from; d <= today; d = addDays(d, 1)) {
    const j = byDay.get(d);
    const p = planBy.get(d);
    const def = (h: (typeof habits)[number]) => ({
      kind: h.kind,
      target: h.target === null ? null : Number(h.target),
      schedule: h.schedule,
      days: h.days,
      timesPerWeek: h.timesPerWeek,
      startDate: String(h.startDate),
      paused: Boolean(h.pausedAt),
    });
    const due = habits.filter((h) => h.schedule !== "weekly" && habitDueOn(def(h), d));
    const dayLogs = logBy.get(d) ?? new Map<string, number>();
    const done = due.filter((h) => habitMet(def(h), dayLogs.get(h.id))).map((h) => h.name);
    const pri = p?.priorities ?? [];
    signals.push({
      day: d,
      mood: avg(j?.moods ?? []) ?? p?.rating ?? null,
      energy: avg(j?.energies ?? []) ?? p?.energy ?? null,
      habitsDue: due.map((h) => h.name),
      habitsDone: done,
      prioritiesDone: pri.length ? pri.filter((x) => x.done).length / pri.length : null,
      focusMinutes: focusBy.get(d) ?? 0,
      tags: [...(j?.tags ?? [])],
    });
  }
  const report = moodPatterns(signals, today, windowDays);
  // Semanas revisadas: energía y equilibrio que anotaste al cerrar cada semana.
  const weeks = await db
    .select({ week: schema.weekPlan.week, review: schema.weekPlan.review })
    .from(schema.weekPlan)
    .where(and(scoped(schema.weekPlan, ctx), sql`${schema.weekPlan.reviewedAt} is not null`))
    .orderBy(desc(schema.weekPlan.week))
    .limit(12);
  const series = signals.map((s) => ({ day: s.day, mood: s.mood, energy: s.energy }));
  return {
    ...report,
    series,
    weeks: weeks
      .map((w) => ({ week: w.week, energy: Number(w.review.energy) || null, balance: Number(w.review.balance) || null }))
      .filter((w) => w.energy || w.balance)
      .reverse(),
  };
}

// ---------------------------------------------------------------- decisiones

const newId = () => crypto.randomUUID().slice(0, 8);

export const decisionInput = z.object({
  title: zRequired(200, "La decisión"),
  area: z.preprocess(blank, z.enum(LIFE_AREAS).optional()),
  context: zOptText(5000),
  /** Una opción por línea. */
  options: zOptText(2000),
});

const readDetails = (b: Buffer): DecisionDetails => {
  try {
    const v = JSON.parse(dec(b)) as DecisionDetails;
    return { ...v, options: Array.isArray(v.options) ? v.options : [] };
  } catch {
    return { options: [] };
  }
};
const writeDetails = (d: DecisionDetails) => enc(JSON.stringify(d));

async function decisionRow(ctx: Ctx, id: string) {
  const [r] = await getDb()
    .select()
    .from(schema.lifeDecision)
    .where(and(eq(schema.lifeDecision.id, id), scoped(schema.lifeDecision, ctx)));
  if (!r) throw notFound("La decisión");
  return r;
}

async function patchDecision(ctx: Ctx, id: string, set: Partial<typeof schema.lifeDecision.$inferInsert>, summary: string) {
  return getDb().transaction(async (t) => {
    const [row] = await t
      .update(schema.lifeDecision)
      .set(set)
      .where(and(eq(schema.lifeDecision.id, id), scoped(schema.lifeDecision, ctx)))
      .returning({ id: schema.lifeDecision.id });
    if (!row) throw notFound("La decisión");
    await recordEvent(t, ctx, { type: "vida.decision", entityType: "life_decision", entityId: id, summary });
    return row;
  });
}

export async function createDecision(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = decisionInput.parse(raw);
  const options: DecisionOption[] = (v.options ?? "")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 6)
    .map((title) => ({ id: newId(), title: title.slice(0, 200), pros: "", cons: "" }));
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.lifeDecision)
      .values({
        workspaceId: ctx.workspaceId,
        createdBy: ctx.userId,
        title: v.title,
        area: v.area ?? null,
        detailsEnc: writeDetails({ context: v.context, options }),
      })
      .returning({ id: schema.lifeDecision.id });
    await recordEvent(t, ctx, {
      type: "vida.decision.creada",
      entityType: "life_decision",
      entityId: row?.id ?? "",
      summary: "Anotó una decisión para pensar",
    });
    return row;
  });
}

export async function updateDecisionHeader(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = decisionInput.omit({ options: true }).parse(raw);
  const r = await decisionRow(ctx, id);
  const d = readDetails(r.detailsEnc);
  return patchDecision(ctx, id, { title: v.title, area: v.area ?? null, detailsEnc: writeDetails({ ...d, context: v.context }) }, "Editó una decisión");
}

export const optionInput = z.object({ title: zRequired(200, "La opción"), pros: zOptText(2000), cons: zOptText(2000) });

export async function addOption(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = optionInput.parse(raw);
  const r = await decisionRow(ctx, id);
  if (r.status !== "open") throw validation("La decisión ya está tomada.");
  const d = readDetails(r.detailsEnc);
  if (d.options.length >= 6) throw validation("Hasta 6 opciones: si hay más, agrupalas.", { title: "Hasta 6 opciones." });
  d.options.push({ id: newId(), title: v.title, pros: v.pros ?? "", cons: v.cons ?? "" });
  return patchDecision(ctx, id, { detailsEnc: writeDetails(d) }, "Sumó una opción a una decisión");
}

export async function updateOption(ctx: Ctx, id: string, optionId: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = optionInput.parse(raw);
  const r = await decisionRow(ctx, id);
  const d = readDetails(r.detailsEnc);
  const o = d.options.find((x) => x.id === optionId);
  if (!o) throw notFound("La opción");
  Object.assign(o, { title: v.title, pros: v.pros ?? "", cons: v.cons ?? "" });
  return patchDecision(ctx, id, { detailsEnc: writeDetails(d) }, "Editó una opción de una decisión");
}

export async function removeOption(ctx: Ctx, id: string, optionId: string) {
  assertCan(ctx, "update", "life");
  const r = await decisionRow(ctx, id);
  if (r.status !== "open") throw validation("La decisión ya está tomada.");
  const d = readDetails(r.detailsEnc);
  d.options = d.options.filter((x) => x.id !== optionId);
  return patchDecision(ctx, id, { detailsEnc: writeDetails(d) }, "Quitó una opción de una decisión");
}

export const decideInput = z.object({
  chosen: zRequired(40, "La opción elegida"),
  reasoning: zOptText(5000),
  expected: zRequired(2000, "Qué esperás que pase"),
  confidence: z.coerce.number().int().min(1).max(5),
  decidedOn: zDate,
  reviewOn: zDate,
});

export async function decide(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = decideInput.parse(raw);
  const r = await decisionRow(ctx, id);
  const d = readDetails(r.detailsEnc);
  if (!d.options.some((o) => o.id === v.chosen)) throw validation("Elegí una de las opciones.", { chosen: "Elegí una de las opciones." });
  if (v.reviewOn <= v.decidedOn) throw validation("La revisión tiene que ser después de decidir.", { reviewOn: "Tiene que ser después de hoy." });
  return patchDecision(
    ctx,
    id,
    {
      status: "decided",
      chosen: v.chosen,
      confidence: v.confidence,
      decidedOn: v.decidedOn,
      reviewOn: v.reviewOn,
      detailsEnc: writeDetails({ ...d, reasoning: v.reasoning, expected: v.expected }),
    },
    "Tomó una decisión",
  );
}

export const reviewInput = z.object({
  outcomeRating: z.coerce.number().int().min(1).max(5),
  outcome: zRequired(5000, "Cómo salió"),
  lesson: zOptText(2000),
});

export async function reviewDecision(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = reviewInput.parse(raw);
  const r = await decisionRow(ctx, id);
  if (r.status === "open") throw validation("Primero tomá la decisión.");
  const d = readDetails(r.detailsEnc);
  return patchDecision(
    ctx,
    id,
    { status: "reviewed", outcomeRating: v.outcomeRating, reviewedAt: new Date(), detailsEnc: writeDetails({ ...d, outcome: v.outcome, lesson: v.lesson }) },
    "Revisó una decisión",
  );
}

/** Volver a pensarla (por ejemplo, si cambió algo antes de la revisión). */
export async function reopenDecision(ctx: Ctx, id: string) {
  assertCan(ctx, "update", "life");
  return patchDecision(
    ctx,
    id,
    { status: "open", chosen: null, confidence: null, decidedOn: null, reviewOn: null, outcomeRating: null, reviewedAt: null },
    "Reabrió una decisión",
  );
}

const decisionView = (r: typeof schema.lifeDecision.$inferSelect, today: string) => {
  const d = readDetails(r.detailsEnc);
  return {
    id: r.id,
    title: r.title,
    area: r.area,
    status: r.status as "open" | "decided" | "reviewed",
    chosen: r.chosen,
    chosenTitle: d.options.find((o) => o.id === r.chosen)?.title ?? null,
    confidence: r.confidence,
    decidedOn: r.decidedOn,
    reviewOn: r.reviewOn,
    reviewDue: r.status === "decided" && r.reviewOn !== null && r.reviewOn <= today,
    outcomeRating: r.outcomeRating,
    reviewedAt: r.reviewedAt,
    createdAt: r.createdAt,
    details: d,
  };
};
export type DecisionView = ReturnType<typeof decisionView>;

export async function getDecision(ctx: Ctx, id: string, today = todayAR()) {
  assertCan(ctx, "read", "life");
  return decisionView(await decisionRow(ctx, id), today);
}

export async function listDecisions(ctx: Ctx, today = todayAR()) {
  assertCan(ctx, "read", "life");
  const D = schema.lifeDecision;
  const rows = await getDb().select().from(D).where(scoped(D, ctx)).orderBy(desc(D.updatedAt)).limit(300);
  const list = rows.map((r) => decisionView(r, today));
  return {
    due: list.filter((d) => d.reviewDue).sort((a, b) => String(a.reviewOn).localeCompare(String(b.reviewOn))),
    open: list.filter((d) => d.status === "open"),
    waiting: list.filter((d) => d.status === "decided" && !d.reviewDue).sort((a, b) => String(a.reviewOn).localeCompare(String(b.reviewOn))),
    reviewed: list.filter((d) => d.status === "reviewed"),
    calibration: decisionCalibration(list.filter((d) => d.status === "reviewed")),
  };
}

/** Decisiones cuya revisión ya llegó (para Mi día y avisos). Sin descifrar. */
export async function decisionsDue(ctx: Ctx, today = todayAR()) {
  assertCan(ctx, "read", "life");
  const D = schema.lifeDecision;
  return getDb()
    .select({ id: D.id, title: D.title, reviewOn: D.reviewOn })
    .from(D)
    .where(and(scoped(D, ctx), eq(D.status, "decided"), lte(D.reviewOn, today)))
    .orderBy(asc(D.reviewOn))
    .limit(10);
}
