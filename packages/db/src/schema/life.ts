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
