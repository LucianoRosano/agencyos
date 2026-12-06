import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, jsonb, numeric, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { baseColumns, pk, tz } from "./_common";

// --- Inversiones (personales): activos, operaciones, precios y aportes periódicos ---

const qty = (name: string) => numeric(name, { precision: 28, scale: 10 });
const money = (name: string) => numeric(name, { precision: 18, scale: 2 });

/**
 * Activo que tenés o seguís: cripto, CEDEAR, acción, ETF, bono/ON, FCI, plazo fijo, dólares…
 * Guarda su plan (estrategia, tesis, precios objetivo y de revisión) y el último precio conocido.
 */
export const investAsset = pgTable(
  "invest_asset",
  {
    ...baseColumns(),
    kind: text("kind").notNull(),
    symbol: text("symbol").notNull(),
    name: text("name"),
    /** Moneda en la que cotiza (y en la que cargás las operaciones). */
    currency: text("currency").notNull(),
    /** Broker, exchange o billetera («IOL», «Binance», «Ledger»). */
    broker: text("broker"),
    /** De dónde sale el precio: manual | coingecko | byma | usa. */
    priceSource: text("price_source").notNull().default("manual"),
    /** Identificador en la fuente (id de CoinGecko o símbolo de mercado). */
    priceKey: text("price_key"),
    /** El precio se expresa cada N unidades (bonos y ONs: 100). */
    pricePer: integer("price_per").notNull().default(1),
    lastPrice: qty("last_price"),
    lastPriceAt: tz("last_price_at"),
    changePct: numeric("change_pct", { precision: 9, scale: 2 }),
    /** En seguimiento (lista de deseos): todavía no lo tenés. */
    watch: boolean("watch").notNull().default(false),
    strategy: text("strategy"),
    /** El plan: por qué lo tenés, qué tiene que pasar, cuándo salir. */
    thesisMd: text("thesis_md"),
    targetPrice: qty("target_price"),
    stopPrice: qty("stop_price"),
    /** Para la lista de seguimiento: avisame si baja a este precio. */
    buyBelow: qty("buy_below"),
    reviewDate: date("review_date", { mode: "string" }),
    /** Peso objetivo dentro de la cartera (%). */
    targetWeight: numeric("target_weight", { precision: 5, scale: 2 }),
    targetAlertAt: tz("target_alert_at"),
    stopAlertAt: tz("stop_alert_at"),
    buyAlertAt: tz("buy_alert_at"),
  },
  (t) => [
    index("invest_asset_ws").on(t.workspaceId),
    check("invest_asset_currency", sql`${t.currency} in ('ARS', 'USD')`),
    check("invest_asset_price_per", sql`${t.pricePer} in (1, 100)`),
    check("invest_asset_weight", sql`${t.targetWeight} is null or (${t.targetWeight} >= 0 and ${t.targetWeight} <= 100)`),
  ],
);

/** Operación: compra, venta, dividendo, renta/interés, comisión, recompensa o split. */
export const investTx = pgTable(
  "invest_tx",
  {
    ...baseColumns(),
    assetId: uuid("asset_id").notNull(),
    kind: text("kind").notNull(),
    date: date("date", { mode: "string" }).notNull(),
    quantity: qty("quantity"),
    price: qty("price"),
    fee: money("fee"),
    /** Monto (dividendos, rentas, intereses y comisiones sueltas). */
    amount: money("amount"),
    note: text("note"),
    // --- Diario (opcional): por qué y cómo se hizo la operación, para aprender de los resultados ---
    /** Estrategia o «jugada» (setup): «Ruptura», «Compra en baja», «Largo plazo», o el nombre de una estrategia del laboratorio. */
    setup: text("setup"),
    /** Stop planeado al entrar: dónde salís si sale mal (define el riesgo, 1 R). */
    plannedStop: qty("planned_stop"),
    /** Objetivo planeado al entrar. */
    plannedTarget: qty("planned_target"),
    /** Cómo te sentías: tranquilo | confiado | ansioso | miedo | euforia | apurado | revancha. */
    emotion: text("emotion"),
    /** Errores marcados (claves de `JOURNAL_MISTAKES`). */
    mistakes: text("mistakes").array().notNull().default(sql`'{}'::text[]`),
    /** Qué tan bien seguiste tu plan: 1 (nada) a 5 (al pie de la letra). */
    discipline: integer("discipline"),
    /** Qué aprendiste. */
    lesson: text("lesson"),
  },
  (t) => [
    index("invest_tx_asset").on(t.assetId, t.date),
    check("invest_tx_discipline", sql`${t.discipline} is null or (${t.discipline} between 1 and 5)`),
    check(
      "invest_tx_values",
      sql`coalesce(${t.quantity}, 0) >= 0 and coalesce(${t.price}, 0) >= 0 and coalesce(${t.fee}, 0) >= 0 and coalesce(${t.amount}, 0) >= 0`,
    ),
  ],
);

/** Precio de cierre por día (automático o cargado a mano): gráfico, valuación al 31/12 y alertas. */
export const investPrice = pgTable(
  "invest_price",
  {
    id: pk(),
    workspaceId: uuid("workspace_id").notNull(),
    assetId: uuid("asset_id").notNull(),
    day: date("day", { mode: "string" }).notNull(),
    price: qty("price").notNull(),
    source: text("source").notNull(),
    createdAt: tz("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("invest_price_asset_day").on(t.assetId, t.day)],
);

/** Aporte periódico (DCA): te recuerda comprar un monto fijo cada semana o cada mes. */
export const investPlan = pgTable(
  "invest_plan",
  {
    ...baseColumns(),
    assetId: uuid("asset_id").notNull(),
    amount: money("amount").notNull(),
    frequency: text("frequency").notNull(),
    nextDate: date("next_date", { mode: "string" }).notNull(),
    active: boolean("active").notNull().default(true),
    lastNotifiedOn: date("last_notified_on", { mode: "string" }),
  },
  (t) => [
    index("invest_plan_ws").on(t.workspaceId),
    check("invest_plan_amount", sql`${t.amount} > 0`),
    check("invest_plan_frequency", sql`${t.frequency} in ('weekly', 'biweekly', 'monthly')`),
  ],
);

/**
 * Foto diaria de la cartera (la toma el worker cada noche): cuánto valía todo y cada posición ese día.
 * Sirve de historial fiel (aunque después cambien precios u operaciones) y de copia de seguridad de lo invertido.
 */
export const investSnapshot = pgTable(
  "invest_snapshot",
  {
    id: pk(),
    workspaceId: uuid("workspace_id").notNull(),
    day: date("day", { mode: "string" }).notNull(),
    valueUsd: money("value_usd").notNull(),
    costUsd: money("cost_usd").notNull(),
    /** Dólar usado para pasar los pesos (MEP; si falta, blue u oficial). */
    fxRate: numeric("fx_rate", { precision: 14, scale: 4 }),
    positions: jsonb("positions")
      .$type<{ assetId: string; symbol: string; kind: string; currency: string; quantity: string; price: string | null; valueUsd: number | null }[]>()
      .notNull(),
    createdAt: tz("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("invest_snapshot_ws_day").on(t.workspaceId, t.day)],
);
