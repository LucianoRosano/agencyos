import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, jsonb, numeric, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { baseColumns, pk, tz } from "./_common";

/**
 * Laboratorio de estrategias (Inversiones, solo el dueño): reglas de compra y venta sobre un activo del mercado,
 * con la foto de la última prueba y, si la seguís, la señal de cada día.
 * `rules` y `snapshot` tienen la forma de `@agencyos/core/strategy` (Rules) y de un resumen de la prueba.
 */
export const strategy = pgTable(
  "strategy",
  {
    ...baseColumns(),
    name: text("name").notNull(),
    /** Símbolo del mercado (`ar:GGAL`, `us:SPY`, `cg:BTC`). */
    symbol: text("symbol").notNull(),
    /** En qué moneda se mide (las argentinas, en dólares contado con liqui o en pesos). */
    unit: text("unit").notNull().default("USD"),
    /** Costo por operación en porcentaje (0,5 = 0,5 %). */
    costPct: numeric("cost_pct", { precision: 6, scale: 3 }).notNull().default("0.5"),
    rules: jsonb("rules").$type<Record<string, unknown>>().notNull(),
    /** De dónde salió: busqueda | plantilla | manual. */
    origin: text("origin").notNull().default("manual"),
    notesMd: text("notes_md"),
    /** Si la seguís, el worker mira cada día qué dice y te avisa cuando hay que comprar o vender. */
    following: boolean("following").notNull().default(false),
    /** Resumen de la última prueba (métricas, nota y veredicto). */
    snapshot: jsonb("snapshot").$type<Record<string, unknown>>(),
    testedAt: tz("tested_at"),
    /** Última señal calculada (qué dice hoy). */
    lastSignal: jsonb("last_signal").$type<Record<string, unknown>>(),
    lastSignalDay: date("last_signal_day", { mode: "string" }),
    /** Desde cuándo la seguís (para comparar lo real con lo simulado). */
    followSince: date("follow_since", { mode: "string" }),
  },
  (t) => [
    index("strategy_ws").on(t.workspaceId),
    check("strategy_unit", sql`${t.unit} in ('USD', 'ARS')`),
    check("strategy_origin", sql`${t.origin} in ('busqueda', 'plantilla', 'manual')`),
  ],
);

/** Una búsqueda automática con sus mejores resultados (se guardan las últimas). */
export const strategySearch = pgTable(
  "strategy_search",
  {
    ...baseColumns(),
    symbol: text("symbol").notNull(),
    unit: text("unit").notNull().default("USD"),
    /** Estilo, riesgo, condiciones, costo y semilla. */
    options: jsonb("options").$type<Record<string, unknown>>().notNull(),
    results: jsonb("results").$type<Record<string, unknown>[]>().notNull().default([]),
    evaluated: integer("evaluated").notNull().default(0),
    durationMs: integer("duration_ms").notNull().default(0),
    /** Desde y hasta qué día se usaron datos, y dónde se cortó la parte de búsqueda. */
    fromDay: date("from_day", { mode: "string" }),
    toDay: date("to_day", { mode: "string" }),
    splitDay: date("split_day", { mode: "string" }),
  },
  (t) => [index("strategy_search_ws").on(t.workspaceId, t.createdAt)],
);

/** Señales reales de una estrategia que seguís (una por día como máximo). */
export const strategySignal = pgTable(
  "strategy_signal",
  {
    id: pk(),
    workspaceId: uuid("workspace_id").notNull(),
    strategyId: uuid("strategy_id").notNull(),
    day: date("day", { mode: "string" }).notNull(),
    /** comprar | vender */
    action: text("action").notNull(),
    price: numeric("price", { precision: 20, scale: 6 }).notNull(),
    createdAt: tz("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("strategy_signal_day").on(t.strategyId, t.day),
    index("strategy_signal_ws").on(t.workspaceId),
    check("strategy_signal_action", sql`${t.action} in ('comprar', 'vender')`),
  ],
);
