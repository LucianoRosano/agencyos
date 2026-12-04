import { sql } from "drizzle-orm";
import { check, date, index, numeric, pgTable, primaryKey, text } from "drizzle-orm/pg-core";
import { baseColumns, tz } from "./_common";

// --- Divisas: datos públicos (no por workspace) y alertas de cada persona ---

/**
 * Series económicas públicas para entender el dólar (una fila por serie y día):
 * - `inflacion`: inflación mensual en % (día = fin de mes, INDEC vía argentinadatos).
 * - `riesgo_pais`: riesgo país en puntos básicos.
 * - `plazo_fijo`: TNA promedio en % de los bancos grandes para clientes (foto del día).
 * - `usd:XXX`: unidades de la moneda XXX por 1 dólar estadounidense (Banco Central Europeo vía Frankfurter).
 */
export const econSeries = pgTable(
  "econ_series",
  {
    series: text("series").notNull(),
    day: date("day", { mode: "string" }).notNull(),
    value: numeric("value", { precision: 18, scale: 6 }).notNull(),
    fetchedAt: tz("fetched_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.series, t.day] })],
);

/**
 * Alerta de divisas de una persona: «avisame si el blue pasa $1.700», «si el MEP baja de $1.500»,
 * «si el oficial se mueve más de 3 % en un día» o «si la brecha con el oficial pasa 10 %».
 * Suena una vez por día como máximo.
 */
export const fxAlert = pgTable(
  "fx_alert",
  {
    ...baseColumns(),
    userId: text("user_id").notNull(),
    /** oficial | bolsa | blue | contadoconliqui | tarjeta | mayorista | cripto | eur | brl … */
    source: text("source").notNull(),
    /** above (pasa arriba de) | below (baja de) | move (se mueve más de N % en el día) | gap (brecha con el oficial pasa N %). */
    kind: text("kind").notNull(),
    threshold: numeric("threshold", { precision: 14, scale: 4 }).notNull(),
    note: text("note"),
    lastFiredDay: date("last_fired_day", { mode: "string" }),
    lastFiredAt: tz("last_fired_at"),
  },
  (t) => [
    index("fx_alert_ws").on(t.workspaceId),
    check("fx_alert_kind", sql`${t.kind} in ('above','below','move','gap')`),
    check("fx_alert_threshold_pos", sql`${t.threshold} > 0`),
  ],
);
