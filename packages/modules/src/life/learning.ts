import { assertCan, type Ctx, can, notFound, todayAR, validation, zDate, zOptDate, zOptText, zOptUuid, zRequired, zUrl } from "@agencyos/core";
import { recordEvent } from "@agencyos/core/events";
import {
  examScore,
  GRADES,
  type Grade,
  isWeak,
  MISTAKE_CAUSES,
  type MistakeCause,
  pickExam,
  RESOURCE_KINDS,
  repeatedMistakes,
  retention,
  scheduleCard,
  studyTips,
} from "@agencyos/core/learning";
import { schema, type Tx } from "@agencyos/db";
import type { SkillResource, SkillStep } from "@agencyos/db/schema";
import { and, asc, count, desc, eq, gte, inArray, isNull, lte, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { z } from "zod";
import { getDb, scoped } from "../shared/db";
import { createTask } from "../tasks/service";

/**
 * Aprender + Facultad (docs/22 · Fase 4). Una habilidad o una materia tienen unidades, tarjetas con repaso espaciado,
 * simulacros con tus propias preguntas y errores. Es personal (recurso `life`): un admin de la agencia no lo ve, aunque
 * sí vea la materia. Funciona sin IA y sin costo.
 */

const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const newId = () => crypto.randomUUID().slice(0, 8);
const lines = (s: string | undefined, max: number) =>
  (s ?? "")
    .split(/\r?\n/)
    .map((l) => l.replace(/^([-*+]|\d+[.)])\s+/, "").trim())
    .filter(Boolean)
    .slice(0, max);

export type Owner = { courseId: string | null; skillId: string | null };
export const ownerKey = (o: Owner) => (o.courseId ? `course:${o.courseId}` : `skill:${o.skillId}`);
export function parseOwnerKey(key: string | undefined | null): Owner | null {
  const m = /^(course|skill):([0-9a-f-]{36})$/.exec(key ?? "");
  if (!m) return null;
  return m[1] === "course" ? { courseId: m[2] as string, skillId: null } : { courseId: null, skillId: m[2] as string };
}
const ownerInput = z.object({ owner: z.string() }).transform((v, c) => {
  const o = parseOwnerKey(v.owner);
  if (!o) c.addIssue({ code: "custom", message: "Falta la materia o la habilidad", path: ["owner"] });
  return o as Owner;
});
const ownerWhere = (table: { courseId: PgColumn; skillId: PgColumn }, o: Owner): SQL =>
  o.courseId ? eq(table.courseId, o.courseId) : eq(table.skillId, o.skillId as string);

/** Verifica que la materia o habilidad exista y devuelve su nombre y, si es materia, la próxima evaluación. */
async function resolveOwner(t: Tx | ReturnType<typeof getDb>, ctx: Ctx, o: Owner) {
  if (o.courseId) {
    const [c] = await t
      .select({ id: schema.course.id, name: schema.course.name })
      .from(schema.course)
      .where(and(eq(schema.course.id, o.courseId), scoped(schema.course, ctx, { withArchived: true })));
    if (!c) throw notFound("La materia");
    const [next] = await t
      .select({ date: schema.assessment.date, title: schema.assessment.title, kind: schema.assessment.kind })
      .from(schema.assessment)
      .where(and(eq(schema.assessment.courseId, c.id), scoped(schema.assessment, ctx), gte(schema.assessment.date, todayAR()), isNull(schema.assessment.grade)))
      .orderBy(asc(schema.assessment.date))
      .limit(1);
    return {
      title: c.name,
      href: `/facultad/${c.id}`,
      nextExam: next ? { date: next.date, title: next.title?.trim() || (next.kind === "tp" ? "TP" : next.kind[0]?.toUpperCase() + next.kind.slice(1)) } : null,
    };
  }
  const [s] = await t
    .select({ id: schema.learnSkill.id, title: schema.learnSkill.title })
    .from(schema.learnSkill)
    .where(and(eq(schema.learnSkill.id, o.skillId as string), scoped(schema.learnSkill, ctx)));
  if (!s) throw notFound("La habilidad");
  return { title: s.title, href: `/vida/aprender/${s.id}`, nextExam: null };
}

async function touchSkill(t: Tx, ctx: Ctx, skillId: string | null) {
  if (!skillId) return;
  await t
    .update(schema.learnSkill)
    .set({ lastPracticedOn: todayAR(), updatedAt: new Date() })
    .where(and(eq(schema.learnSkill.id, skillId), scoped(schema.learnSkill, ctx)));
}

// ---------------------------------------------------------------- habilidades

export const skillInput = z.object({
  title: zRequired(160, "La habilidad"),
  why: zOptText(1000),
  level: z.preprocess(blank, z.coerce.number().int().min(0).max(5).default(0)),
  target: z.preprocess(blank, z.coerce.number().int().min(1, "El objetivo va de 1 a 5").max(5).default(3)),
  goalId: zOptUuid,
  steps: zOptText(5000),
});

async function assertGoal(t: Tx, ctx: Ctx, goalId: string | undefined) {
  if (!goalId) return null;
  const [g] = await t
    .select({ id: schema.lifeGoal.id })
    .from(schema.lifeGoal)
    .where(and(eq(schema.lifeGoal.id, goalId), scoped(schema.lifeGoal, ctx)));
  if (!g) throw validation("Esa meta no existe", { goalId: "Elegí otra meta" });
  return g.id;
}

export async function createSkill(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = skillInput.parse(raw);
  if (v.target < v.level) throw validation("El objetivo no puede ser menor que tu nivel", { target: "Elegí un nivel igual o mayor" });
  return getDb().transaction(async (t) => {
    const goalId = await assertGoal(t, ctx, v.goalId);
    const steps: SkillStep[] = lines(v.steps, 40).map((title) => ({ id: newId(), title: title.slice(0, 200), done: false }));
    const [row] = await t
      .insert(schema.learnSkill)
      .values({ workspaceId: ctx.workspaceId, createdBy: ctx.userId, title: v.title, why: v.why ?? null, level: v.level, target: v.target, goalId, steps })
      .returning();
    await recordEvent(t, ctx, { type: "vida.habilidad.creada", entityType: "learn_skill", entityId: row?.id ?? "", summary: `Empezó a aprender «${v.title}»` });
    return row;
  });
}

async function skillRow(t: Tx | ReturnType<typeof getDb>, ctx: Ctx, id: string) {
  const [r] = await t
    .select()
    .from(schema.learnSkill)
    .where(and(eq(schema.learnSkill.id, id), scoped(schema.learnSkill, ctx)));
  if (!r) throw notFound("La habilidad");
  return r;
}

async function patchSkill(ctx: Ctx, id: string, patch: Partial<typeof schema.learnSkill.$inferInsert>, summary: string | null) {
  return getDb().transaction(async (t) => {
    await skillRow(t, ctx, id);
    const [row] = await t
      .update(schema.learnSkill)
      .set({ ...patch, updatedAt: new Date() })
      .where(and(eq(schema.learnSkill.id, id), scoped(schema.learnSkill, ctx)))
      .returning();
    if (summary) await recordEvent(t, ctx, { type: "vida.habilidad.actualizada", entityType: "learn_skill", entityId: id, summary });
    return row;
  });
}

export async function updateSkill(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = skillInput.omit({ steps: true }).parse(raw);
  if (v.target < v.level) throw validation("El objetivo no puede ser menor que tu nivel", { target: "Elegí un nivel igual o mayor" });
  const goalId = await getDb().transaction((t) => assertGoal(t, ctx, v.goalId));
  const before = await skillRow(getDb(), ctx, id);
  const row = await patchSkill(ctx, id, { title: v.title, why: v.why ?? null, level: v.level, target: v.target, goalId }, null);
  await getDb().transaction((t) =>
    recordEvent(t, ctx, {
      type: "vida.habilidad.actualizada",
      entityType: "learn_skill",
      entityId: id,
      summary: before.level !== v.level ? `Subió «${v.title}» a nivel ${v.level}` : `Editó «${v.title}»`,
    }),
  );
  return row;
}

export async function setSkillStatus(ctx: Ctx, id: string, status: "active" | "paused" | "done") {
  assertCan(ctx, "update", "life");
  if (!["active", "paused", "done"].includes(status)) throw validation("Estado inválido");
  const s = await skillRow(getDb(), ctx, id);
  const verb = status === "done" ? "Logró" : status === "paused" ? "Pausó" : "Retomó";
  return patchSkill(ctx, id, { status, ...(status === "done" ? { level: Math.max(s.level, s.target) } : {}) }, `${verb} «${s.title}»`);
}

export async function logPractice(ctx: Ctx, id: string) {
  assertCan(ctx, "update", "life");
  const s = await skillRow(getDb(), ctx, id);
  return patchSkill(ctx, id, { lastPracticedOn: todayAR() }, `Practicó «${s.title}»`);
}

export const stepInput = z.object({ title: zRequired(200, "El paso") });
export async function addStep(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = stepInput.parse(raw);
  const s = await skillRow(getDb(), ctx, id);
  if (s.steps.length >= 40) throw validation("Máximo 40 pasos", { title: "Máximo 40 pasos" });
  return patchSkill(ctx, id, { steps: [...s.steps, { id: newId(), title: v.title, done: false }] }, null);
}
export async function toggleStep(ctx: Ctx, id: string, stepId: string) {
  assertCan(ctx, "update", "life");
  const s = await skillRow(getDb(), ctx, id);
  const step = s.steps.find((x) => x.id === stepId);
  if (!step) throw notFound("El paso");
  const today = todayAR();
  const steps = s.steps.map((x) => (x.id === stepId ? { ...x, done: !x.done, doneOn: !x.done ? today : undefined } : x));
  return patchSkill(ctx, id, { steps, ...(!step.done ? { lastPracticedOn: today } : {}) }, !step.done ? `Completó un paso de «${s.title}»` : null);
}
export async function removeStep(ctx: Ctx, id: string, stepId: string) {
  assertCan(ctx, "update", "life");
  const s = await skillRow(getDb(), ctx, id);
  return patchSkill(ctx, id, { steps: s.steps.filter((x) => x.id !== stepId) }, null);
}

export const resourceInput = z.object({
  title: zRequired(200, "El recurso"),
  url: zUrl,
  kind: z.enum(RESOURCE_KINDS).default("curso"),
});
export async function addResource(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = resourceInput.parse(raw);
  const s = await skillRow(getDb(), ctx, id);
  if (s.resources.length >= 30) throw validation("Máximo 30 recursos", { title: "Máximo 30 recursos" });
  const r: SkillResource = { id: newId(), title: v.title, kind: v.kind, done: false, ...(v.url ? { url: v.url } : {}) };
  return patchSkill(ctx, id, { resources: [...s.resources, r] }, null);
}
export async function toggleResource(ctx: Ctx, id: string, resourceId: string) {
  assertCan(ctx, "update", "life");
  const s = await skillRow(getDb(), ctx, id);
  if (!s.resources.some((x) => x.id === resourceId)) throw notFound("El recurso");
  return patchSkill(ctx, id, { resources: s.resources.map((x) => (x.id === resourceId ? { ...x, done: !x.done } : x)) }, null);
}
export async function removeResource(ctx: Ctx, id: string, resourceId: string) {
  assertCan(ctx, "update", "life");
  const s = await skillRow(getDb(), ctx, id);
  return patchSkill(ctx, id, { resources: s.resources.filter((x) => x.id !== resourceId) }, null);
}

export const practiceInput = z.object({ title: zRequired(200, "La práctica"), projectId: zOptUuid, dueDate: zOptDate });
/** Proyecto práctico: una tarea real (en un proyecto si elegís uno) vinculada con la habilidad. */
export async function createPracticeTask(ctx: Ctx, skillId: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  assertCan(ctx, "create", "task");
  const v = practiceInput.parse(raw);
  return getDb().transaction(async (t) => {
    const s = await skillRow(t, ctx, skillId);
    const task = await createTask(
      ctx,
      { title: v.title, projectId: v.projectId, dueDate: v.dueDate, descriptionMd: `Práctica para aprender **${s.title}**.` },
      t,
    );
    await t
      .insert(schema.link)
      .values({ workspaceId: ctx.workspaceId, createdBy: ctx.userId, fromType: "task", fromId: task.id, toType: "learn_skill", toId: s.id, kind: "practice" })
      .onConflictDoNothing();
    await recordEvent(t, ctx, { type: "vida.habilidad.practica", entityType: "learn_skill", entityId: s.id, summary: `Sumó una práctica a «${s.title}»` });
    return task;
  });
}

// ---------------------------------------------------------------- unidades

export const unitsInput = z.object({ titles: zRequired(5000, "La unidad") });
/** Una unidad por línea (se puede pegar el programa). */
export async function createUnits(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "life");
  const o = ownerInput.parse(raw);
  const v = unitsInput.parse(raw);
  const titles = lines(v.titles, 40).map((x) => x.slice(0, 200));
  if (!titles.length) throw validation("Escribí al menos una unidad", { titles: "Escribí al menos una unidad" });
  return getDb().transaction(async (t) => {
    const own = await resolveOwner(t, ctx, o);
    const [{ n } = { n: 0 }] = await t
      .select({ n: count() })
      .from(schema.studyUnit)
      .where(and(scoped(schema.studyUnit, ctx), ownerWhere(schema.studyUnit, o)));
    if (n + titles.length > 60) throw validation("Máximo 60 unidades", { titles: "Máximo 60 unidades" });
    const rows = await t
      .insert(schema.studyUnit)
      .values(titles.map((title, i) => ({ workspaceId: ctx.workspaceId, createdBy: ctx.userId, ...o, title, sort: n + i })))
      .returning();
    await recordEvent(t, ctx, {
      type: "vida.unidad.creada",
      entityType: o.courseId ? "course" : "learn_skill",
      entityId: (o.courseId ?? o.skillId) as string,
      summary: `Sumó ${rows.length} ${rows.length === 1 ? "unidad" : "unidades"} a «${own.title}»`,
    });
    return rows;
  });
}

export const unitInput = z.object({ title: zRequired(200, "La unidad"), status: z.enum(["pending", "studying", "done"]).default("pending") });
export async function updateUnit(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = unitInput.parse(raw);
  const [row] = await getDb()
    .update(schema.studyUnit)
    .set({ title: v.title, status: v.status, updatedAt: new Date() })
    .where(and(eq(schema.studyUnit.id, id), scoped(schema.studyUnit, ctx)))
    .returning();
  if (!row) throw notFound("La unidad");
  return row;
}

async function assertUnit(t: Tx, ctx: Ctx, unitId: string | undefined, o: Owner) {
  if (!unitId) return null;
  const [u] = await t
    .select({ id: schema.studyUnit.id })
    .from(schema.studyUnit)
    .where(and(eq(schema.studyUnit.id, unitId), scoped(schema.studyUnit, ctx), ownerWhere(schema.studyUnit, o)));
  if (!u) throw validation("Esa unidad no es de esta materia o habilidad", { unitId: "Elegí otra unidad" });
  return u.id;
}

// ---------------------------------------------------------------- tarjetas

export const cardInput = z.object({
  unitId: zOptUuid,
  kind: z.enum(["card", "exercise"]).default("card"),
  front: zRequired(4000, "La pregunta"),
  back: zRequired(8000, "La respuesta"),
});

export async function createCard(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "life");
  const o = ownerInput.parse(raw);
  const v = cardInput.parse(raw);
  return getDb().transaction(async (t) => {
    await resolveOwner(t, ctx, o);
    const unitId = await assertUnit(t, ctx, v.unitId, o);
    const [row] = await t
      .insert(schema.studyCard)
      .values({ workspaceId: ctx.workspaceId, createdBy: ctx.userId, ...o, unitId, kind: v.kind, front: v.front, back: v.back, dueOn: todayAR() })
      .returning();
    return row;
  });
}

async function cardRow(t: Tx | ReturnType<typeof getDb>, ctx: Ctx, id: string) {
  const [r] = await t
    .select()
    .from(schema.studyCard)
    .where(and(eq(schema.studyCard.id, id), scoped(schema.studyCard, ctx)));
  if (!r) throw notFound("La tarjeta");
  return r;
}

export async function updateCard(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = cardInput.parse(raw);
  return getDb().transaction(async (t) => {
    const c = await cardRow(t, ctx, id);
    const unitId = await assertUnit(t, ctx, v.unitId, { courseId: c.courseId, skillId: c.skillId });
    const [row] = await t
      .update(schema.studyCard)
      .set({ unitId, kind: v.kind, front: v.front, back: v.back, updatedAt: new Date() })
      .where(eq(schema.studyCard.id, id))
      .returning();
    return row;
  });
}

export async function setCardSuspended(ctx: Ctx, id: string, suspended: boolean) {
  assertCan(ctx, "update", "life");
  await cardRow(getDb(), ctx, id);
  const [row] = await getDb().update(schema.studyCard).set({ suspended, updatedAt: new Date() }).where(eq(schema.studyCard.id, id)).returning();
  return row;
}

const correctOf = (g: Grade) => g !== "again";

/** Respondés una tarjeta: se reprograma con SM-2 (antes del examen si hay uno cerca) y queda el registro para deshacer. */
export async function reviewCard(ctx: Ctx, id: string, rawGrade: unknown) {
  assertCan(ctx, "update", "life");
  const grade = z.enum(GRADES, { error: "Respuesta inválida" }).parse(rawGrade);
  return getDb().transaction(async (t) => {
    const c = await cardRow(t, ctx, id);
    const today = todayAR();
    const own = await resolveOwner(t, ctx, { courseId: c.courseId, skillId: c.skillId });
    const next = scheduleCard({ ease: Number(c.ease), intervalDays: c.intervalDays, reps: c.reps, lapses: c.lapses }, grade, today, own.nextExam?.date);
    const before = { ease: c.ease, intervalDays: c.intervalDays, reps: c.reps, lapses: c.lapses, dueOn: c.dueOn, lastReviewedOn: c.lastReviewedOn };
    const [card] = await t
      .update(schema.studyCard)
      .set({
        ease: next.ease.toFixed(2),
        intervalDays: next.intervalDays,
        reps: next.reps,
        lapses: next.lapses,
        dueOn: next.dueOn,
        lastReviewedOn: today,
        updatedAt: new Date(),
      })
      .where(eq(schema.studyCard.id, id))
      .returning();
    const [rev] = await t
      .insert(schema.studyReview)
      .values({ workspaceId: ctx.workspaceId, cardId: id, grade, correct: correctOf(grade), source: "review", day: today, before })
      .returning({ id: schema.studyReview.id });
    await touchSkill(t, ctx, c.skillId);
    return { card, reviewId: rev?.id ?? "", next };
  });
}

/** Deshacer la última respuesta: la tarjeta vuelve a como estaba y se borra el registro. */
export async function undoReview(ctx: Ctx, reviewId: string) {
  assertCan(ctx, "update", "life");
  return getDb().transaction(async (t) => {
    const [r] = await t
      .select()
      .from(schema.studyReview)
      .where(and(eq(schema.studyReview.id, reviewId), eq(schema.studyReview.workspaceId, ctx.workspaceId)));
    if (!r?.before) throw notFound("La respuesta");
    await cardRow(t, ctx, r.cardId);
    await t
      .update(schema.studyCard)
      .set({ ...r.before, updatedAt: new Date() })
      .where(eq(schema.studyCard.id, r.cardId));
    await t.delete(schema.studyReview).where(eq(schema.studyReview.id, reviewId));
    return { cardId: r.cardId };
  });
}

export type QueueCard = {
  id: string;
  kind: string;
  front: string;
  back: string;
  unitTitle: string | null;
  ownerTitle: string;
  ownerKey: string;
  reps: number;
  lapses: number;
  ease: number;
  intervalDays: number;
};
/** Nuevas por sesión: un tope para no llenarte el día siguiente de repasos. */
export const NEW_PER_SESSION = 20;

/** Tarjetas para hoy: primero los repasos vencidos (los más atrasados antes) y después hasta 20 nuevas. */
export async function dueQueue(ctx: Ctx, o: Owner | null, limit = 100): Promise<QueueCard[]> {
  assertCan(ctx, "read", "life");
  const db = getDb();
  const today = todayAR();
  const rows = await db
    .select({ c: schema.studyCard, unitTitle: schema.studyUnit.title, courseName: schema.course.name, skillTitle: schema.learnSkill.title })
    .from(schema.studyCard)
    .leftJoin(schema.studyUnit, eq(schema.studyUnit.id, schema.studyCard.unitId))
    .leftJoin(schema.course, and(eq(schema.course.id, schema.studyCard.courseId), isNull(schema.course.deletedAt)))
    .leftJoin(schema.learnSkill, and(eq(schema.learnSkill.id, schema.studyCard.skillId), isNull(schema.learnSkill.deletedAt)))
    .where(
      and(
        scoped(schema.studyCard, ctx),
        eq(schema.studyCard.suspended, false),
        lte(schema.studyCard.dueOn, today),
        o ? ownerWhere(schema.studyCard, o) : undefined,
        sql`(${schema.course.id} is not null or ${schema.learnSkill.id} is not null)`,
      ),
    )
    .orderBy(asc(schema.studyCard.dueOn), asc(schema.studyCard.createdAt))
    .limit(500);
  const fresh = rows.filter((r) => r.c.reps === 0 && r.c.lapses === 0).slice(0, NEW_PER_SESSION);
  const old = rows.filter((r) => !(r.c.reps === 0 && r.c.lapses === 0));
  return [...old, ...fresh].slice(0, limit).map((r) => ({
    id: r.c.id,
    kind: r.c.kind,
    front: r.c.front,
    back: r.c.back,
    unitTitle: r.unitTitle,
    ownerTitle: r.courseName ?? r.skillTitle ?? "",
    ownerKey: ownerKey(r.c),
    reps: r.c.reps,
    lapses: r.c.lapses,
    ease: Number(r.c.ease),
    intervalDays: r.c.intervalDays,
  }));
}

/** Cuántas tarjetas hay para hoy (para Mi día y el resumen), respetando el tope de nuevas. */
export async function dueCount(ctx: Ctx) {
  if (!can(ctx, "read", "life")) return 0;
  return (await dueQueue(ctx, null, 1000)).length;
}

// ---------------------------------------------------------------- simulacros

export const examInput = z.object({
  questions: z.preprocess(blank, z.coerce.number().int().min(3, "Mínimo 3 preguntas").max(50, "Máximo 50 preguntas").default(10)),
  unitId: zOptUuid,
  minutes: z.preprocess(blank, z.coerce.number().int().min(5, "Mínimo 5 minutos").max(240, "Máximo 4 horas").optional()),
});

/** Arma un simulacro con tus tarjetas: la mitad entre las que más te cuestan y el resto al azar. */
export async function createExam(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "life");
  const o = ownerInput.parse(raw);
  const v = examInput.parse(raw);
  return getDb().transaction(async (t) => {
    const own = await resolveOwner(t, ctx, o);
    const unitId = await assertUnit(t, ctx, v.unitId, o);
    const cards = await t
      .select({ id: schema.studyCard.id, lapses: schema.studyCard.lapses, ease: schema.studyCard.ease })
      .from(schema.studyCard)
      .where(
        and(
          scoped(schema.studyCard, ctx),
          ownerWhere(schema.studyCard, o),
          eq(schema.studyCard.suspended, false),
          unitId ? eq(schema.studyCard.unitId, unitId) : undefined,
        ),
      );
    if (cards.length < 3) throw validation("Hacen falta al menos 3 tarjetas para un simulacro", { questions: "Sumá más tarjetas primero" });
    const seed = crypto.randomUUID();
    const picked = pickExam(
      cards.map((c) => ({ ...c, ease: Number(c.ease) })),
      v.questions,
      seed,
    );
    const [row] = await t
      .insert(schema.mockExam)
      .values({
        workspaceId: ctx.workspaceId,
        createdBy: ctx.userId,
        ...o,
        title: `Simulacro · ${own.title}`,
        cardIds: picked.map((c) => c.id),
        minutes: v.minutes ?? null,
      })
      .returning();
    return row;
  });
}

async function examRow(t: Tx | ReturnType<typeof getDb>, ctx: Ctx, id: string) {
  const [r] = await t
    .select()
    .from(schema.mockExam)
    .where(and(eq(schema.mockExam.id, id), scoped(schema.mockExam, ctx)));
  if (!r) throw notFound("El simulacro");
  return r;
}

/**
 * Respuesta de un simulacro (vos decidís si la sabías). Si no la sabías, la tarjeta vuelve a repaso para mañana;
 * si la sabías, no se toca su calendario. Las dos quedan en el registro (cuentan para la retención).
 */
export async function answerExam(ctx: Ctx, id: string, cardId: string, correct: boolean) {
  assertCan(ctx, "update", "life");
  return getDb().transaction(async (t) => {
    const e = await examRow(t, ctx, id);
    if (e.status === "done") throw validation("Este simulacro ya terminó");
    if (!e.cardIds.includes(cardId)) throw notFound("La pregunta");
    if (e.answers.some((a) => a.cardId === cardId)) throw validation("Esa pregunta ya está respondida");
    const c = await cardRow(t, ctx, cardId);
    const today = todayAR();
    if (!correct) {
      const next = scheduleCard({ ease: Number(c.ease), intervalDays: c.intervalDays, reps: c.reps, lapses: c.lapses }, "again", today);
      await t
        .update(schema.studyCard)
        .set({
          ease: next.ease.toFixed(2),
          intervalDays: next.intervalDays,
          reps: next.reps,
          lapses: next.lapses,
          dueOn: next.dueOn,
          lastReviewedOn: today,
          updatedAt: new Date(),
        })
        .where(eq(schema.studyCard.id, cardId));
    }
    await t.insert(schema.studyReview).values({ workspaceId: ctx.workspaceId, cardId, grade: correct ? "good" : "again", correct, source: "exam", day: today });
    const answers = [...e.answers, { cardId, correct }];
    const [row] = await t.update(schema.mockExam).set({ answers, updatedAt: new Date() }).where(eq(schema.mockExam.id, id)).returning();
    await touchSkill(t, ctx, e.skillId);
    return row;
  });
}

export async function finishExam(ctx: Ctx, id: string) {
  assertCan(ctx, "update", "life");
  return getDb().transaction(async (t) => {
    const e = await examRow(t, ctx, id);
    if (e.status === "done") return e;
    if (!e.answers.length) throw validation("Respondé al menos una pregunta antes de terminar");
    const score = examScore(e.answers);
    const [row] = await t
      .update(schema.mockExam)
      .set({ status: "done", score, finishedAt: new Date(), updatedAt: new Date() })
      .where(eq(schema.mockExam.id, id))
      .returning();
    const own = await resolveOwner(t, ctx, { courseId: e.courseId, skillId: e.skillId });
    await recordEvent(t, ctx, {
      type: "vida.simulacro.terminado",
      entityType: "mock_exam",
      entityId: id,
      summary: `Hizo un simulacro de «${own.title}»: ${score} %`,
    });
    return row;
  });
}

export async function getExam(ctx: Ctx, id: string) {
  assertCan(ctx, "read", "life");
  const db = getDb();
  const e = await examRow(db, ctx, id);
  const own = await resolveOwner(db, ctx, { courseId: e.courseId, skillId: e.skillId });
  const cards = e.cardIds.length
    ? await db
        .select({ c: schema.studyCard, unitTitle: schema.studyUnit.title })
        .from(schema.studyCard)
        .leftJoin(schema.studyUnit, eq(schema.studyUnit.id, schema.studyCard.unitId))
        .where(and(inArray(schema.studyCard.id, e.cardIds), eq(schema.studyCard.workspaceId, ctx.workspaceId)))
    : [];
  const byId = new Map(cards.map((r) => [r.c.id, r]));
  const questions = e.cardIds
    .map((cid) => byId.get(cid))
    .filter((r): r is NonNullable<typeof r> => !!r)
    .map((r) => ({
      id: r.c.id,
      kind: r.c.kind,
      front: r.c.front,
      back: r.c.back,
      unitId: r.c.unitId,
      unitTitle: r.unitTitle,
      answer: e.answers.find((a) => a.cardId === r.c.id) ?? null,
    }));
  return { exam: e, owner: { ...own, key: ownerKey(e) }, questions };
}

// ---------------------------------------------------------------- errores

export const mistakeInput = z.object({
  unitId: zOptUuid,
  cardId: zOptUuid,
  what: zRequired(1000, "Qué te salió mal"),
  cause: z.enum(MISTAKE_CAUSES, { error: "Elegí una causa" }).default("concepto"),
  fix: zOptText(1000),
  occurredOn: z.preprocess(blank, zDate.optional()),
  source: z.enum(["manual", "exam", "review"]).default("manual"),
});

export async function createMistake(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "life");
  const o = ownerInput.parse(raw);
  const v = mistakeInput.parse(raw);
  const today = todayAR();
  if (v.occurredOn && v.occurredOn > today) throw validation("La fecha no puede ser futura", { occurredOn: "Elegí hoy o antes" });
  return getDb().transaction(async (t) => {
    const own = await resolveOwner(t, ctx, o);
    let unitId = await assertUnit(t, ctx, v.unitId, o);
    let cardId: string | null = null;
    if (v.cardId) {
      const c = await cardRow(t, ctx, v.cardId);
      if (ownerKey(c) !== ownerKey(o)) throw validation("Esa tarjeta es de otra materia o habilidad");
      cardId = c.id;
      unitId = unitId ?? c.unitId;
    }
    const [row] = await t
      .insert(schema.studyMistake)
      .values({
        workspaceId: ctx.workspaceId,
        createdBy: ctx.userId,
        ...o,
        unitId,
        cardId,
        what: v.what,
        cause: v.cause,
        fix: v.fix ?? null,
        source: v.source,
        occurredOn: v.occurredOn ?? today,
      })
      .returning();
    await recordEvent(t, ctx, {
      type: "vida.error.anotado",
      entityType: o.courseId ? "course" : "learn_skill",
      entityId: (o.courseId ?? o.skillId) as string,
      summary: `Anotó un error en «${own.title}»`,
    });
    return row;
  });
}

export async function setMistakeResolved(ctx: Ctx, id: string, resolved: boolean) {
  assertCan(ctx, "update", "life");
  const [row] = await getDb()
    .update(schema.studyMistake)
    .set({ resolvedAt: resolved ? new Date() : null, updatedAt: new Date() })
    .where(and(eq(schema.studyMistake.id, id), scoped(schema.studyMistake, ctx)))
    .returning();
  if (!row) throw notFound("El error");
  return row;
}

// ---------------------------------------------------------------- lecturas

/** Todo lo de estudio de una materia o habilidad: unidades, tarjetas, simulacros, errores y qué repasar. */
export async function ownerStudy(ctx: Ctx, o: Owner) {
  assertCan(ctx, "read", "life");
  const db = getDb();
  const own = await resolveOwner(db, ctx, o);
  const today = todayAR();
  const [units, cards, exams, mistakes] = await Promise.all([
    db
      .select()
      .from(schema.studyUnit)
      .where(and(scoped(schema.studyUnit, ctx), ownerWhere(schema.studyUnit, o)))
      .orderBy(asc(schema.studyUnit.sort), asc(schema.studyUnit.createdAt)),
    db
      .select()
      .from(schema.studyCard)
      .where(and(scoped(schema.studyCard, ctx), ownerWhere(schema.studyCard, o)))
      .orderBy(asc(schema.studyCard.createdAt))
      .limit(2000),
    db
      .select()
      .from(schema.mockExam)
      .where(and(scoped(schema.mockExam, ctx), ownerWhere(schema.mockExam, o)))
      .orderBy(desc(schema.mockExam.createdAt))
      .limit(10),
    db
      .select()
      .from(schema.studyMistake)
      .where(and(scoped(schema.studyMistake, ctx), ownerWhere(schema.studyMistake, o)))
      .orderBy(desc(schema.studyMistake.occurredOn), desc(schema.studyMistake.createdAt))
      .limit(200),
  ]);
  const cardIds = cards.map((c) => c.id);
  const reviews = cardIds.length
    ? await db
        .select({ cardId: schema.studyReview.cardId, correct: schema.studyReview.correct, day: schema.studyReview.day })
        .from(schema.studyReview)
        .where(
          and(
            eq(schema.studyReview.workspaceId, ctx.workspaceId),
            inArray(schema.studyReview.cardId, cardIds),
            gte(schema.studyReview.day, sql`(${today}::date - 60)`),
          ),
        )
    : [];
  const unitOf = new Map(cards.map((c) => [c.id, c.unitId]));
  const unitTitle = new Map(units.map((u) => [u.id, u.title]));
  const rv = reviews.map((r) => ({ unitId: unitOf.get(r.cardId) ?? null, correct: r.correct, day: r.day }));
  const repeated = repeatedMistakes(
    mistakes.map((m) => ({
      unitId: m.unitId,
      unitTitle: m.unitId ? (unitTitle.get(m.unitId) ?? null) : null,
      cause: m.cause as MistakeCause,
      occurredOn: m.occurredOn,
      resolved: !!m.resolvedAt,
    })),
  );
  const lite = cards.map((c) => ({ unitId: c.unitId, dueOn: c.dueOn, reps: c.reps, lapses: c.lapses, ease: Number(c.ease), suspended: c.suspended }));
  const tips = studyTips({
    today,
    units: units.map((u) => ({ id: u.id, title: u.title, status: u.status as "pending" | "studying" | "done" })),
    cards: lite,
    reviews: rv,
    repeated,
    nextExam: own.nextExam,
  });
  const due = (await dueQueue(ctx, o, 1000)).length;
  const perUnit = new Map<string, { cards: number; due: number }>();
  for (const c of cards) {
    if (!c.unitId) continue;
    const s = perUnit.get(c.unitId) ?? { cards: 0, due: 0 };
    s.cards += 1;
    if (!c.suspended && c.dueOn <= today) s.due += 1;
    perUnit.set(c.unitId, s);
  }
  return {
    owner: { ...own, key: ownerKey(o) },
    today,
    units: units.map((u) => ({ ...u, ...(perUnit.get(u.id) ?? { cards: 0, due: 0 }) })),
    cards: cards.map((c) => ({
      ...c,
      weak: isWeak({ lapses: c.lapses, ease: Number(c.ease) }),
      unitTitle: c.unitId ? (unitTitle.get(c.unitId) ?? null) : null,
    })),
    exams,
    mistakes: mistakes.map((m) => ({ ...m, unitTitle: m.unitId ? (unitTitle.get(m.unitId) ?? null) : null })),
    repeated,
    tips,
    due,
    retention: retention(rv, today),
  };
}
export type OwnerStudy = Awaited<ReturnType<typeof ownerStudy>>;

/** Resumen de Aprender: habilidades, materias con estudio, lo que hay para repasar y errores que se repiten. */
export async function learningOverview(ctx: Ctx) {
  assertCan(ctx, "read", "life");
  const db = getDb();
  const today = todayAR();
  const [skills, queue, courses, mistakes, units] = await Promise.all([
    db
      .select({ s: schema.learnSkill, goalTitle: schema.lifeGoal.title })
      .from(schema.learnSkill)
      .leftJoin(schema.lifeGoal, and(eq(schema.lifeGoal.id, schema.learnSkill.goalId), isNull(schema.lifeGoal.deletedAt)))
      .where(scoped(schema.learnSkill, ctx))
      .orderBy(asc(schema.learnSkill.status), desc(schema.learnSkill.updatedAt)),
    dueQueue(ctx, null, 1000),
    can(ctx, "read", "study")
      ? db
          .select({ id: schema.course.id, name: schema.course.name, status: schema.course.status, color: schema.course.color })
          .from(schema.course)
          .where(scoped(schema.course, ctx))
          .orderBy(asc(schema.course.name))
      : Promise.resolve([]),
    db
      .select()
      .from(schema.studyMistake)
      .where(and(scoped(schema.studyMistake, ctx), isNull(schema.studyMistake.resolvedAt)))
      .limit(500),
    db.select({ id: schema.studyUnit.id, title: schema.studyUnit.title }).from(schema.studyUnit).where(scoped(schema.studyUnit, ctx)),
  ]);
  const cardCounts = await db
    .select({ courseId: schema.studyCard.courseId, skillId: schema.studyCard.skillId, n: count() })
    .from(schema.studyCard)
    .where(scoped(schema.studyCard, ctx))
    .groupBy(schema.studyCard.courseId, schema.studyCard.skillId);
  const cardsOf = (key: string) => cardCounts.find((c) => ownerKey(c) === key)?.n ?? 0;
  const dueOf = (key: string) => queue.filter((q) => q.ownerKey === key).length;
  const unitTitle = new Map(units.map((u) => [u.id, u.title]));
  const ownerOfMistake = new Map<string, string>();
  for (const m of mistakes) ownerOfMistake.set(m.id, ownerKey(m));
  const names = new Map<string, string>([
    ...skills.map((s) => [`skill:${s.s.id}`, s.s.title] as [string, string]),
    ...courses.map((c) => [`course:${c.id}`, c.name] as [string, string]),
  ]);
  const repeatedByOwner = [...new Set(mistakes.map((m) => ownerKey(m)))]
    .filter((k) => names.has(k))
    .flatMap((k) =>
      repeatedMistakes(
        mistakes
          .filter((m) => ownerKey(m) === k)
          .map((m) => ({
            unitId: m.unitId,
            unitTitle: m.unitId ? (unitTitle.get(m.unitId) ?? null) : null,
            cause: m.cause as MistakeCause,
            occurredOn: m.occurredOn,
            resolved: false,
          })),
      ).map((r) => ({ ...r, ownerKey: k, ownerTitle: names.get(k) ?? "" })),
    );
  return {
    today,
    due: queue.length,
    skills: skills.map(({ s, goalTitle }) => ({ ...s, goalTitle, cards: cardsOf(`skill:${s.id}`), due: dueOf(`skill:${s.id}`) })),
    courses: courses
      .map((c) => ({ ...c, cards: cardsOf(`course:${c.id}`), due: dueOf(`course:${c.id}`) }))
      .filter((c) => c.cards > 0 || ["cursando", "regular", "final_pendiente"].includes(c.status)),
    repeated: repeatedByOwner,
  };
}

export async function getSkill(ctx: Ctx, id: string) {
  assertCan(ctx, "read", "life");
  const db = getDb();
  const s = await skillRow(db, ctx, id);
  const [goal, practice, goals] = await Promise.all([
    s.goalId
      ? db
          .select({ id: schema.lifeGoal.id, title: schema.lifeGoal.title })
          .from(schema.lifeGoal)
          .where(and(eq(schema.lifeGoal.id, s.goalId), scoped(schema.lifeGoal, ctx)))
          .then((r) => r[0] ?? null)
      : Promise.resolve(null),
    db
      .select({ t: schema.task })
      .from(schema.link)
      .innerJoin(schema.task, eq(schema.task.id, schema.link.fromId))
      .where(
        and(
          eq(schema.link.workspaceId, ctx.workspaceId),
          eq(schema.link.kind, "practice"),
          eq(schema.link.toType, "learn_skill"),
          eq(schema.link.toId, id),
          scoped(schema.task, ctx),
        ),
      )
      .orderBy(asc(schema.task.status), asc(schema.task.dueDate)),
    db
      .select({ id: schema.lifeGoal.id, title: schema.lifeGoal.title })
      .from(schema.lifeGoal)
      .where(and(scoped(schema.lifeGoal, ctx), eq(schema.lifeGoal.status, "active")))
      .orderBy(asc(schema.lifeGoal.title)),
  ]);
  return { skill: s, goal, goals, practice: practice.map((p) => p.t) };
}
