import { addDays, assertCan, type Ctx, notFound, todayAR, validation, zMoney, zOptDate, zOptText, zOptUuid, zRequired } from "@agencyos/core";
import { recordEvent } from "@agencyos/core/events";
import {
  daysUntil,
  EXP_KINDS,
  EXP_STATUS,
  type FreeDay,
  monthlyToSave,
  recommendExperiences,
  sinceLastFun,
  TRIP_COST_KINDS,
  TRIP_STATUS,
  tasteProfile,
  tripBudget,
  tripDays,
} from "@agencyos/core/experiences";
import { schema } from "@agencyos/db";
import type { TripCheckRow, TripCostRow, TripStopRow } from "@agencyos/db/schema";
import { and, desc, eq, gte } from "drizzle-orm";
import { z } from "zod";
import { weekKey } from "../review/service";
import { getDb, scoped } from "../shared/db";
import { weekView } from "./plan";

/**
 * Vida → Experiencias (docs/22 · fase 8): lo que querés hacer, lo que hiciste (con puntaje y recuerdo) y viajes
 * con presupuesto, gastos, itinerario y lista. Recomendaciones según tus días livianos de las próximas dos
 * semanas, lo que te queda para salidas y lo que más disfrutaste. Solo el dueño (`life`). Nada se reserva ni se paga.
 */

const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const zCur = z.enum(["ARS", "USD"]).default("ARS");
const optMoney = z.preprocess(blank, zMoney.optional());
const optRating = z.preprocess(blank, z.coerce.number().int().min(1, "Del 1 al 5").max(5, "Del 1 al 5").optional());
const optLink = z.preprocess(
  blank,
  z
    .string()
    .trim()
    .max(500)
    .url("Tiene que ser un enlace (https://…)")
    .refine((u) => /^https?:\/\//i.test(u), "Tiene que empezar con http:// o https://")
    .optional(),
);
const newId = () => crypto.randomUUID().slice(0, 8);
const n = (v: string | null | undefined) => (v === null || v === undefined ? null : Number(v));
const EXP_PREFS_KEY = "exp_prefs";

async function own<T extends typeof schema.experience | typeof schema.trip>(ctx: Ctx, table: T, id: string, what: string) {
  // biome-ignore lint/suspicious/noExplicitAny: tablas del mismo módulo con id y workspace
  const tbl = table as any;
  const [row] = await getDb()
    .select()
    .from(tbl)
    .where(and(scoped(tbl, ctx), eq(tbl.id, id)))
    .limit(1);
  if (!row) throw notFound(what);
  return row as T["$inferSelect"];
}

// ---------------------------------------------------------------- preferencias (plata para salidas)

export type ExpPrefs = { leisureMonthly: string | null };

export async function getExpPrefs(ctx: Ctx): Promise<ExpPrefs> {
  assertCan(ctx, "read", "life");
  if (!ctx.userId) return { leisureMonthly: null };
  const [row] = await getDb()
    .select({ value: schema.userPreference.value })
    .from(schema.userPreference)
    .where(and(eq(schema.userPreference.userId, ctx.userId), eq(schema.userPreference.key, EXP_PREFS_KEY)));
  const v = row?.value as Partial<ExpPrefs> | undefined;
  return { leisureMonthly: typeof v?.leisureMonthly === "string" ? v.leisureMonthly : null };
}

export const expPrefsInput = z.object({ leisureMonthly: optMoney });

export async function saveExpPrefs(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "life");
  if (!ctx.userId) throw validation("Sin usuario");
  const v = expPrefsInput.parse(raw);
  const value: ExpPrefs = { leisureMonthly: v.leisureMonthly ?? null };
  await getDb()
    .insert(schema.userPreference)
    .values({ userId: ctx.userId, key: EXP_PREFS_KEY, value })
    .onConflictDoUpdate({ target: [schema.userPreference.userId, schema.userPreference.key], set: { value, updatedAt: new Date() } });
  return value;
}

// ---------------------------------------------------------------- experiencias

export const experienceInput = z.object({
  title: zRequired(200, "Qué querés hacer"),
  kind: z.enum(EXP_KINDS).default("other"),
  place: zOptText(200),
  link: optLink,
  cost: optMoney,
  currency: zCur,
  durationMinutes: z.preprocess(
    blank,
    z.coerce
      .number()
      .int()
      .min(15)
      .max(24 * 60)
      .optional(),
  ),
  withWhom: zOptText(200),
  plannedOn: zOptDate,
  tripId: zOptUuid,
});

const expValues = (v: z.infer<typeof experienceInput>) => ({
  title: v.title,
  kind: v.kind,
  place: v.place ?? null,
  link: v.link ?? null,
  cost: v.cost ?? null,
  currency: v.currency,
  durationMinutes: v.durationMinutes ?? null,
  withWhom: v.withWhom ?? null,
  plannedOn: v.plannedOn ?? null,
  tripId: v.tripId ?? null,
});

async function assertTrip(ctx: Ctx, tripId: string | undefined) {
  if (tripId) await own(ctx, schema.trip, tripId, "El viaje");
}

export async function createExperience(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = experienceInput.parse(raw);
  await assertTrip(ctx, v.tripId);
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.experience)
      .values({ workspaceId: ctx.workspaceId, createdBy: ctx.actor.id, ...expValues(v), status: v.plannedOn ? "planned" : "wish" })
      .returning();
    await recordEvent(t, ctx, { type: "vida.experiencia", entityType: "experience", entityId: row?.id ?? null, summary: `Anotó «${v.title}» para hacer` });
    return row;
  });
}

export async function updateExperience(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = experienceInput.parse(raw);
  await assertTrip(ctx, v.tripId);
  const e = await own(ctx, schema.experience, id, "La experiencia");
  const status = e.status === "wish" || e.status === "planned" ? (v.plannedOn ? "planned" : "wish") : e.status;
  return getDb().transaction(async (t) => {
    const [row] = await t
      .update(schema.experience)
      .set({ ...expValues(v), status })
      .where(eq(schema.experience.id, id))
      .returning();
    await recordEvent(t, ctx, { type: "vida.experiencia.editada", entityType: "experience", entityId: id, summary: `Editó «${v.title}»` });
    return row;
  });
}

export const doneInput = z.object({
  doneOn: zOptDate,
  rating: optRating,
  memory: zOptText(4000),
  cost: optMoney,
});

/** La hiciste: con puntaje y lo que te quedó. Eso alimenta lo que te recomiendo después. */
export async function markExperienceDone(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = doneInput.parse(raw);
  const today = todayAR();
  if (v.doneOn && v.doneOn > today) throw validation("No puede ser una fecha futura", { doneOn: "Elegí hoy o antes" });
  const e = await own(ctx, schema.experience, id, "La experiencia");
  return getDb().transaction(async (t) => {
    const [row] = await t
      .update(schema.experience)
      .set({ status: "done", doneOn: v.doneOn ?? today, rating: v.rating ?? null, memory: v.memory ?? null, cost: v.cost ?? e.cost })
      .where(eq(schema.experience.id, id))
      .returning();
    await recordEvent(t, ctx, { type: "vida.experiencia.hecha", entityType: "experience", entityId: id, summary: `Hizo «${e.title}»` });
    return { row, previous: { status: e.status, doneOn: e.doneOn, rating: e.rating, memory: e.memory, cost: e.cost } };
  });
}

export async function setExperienceStatus(ctx: Ctx, id: string, status: (typeof EXP_STATUS)[number]) {
  assertCan(ctx, "update", "life");
  if (!EXP_STATUS.includes(status)) throw validation("Estado inválido");
  const e = await own(ctx, schema.experience, id, "La experiencia");
  const [row] = await getDb()
    .update(schema.experience)
    .set({ status, doneOn: status === "done" ? (e.doneOn ?? todayAR()) : null, rating: status === "done" ? e.rating : null })
    .where(eq(schema.experience.id, id))
    .returning();
  return { row, previous: e.status };
}

/** Para deshacer «la hice»: vuelve todo como estaba. */
export async function restoreExperience(
  ctx: Ctx,
  id: string,
  prev: { status: string; doneOn: string | null; rating: number | null; memory: string | null; cost: string | null },
) {
  assertCan(ctx, "update", "life");
  await own(ctx, schema.experience, id, "La experiencia");
  const status = EXP_STATUS.includes(prev.status as "wish") ? prev.status : "wish";
  await getDb()
    .update(schema.experience)
    .set({ status, doneOn: prev.doneOn, rating: prev.rating, memory: prev.memory, cost: prev.cost })
    .where(eq(schema.experience.id, id));
  return { id };
}

// ---------------------------------------------------------------- viajes

export const tripInput = z.object({
  title: zRequired(160, "El viaje"),
  destination: zOptText(200),
  startOn: zOptDate,
  endOn: zOptDate,
  budget: optMoney,
  currency: zCur,
  note: zOptText(4000),
});

function checkTripDates(v: z.infer<typeof tripInput>) {
  if (v.startOn && v.endOn && v.endOn < v.startOn) throw validation("La vuelta no puede ser antes de la ida", { endOn: "Tiene que ser después de la ida" });
  if (v.startOn && v.endOn && tripDays(v.startOn, v.endOn).length >= 60) throw validation("Máximo 60 días", { endOn: "Máximo 60 días" });
}

export async function createTrip(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = tripInput.parse(raw);
  checkTripDates(v);
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.trip)
      .values({
        workspaceId: ctx.workspaceId,
        createdBy: ctx.actor.id,
        title: v.title,
        destination: v.destination ?? null,
        startOn: v.startOn ?? null,
        endOn: v.endOn ?? null,
        budget: v.budget ?? null,
        currency: v.currency,
        note: v.note ?? null,
        status: v.startOn ? "planning" : "idea",
      })
      .returning();
    await recordEvent(t, ctx, { type: "vida.viaje", entityType: "trip", entityId: row?.id ?? null, summary: `Empezó a planear «${v.title}»` });
    return row;
  });
}

export async function updateTrip(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = tripInput.parse(raw);
  checkTripDates(v);
  await own(ctx, schema.trip, id, "El viaje");
  return getDb().transaction(async (t) => {
    const [row] = await t
      .update(schema.trip)
      .set({
        title: v.title,
        destination: v.destination ?? null,
        startOn: v.startOn ?? null,
        endOn: v.endOn ?? null,
        budget: v.budget ?? null,
        currency: v.currency,
        note: v.note ?? null,
      })
      .where(eq(schema.trip.id, id))
      .returning();
    await recordEvent(t, ctx, { type: "vida.viaje.editado", entityType: "trip", entityId: id, summary: `Editó «${v.title}»` });
    return row;
  });
}

export async function setTripStatus(ctx: Ctx, id: string, status: (typeof TRIP_STATUS)[number]) {
  assertCan(ctx, "update", "life");
  if (!TRIP_STATUS.includes(status)) throw validation("Estado inválido");
  const p = await own(ctx, schema.trip, id, "El viaje");
  const [row] = await getDb().update(schema.trip).set({ status }).where(eq(schema.trip.id, id)).returning();
  await getDb().transaction((t) =>
    recordEvent(t, ctx, {
      type: "vida.viaje.estado",
      entityType: "trip",
      entityId: id,
      summary: status === "done" ? `Volvió de «${p.title}»` : `«${p.title}»: ${status}`,
    }),
  );
  return { row, previous: p.status };
}

export const tripMemoryInput = z.object({ rating: optRating, memory: zOptText(8000) });
export async function saveTripMemory(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = tripMemoryInput.parse(raw);
  await own(ctx, schema.trip, id, "El viaje");
  const [row] = await getDb()
    .update(schema.trip)
    .set({ rating: v.rating ?? null, memory: v.memory ?? null })
    .where(eq(schema.trip.id, id))
    .returning();
  return row;
}

async function patchTrip(id: string, patch: Partial<{ costs: TripCostRow[]; stops: TripStopRow[]; checklist: TripCheckRow[] }>) {
  const [row] = await getDb().update(schema.trip).set(patch).where(eq(schema.trip.id, id)).returning();
  return row;
}

export const costInput = z.object({
  concept: zRequired(160, "El concepto"),
  kind: z.enum(TRIP_COST_KINDS).default("other"),
  amount: zMoney,
  paid: z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean()).default(false),
});
export async function addTripCost(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = costInput.parse(raw);
  const p = await own(ctx, schema.trip, id, "El viaje");
  if (p.costs.length >= 100) throw validation("Máximo 100 gastos", { concept: "Máximo 100" });
  return patchTrip(id, { costs: [...p.costs, { id: newId(), concept: v.concept, kind: v.kind, amount: v.amount, paid: v.paid }] });
}
export async function toggleTripCost(ctx: Ctx, id: string, cid: string) {
  assertCan(ctx, "update", "life");
  const p = await own(ctx, schema.trip, id, "El viaje");
  if (!p.costs.some((c) => c.id === cid)) throw notFound("El gasto");
  return patchTrip(id, { costs: p.costs.map((c) => (c.id === cid ? { ...c, paid: !c.paid } : c)) });
}
export async function removeTripCost(ctx: Ctx, id: string, cid: string) {
  assertCan(ctx, "update", "life");
  const p = await own(ctx, schema.trip, id, "El viaje");
  return patchTrip(id, { costs: p.costs.filter((c) => c.id !== cid) });
}

export const stopInput = z.object({ day: zOptDate, text: zRequired(500, "Qué") });
export async function addTripStop(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = stopInput.parse(raw);
  const p = await own(ctx, schema.trip, id, "El viaje");
  if (v.day && p.startOn && p.endOn && (v.day < p.startOn || v.day > p.endOn))
    throw validation("Ese día no es parte del viaje", { day: "Elegí un día entre la ida y la vuelta" });
  if (p.stops.length >= 200) throw validation("Máximo 200 entradas", { text: "Máximo 200" });
  return patchTrip(id, { stops: [...p.stops, { id: newId(), day: v.day ?? null, text: v.text }] });
}
export async function removeTripStop(ctx: Ctx, id: string, sid: string) {
  assertCan(ctx, "update", "life");
  const p = await own(ctx, schema.trip, id, "El viaje");
  return patchTrip(id, { stops: p.stops.filter((s) => s.id !== sid) });
}

export const checkInput = z.object({ text: zRequired(4000, "Qué llevar o hacer") });
/** Lista para llevar o hacer antes de salir; una por línea. */
export async function addTripChecks(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = checkInput.parse(raw);
  const p = await own(ctx, schema.trip, id, "El viaje");
  const add = v.text
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-*•]\s*/, "").trim())
    .filter(Boolean)
    .map((text) => ({ id: newId(), text: text.slice(0, 200), done: false }));
  if (p.checklist.length + add.length > 150) throw validation("Máximo 150 cosas", { text: "Máximo 150" });
  return patchTrip(id, { checklist: [...p.checklist, ...add] });
}
export async function toggleTripCheck(ctx: Ctx, id: string, cid: string) {
  assertCan(ctx, "update", "life");
  const p = await own(ctx, schema.trip, id, "El viaje");
  if (!p.checklist.some((c) => c.id === cid)) throw notFound("El ítem");
  return patchTrip(id, { checklist: p.checklist.map((c) => (c.id === cid ? { ...c, done: !c.done } : c)) });
}
export async function removeTripCheck(ctx: Ctx, id: string, cid: string) {
  assertCan(ctx, "update", "life");
  const p = await own(ctx, schema.trip, id, "El viaje");
  return patchTrip(id, { checklist: p.checklist.filter((c) => c.id !== cid) });
}

// ---------------------------------------------------------------- lectura

/** Días de las próximas dos semanas con su carga (de Semana): para saber cuándo hay lugar. */
async function nextDays(ctx: Ctx, today: string): Promise<FreeDay[]> {
  const [a, b] = await Promise.all([weekView(ctx, weekKey(today), today), weekView(ctx, weekKey(addDays(today, 7)), today)]);
  return [...a.days, ...b.days]
    .filter((d) => d.day >= today && d.day <= addDays(today, 13))
    .map((d) => ({ day: d.day, freeMinutes: d.load.freeMinutes, isRest: d.isRest, level: d.load.level }));
}

export async function experiencesOverview(ctx: Ctx, today = todayAR()) {
  assertCan(ctx, "read", "life");
  const db = getDb();
  const monthStart = `${today.slice(0, 7)}-01`;
  const [exps, trips, prefs, days] = await Promise.all([
    db.select().from(schema.experience).where(scoped(schema.experience, ctx)).orderBy(desc(schema.experience.updatedAt)),
    db.select().from(schema.trip).where(scoped(schema.trip, ctx)).orderBy(desc(schema.trip.startOn)),
    getExpPrefs(ctx),
    nextDays(ctx, today),
  ]);
  const done = exps.filter((e) => e.status === "done");
  const doneLite = done.map((e) => ({ kind: e.kind, rating: e.rating, cost: n(e.cost), doneOn: e.doneOn }));
  const taste = tasteProfile(doneLite);
  const spentMonth = done
    .filter((e) => e.doneOn && e.doneOn >= monthStart && e.doneOn <= today && e.currency === "ARS")
    .reduce((s, e) => s + (n(e.cost) ?? 0), 0);
  const leisure = n(prefs.leisureMonthly);
  const leisureLeft = leisure === null ? null : Math.round((leisure - spentMonth) * 100) / 100;
  const wishes = exps.filter((e) => e.status === "wish" && !e.tripId);
  const recommendations = recommendExperiences(
    wishes
      .filter((e) => e.currency === "ARS" || n(e.cost) === null)
      .map((e) => ({
        id: e.id,
        title: e.title,
        kind: e.kind,
        cost: n(e.cost),
        durationMinutes: e.durationMinutes,
        createdOn: e.createdAt.toISOString().slice(0, 10),
      })),
    { days, today, leisureLeft, taste },
  );
  return {
    today,
    prefs,
    spentMonth,
    leisureLeft,
    taste,
    sinceLastFun: sinceLastFun(doneLite, today),
    freeDays: days.filter((d) => d.freeMinutes >= 120 && (d.isRest || d.level === "liviano")),
    recommendations,
    planned: exps.filter((e) => e.status === "planned").sort((a, b) => (a.plannedOn ?? "").localeCompare(b.plannedOn ?? "")),
    wishes,
    memories: done.sort((a, b) => (b.doneOn ?? "").localeCompare(a.doneOn ?? "")),
    trips: trips.map((t) => ({ ...t, money: tripBudget(t.costs, n(t.budget), t.startOn, t.endOn), daysUntil: daysUntil(t.startOn, today) })),
  };
}
export type ExperiencesOverview = Awaited<ReturnType<typeof experiencesOverview>>;

export async function getTrip(ctx: Ctx, id: string, today = todayAR()) {
  assertCan(ctx, "read", "life");
  const t = await own(ctx, schema.trip, id, "El viaje");
  const exps = await getDb()
    .select()
    .from(schema.experience)
    .where(and(scoped(schema.experience, ctx), eq(schema.experience.tripId, id)));
  const money = tripBudget(t.costs, n(t.budget), t.startOn, t.endOn);
  return {
    trip: t,
    money,
    days: tripDays(t.startOn, t.endOn),
    daysUntil: daysUntil(t.startOn, today),
    toSaveMonthly: t.status === "done" || t.status === "cancelled" ? null : monthlyToSave(money.pending, t.startOn, today),
    experiences: exps,
  };
}
export type TripView = Awaited<ReturnType<typeof getTrip>>;

/** Para Mi día y el informe: lo que tenés agendado pronto y el próximo viaje. */
export async function experiencesToday(ctx: Ctx, today = todayAR()) {
  assertCan(ctx, "read", "life");
  const db = getDb();
  const [planned, trips] = await Promise.all([
    db
      .select({ id: schema.experience.id, title: schema.experience.title, plannedOn: schema.experience.plannedOn })
      .from(schema.experience)
      .where(and(scoped(schema.experience, ctx), eq(schema.experience.status, "planned"), gte(schema.experience.plannedOn, today))),
    db
      .select({ id: schema.trip.id, title: schema.trip.title, startOn: schema.trip.startOn, status: schema.trip.status })
      .from(schema.trip)
      .where(and(scoped(schema.trip, ctx), gte(schema.trip.startOn, today))),
  ]);
  const soon = planned.filter((p) => p.plannedOn && p.plannedOn <= addDays(today, 7));
  const next = trips.filter((t) => t.status !== "cancelled").sort((a, b) => (a.startOn ?? "").localeCompare(b.startOn ?? ""))[0] ?? null;
  return { soon, nextTrip: next ? { ...next, daysUntil: daysUntil(next.startOn, today) } : null };
}
