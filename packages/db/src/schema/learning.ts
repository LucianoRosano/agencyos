import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, jsonb, numeric, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { baseColumns, pk, tz } from "./_common";

/**
 * Aprender + Facultad (docs/22 fase 4). Una habilidad (personal, recurso `life`) o una materia (Facultad, recurso
 * `study`) tienen unidades, tarjetas con repaso espaciado, simulacros y errores. Cada fila pertenece a una de las dos.
 */

export type SkillStep = { id: string; title: string; done: boolean; doneOn?: string };
export type SkillResource = { id: string; title: string; url?: string; kind: string; done: boolean };

const ONE_OWNER = (t: { courseId: unknown; skillId: unknown }) => sql`(${t.courseId} is not null) <> (${t.skillId} is not null)`;

export const learnSkill = pgTable(
  "learn_skill",
  {
    ...baseColumns(),
    title: text("title").notNull(),
    why: text("why"),
    /** Nivel de 0 (sin empezar) a 5 (experto), según vos. */
    level: integer("level").notNull().default(0),
    target: integer("target").notNull().default(3),
    status: text("status").notNull().default("active"),
    goalId: uuid("goal_id"),
    steps: jsonb("steps").$type<SkillStep[]>().notNull().default([]),
    resources: jsonb("resources").$type<SkillResource[]>().notNull().default([]),
    lastPracticedOn: date("last_practiced_on", { mode: "string" }),
  },
  (t) => [
    index("learn_skill_ws").on(t.workspaceId),
    check("learn_skill_status", sql`${t.status} in ('active','paused','done')`),
    check("learn_skill_level", sql`${t.level} between 0 and 5 and ${t.target} between 1 and 5`),
  ],
);

export const studyUnit = pgTable(
  "study_unit",
  {
    ...baseColumns(),
    courseId: uuid("course_id"),
    skillId: uuid("skill_id"),
    title: text("title").notNull(),
    status: text("status").notNull().default("pending"),
    sort: integer("sort").notNull().default(0),
  },
  (t) => [
    index("study_unit_owner").on(t.workspaceId, t.courseId, t.skillId),
    check("study_unit_owner_one", ONE_OWNER(t)),
    check("study_unit_status", sql`${t.status} in ('pending','studying','done')`),
  ],
);

export const studyCard = pgTable(
  "study_card",
  {
    ...baseColumns(),
    courseId: uuid("course_id"),
    skillId: uuid("skill_id"),
    unitId: uuid("unit_id"),
    /** card (pregunta y respuesta) | exercise (ejercicio con su resolución). */
    kind: text("kind").notNull().default("card"),
    front: text("front").notNull(),
    back: text("back").notNull(),
    ease: numeric("ease", { precision: 4, scale: 2 }).notNull().default("2.50"),
    intervalDays: integer("interval_days").notNull().default(0),
    reps: integer("reps").notNull().default(0),
    lapses: integer("lapses").notNull().default(0),
    dueOn: date("due_on", { mode: "string" }).notNull(),
    lastReviewedOn: date("last_reviewed_on", { mode: "string" }),
    suspended: boolean("suspended").notNull().default(false),
  },
  (t) => [
    index("study_card_due").on(t.workspaceId, t.dueOn),
    index("study_card_owner").on(t.courseId, t.skillId),
    check("study_card_owner_one", ONE_OWNER(t)),
    check("study_card_kind", sql`${t.kind} in ('card','exercise')`),
  ],
);

/** Cada respuesta (repaso o simulacro): alimenta la retención, la unidad más floja y deshacer. */
export const studyReview = pgTable(
  "study_review",
  {
    id: pk(),
    workspaceId: uuid("workspace_id").notNull(),
    cardId: uuid("card_id").notNull(),
    grade: text("grade").notNull(),
    correct: boolean("correct").notNull(),
    source: text("source").notNull().default("review"),
    day: date("day", { mode: "string" }).notNull(),
    /** Estado de la tarjeta antes de responder (para deshacer). */
    before: jsonb("before").$type<{ ease: string; intervalDays: number; reps: number; lapses: number; dueOn: string; lastReviewedOn: string | null }>(),
    createdAt: tz("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("study_review_card").on(t.cardId, t.day),
    index("study_review_ws_day").on(t.workspaceId, t.day),
    check("study_review_grade", sql`${t.grade} in ('again','hard','good','easy')`),
    check("study_review_source", sql`${t.source} in ('review','exam')`),
  ],
);

export type ExamAnswer = { cardId: string; correct: boolean };

export const mockExam = pgTable(
  "mock_exam",
  {
    ...baseColumns(),
    courseId: uuid("course_id"),
    skillId: uuid("skill_id"),
    title: text("title").notNull(),
    cardIds: jsonb("card_ids").$type<string[]>().notNull(),
    answers: jsonb("answers").$type<ExamAnswer[]>().notNull().default([]),
    minutes: integer("minutes"),
    status: text("status").notNull().default("in_progress"),
    score: integer("score"),
    finishedAt: tz("finished_at"),
  },
  (t) => [
    index("mock_exam_owner").on(t.workspaceId, t.courseId, t.skillId),
    check("mock_exam_owner_one", ONE_OWNER(t)),
    check("mock_exam_status", sql`${t.status} in ('in_progress','done')`),
  ],
);

export const studyMistake = pgTable(
  "study_mistake",
  {
    ...baseColumns(),
    courseId: uuid("course_id"),
    skillId: uuid("skill_id"),
    unitId: uuid("unit_id"),
    cardId: uuid("card_id"),
    what: text("what").notNull(),
    cause: text("cause").notNull().default("concepto"),
    fix: text("fix"),
    source: text("source").notNull().default("manual"),
    occurredOn: date("occurred_on", { mode: "string" }).notNull(),
    resolvedAt: tz("resolved_at"),
  },
  (t) => [
    index("study_mistake_owner").on(t.workspaceId, t.courseId, t.skillId),
    check("study_mistake_owner_one", ONE_OWNER(t)),
    check("study_mistake_cause", sql`${t.cause} in ('concepto','memoria','calculo','consigna','distraccion','tiempo','otro')`),
    check("study_mistake_source", sql`${t.source} in ('manual','exam','review')`),
  ],
);
