import { addDays, assertCan, type Ctx, dayOfWeek, notFound, todayAR, validation, zDate, zOptDate, zOptText, zRequired } from "@agencyos/core";
import { recordEvent } from "@agencyos/core/events";
import {
  type AgendaItem,
  dayLoad,
  expandEvents,
  findConflicts,
  freeSlots,
  isHHMM,
  LIFE_PREFS_KEY,
  type LifePrefs,
  lifePrefsSchema,
  mondayOf,
  type PlanTask,
  parseLifePrefs,
  planWeek,
  postponedReport,
  REASON_KINDS,
  type ReasonKind,
  type SuggestionFeedback,
  suggestPriorities,
  timeBreakdown,
  toMin,
} from "@agencyos/core/lifeplan";
import { schema } from "@agencyos/db";
import type { DayBlock, DayPriority, WeekBig } from "@agencyos/db/schema";
import { and, asc, eq, gte, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { z } from "zod";
import { weekKey } from "../review/service";
import { getDb, scoped } from "../shared/db";
import { setTaskDue, setTaskStatus, snoozeTask } from "../tasks/service";

/**
 * Vida → Life OS (docs/22 · Fase 2): compromisos con hora, plan del día (prioridades, bloques, cierre) y de la semana,
 * con choques, huecos, carga, postergadas y sugerencias que se ajustan con lo que aceptás o descartás.
 * Es personal: solo el dueño (recurso `life`).
 */

const FEEDBACK_KEY = "life_feedback";
const OPEN = ["todo", "doing", "waiting"] as const;
const uid = () => crypto.randomUUID();

/** Minutos desde la medianoche en Argentina. */
function minutesAR(d: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Argentina/Buenos_Aires",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);
  const n = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return n("hour") * 60 + n("minute");
}

// ---------------------------------------------------------------- preferencias

async function readPref(userId: string | null, key: string) {
  if (!userId) return undefined;
  const [row] = await getDb()
    .select({ value: schema.userPreference.value })
    .from(schema.userPreference)
    .where(and(eq(schema.userPreference.userId, userId), eq(schema.userPreference.key, key)));
  return row?.value;
}
async function writePref(userId: string, key: string, value: unknown) {
  await getDb()
    .insert(schema.userPreference)
    .values({ userId, key, value })
    .onConflictDoUpdate({ target: [schema.userPreference.userId, schema.userPreference.key], set: { value, updatedAt: new Date() } });
}

export async function getLifePrefs(ctx: Ctx): Promise<LifePrefs> {
  assertCan(ctx, "read", "life");
  return parseLifePrefs(await readPref(ctx.userId, LIFE_PREFS_KEY));
}

const zRestDays = z.preprocess(
  (v) => (Array.isArray(v) ? v : typeof v === "string" ? (v.trim() ? v.split(",") : []) : []),
  z.array(z.coerce.number().int().min(0).max(6)).max(7),
);

export async function saveLifePrefs(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "life");
  if (!ctx.userId) throw validation("Sin usuario");
  const o = (raw ?? {}) as Record<string, unknown>;
  const prefs = lifePrefsSchema.parse({ ...o, restDays: zRestDays.parse(o.restDays) });
  await writePref(ctx.userId, LIFE_PREFS_KEY, prefs);
  return prefs;
}

export async function getFeedback(ctx: Ctx): Promise<SuggestionFeedback> {
  const v = (await readPref(ctx.userId, FEEDBACK_KEY)) as SuggestionFeedback | undefined;
  return v && typeof v === "object" ? v : {};
}

async function bumpFeedback(ctx: Ctx, kinds: string[], accepted: boolean) {
  if (!ctx.userId) return;
  const valid = kinds.filter((k): k is ReasonKind => (REASON_KINDS as readonly string[]).includes(k));
  if (!valid.length) return;
  const fb = await getFeedback(ctx);
  for (const k of valid) {
    const cur = fb[k] ?? { accepted: 0, dismissed: 0 };
    fb[k] = accepted ? { ...cur, accepted: cur.accepted + 1 } : { ...cur, dismissed: cur.dismissed + 1 };
  }
  await writePref(ctx.userId, FEEDBACK_KEY, fb);
}

/** Borra lo aprendido de tus respuestas (vuelve a los pesos de siempre). */
export async function resetFeedback(ctx: Ctx) {
  assertCan(ctx, "update", "life");
  if (!ctx.userId) throw validation("Sin usuario");
  await writePref(ctx.userId, FEEDBACK_KEY, {});
  return { ok: true };
}

// ---------------------------------------------------------------- compromisos

export const EVENT_KINDS = ["personal", "family", "health", "study", "leisure", "work", "errand"] as const;
export const EVENT_KIND_LABEL: Record<(typeof EVENT_KINDS)[number], string> = {
  personal: "Personal",
  family: "Familia",
  health: "Salud",
  study: "Estudio",
  leisure: "Ocio",
  work: "Trabajo",
  errand: "Trámite",
};
export const REPEATS = ["none", "weekly", "biweekly", "monthly"] as const;
export const REPEAT_LABEL: Record<(typeof REPEATS)[number], string> = {
  none: "No se repite",
  weekly: "Cada semana",
  biweekly: "Cada dos semanas",
  monthly: "Cada mes",
};

const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const zOptTime = z.preprocess(
  blank,
  z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Usá el formato HH:MM (por ejemplo 18:30).")
    .optional(),
);

export const eventInput = z
  .object({
    title: zRequired(200, "Qué es"),
    day: zDate,
    startTime: zOptTime,
    endTime: zOptTime,
    kind: z.enum(EVENT_KINDS).default("personal"),
    location: zOptText(200),
    notes: zOptText(2000),
    repeat: z.enum(REPEATS).default("none"),
    repeatUntil: zOptDate,
  })
  .superRefine((v, c) => {
    if (v.endTime && !v.startTime) c.addIssue({ code: "custom", path: ["startTime"], message: "Poné la hora de inicio." });
    if (v.startTime && v.endTime && v.endTime <= v.startTime)
      c.addIssue({ code: "custom", path: ["endTime"], message: "Tiene que terminar después de empezar." });
    if (v.repeatUntil && v.repeatUntil < v.day) c.addIssue({ code: "custom", path: ["repeatUntil"], message: "Tiene que ser después del primer día." });
  });

const eventValues = (v: z.infer<typeof eventInput>) => ({
  title: v.title,
  day: v.day,
  startTime: v.startTime ?? null,
  endTime: v.startTime ? (v.endTime ?? null) : null,
  kind: v.kind,
  location: v.location ?? null,
  notes: v.notes ?? null,
  repeat: v.repeat,
  repeatUntil: v.repeat === "none" ? null : (v.repeatUntil ?? null),
});

export async function createEvent(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = eventInput.parse(raw);
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.lifeEvent)
      .values({ workspaceId: ctx.workspaceId, createdBy: ctx.userId, ...eventValues(v) })
      .returning();
    await recordEvent(t, ctx, { type: "vida.compromiso.creado", entityType: "life_event", entityId: row?.id ?? "", summary: `Agendó «${v.title}»` });
    return row;
  });
}

export async function updateEvent(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = eventInput.parse(raw);
  return getDb().transaction(async (t) => {
    const [row] = await t
      .update(schema.lifeEvent)
      .set(eventValues(v))
      .where(and(eq(schema.lifeEvent.id, id), scoped(schema.lifeEvent, ctx)))
      .returning();
    if (!row) throw notFound("El compromiso");
    await recordEvent(t, ctx, { type: "vida.compromiso.editado", entityType: "life_event", entityId: id, summary: `Editó «${v.title}»` });
    return row;
  });
}

export async function getEvent(ctx: Ctx, id: string) {
  assertCan(ctx, "read", "life");
  const [row] = await getDb()
    .select()
    .from(schema.lifeEvent)
    .where(and(eq(schema.lifeEvent.id, id), scoped(schema.lifeEvent, ctx)));
  return row ?? null;
}

// ---------------------------------------------------------------- agenda

type TaskRow = PlanTask & { status: string; spaceName: string };

/** Tareas abiertas que importan para el plan (vencidas, de los próximos días, urgentes o pateadas). */
async function openTasks(ctx: Ctx, until: string): Promise<TaskRow[]> {
  const T = schema.task;
  const rows = await getDb()
    .select({
      id: T.id,
      title: T.title,
      priority: T.priority,
      dueDate: T.dueDate,
      dueTime: T.dueTime,
      estimateMinutes: T.estimateMinutes,
      postponeCount: T.postponeCount,
      status: T.status,
      spaceKind: schema.space.kind,
      spaceName: schema.space.name,
      projectName: schema.project.name,
    })
    .from(T)
    .innerJoin(schema.space, eq(schema.space.id, T.spaceId))
    .leftJoin(schema.project, eq(schema.project.id, T.projectId))
    .where(and(scoped(T, ctx), inArray(T.status, [...OPEN]), isNull(T.parentTaskId), or(lte(T.dueDate, until), lte(T.priority, 2), gte(T.postponeCount, 2))))
    .orderBy(asc(T.dueDate), asc(T.priority))
    .limit(300);
  return rows.map((r) => ({ ...r, dueDate: r.dueDate ?? null }));
}

/** Todo lo que tiene día (y hora si la tiene) entre `from` y `to`: compromisos, clases, evaluaciones y tareas con hora. */
export async function agenda(ctx: Ctx, from: string, to: string): Promise<AgendaItem[]> {
  assertCan(ctx, "read", "life");
  const db = getDb();
  const [events, courses, assessments, timedTasks] = await Promise.all([
    db
      .select()
      .from(schema.lifeEvent)
      .where(and(scoped(schema.lifeEvent, ctx), lte(schema.lifeEvent.day, to), or(gte(schema.lifeEvent.day, from), sql`${schema.lifeEvent.repeat} <> 'none'`))),
    db
      .select({ id: schema.course.id, name: schema.course.name, schedule: schema.course.schedule })
      .from(schema.course)
      .where(and(scoped(schema.course, ctx), eq(schema.course.status, "cursando"))),
    db
      .select({
        id: schema.assessment.id,
        title: schema.assessment.title,
        kind: schema.assessment.kind,
        date: schema.assessment.date,
        time: schema.assessment.time,
        courseId: schema.assessment.courseId,
        course: schema.course.name,
      })
      .from(schema.assessment)
      .innerJoin(schema.course, eq(schema.course.id, schema.assessment.courseId))
      .where(and(scoped(schema.assessment, ctx), gte(schema.assessment.date, from), lte(schema.assessment.date, to))),
    db
      .select({
        id: schema.task.id,
        title: schema.task.title,
        dueDate: schema.task.dueDate,
        dueTime: schema.task.dueTime,
        estimate: schema.task.estimateMinutes,
      })
      .from(schema.task)
      .where(
        and(
          scoped(schema.task, ctx),
          inArray(schema.task.status, [...OPEN]),
          gte(schema.task.dueDate, from),
          lte(schema.task.dueDate, to),
          sql`${schema.task.dueTime} is not null`,
        ),
      ),
  ]);
  const items: AgendaItem[] = expandEvents(events, from, to);
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const dow = dayOfWeek(d);
    for (const c of courses)
      for (const s of c.schedule ?? [])
        if (s.day === dow && isHHMM(s.from))
          items.push({
            id: `class:${c.id}:${d}:${s.from}`,
            title: c.name,
            day: d,
            start: s.from,
            end: isHHMM(s.to) && s.to > s.from ? s.to : null,
            kind: "study",
            source: "class",
            location: s.room ?? null,
            href: `/facultad/${c.id}`,
          });
  }
  for (const a of assessments)
    items.push({
      id: `assessment:${a.id}`,
      title: `${a.title ?? a.kind} · ${a.course}`,
      day: a.date,
      start: isHHMM(a.time) ? a.time : null,
      end: null,
      kind: "study",
      source: "assessment",
      href: `/facultad/${a.courseId}`,
    });
  for (const t of timedTasks) {
    if (!t.dueDate || !isHHMM(t.dueTime)) continue;
    const end = toMin(t.dueTime) + (t.estimate ?? 30);
    items.push({
      id: `task:${t.id}`,
      title: t.title,
      day: t.dueDate,
      start: t.dueTime,
      end: end < 24 * 60 ? `${String(Math.floor(end / 60)).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}` : null,
      kind: "task",
      source: "task",
      href: `/tareas/${t.id}`,
    });
  }
  return items.sort((a, b) =>
    a.day !== b.day ? (a.day < b.day ? -1 : 1) : (a.start ?? "") < (b.start ?? "") ? -1 : (a.start ?? "") > (b.start ?? "") ? 1 : 0,
  );
}

// ---------------------------------------------------------------- día

type DayPlanRow = typeof schema.dayPlan.$inferSelect;

async function planRow(ctx: Ctx, day: string): Promise<DayPlanRow | null> {
  const [row] = await getDb()
    .select()
    .from(schema.dayPlan)
    .where(and(scoped(schema.dayPlan, ctx), eq(schema.dayPlan.day, day)));
  return row ?? null;
}

/** Crea el plan del día si no existe (idempotente) y lo devuelve. */
async function ensurePlan(ctx: Ctx, day: string): Promise<DayPlanRow> {
  const existing = await planRow(ctx, day);
  if (existing) return existing;
  await getDb().insert(schema.dayPlan).values({ workspaceId: ctx.workspaceId, createdBy: ctx.userId, day }).onConflictDoNothing();
  const row = await planRow(ctx, day);
  if (!row) throw validation("No se pudo crear el plan del día.");
  return row;
}

async function patchPlan(ctx: Ctx, day: string, set: Partial<DayPlanRow>, summary: string) {
  return getDb().transaction(async (t) => {
    const [row] = await t
      .update(schema.dayPlan)
      .set(set)
      .where(and(scoped(schema.dayPlan, ctx), eq(schema.dayPlan.day, day)))
      .returning();
    if (!row) throw notFound("El plan del día");
    await recordEvent(t, ctx, { type: "vida.dia", entityType: "day_plan", entityId: row.id, summary });
    return row;
  });
}

/** Mi día: agenda, choques, huecos, carga, prioridades (elegidas y sugeridas), bloques y lo que venís pateando. */
export async function dayView(ctx: Ctx, day = todayAR(), now = new Date()) {
  assertCan(ctx, "read", "life");
  const today = todayAR(now);
  const [prefs, feedback, plan, items, tasks] = await Promise.all([
    getLifePrefs(ctx),
    getFeedback(ctx),
    planRow(ctx, day),
    agenda(ctx, day, addDays(day, 7)),
    openTasks(ctx, addDays(day, 2)),
  ]);
  const dayItems = items.filter((i) => i.day === day);
  const blocks: AgendaItem[] = (plan?.blocks ?? []).map((b) => ({
    id: `block:${b.id}`,
    title: b.title,
    day,
    start: b.start,
    end: b.end,
    kind: b.kind,
    source: "block",
  }));
  const withBlocks = [...dayItems, ...blocks];
  const nowMin = day === today ? minutesAR(now) : undefined;
  const priorities = plan?.priorities ?? [];
  const chosenTaskIds = new Set(priorities.filter((p) => p.taskId).map((p) => p.taskId as string));
  const dismissed = new Set(plan?.dismissed ?? []);
  const byId = new Map(tasks.map((t) => [t.id, t]));
  // Para la carga: lo que vence ese día (sin hora: lo con hora ya está en la agenda) + las prioridades elegidas.
  const dueToday = tasks.filter((t) => (t.dueDate === day || (day === today && t.dueDate !== null && t.dueDate < day)) && !t.dueTime);
  const loadTasks = [
    ...new Map([...dueToday, ...[...chosenTaskIds].map((id) => byId.get(id)).filter((x): x is TaskRow => Boolean(x))].map((t) => [t.id, t])).values(),
  ];
  const assessments = items.filter((i) => i.source === "assessment").map((i) => ({ title: i.title, date: i.day }));
  const suggestions = suggestPriorities(
    tasks.filter((t) => !chosenTaskIds.has(t.id) && !dismissed.has(t.id)),
    day,
    { max: Math.max(0, prefs.maxPriorities - priorities.length) + 2, feedback, assessments },
  );
  // Estado real de las tareas elegidas (si la completaste en otro lado, acá también figura hecha).
  const doneTaskIds = new Set<string>();
  if (chosenTaskIds.size) {
    const st = await getDb()
      .select({ id: schema.task.id, status: schema.task.status })
      .from(schema.task)
      .where(and(scoped(schema.task, ctx), inArray(schema.task.id, [...chosenTaskIds])));
    for (const s of st) if (s.status === "done") doneTaskIds.add(s.id);
  }
  return {
    day,
    isToday: day === today,
    prefs,
    plan: plan ? { ...plan, priorities: priorities.map((p) => (p.taskId ? { ...p, done: doneTaskIds.has(p.taskId) } : p)) } : null,
    items: dayItems,
    blocks: plan?.blocks ?? [],
    conflicts: findConflicts(withBlocks),
    free: freeSlots(withBlocks, prefs, { fromMin: nowMin }),
    load: dayLoad(
      withBlocks.filter((i) => i.source !== "task"),
      loadTasks,
      prefs,
    ),
    dueTasks: dueToday,
    suggestions,
    postponed: postponedReport(tasks).slice(0, 5),
    upcoming: items.filter((i) => i.day > day).slice(0, 8),
    learned: Object.values(feedback).reduce((s, f) => s + (f?.accepted ?? 0) + (f?.dismissed ?? 0), 0),
  };
}

export const dayHeaderInput = z.object({
  intention: zOptText(300),
  energy: z.preprocess(blank, z.coerce.number().int().min(1).max(5).optional()),
});

export async function saveDayHeader(ctx: Ctx, day: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  zDate.parse(day);
  const v = dayHeaderInput.parse(raw);
  await ensurePlan(ctx, day);
  return patchPlan(ctx, day, { intention: v.intention ?? null, energy: v.energy ?? null }, "Escribió la intención del día");
}

export const priorityInput = z.object({
  taskId: z.preprocess(blank, z.string().uuid().optional()),
  title: z.preprocess(blank, z.string().trim().min(2, "Escribí la prioridad.").max(200).optional()),
  /** Motivos de la sugerencia aceptada (para aprender). */
  reasons: z.preprocess((v) => (typeof v === "string" ? (v ? v.split(",") : []) : (v ?? [])), z.array(z.string()).max(10)).optional(),
});

export async function addPriority(ctx: Ctx, day: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  zDate.parse(day);
  const v = priorityInput.parse(raw);
  if (!v.taskId && !v.title) throw validation("Elegí una tarea o escribí la prioridad.", { title: "Escribí la prioridad." });
  const prefs = await getLifePrefs(ctx);
  const plan = await ensurePlan(ctx, day);
  if (plan.priorities.length >= prefs.maxPriorities)
    throw validation(`Ya tenés ${prefs.maxPriorities} prioridades: es mejor pocas y hechas. Sacá una o cambiá el máximo en Ajustes.`);
  let p: DayPriority;
  if (v.taskId) {
    if (plan.priorities.some((x) => x.taskId === v.taskId)) throw validation("Esa tarea ya está entre tus prioridades.");
    const [task] = await getDb()
      .select({ id: schema.task.id, title: schema.task.title, status: schema.task.status })
      .from(schema.task)
      .where(and(eq(schema.task.id, v.taskId), scoped(schema.task, ctx)));
    if (!task) throw notFound("La tarea");
    p = { id: uid(), kind: "task", taskId: task.id, title: task.title, done: task.status === "done" };
    if (v.reasons?.length) await bumpFeedback(ctx, v.reasons, true);
  } else p = { id: uid(), kind: "free", title: v.title as string, done: false };
  return patchPlan(ctx, day, { priorities: [...plan.priorities, p] }, `Prioridad del día: «${p.title}»`);
}

export async function removePriority(ctx: Ctx, day: string, id: string) {
  assertCan(ctx, "update", "life");
  const plan = await planRow(ctx, day);
  if (!plan) throw notFound("El plan del día");
  const p = plan.priorities.find((x) => x.id === id);
  if (!p) throw notFound("La prioridad");
  return patchPlan(ctx, day, { priorities: plan.priorities.filter((x) => x.id !== id) }, `Sacó «${p.title}» de las prioridades`);
}

/** Marcar una prioridad: si es una tarea, la completa (o la reabre) en Tareas también. */
export async function togglePriority(ctx: Ctx, day: string, id: string) {
  assertCan(ctx, "update", "life");
  const plan = await planRow(ctx, day);
  if (!plan) throw notFound("El plan del día");
  const p = plan.priorities.find((x) => x.id === id);
  if (!p) throw notFound("La prioridad");
  let done = !p.done;
  if (p.taskId) {
    const [task] = await getDb()
      .select({ status: schema.task.status })
      .from(schema.task)
      .where(and(eq(schema.task.id, p.taskId), scoped(schema.task, ctx)));
    if (!task) throw notFound("La tarea");
    done = task.status !== "done";
    await setTaskStatus(ctx, p.taskId, done ? "done" : "todo");
  }
  return patchPlan(
    ctx,
    day,
    { priorities: plan.priorities.map((x) => (x.id === id ? { ...x, done } : x)) },
    done ? `Hizo «${p.title}»` : `Reabrió «${p.title}»`,
  );
}

export async function dismissSuggestion(ctx: Ctx, day: string, taskId: string, reasons: string[] = []) {
  assertCan(ctx, "update", "life");
  zDate.parse(day);
  z.string().uuid().parse(taskId);
  const plan = await ensurePlan(ctx, day);
  await bumpFeedback(ctx, reasons, false);
  return patchPlan(ctx, day, { dismissed: [...new Set([...plan.dismissed, taskId])] }, "Descartó una sugerencia");
}

export const BLOCK_KINDS = ["focus", "study", "errand", "rest", "free"] as const;
export const BLOCK_KIND_LABEL: Record<(typeof BLOCK_KINDS)[number], string> = {
  focus: "Foco",
  study: "Estudio",
  errand: "Trámites",
  rest: "Descanso",
  free: "Tiempo libre",
};

export const blockInput = z
  .object({
    title: zRequired(120, "Qué vas a hacer"),
    start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Usá el formato HH:MM."),
    end: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Usá el formato HH:MM."),
    kind: z.enum(BLOCK_KINDS).default("focus"),
    taskId: z.preprocess(blank, z.string().uuid().optional()),
  })
  .refine((b) => b.end > b.start, { path: ["end"], message: "Tiene que terminar después de empezar." });

export async function addBlock(ctx: Ctx, day: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  zDate.parse(day);
  const v = blockInput.parse(raw);
  const plan = await ensurePlan(ctx, day);
  if (plan.blocks.length >= 20) throw validation("Ya tenés 20 bloques en el día.");
  const clash = plan.blocks.find((b) => v.start < b.end && b.start < v.end);
  if (clash) throw validation(`Se pisa con «${clash.title}» (${clash.start}–${clash.end}).`, { start: "Se pisa con otro bloque." });
  const block: DayBlock = { id: uid(), start: v.start, end: v.end, title: v.title, kind: v.kind, ...(v.taskId ? { taskId: v.taskId } : {}) };
  const blocks = [...plan.blocks, block].sort((a, b) => (a.start < b.start ? -1 : 1));
  return patchPlan(ctx, day, { blocks }, `Reservó ${v.start}–${v.end} para «${v.title}»`);
}

export async function removeBlock(ctx: Ctx, day: string, id: string) {
  assertCan(ctx, "update", "life");
  const plan = await planRow(ctx, day);
  if (!plan) throw notFound("El plan del día");
  const b = plan.blocks.find((x) => x.id === id);
  if (!b) throw notFound("El bloque");
  return patchPlan(ctx, day, { blocks: plan.blocks.filter((x) => x.id !== id) }, `Quitó el bloque «${b.title}»`);
}

export const closeDayInput = z.object({
  rating: z.coerce.number().int().min(1, "Elegí cómo fue el día.").max(5),
  closingNote: zOptText(1000),
  /** Pasar a mañana las tareas prioritarias que no se hicieron (cuenta como posponer). */
  carry: z.preprocess((v) => v === true || v === "on" || v === "true", z.boolean()).default(false),
});

/** Cerrar el día: cómo fue, una línea y, si querés, pasar a mañana lo que quedó. */
export async function closeDay(ctx: Ctx, day: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  zDate.parse(day);
  const v = closeDayInput.parse(raw);
  const plan = await ensurePlan(ctx, day);
  let carried = 0;
  if (v.carry) {
    const pending = plan.priorities.filter((p) => p.taskId && !p.done).map((p) => p.taskId as string);
    if (pending.length) {
      const st = await getDb()
        .select({ id: schema.task.id })
        .from(schema.task)
        .where(and(scoped(schema.task, ctx), inArray(schema.task.id, pending), inArray(schema.task.status, [...OPEN])));
      for (const s of st) {
        await snoozeTask(ctx, s.id, 1);
        carried++;
      }
    }
  }
  const row = await patchPlan(ctx, day, { rating: v.rating, closingNote: v.closingNote ?? null, closedAt: new Date() }, `Cerró el día (${v.rating}/5)`);
  return { ...row, carried };
}

export async function reopenDay(ctx: Ctx, day: string) {
  assertCan(ctx, "update", "life");
  return patchPlan(ctx, day, { closedAt: null }, "Reabrió el día");
}

/** Días cerrados recientes (para patrones y para el equilibrio). */
export async function recentDays(ctx: Ctx, days = 28, today = todayAR()) {
  assertCan(ctx, "read", "life");
  return getDb()
    .select()
    .from(schema.dayPlan)
    .where(and(scoped(schema.dayPlan, ctx), gte(schema.dayPlan.day, addDays(today, -days + 1)), lte(schema.dayPlan.day, today)))
    .orderBy(asc(schema.dayPlan.day));
}

// ---------------------------------------------------------------- semana

type WeekPlanRow = typeof schema.weekPlan.$inferSelect;

/** «2026-W50» → lunes de esa semana. */
export function mondayOfWeekKey(week: string): string | null {
  const m = /^(\d{4})-W(\d{2})$/.exec(week);
  if (!m) return null;
  const jan4 = `${m[1]}-01-04`;
  return addDays(mondayOf(jan4), (Number(m[2]) - 1) * 7);
}

async function weekRow(ctx: Ctx, week: string): Promise<WeekPlanRow | null> {
  const [row] = await getDb()
    .select()
    .from(schema.weekPlan)
    .where(and(scoped(schema.weekPlan, ctx), eq(schema.weekPlan.week, week)));
  return row ?? null;
}
async function ensureWeek(ctx: Ctx, week: string): Promise<WeekPlanRow> {
  const existing = await weekRow(ctx, week);
  if (existing) return existing;
  await getDb().insert(schema.weekPlan).values({ workspaceId: ctx.workspaceId, createdBy: ctx.userId, week }).onConflictDoNothing();
  const row = await weekRow(ctx, week);
  if (!row) throw validation("No se pudo crear el plan de la semana.");
  return row;
}
async function patchWeek(ctx: Ctx, week: string, set: Partial<WeekPlanRow>, summary: string) {
  return getDb().transaction(async (t) => {
    const [row] = await t
      .update(schema.weekPlan)
      .set(set)
      .where(and(scoped(schema.weekPlan, ctx), eq(schema.weekPlan.week, week)))
      .returning();
    if (!row) throw notFound("El plan de la semana");
    await recordEvent(t, ctx, { type: "vida.semana", entityType: "week_plan", entityId: row.id, summary });
    return row;
  });
}

const zWeek = z.string().regex(/^\d{4}-W\d{2}$/, "Semana inválida.");

/** Semana: carga por día, choques, descanso, tareas para mover, las 3 grandes y el foco. */
export async function weekView(ctx: Ctx, week = weekKey(todayAR()), today = todayAR()) {
  assertCan(ctx, "read", "life");
  zWeek.parse(week);
  const monday = mondayOfWeekKey(week) as string;
  const sunday = addDays(monday, 6);
  const [prefs, row, items, tasks] = await Promise.all([getLifePrefs(ctx), weekRow(ctx, week), agenda(ctx, monday, sunday), openTasks(ctx, sunday)]);
  const effective: LifePrefs = { ...prefs, restDays: row?.restDays.length ? row.restDays : prefs.restDays };
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = addDays(monday, i);
    return {
      day,
      items: items.filter((x) => x.day === day && x.source !== "task"),
      tasks: tasks.filter((t) => t.dueDate === day || (day === today && t.dueDate !== null && t.dueDate < today)),
    };
  });
  const plan = planWeek(days, effective, today);
  return {
    week,
    monday,
    sunday,
    prev: weekKey(addDays(monday, -7)),
    next: weekKey(addDays(monday, 7)),
    isCurrent: today >= monday && today <= sunday,
    prefs: effective,
    plan: row,
    ...plan,
    dayTasks: Object.fromEntries(days.map((d) => [d.day, d.tasks.map((t) => ({ id: t.id, title: t.title, priority: t.priority, spaceName: t.spaceName }))])),
    dayItems: Object.fromEntries(days.map((d) => [d.day, d.items])),
  };
}

export const weekInput = z.object({ focus: zOptText(300), restDays: zRestDays });

export async function saveWeek(ctx: Ctx, week: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  zWeek.parse(week);
  const v = weekInput.parse(raw);
  await ensureWeek(ctx, week);
  return patchWeek(ctx, week, { focus: v.focus ?? null, restDays: v.restDays }, "Planificó la semana");
}

export async function addBig(ctx: Ctx, week: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  zWeek.parse(week);
  const v = z.object({ title: zRequired(200, "Qué querés lograr") }).parse(raw);
  const row = await ensureWeek(ctx, week);
  if (row.bigThree.length >= 3) throw validation("Ya tenés 3 grandes: es el límite a propósito.");
  const big: WeekBig = { id: uid(), title: v.title, done: false };
  return patchWeek(ctx, week, { bigThree: [...row.bigThree, big] }, `Grande de la semana: «${v.title}»`);
}

export async function toggleBig(ctx: Ctx, week: string, id: string) {
  assertCan(ctx, "update", "life");
  const row = await weekRow(ctx, week);
  const b = row?.bigThree.find((x) => x.id === id);
  if (!row || !b) throw notFound("Ese objetivo de la semana");
  return patchWeek(
    ctx,
    week,
    { bigThree: row.bigThree.map((x) => (x.id === id ? { ...x, done: !x.done } : x)) },
    `${b.done ? "Reabrió" : "Cumplió"} «${b.title}»`,
  );
}

export async function removeBig(ctx: Ctx, week: string, id: string) {
  assertCan(ctx, "update", "life");
  const row = await weekRow(ctx, week);
  const b = row?.bigThree.find((x) => x.id === id);
  if (!row || !b) throw notFound("Ese objetivo de la semana");
  return patchWeek(ctx, week, { bigThree: row.bigThree.filter((x) => x.id !== id) }, `Quitó «${b.title}»`);
}

/** Aplicar un movimiento sugerido: cambia el vencimiento (no cuenta como posponer: lo decidiste al planificar). */
export async function moveTaskTo(ctx: Ctx, taskId: string, day: string) {
  assertCan(ctx, "update", "life");
  return setTaskDue(ctx, z.string().uuid().parse(taskId), zDate.parse(day));
}

export const WEEK_REVIEW_FIELDS = [
  { key: "wentWell", label: "¿Qué salió bien?" },
  { key: "toChange", label: "¿Qué cambiarías?" },
  { key: "learned", label: "¿Qué aprendiste?" },
  { key: "enjoyed", label: "¿Qué disfrutaste o agradecés?" },
  { key: "letGo", label: "¿Qué vas a soltar o dejar de hacer?" },
] as const;

export const weekReviewInput = z
  .object({
    wentWell: zOptText(2000),
    toChange: zOptText(2000),
    learned: zOptText(2000),
    enjoyed: zOptText(2000),
    letGo: zOptText(2000),
    energy: z.preprocess(blank, z.coerce.number().int().min(1).max(5).optional()),
    balance: z.preprocess(blank, z.coerce.number().int().min(1).max(5).optional()),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined && x !== ""), { message: "Respondé al menos una pregunta.", path: ["wentWell"] });

/** Revisión semanal de la vida: preguntas para mirar la semana con honestidad (no para felicitarte). */
export async function saveWeekReview(ctx: Ctx, week: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  zWeek.parse(week);
  const v = weekReviewInput.parse(raw);
  await ensureWeek(ctx, week);
  const review: Record<string, string | number> = {};
  for (const [k, x] of Object.entries(v)) if (x !== undefined && x !== "") review[k] = x as string | number;
  return patchWeek(ctx, week, { review, reviewedAt: new Date() }, "Hizo la revisión de la semana");
}

export async function recentWeeks(ctx: Ctx, n = 8) {
  assertCan(ctx, "read", "life");
  return getDb().select().from(schema.weekPlan).where(scoped(schema.weekPlan, ctx)).orderBy(sql`${schema.weekPlan.week} desc`).limit(n);
}

// ---------------------------------------------------------------- tiempo

/** «¿En qué se me va el tiempo?»: horas registradas de las últimas 8 semanas, por proyecto o espacio. */
export async function timeUsage(ctx: Ctx, today = todayAR()) {
  assertCan(ctx, "read", "life");
  const E = schema.timeEntry;
  const rows = await getDb()
    .select({
      date: E.date,
      minutes: E.minutes,
      project: schema.project.name,
      taskSpace: sql<string | null>`(select s.name from ${schema.space} s join ${schema.task} t on t.space_id = s.id where t.id = ${E.taskId})`,
      spaceKind: sql<
        string | null
      >`coalesce((select s.kind from ${schema.space} s where s.id = ${schema.project.spaceId}), (select s.kind from ${schema.space} s join ${schema.task} t on t.space_id = s.id where t.id = ${E.taskId}))`,
    })
    .from(E)
    .leftJoin(schema.project, eq(schema.project.id, E.projectId))
    .where(and(scoped(E, ctx), gte(E.date, addDays(today, -55)), lte(E.date, today)));
  return timeBreakdown(
    rows.map((r) => ({ date: String(r.date), minutes: r.minutes, spaceKind: r.spaceKind ?? "custom", label: r.project ?? r.taskSpace ?? "Sin proyecto" })),
    today,
  );
}

/** Compromisos guardados (sin expandir) que tienen alguna ocurrencia entre `from` y `to`. */
export async function listEventRows(ctx: Ctx, from: string, to: string) {
  assertCan(ctx, "read", "life");
  const E = schema.lifeEvent;
  return getDb()
    .select()
    .from(E)
    .where(and(scoped(E, ctx), lte(E.day, to), or(gte(E.day, from), and(sql`${E.repeat} <> 'none'`, or(isNull(E.repeatUntil), gte(E.repeatUntil, from))))))
    .orderBy(asc(E.day), asc(E.startTime));
}
