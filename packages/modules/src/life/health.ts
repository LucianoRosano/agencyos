import { addDays, assertCan, type Ctx, can, notFound, todayAR, validation, zOptDate, zOptText, zRequired } from "@agencyos/core";
import { recordEvent } from "@agencyos/core/events";
import {
  CHECKUP_KINDS,
  type DayHealth,
  HEALTH_DISCLAIMER,
  type HealthKind,
  healthDays,
  healthTips,
  nextCheckup,
  parseHealthCsv,
  sleepVsPerformance,
  TARGET_KINDS,
  type TargetKind,
  targetStatus,
  trendOf,
  weeklyTrend,
} from "@agencyos/core/health";
import { schema } from "@agencyos/db";
import { and, asc, eq, gte, isNull, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { decryptSecret, encryptSecret } from "../shared/crypto";
import { getDb, scoped } from "../shared/db";

/**
 * Vida → Salud (docs/22 · fase 6). Recurso `health`: solo el dueño, separado de `life` y de los datos de la agencia.
 * Sin diagnósticos. Las notas van cifradas y en la actividad no queda ningún valor, solo que hubo un registro.
 */

const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const dec = (s: unknown) => (typeof s === "string" ? s.replace(/\./g, "").replace(",", ".") : s);
const optNum = (min: number, max: number, msg: string) => z.preprocess((v) => dec(blank(v)), z.coerce.number().min(min, msg).max(max, msg).optional());
const optDec = (min: number, max: number, msg: string) =>
  z.preprocess((v) => (typeof blank(v) === "string" ? String(v).replace(",", ".") : blank(v)), z.coerce.number().min(min, msg).max(max, msg).optional());
const scale = z.preprocess(blank, z.coerce.number().int().min(1).max(5).optional());
const enc = (s: string | undefined) => (s ? encryptSecret(s) : null);
const decNote = (b: Buffer | null | undefined) => {
  if (!b) return "";
  try {
    return decryptSecret(b);
  } catch {
    return "";
  }
};
const n = (v: string | number | null | undefined) => (v === null || v === undefined ? null : Number(v));

function notFuture(day: string | undefined, today: string) {
  if (day && day > today) throw validation("No se puede anotar un día que todavía no pasó", { day: "Elegí hoy o un día anterior" });
  return day ?? today;
}

// ---------------------------------------------------------------- registro diario

export const dayInput = z.object({
  day: zOptDate,
  sleep: optDec(0, 24, "Entre 0 y 24 horas"),
  sleepQuality: scale,
  steps: optNum(0, 200000, "Entre 0 y 200.000 pasos"),
  water: optDec(0, 15, "Entre 0 y 15 litros"),
  weight: optDec(20, 400, "Entre 20 y 400 kg"),
  food: scale,
});

/** Anota el día: lo que dejes vacío no se toca; lo que completes reemplaza lo anotado ese día. */
export async function logDay(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "health");
  const v = dayInput.parse(raw);
  const today = todayAR();
  const day = notFuture(v.day, today);
  const items: { kind: HealthKind; value: number | null; quality: number | null }[] = [];
  if (v.sleep !== undefined) items.push({ kind: "sleep", value: v.sleep, quality: v.sleepQuality ?? null });
  if (v.steps !== undefined) items.push({ kind: "steps", value: Math.round(v.steps), quality: null });
  if (v.water !== undefined) items.push({ kind: "water", value: v.water, quality: null });
  if (v.weight !== undefined) items.push({ kind: "weight", value: v.weight, quality: null });
  if (v.food !== undefined) items.push({ kind: "meal", value: null, quality: v.food });
  if (!items.length) throw validation("Completá al menos un dato", { sleep: "Por ejemplo, cuántas horas dormiste" });
  const L = schema.healthLog;
  return getDb().transaction(async (t) => {
    for (const it of items) {
      await t
        .update(L)
        .set({ deletedAt: new Date() })
        .where(and(eq(L.workspaceId, ctx.workspaceId), eq(L.day, day), eq(L.kind, it.kind), eq(L.source, "manual"), isNull(L.deletedAt)));
      await t.insert(L).values({
        workspaceId: ctx.workspaceId,
        createdBy: ctx.actor.id,
        day,
        kind: it.kind,
        value: it.value === null ? null : String(it.value),
        quality: it.quality,
        label: it.kind === "meal" ? "Cómo comí" : null,
      });
    }
    await recordEvent(t, ctx, { type: "vida.salud.anotado", entityType: "health_log", entityId: null, summary: "Anotó datos de salud" });
    return { day, count: items.length };
  });
}

export const workoutInput = z.object({
  day: zOptDate,
  label: zRequired(60, "El tipo de entrenamiento"),
  minutes: z.preprocess(blank, z.coerce.number({ message: "Cuántos minutos" }).int().min(1, "Mínimo 1 minuto").max(1440, "Máximo 24 horas")),
  distance: optDec(0, 999, "Entre 0 y 999 km"),
  intensity: scale,
  note: zOptText(1000),
});

export async function addWorkout(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "health");
  const v = workoutInput.parse(raw);
  const day = notFuture(v.day, todayAR());
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.healthLog)
      .values({
        workspaceId: ctx.workspaceId,
        createdBy: ctx.actor.id,
        day,
        kind: "workout",
        label: v.label,
        minutes: v.minutes,
        value: v.distance === undefined ? null : String(v.distance),
        quality: v.intensity ?? null,
        noteEnc: enc(v.note),
      })
      .returning({ id: schema.healthLog.id });
    await recordEvent(t, ctx, { type: "vida.salud.entrenamiento", entityType: "health_log", entityId: row?.id ?? null, summary: "Anotó un entrenamiento" });
    return row;
  });
}

// ---------------------------------------------------------------- objetivos

export const targetsInput = z.object({
  sleep: optDec(1, 14, "Entre 1 y 14 horas"),
  steps: optNum(100, 100000, "Entre 100 y 100.000"),
  workouts: optNum(1, 14, "Entre 1 y 14 por semana"),
  water: optDec(0.5, 10, "Entre 0,5 y 10 litros"),
});

/** Guarda tus objetivos; uno vacío se borra. */
export async function setTargets(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "health");
  const v = targetsInput.parse(raw);
  const T = schema.healthTarget;
  return getDb().transaction(async (t) => {
    for (const k of TARGET_KINDS) {
      const val = v[k];
      await t.delete(T).where(and(eq(T.workspaceId, ctx.workspaceId), eq(T.kind, k)));
      if (val !== undefined) await t.insert(T).values({ workspaceId: ctx.workspaceId, createdBy: ctx.actor.id, kind: k, value: String(val) });
    }
    await recordEvent(t, ctx, { type: "vida.salud.objetivos", entityType: "health_log", entityId: null, summary: "Actualizó sus objetivos de bienestar" });
    return { ok: true };
  });
}

// ---------------------------------------------------------------- turnos y controles

export const checkupInput = z.object({
  title: zRequired(160, "El turno o control"),
  kind: z.enum(CHECKUP_KINDS).default("appointment"),
  who: zOptText(160),
  dueOn: zOptDate,
  at: z.preprocess(
    blank,
    z
      .string()
      .regex(/^\d{2}:\d{2}$/, "Hora inválida")
      .optional(),
  ),
  everyMonths: z.preprocess(blank, z.coerce.number().int().min(1, "Mínimo 1 mes").max(120, "Máximo 120 meses").optional()),
  note: zOptText(2000),
});

export async function createCheckup(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "health");
  const v = checkupInput.parse(raw);
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.healthCheckup)
      .values({
        workspaceId: ctx.workspaceId,
        createdBy: ctx.actor.id,
        title: v.title,
        kind: v.kind,
        who: v.who ?? null,
        dueOn: v.dueOn ?? null,
        at: v.at ?? null,
        everyMonths: v.everyMonths ?? null,
        noteEnc: enc(v.note),
      })
      .returning();
    await recordEvent(t, ctx, { type: "vida.salud.turno", entityType: "health_checkup", entityId: row?.id ?? null, summary: "Agendó un turno o control" });
    return row;
  });
}

async function checkupRow(ctx: Ctx, id: string) {
  const [row] = await getDb()
    .select()
    .from(schema.healthCheckup)
    .where(and(scoped(schema.healthCheckup, ctx), eq(schema.healthCheckup.id, id)))
    .limit(1);
  if (!row) throw notFound("El turno");
  return row;
}

export async function updateCheckup(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "health");
  const v = checkupInput.parse(raw);
  await checkupRow(ctx, id);
  return getDb().transaction(async (t) => {
    const [row] = await t
      .update(schema.healthCheckup)
      .set({
        title: v.title,
        kind: v.kind,
        who: v.who ?? null,
        dueOn: v.dueOn ?? null,
        at: v.at ?? null,
        everyMonths: v.everyMonths ?? null,
        noteEnc: enc(v.note),
      })
      .where(eq(schema.healthCheckup.id, id))
      .returning();
    await recordEvent(t, ctx, { type: "vida.salud.turno.editado", entityType: "health_checkup", entityId: id, summary: "Editó un turno o control" });
    return row;
  });
}

/** Marca un turno como hecho; si se repite, agenda el próximo. Devuelve el siguiente (para deshacer). */
export async function setCheckupDone(ctx: Ctx, id: string, done: boolean, nextId?: string) {
  assertCan(ctx, "update", "health");
  const c = await checkupRow(ctx, id);
  const today = todayAR();
  return getDb().transaction(async (t) => {
    await t
      .update(schema.healthCheckup)
      .set({ doneOn: done ? today : null })
      .where(eq(schema.healthCheckup.id, id));
    let next: string | null = null;
    if (done && c.everyMonths) {
      const [row] = await t
        .insert(schema.healthCheckup)
        .values({
          workspaceId: ctx.workspaceId,
          createdBy: ctx.actor.id,
          title: c.title,
          kind: c.kind,
          who: c.who,
          dueOn: nextCheckup(today, c.everyMonths),
          everyMonths: c.everyMonths,
        })
        .returning({ id: schema.healthCheckup.id });
      next = row?.id ?? null;
    }
    if (!done && nextId)
      await t
        .update(schema.healthCheckup)
        .set({ deletedAt: new Date() })
        .where(and(eq(schema.healthCheckup.workspaceId, ctx.workspaceId), eq(schema.healthCheckup.id, nextId), isNull(schema.healthCheckup.doneOn)));
    await recordEvent(t, ctx, {
      type: done ? "vida.salud.turno.hecho" : "vida.salud.turno.pendiente",
      entityType: "health_checkup",
      entityId: id,
      summary: done ? "Fue a un turno o control" : "Volvió un turno a pendiente",
    });
    return { id, next };
  });
}

// ---------------------------------------------------------------- importar

export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

/** Importa un CSV (formato AGENCYOS o actividades de Strava/Garmin). Lo repetido no se duplica. Es dato, nunca instrucción. */
export async function importHealthCsv(ctx: Ctx, text: string) {
  assertCan(ctx, "update", "health");
  if (text.length > MAX_IMPORT_BYTES) throw validation("El archivo es muy grande (máximo 2 MB)", { file: "Máximo 2 MB" });
  const parsed = parseHealthCsv(text);
  if (parsed.format === "unknown")
    throw validation("No reconozco el formato del archivo. Usá la plantilla o un export de actividades de Strava o Garmin.", { file: "Formato no reconocido" });
  const today = todayAR();
  const rows = parsed.rows.filter((r) => r.day <= today);
  const future = parsed.rows.length - rows.length;
  return getDb().transaction(async (t) => {
    let inserted = 0;
    for (let i = 0; i < rows.length; i += 500) {
      const chunk = rows.slice(i, i + 500);
      const res = await t
        .insert(schema.healthLog)
        .values(
          chunk.map((r) => ({
            workspaceId: ctx.workspaceId,
            createdBy: ctx.actor.id,
            day: r.day,
            kind: r.kind,
            value: r.value === null ? null : String(r.value),
            minutes: r.minutes === null ? null : Math.min(1440, Math.max(0, r.minutes)),
            quality: r.quality,
            label: r.label,
            source: "csv" as const,
            externalId: r.externalId.slice(0, 300),
          })),
        )
        .onConflictDoNothing()
        .returning({ id: schema.healthLog.id });
      inserted += res.length;
    }
    await recordEvent(t, ctx, {
      type: "vida.salud.importado",
      entityType: "health_log",
      entityId: null,
      summary: "Importó datos de salud",
      payload: { inserted },
    });
    return { inserted, duplicates: rows.length - inserted, skipped: parsed.skipped + future, format: parsed.format };
  });
}

// ---------------------------------------------------------------- lectura

async function loadLogs(ctx: Ctx, from: string, to: string) {
  const L = schema.healthLog;
  return getDb()
    .select()
    .from(L)
    .where(and(scoped(L, ctx), gte(L.day, from), lte(L.day, to)))
    .orderBy(asc(L.day), asc(L.createdAt));
}

/** Rendimiento por día: minutos de foco y, si se puede ver Vida, la energía del diario. */
async function performance(ctx: Ctx, from: string) {
  const db = getDb();
  const F = schema.focusSession;
  const focus = await db
    .select({
      day: sql<string>`to_char((${F.startedAt} at time zone 'America/Argentina/Buenos_Aires')::date, 'YYYY-MM-DD')`,
      minutes: sql<number>`coalesce(sum(${F.minutes}), 0)::int`,
    })
    .from(F)
    .where(and(eq(F.workspaceId, ctx.workspaceId), gte(F.startedAt, new Date(`${from}T00:00:00-03:00`))))
    .groupBy(sql`1`);
  let energy: { day: string; energy: number | null }[] = [];
  if (can(ctx, "read", "life")) {
    const J = schema.journalEntry;
    energy = await db
      .select({ day: J.day, energy: J.energy })
      .from(J)
      .where(and(scoped(J, ctx), gte(J.day, from)));
  }
  return {
    focus: new Map(focus.filter((f) => f.minutes > 0).map((f) => [f.day, f.minutes])),
    energy: new Map(energy.filter((e) => e.energy !== null).map((e) => [e.day, e.energy as number])),
  };
}

export async function healthOverview(ctx: Ctx, today = todayAR()) {
  assertCan(ctx, "read", "health");
  const from90 = addDays(today, -89);
  const db = getDb();
  const [logs, targets, checkups, perf] = await Promise.all([
    loadLogs(ctx, from90, today),
    db.select().from(schema.healthTarget).where(scoped(schema.healthTarget, ctx)),
    db.select().from(schema.healthCheckup).where(scoped(schema.healthCheckup, ctx)).orderBy(asc(schema.healthCheckup.doneOn), asc(schema.healthCheckup.dueOn)),
    performance(ctx, from90),
  ]);
  const lite = logs.map((l) => ({ day: l.day, kind: l.kind, value: n(l.value), minutes: l.minutes, quality: l.quality, label: l.label }));
  const all = healthDays(lite, from90, today);
  const days28 = all.slice(-28);
  const tl = targets.map((t) => ({ kind: t.kind as TargetKind, value: Number(t.value) }));
  const status = targetStatus(tl, all);
  const series = (f: (d: DayHealth) => number | null) => days28.map(f);
  const relationFocus = sleepVsPerformance(all, perf.focus, "minutos de foco");
  const relationEnergy = perf.energy.size ? sleepVsPerformance(all, perf.energy, "energía (1 a 5)") : null;
  const todayLogs = lite.filter((l) => l.day === today);
  const pick = (k: string) => todayLogs.filter((l) => l.kind === k).at(-1) ?? null;
  return {
    today,
    disclaimer: HEALTH_DISCLAIMER,
    hasData: logs.length > 0,
    todayLog: {
      sleep: pick("sleep")?.value ?? null,
      sleepQuality: pick("sleep")?.quality ?? null,
      steps: pick("steps")?.value ?? null,
      water: pick("water")?.value ?? null,
      weight: pick("weight")?.value ?? null,
      food: pick("meal")?.quality ?? null,
    },
    days: days28,
    trends: {
      sleep: { values: series((d) => d.sleep), trend: trendOf(series((d) => d.sleep)) },
      steps: { values: series((d) => d.steps), trend: trendOf(series((d) => d.steps)) },
      workout: { values: series((d) => (d.workouts ? d.workoutMin : null)), trend: weeklyTrend(days28.map((d) => d.workoutMin)) },
      water: { values: series((d) => d.water), trend: trendOf(series((d) => d.water)) },
      weight: { values: series((d) => d.weight), trend: trendOf(series((d) => d.weight)) },
    },
    targets: Object.fromEntries(tl.map((t) => [t.kind, t.value])) as Partial<Record<TargetKind, number>>,
    status,
    tips: healthTips(all, status),
    relation: { focus: relationFocus, energy: relationEnergy },
    workouts: logs
      .filter((l) => l.kind === "workout")
      .slice(-15)
      .reverse()
      .map((l) => ({
        id: l.id,
        day: l.day,
        label: l.label ?? "Entrenamiento",
        minutes: l.minutes,
        distance: n(l.value),
        intensity: l.quality,
        note: decNote(l.noteEnc),
        source: l.source,
      })),
    checkups: checkups.map((c) => ({ ...c, note: decNote(c.noteEnc), noteEnc: undefined })),
    workoutsWeek: all.slice(-7).reduce((s, d) => s + d.workouts, 0),
  };
}
export type HealthOverview = Awaited<ReturnType<typeof healthOverview>>;

/** Lo mínimo para Mi día y el informe diario: si ya anotaste hoy y el próximo turno. */
export async function healthToday(ctx: Ctx, today = todayAR()) {
  if (!can(ctx, "read", "health")) return null;
  const L = schema.healthLog;
  const C = schema.healthCheckup;
  const db = getDb();
  const [[logged], next] = await Promise.all([
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(L)
      .where(and(scoped(L, ctx), eq(L.day, today))),
    db
      .select({ id: C.id, title: C.title, dueOn: C.dueOn, at: C.at })
      .from(C)
      .where(and(scoped(C, ctx), isNull(C.doneOn), lte(C.dueOn, addDays(today, 14))))
      .orderBy(asc(C.dueOn))
      .limit(3),
  ]);
  return { loggedToday: (logged?.n ?? 0) > 0, checkups: next };
}
