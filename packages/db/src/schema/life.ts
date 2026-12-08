import { sql } from "drizzle-orm";
import { check, date, index, integer, jsonb, numeric, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { baseColumns, pk, tz } from "./_common";

// --- Vida (personal, solo el dueño): hábitos, metas, personas, rueda de la vida y presupuesto mensual ---

const num = (name: string) => numeric(name, { precision: 12, scale: 2 });
const AREAS = sql`('health','mind','money','work','relationships','learning','home','fun')`;

/**
 * Hábito o parte de una rutina (mañana, tarde, noche). De tilde («Meditar») o de cantidad con meta diaria
 * («Agua: 8 vasos», «Leer: 20 páginas»). Se repite todos los días, ciertos días de la semana o N veces por semana.
 */
export const habit = pgTable(
  "habit",
  {
    ...baseColumns(),
    name: text("name").notNull(),
    area: text("area").notNull().default("health"),
    /** check (tilde) | count (cantidad con meta). */
    kind: text("kind").notNull().default("check"),
    target: num("target"),
    unit: text("unit"),
    /** daily | days (días elegidos) | weekly (N veces por semana). */
    schedule: text("schedule").notNull().default("daily"),
    /** Días de la semana (0 = domingo … 6 = sábado) cuando `schedule` = days. */
    days: jsonb("days").$type<number[]>().notNull().default([]),
    timesPerWeek: integer("times_per_week"),
    /** Momento del día (arma las rutinas): morning | afternoon | evening | any. */
    moment: text("moment").notNull().default("any"),
    why: text("why"),
    goalId: uuid("goal_id"),
    startDate: date("start_date", { mode: "string" }).notNull(),
    pausedAt: tz("paused_at"),
    sort: integer("sort").notNull().default(0),
  },
  (t) => [
    index("habit_ws").on(t.workspaceId),
    check("habit_area", sql`${t.area} in ${AREAS}`),
    check("habit_kind", sql`${t.kind} in ('check','count')`),
    check("habit_schedule", sql`${t.schedule} in ('daily','days','weekly')`),
    check("habit_moment", sql`${t.moment} in ('morning','afternoon','evening','any')`),
  ],
);

/** Registro de un día: tilde (1) o cantidad. Destildar borra la fila. */
export const habitLog = pgTable(
  "habit_log",
  {
    id: pk(),
    workspaceId: uuid("workspace_id").notNull(),
    habitId: uuid("habit_id").notNull(),
    day: date("day", { mode: "string" }).notNull(),
    value: num("value").notNull().default("1"),
    note: text("note"),
    createdAt: tz("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("habit_log_day").on(t.habitId, t.day), index("habit_log_ws_day").on(t.workspaceId, t.day)],
);

/**
 * Meta personal por área de vida, con un número a alcanzar (ahorrar US$ 3.000, bajar 5 kg, leer 12 libros) y/o
 * pasos. Guarda la historia del avance y una fecha para revisarla.
 */
export const lifeGoal = pgTable(
  "life_goal",
  {
    ...baseColumns(),
    title: text("title").notNull(),
    area: text("area").notNull().default("health"),
    why: text("why"),
    /** quarter | year | long (más de un año). */
    horizon: text("horizon").notNull().default("year"),
    dueDate: date("due_date", { mode: "string" }),
    /** active | done | dropped. */
    status: text("status").notNull().default("active"),
    unit: text("unit"),
    startValue: num("start_value"),
    targetValue: num("target_value"),
    currentValue: num("current_value"),
    history: jsonb("history").$type<{ day: string; value: number }[]>().notNull().default([]),
    steps: jsonb("steps").$type<{ id: string; text: string; done: boolean }[]>().notNull().default([]),
    reviewOn: date("review_on", { mode: "string" }),
    doneAt: tz("done_at"),
    sort: integer("sort").notNull().default(0),
  },
  (t) => [
    index("life_goal_ws").on(t.workspaceId),
    check("life_goal_area", sql`${t.area} in ${AREAS}`),
    check("life_goal_horizon", sql`${t.horizon} in ('quarter','year','long')`),
    check("life_goal_status", sql`${t.status} in ('active','done','dropped')`),
  ],
);

/** Personas importantes (familia, amigos): cumpleaños, cada cuánto querés hablar, ideas de regalo. */
export const person = pgTable(
  "person",
  {
    ...baseColumns(),
    name: text("name").notNull(),
    /** family | partner | friend | work | other. */
    relation: text("relation").notNull().default("friend"),
    birthDay: integer("birth_day"),
    birthMonth: integer("birth_month"),
    birthYear: integer("birth_year"),
    contactEveryDays: integer("contact_every_days"),
    lastContactOn: date("last_contact_on", { mode: "string" }),
    phone: text("phone"),
    email: text("email"),
    giftIdeas: text("gift_ideas"),
    notesMd: text("notes_md"),
  },
  (t) => [
    index("person_ws").on(t.workspaceId),
    check("person_relation", sql`${t.relation} in ('family','partner','friend','work','other')`),
    check("person_birth", sql`(${t.birthDay} is null and ${t.birthMonth} is null) or (${t.birthDay} between 1 and 31 and ${t.birthMonth} between 1 and 12)`),
  ],
);

/** Rueda de la vida: cómo te sentís en cada área (1 a 10), una vez por mes. */
export const lifeCheck = pgTable(
  "life_check",
  {
    ...baseColumns(),
    /** Mes, «AAAA-MM». */
    month: text("month").notNull(),
    scores: jsonb("scores").$type<Record<string, number>>().notNull().default({}),
    note: text("note"),
  },
  (t) => [uniqueIndex("life_check_month").on(t.workspaceId, t.month).where(sql`${t.deletedAt} is null`)],
);

/** Presupuesto mensual por categoría de gasto (se repite todos los meses). */
export const budget = pgTable(
  "budget",
  {
    ...baseColumns(),
    ledgerId: uuid("ledger_id").notNull(),
    categoryId: uuid("category_id").notNull(),
    amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
    currency: text("currency").notNull().default("ARS"),
    /** Último aviso mandado («AAAA-MM:80» o «AAAA-MM:100») para no repetir. */
    alertedKey: text("alerted_key"),
  },
  (t) => [
    uniqueIndex("budget_category").on(t.workspaceId, t.categoryId, t.currency).where(sql`${t.deletedAt} is null`),
    check("budget_amount_pos", sql`${t.amount} > 0`),
    check("budget_currency", sql`${t.currency} in ('ARS','USD')`),
  ],
);

// --- Vida inteligente (docs/22): agenda, plan del día y de la semana ---

const EVENT_KINDS = sql`('personal','family','health','study','leisure','work','errand')`;

/**
 * Compromiso de agenda con día y (opcional) horario: turno médico, cena, clase particular, trámite. Es lo que permite
 * detectar choques y calcular el tiempo libre. Se repite cada semana, cada dos o cada mes hasta una fecha.
 */
export const lifeEvent = pgTable(
  "life_event",
  {
    ...baseColumns(),
    title: text("title").notNull(),
    day: date("day", { mode: "string" }).notNull(),
    /** «HH:MM»; sin hora = todo el día. */
    startTime: text("start_time"),
    endTime: text("end_time"),
    /** personal | family | health | study | leisure | work | errand. */
    kind: text("kind").notNull().default("personal"),
    location: text("location"),
    notes: text("notes"),
    /** none | weekly | biweekly | monthly. */
    repeat: text("repeat").notNull().default("none"),
    repeatUntil: date("repeat_until", { mode: "string" }),
  },
  (t) => [
    index("life_event_ws_day").on(t.workspaceId, t.day),
    check("life_event_kind", sql`${t.kind} in ${EVENT_KINDS}`),
    check("life_event_repeat", sql`${t.repeat} in ('none','weekly','biweekly','monthly')`),
    check(
      "life_event_time",
      sql`(${t.startTime} is null and ${t.endTime} is null) or (${t.startTime} ~ '^[0-2][0-9]:[0-5][0-9]$' and (${t.endTime} is null or (${t.endTime} ~ '^[0-2][0-9]:[0-5][0-9]$' and ${t.endTime} > ${t.startTime})))`,
    ),
  ],
);

export type DayPriority = { id: string; kind: "task" | "free"; taskId?: string; title: string; done: boolean };
export type DayBlock = { id: string; start: string; end: string; title: string; kind: "focus" | "rest" | "errand" | "study" | "free"; taskId?: string };

/** Plan de un día: intención, hasta N prioridades, bloques de tiempo y el cierre (cómo fue, qué pasa a mañana). */
export const dayPlan = pgTable(
  "day_plan",
  {
    ...baseColumns(),
    day: date("day", { mode: "string" }).notNull(),
    intention: text("intention"),
    priorities: jsonb("priorities").$type<DayPriority[]>().notNull().default([]),
    blocks: jsonb("blocks").$type<DayBlock[]>().notNull().default([]),
    /** Tareas sugeridas que descartaste ese día (no se vuelven a sugerir hasta mañana). */
    dismissed: jsonb("dismissed").$type<string[]>().notNull().default([]),
    /** Energía con la que arrancás (1–5), opcional. */
    energy: integer("energy"),
    /** Cómo fue el día (1–5) y una línea, al cerrar. */
    rating: integer("rating"),
    closingNote: text("closing_note"),
    closedAt: tz("closed_at"),
  },
  (t) => [
    uniqueIndex("day_plan_day").on(t.workspaceId, t.day).where(sql`${t.deletedAt} is null`),
    check("day_plan_energy", sql`${t.energy} is null or ${t.energy} between 1 and 5`),
    check("day_plan_rating", sql`${t.rating} is null or ${t.rating} between 1 and 5`),
  ],
);

export type WeekBig = { id: string; title: string; done: boolean; area?: string };

/** Plan de la semana («AAAA-Www»): foco, las 3 grandes, días de descanso y la revisión de la vida al cerrarla. */
export const weekPlan = pgTable(
  "week_plan",
  {
    ...baseColumns(),
    week: text("week").notNull(),
    focus: text("focus"),
    bigThree: jsonb("big_three").$type<WeekBig[]>().notNull().default([]),
    /** Días de la semana (0 = domingo) que querés cuidar como descanso. */
    restDays: jsonb("rest_days").$type<number[]>().notNull().default([]),
    /** Revisión: qué salió bien, qué cambiar, qué aprendiste, por qué estás agradecido, energía 1–5. */
    review: jsonb("review").$type<Record<string, string | number>>().notNull().default({}),
    reviewedAt: tz("reviewed_at"),
  },
  (t) => [uniqueIndex("week_plan_week").on(t.workspaceId, t.week).where(sql`${t.deletedAt} is null`)],
);
