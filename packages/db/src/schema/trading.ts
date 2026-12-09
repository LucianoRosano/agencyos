import { sql } from "drizzle-orm";
import { boolean, check, date, doublePrecision, index, integer, jsonb, numeric, pgTable, primaryKey, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { baseColumns, pk, tz } from "./_common";

/**
 * Trading (solo el dueño, docs/23-trading.md). Velas en `double precision`: son precios de mercado para análisis y
 * simulación, no plata del negocio. Lo que es plata de una cuenta simulada (capital, resultado) va en `numeric`.
 */

/**
 * Una serie de velas de un proveedor. `workspace_id` nulo = datos públicos compartidos (Binance, BCE, FRED);
 * con workspace = importados por el dueño (CSV). `key` evita duplicados: `pub|binance|BTCUSDT|1m` o `<ws>|csv|ES|5m`.
 */
export const tradingSeries = pgTable(
  "trading_series",
  {
    id: pk(),
    workspaceId: uuid("workspace_id"),
    key: text("key").notNull(),
    /** binance | frankfurter | fred | csv */
    provider: text("provider").notNull(),
    symbol: text("symbol").notNull(),
    /** Resolución real de las velas guardadas (TfKey). */
    tf: text("tf").notNull(),
    /** crypto | forex | future | index | stock | rate | macro | other */
    kind: text("kind").notNull(),
    /** Qué precio es: last (último operado) | mid | reference (fijación oficial) | settlement | close */
    priceType: text("price_type").notNull(),
    label: text("label").notNull(),
    /** Contrato o método de serie continua cuando es un futuro (ej. ESZ6, continua sin ajuste). */
    contract: text("contract"),
    /** Demora conocida del proveedor (texto para mostrar: "tiempo real", "diaria, ~16:00 CET"). */
    delay: text("delay"),
    barCount: integer("bar_count").notNull().default(0),
    firstTs: tz("first_ts"),
    lastTs: tz("last_ts"),
    fetchedAt: tz("fetched_at"),
    lastError: text("last_error"),
    /** Resumen del último control de calidad (huecos, duplicados, atípicas). */
    quality: jsonb("quality").$type<Record<string, unknown>>(),
    createdAt: tz("created_at").notNull().defaultNow(),
    deletedAt: tz("deleted_at"),
  },
  (t) => [
    uniqueIndex("trading_series_key").on(t.key),
    index("trading_series_ws").on(t.workspaceId),
    check("trading_series_provider", sql`${t.provider} in ('binance','frankfurter','fred','csv')`),
    check("trading_series_price", sql`${t.priceType} in ('last','mid','reference','settlement','close')`),
  ],
);

/** Velas. `bv` = volumen comprador (taker buy) cuando el proveedor lo da; sin él no hay delta ni CVD. */
export const tradingBar = pgTable(
  "trading_bar",
  {
    seriesId: uuid("series_id").notNull(),
    ts: tz("ts").notNull(),
    o: doublePrecision("o").notNull(),
    h: doublePrecision("h").notNull(),
    l: doublePrecision("l").notNull(),
    c: doublePrecision("c").notNull(),
    v: doublePrecision("v"),
    bv: doublePrecision("bv"),
  },
  (t) => [primaryKey({ columns: [t.seriesId, t.ts] })],
);

/** Informe de compromisos de los operadores (CFTC, Legacy futuros). Dato oficial semanal, público. */
export const tradingCot = pgTable(
  "trading_cot",
  {
    code: text("code").notNull(),
    reportDate: date("report_date", { mode: "string" }).notNull(),
    market: text("market").notNull(),
    openInterest: doublePrecision("open_interest"),
    commLong: doublePrecision("comm_long"),
    commShort: doublePrecision("comm_short"),
    noncommLong: doublePrecision("noncomm_long"),
    noncommShort: doublePrecision("noncomm_short"),
    nonreptLong: doublePrecision("nonrept_long"),
    nonreptShort: doublePrecision("nonrept_short"),
    fetchedAt: tz("fetched_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.code, t.reportDate] })],
);

/** Datos macro (FRED): una fila por serie y fecha de observación. */
export const tradingMacro = pgTable(
  "trading_macro",
  {
    seriesCode: text("series_code").notNull(),
    day: date("day", { mode: "string" }).notNull(),
    value: doublePrecision("value").notNull(),
    fetchedAt: tz("fetched_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.seriesCode, t.day] })],
);

/** Comunicados oficiales (RSS de bancos centrales). Información no confiable: solo se muestra, nunca se ejecuta. */
export const tradingNews = pgTable(
  "trading_news",
  {
    id: pk(),
    source: text("source").notNull(),
    guid: text("guid").notNull(),
    title: text("title").notNull(),
    url: text("url"),
    publishedAt: tz("published_at"),
    /** monetaria | regulacion | macro | otros (clasificación por palabras, sin IA) */
    category: text("category").notNull().default("otros"),
    fetchedAt: tz("fetched_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("trading_news_guid").on(t.source, t.guid), index("trading_news_pub").on(t.publishedAt)],
);

export const tradingWatchlist = pgTable(
  "trading_watchlist",
  {
    ...baseColumns(),
    name: text("name").notNull(),
    position: integer("position").notNull().default(0),
  },
  (t) => [index("trading_watchlist_ws").on(t.workspaceId)],
);

/** Un activo en una lista. `instrument` = clave del activo (`binance:BTCUSDT`, `frankfurter:EURUSD`, `csv:<serieId>`). */
export const tradingWatchItem = pgTable(
  "trading_watch_item",
  {
    id: pk(),
    workspaceId: uuid("workspace_id").notNull(),
    watchlistId: uuid("watchlist_id").notNull(),
    instrument: text("instrument").notNull(),
    note: text("note"),
    position: integer("position").notNull().default(0),
    createdAt: tz("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("trading_watch_item_uq").on(t.watchlistId, t.instrument), index("trading_watch_item_ws").on(t.workspaceId)],
);

/** Espacios de trabajo del terminal (cantidad de gráficos, sincronización, indicadores por gráfico). */
export const tradingLayout = pgTable(
  "trading_layout",
  {
    ...baseColumns(),
    name: text("name").notNull(),
    config: jsonb("config").$type<Record<string, unknown>>().notNull(),
    isDefault: boolean("is_default").notNull().default(false),
  },
  (t) => [index("trading_layout_ws").on(t.workspaceId)],
);

/** Dibujos sobre el gráfico (por activo; `tf` nulo = visible en todas las temporalidades). */
export const tradingDrawing = pgTable(
  "trading_drawing",
  {
    ...baseColumns(),
    instrument: text("instrument").notNull(),
    tf: text("tf"),
    kind: text("kind").notNull(),
    /** Puntos (tiempo en ms y precio). */
    points: jsonb("points").$type<{ t: number; p: number }[]>().notNull(),
    style: jsonb("style").$type<Record<string, unknown>>().notNull().default({}),
    groupName: text("group_name").notNull().default("General"),
    label: text("label"),
    hidden: boolean("hidden").notNull().default(false),
  },
  (t) => [index("trading_drawing_inst").on(t.workspaceId, t.instrument)],
);

/** Plantillas de indicadores (combinaciones con parámetros, colores y grosores). */
export const tradingIndicatorTemplate = pgTable(
  "trading_indicator_template",
  {
    ...baseColumns(),
    name: text("name").notNull(),
    indicators: jsonb("indicators").$type<Record<string, unknown>[]>().notNull(),
  },
  (t) => [index("trading_ind_tpl_ws").on(t.workspaceId)],
);

/** Estrategia (la definición vive versionada en trading_strategy_version). */
export const tradingStrategy = pgTable(
  "trading_strategy",
  {
    ...baseColumns(),
    name: text("name").notNull(),
    description: text("description"),
    category: text("category").notNull().default("propia"),
    instrument: text("instrument").notNull(),
    tf: text("tf").notNull(),
    /** borrador | en_prueba | validada | descartada (lo decide el dueño, nunca el sistema) */
    status: text("status").notNull().default("borrador"),
    currentVersion: integer("current_version").notNull().default(1),
    templateKey: text("template_key"),
  },
  (t) => [
    index("trading_strategy_ws").on(t.workspaceId),
    check("trading_strategy_status", sql`${t.status} in ('borrador','en_prueba','validada','descartada')`),
  ],
);

export const tradingStrategyVersion = pgTable(
  "trading_strategy_version",
  {
    id: pk(),
    workspaceId: uuid("workspace_id").notNull(),
    strategyId: uuid("strategy_id").notNull(),
    version: integer("version").notNull(),
    spec: jsonb("spec").$type<Record<string, unknown>>().notNull(),
    note: text("note"),
    createdBy: text("created_by"),
    createdAt: tz("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("trading_strategy_version_uq").on(t.strategyId, t.version)],
);

/** Una prueba guardada (con la especificación y los supuestos exactos, para poder repetirla). */
export const tradingBacktest = pgTable(
  "trading_backtest",
  {
    ...baseColumns(),
    strategyId: uuid("strategy_id"),
    version: integer("version"),
    seriesId: uuid("series_id").notNull(),
    instrument: text("instrument").notNull(),
    tf: text("tf").notNull(),
    fromTs: tz("from_ts").notNull(),
    toTs: tz("to_ts").notNull(),
    spec: jsonb("spec").$type<Record<string, unknown>>().notNull(),
    exec: jsonb("exec").$type<Record<string, unknown>>().notNull(),
    metrics: jsonb("metrics").$type<Record<string, unknown>>().notNull(),
    /** Operaciones (hasta 2000) y curva resumida. */
    trades: jsonb("trades").$type<Record<string, unknown>[]>().notNull().default([]),
    equity: jsonb("equity").$type<[number, number][]>().notNull().default([]),
    /** Validación (fuera de muestra, walk-forward, Monte Carlo, sensibilidad, por régimen). */
    validation: jsonb("validation").$type<Record<string, unknown>>(),
    assumptions: text("assumptions").notNull(),
    barCount: integer("bar_count").notNull(),
    durationMs: integer("duration_ms").notNull().default(0),
  },
  (t) => [index("trading_backtest_ws").on(t.workspaceId, t.createdAt), index("trading_backtest_strategy").on(t.strategyId)],
);

/** Competencia de estrategias: mismos datos, período, costos y ejecución para todas. */
export const tradingCompetition = pgTable(
  "trading_competition",
  {
    ...baseColumns(),
    name: text("name").notNull(),
    seriesId: uuid("series_id").notNull(),
    instrument: text("instrument").notNull(),
    tf: text("tf").notNull(),
    fromTs: tz("from_ts").notNull(),
    toTs: tz("to_ts").notNull(),
    exec: jsonb("exec").$type<Record<string, unknown>>().notNull(),
    weights: jsonb("weights").$type<Record<string, number>>().notNull(),
    /** Participantes (estrategia, versión y especificación exacta). */
    entries: jsonb("entries").$type<Record<string, unknown>[]>().notNull(),
    results: jsonb("results").$type<Record<string, unknown>[]>().notNull(),
    durationMs: integer("duration_ms").notNull().default(0),
  },
  (t) => [index("trading_competition_ws").on(t.workspaceId, t.createdAt)],
);

/**
 * Cuenta simulada. `kind`: paper (con precios actuales) | replay (sobre el pasado). Nunca hay cuentas reales acá:
 * el modo en vivo no está construido (docs/23 §Brokers).
 */
export const tradingAccount = pgTable(
  "trading_account",
  {
    ...baseColumns(),
    name: text("name").notNull(),
    kind: text("kind").notNull().default("paper"),
    currency: text("currency").notNull().default("USD"),
    initialCapital: numeric("initial_capital", { precision: 14, scale: 2 }).notNull(),
    /** Costos simulados: comisión por unidad, comisión %, spread y deslizamiento en precio. */
    costs: jsonb("costs").$type<Record<string, number>>().notNull().default({}),
  },
  (t) => [index("trading_account_ws").on(t.workspaceId), check("trading_account_kind", sql`${t.kind} in ('paper','replay')`)],
);

/** Órdenes simuladas. `client_order_id` único: el mismo envío dos veces no crea dos órdenes. */
export const tradingOrder = pgTable(
  "trading_order",
  {
    id: pk(),
    workspaceId: uuid("workspace_id").notNull(),
    accountId: uuid("account_id").notNull(),
    clientOrderId: text("client_order_id").notNull(),
    instrument: text("instrument").notNull(),
    side: text("side").notNull(),
    type: text("type").notNull(),
    qty: doublePrecision("qty").notNull(),
    price: doublePrecision("price"),
    stop: doublePrecision("stop"),
    target: doublePrecision("target"),
    /** pendiente | ejecutada | cancelada | rechazada */
    status: text("status").notNull().default("pendiente"),
    rejectReason: text("reject_reason"),
    filledPrice: doublePrecision("filled_price"),
    filledAt: tz("filled_at"),
    tradeId: uuid("trade_id"),
    replayId: uuid("replay_id"),
    /** Diario de entrada (motivo, emoción, confianza) que pasa a la operación cuando se ejecuta. */
    journal: jsonb("journal").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: tz("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("trading_order_client").on(t.workspaceId, t.clientOrderId),
    index("trading_order_acc").on(t.accountId, t.status),
    check("trading_order_side", sql`${t.side} in ('long','short')`),
    check("trading_order_type", sql`${t.type} in ('market','limit','stop')`),
    check("trading_order_status", sql`${t.status} in ('pendiente','ejecutada','cancelada','rechazada')`),
  ],
);

/**
 * Operación del diario. `source`: paper | replay | manual (operación real cargada a mano por el dueño).
 * Las simuladas y las reales nunca se suman juntas.
 */
export const tradingTrade = pgTable(
  "trading_trade",
  {
    ...baseColumns(),
    accountId: uuid("account_id"),
    replayId: uuid("replay_id"),
    source: text("source").notNull(),
    instrument: text("instrument").notNull(),
    market: text("market").notNull(),
    side: text("side").notNull(),
    tf: text("tf"),
    strategyId: uuid("strategy_id"),
    openedAt: tz("opened_at").notNull(),
    closedAt: tz("closed_at"),
    entry: doublePrecision("entry").notNull(),
    exit: doublePrecision("exit"),
    stop: doublePrecision("stop"),
    target: doublePrecision("target"),
    qty: doublePrecision("qty").notNull(),
    pointValue: doublePrecision("point_value").notNull().default(1),
    riskAmount: numeric("risk_amount", { precision: 14, scale: 2 }),
    pnl: numeric("pnl", { precision: 14, scale: 2 }),
    fees: numeric("fees", { precision: 14, scale: 2 }).notNull().default("0"),
    r: doublePrecision("r"),
    mae: doublePrecision("mae"),
    mfe: doublePrecision("mfe"),
    /** abierta | cerrada */
    status: text("status").notNull().default("abierta"),
    exitKind: text("exit_kind"),
    entryReason: text("entry_reason"),
    exitReason: text("exit_reason"),
    emotion: text("emotion"),
    confidence: integer("confidence"),
    planFollowed: boolean("plan_followed"),
    mistakes: jsonb("mistakes").$type<string[]>().notNull().default([]),
    notes: text("notes"),
    /** Foto del gráfico al entrar (velas visibles e indicadores), para revisarla después sin datos futuros. */
    snapshot: jsonb("snapshot").$type<Record<string, unknown>>(),
  },
  (t) => [
    index("trading_trade_ws").on(t.workspaceId, t.openedAt),
    index("trading_trade_acc").on(t.accountId, t.status),
    check("trading_trade_source", sql`${t.source} in ('paper','replay','manual')`),
    check("trading_trade_side", sql`${t.side} in ('long','short')`),
    check("trading_trade_status", sql`${t.status} in ('abierta','cerrada')`),
    check("trading_trade_conf", sql`${t.confidence} is null or ${t.confidence} between 1 and 5`),
  ],
);

/** Reglas de riesgo (una fila por workspace). Solo las cambia el dueño a mano; cada cambio queda registrado. */
export const tradingRisk = pgTable("trading_risk", {
  workspaceId: uuid("workspace_id").primaryKey(),
  rules: jsonb("rules").$type<Record<string, unknown>>().notNull(),
  killSwitch: boolean("kill_switch").notNull().default(false),
  /** Modo: analysis | paper. El modo en vivo no existe en el sistema (no hay forma de activarlo). */
  mode: text("mode").notNull().default("paper"),
  updatedAt: tz("updated_at").notNull().defaultNow(),
  updatedBy: text("updated_by"),
});

/** Alertas configurables. Se evalúan con las velas guardadas; `cooldown_min` evita avisos repetidos. */
export const tradingAlert = pgTable(
  "trading_alert",
  {
    ...baseColumns(),
    instrument: text("instrument").notNull(),
    tf: text("tf").notNull().default("1h"),
    kind: text("kind").notNull(),
    params: jsonb("params").$type<Record<string, unknown>>().notNull().default({}),
    note: text("note"),
    active: boolean("active").notNull().default(true),
    cooldownMin: integer("cooldown_min").notNull().default(240),
    lastTriggeredAt: tz("last_triggered_at"),
    lastCheckedAt: tz("last_checked_at"),
    lastState: boolean("last_state"),
  },
  (t) => [index("trading_alert_ws").on(t.workspaceId, t.active)],
);

export const tradingAlertHit = pgTable(
  "trading_alert_hit",
  {
    id: pk(),
    workspaceId: uuid("workspace_id").notNull(),
    alertId: uuid("alert_id").notNull(),
    at: tz("at").notNull().defaultNow(),
    barTs: tz("bar_ts"),
    value: doublePrecision("value"),
    message: text("message").notNull(),
  },
  (t) => [index("trading_alert_hit_ws").on(t.workspaceId, t.at)],
);

/** Sesión de repaso del pasado: el servidor nunca entrega velas posteriores a `cursor_ts`. */
export const tradingReplay = pgTable(
  "trading_replay",
  {
    ...baseColumns(),
    seriesId: uuid("series_id").notNull(),
    instrument: text("instrument").notNull(),
    tf: text("tf").notNull(),
    startTs: tz("start_ts").notNull(),
    cursorTs: tz("cursor_ts").notNull(),
    endTs: tz("end_ts").notNull(),
    accountId: uuid("account_id").notNull(),
    /** Desafío elegido (clave del catálogo) y su resultado al terminar. */
    challenge: text("challenge"),
    /** en_curso | terminada */
    status: text("status").notNull().default("en_curso"),
    allowBack: boolean("allow_back").notNull().default(false),
    result: jsonb("result").$type<Record<string, unknown>>(),
  },
  (t) => [index("trading_replay_ws").on(t.workspaceId, t.createdAt)],
);

/** Análisis guardados (contexto de mercado, debate de agentes, informe diario). Con datos usados y fecha. */
export const tradingAnalysis = pgTable(
  "trading_analysis",
  {
    ...baseColumns(),
    kind: text("kind").notNull(),
    instrument: text("instrument"),
    tf: text("tf"),
    content: jsonb("content").$type<Record<string, unknown>>().notNull(),
    dataAsOf: tz("data_as_of"),
  },
  (t) => [index("trading_analysis_ws").on(t.workspaceId, t.kind, t.createdAt)],
);
