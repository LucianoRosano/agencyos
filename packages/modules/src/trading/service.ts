import { assertCan, type Ctx, forbidden, normalizeArNumber, notFound, validation } from "@agencyos/core";
import { recordEvent } from "@agencyos/core/events";
import { ALERT_KINDS, type AlertKind, evaluateAlert, shouldFire } from "@agencyos/core/trading/alerts";
import { isTf, type TfKey } from "@agencyos/core/trading/candles";
import { instrumentKeyRe } from "@agencyos/core/trading/catalog";
import { parseCandlesCsv } from "@agencyos/core/trading/csv";
import { DEFAULT_RULES, type RiskRules } from "@agencyos/core/trading/risk";
import { schema } from "@agencyos/db";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { notify, onlyOwnersOf } from "../notifications/notify";
import { assertOwned, getDb, scoped } from "../shared/db";
import { checkSeriesQuality, closedCandles, instrumentMeta, loadCandles, refreshSeriesStats, seriesKey, upsertBars } from "./data";

// --- Campos comunes ---

export const numField = (msg = "Poné un número") => z.preprocess(normalizeArNumber, z.coerce.number({ message: msg }).refine(Number.isFinite, msg));
export const optNum = z.preprocess((v) => (v === "" || v == null ? null : normalizeArNumber(v)), z.coerce.number().nullable());
export const instrumentField = z.string({ message: "Elegí un activo" }).trim().regex(instrumentKeyRe, "Ese activo no es válido");
export const tfField = z.string().refine(isTf, "Esa temporalidad no existe") as unknown as z.ZodType<TfKey>;
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Máximo ${max} caracteres`)
    .optional()
    .transform((v) => v || null);
const jsonField = <T>(schemaT: z.ZodType<T>) =>
  z.preprocess((v) => {
    if (typeof v !== "string") return v;
    try {
      return JSON.parse(v);
    } catch {
      return undefined;
    }
  }, schemaT);

/** Los límites de riesgo y el modo solo los cambia una persona desde la app: nunca un agente ni un proceso. */
function assertHuman(ctx: Ctx, what: string) {
  if (ctx.actor.type !== "user") throw forbidden(`${what} solo lo puede cambiar el dueño desde la app.`);
}

async function ensureInstrument(ctx: Ctx, key: string) {
  const m = await instrumentMeta(key, ctx.workspaceId);
  if (!m) throw validation("Ese activo no existe o no es tuyo.", { instrument: "Activo desconocido" });
  return m;
}

// --- Modo y reglas de riesgo ---

export type TradingSettings = { rules: RiskRules; killSwitch: boolean; mode: "analysis" | "paper"; updatedAt: Date | null; updatedBy: string | null };

export async function getSettings(ctx: Ctx): Promise<TradingSettings> {
  assertCan(ctx, "read", "trading");
  const [r] = await getDb().select().from(schema.tradingRisk).where(eq(schema.tradingRisk.workspaceId, ctx.workspaceId));
  if (!r) return { rules: DEFAULT_RULES, killSwitch: false, mode: "paper", updatedAt: null, updatedBy: null };
  return {
    rules: { ...DEFAULT_RULES, ...(r.rules as Partial<RiskRules>), killSwitch: r.killSwitch },
    killSwitch: r.killSwitch,
    mode: r.mode === "analysis" ? "analysis" : "paper",
    updatedAt: r.updatedAt,
    updatedBy: r.updatedBy,
  };
}

const hourWindow = z.object({ tz: z.string().min(1), from: z.string().regex(/^\d{2}:\d{2}$/), to: z.string().regex(/^\d{2}:\d{2}$/) });
const limitField = (max: number) => optNum.refine((v) => v === null || (v > 0 && v <= max), `Entre 0 y ${max}`);

export const rulesInput = z.object({
  maxRiskPerTradePct: limitField(100),
  maxDailyLoss: limitField(1e9),
  maxWeeklyLoss: limitField(1e9),
  maxDrawdownPct: limitField(100),
  maxTradesPerDay: limitField(1000),
  maxOpenPositions: limitField(1000),
  maxContracts: limitField(10_000),
  allowedHoursFrom: z.string().optional(),
  allowedHoursTo: z.string().optional(),
});

export async function updateRiskRules(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "trading");
  assertHuman(ctx, "Los límites de riesgo");
  const v = rulesInput.parse(raw);
  const allowedHours =
    v.allowedHoursFrom && v.allowedHoursTo ? [hourWindow.parse({ tz: "America/Argentina/Buenos_Aires", from: v.allowedHoursFrom, to: v.allowedHoursTo })] : [];
  const before = await getSettings(ctx);
  const rules: Omit<RiskRules, "killSwitch"> = {
    maxRiskPerTradePct: v.maxRiskPerTradePct,
    maxDailyLoss: v.maxDailyLoss,
    maxWeeklyLoss: v.maxWeeklyLoss,
    maxDrawdownPct: v.maxDrawdownPct,
    maxTradesPerDay: v.maxTradesPerDay,
    maxOpenPositions: v.maxOpenPositions,
    maxContracts: v.maxContracts,
    allowedHours,
  };
  return getDb().transaction(async (t) => {
    await t
      .insert(schema.tradingRisk)
      .values({ workspaceId: ctx.workspaceId, rules, updatedBy: ctx.userId })
      .onConflictDoUpdate({ target: schema.tradingRisk.workspaceId, set: { rules, updatedAt: new Date(), updatedBy: ctx.userId } });
    await recordEvent(t, ctx, {
      type: "trading.riesgo_cambiado",
      entityType: "trading_risk",
      entityId: null,
      summary: "Cambió los límites de riesgo de trading",
      payload: { antes: before.rules, despues: rules },
    });
    return rules;
  });
}

export async function setKillSwitch(ctx: Ctx, on: boolean) {
  assertCan(ctx, "update", "trading");
  // Activar el freno lo puede hacer cualquiera con permiso (es más seguro); desactivarlo, solo una persona.
  if (!on) assertHuman(ctx, "Desactivar el freno de emergencia");
  return getDb().transaction(async (t) => {
    await t
      .insert(schema.tradingRisk)
      .values({ workspaceId: ctx.workspaceId, rules: DEFAULT_RULES, killSwitch: on, updatedBy: ctx.userId })
      .onConflictDoUpdate({ target: schema.tradingRisk.workspaceId, set: { killSwitch: on, updatedAt: new Date(), updatedBy: ctx.userId } });
    if (on) {
      // Freno: se cancelan las órdenes pendientes simuladas.
      await t
        .update(schema.tradingOrder)
        .set({ status: "cancelada", rejectReason: "Freno de emergencia" })
        .where(and(eq(schema.tradingOrder.workspaceId, ctx.workspaceId), eq(schema.tradingOrder.status, "pendiente")));
    }
    await recordEvent(t, ctx, {
      type: on ? "trading.freno_activado" : "trading.freno_desactivado",
      entityType: "trading_risk",
      entityId: null,
      summary: on ? "Activó el freno de emergencia de trading" : "Desactivó el freno de emergencia de trading",
    });
    return { killSwitch: on };
  });
}

export async function setMode(ctx: Ctx, mode: string) {
  assertCan(ctx, "update", "trading");
  assertHuman(ctx, "El modo de trading");
  // El modo en vivo no existe: no hay ejecución real en el sistema (docs/23 §Brokers).
  if (mode !== "analysis" && mode !== "paper") throw validation("Ese modo no existe. El modo en vivo no está disponible.");
  return getDb().transaction(async (t) => {
    await t
      .insert(schema.tradingRisk)
      .values({ workspaceId: ctx.workspaceId, rules: DEFAULT_RULES, mode, updatedBy: ctx.userId })
      .onConflictDoUpdate({ target: schema.tradingRisk.workspaceId, set: { mode, updatedAt: new Date(), updatedBy: ctx.userId } });
    await recordEvent(t, ctx, {
      type: "trading.modo",
      entityType: "trading_risk",
      entityId: null,
      summary: mode === "analysis" ? "Pasó trading a modo análisis (sin operar)" : "Pasó trading a modo simulación",
    });
    return { mode };
  });
}

// --- Listas de seguimiento ---

export async function createWatchlist(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "create", "trading");
  const v = z.object({ name: z.string().trim().min(1, "Poné un nombre").max(60, "Máximo 60 caracteres") }).parse(raw);
  return getDb().transaction(async (t) => {
    const [{ n } = { n: 0 }] = await t.select({ n: sql<number>`count(*)::int` }).from(schema.tradingWatchlist).where(scoped(schema.tradingWatchlist, ctx));
    const [row] = await t
      .insert(schema.tradingWatchlist)
      .values({ workspaceId: ctx.workspaceId, createdBy: ctx.userId, name: v.name, position: n })
      .returning();
    if (!row) throw new Error("No se pudo crear la lista");
    await recordEvent(t, ctx, { type: "trading.lista_creada", entityType: "trading_watchlist", entityId: row.id, summary: `Creó la lista «${v.name}»` });
    return row;
  });
}

export async function renameWatchlist(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "trading");
  const v = z.object({ name: z.string().trim().min(1, "Poné un nombre").max(60) }).parse(raw);
  const [row] = await getDb()
    .update(schema.tradingWatchlist)
    .set({ name: v.name })
    .where(and(eq(schema.tradingWatchlist.id, id), scoped(schema.tradingWatchlist, ctx)))
    .returning();
  if (!row) throw notFound("La lista");
  return row;
}

export async function addToWatchlist(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "trading");
  const v = z.object({ watchlistId: z.string().uuid("Elegí una lista"), instrument: instrumentField, note: text(300) }).parse(raw);
  await assertOwned(getDb(), ctx, schema.tradingWatchlist, v.watchlistId, "La lista");
  const meta = await ensureInstrument(ctx, v.instrument);
  const [{ n } = { n: 0 }] = await getDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.tradingWatchItem)
    .where(eq(schema.tradingWatchItem.watchlistId, v.watchlistId));
  if (n >= 100) throw validation("Una lista puede tener hasta 100 activos.");
  const [row] = await getDb()
    .insert(schema.tradingWatchItem)
    .values({ workspaceId: ctx.workspaceId, watchlistId: v.watchlistId, instrument: v.instrument, note: v.note, position: n })
    .onConflictDoNothing()
    .returning();
  return { added: Boolean(row), label: meta.label, id: row?.id ?? null };
}

export async function removeFromWatchlist(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "trading");
  const v = z.object({ watchlistId: z.string().uuid(), instrument: instrumentField }).parse(raw);
  await getDb()
    .delete(schema.tradingWatchItem)
    .where(
      and(
        eq(schema.tradingWatchItem.workspaceId, ctx.workspaceId),
        eq(schema.tradingWatchItem.watchlistId, v.watchlistId),
        eq(schema.tradingWatchItem.instrument, v.instrument),
      ),
    );
  return { removed: true };
}

export async function setWatchNote(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "trading");
  const v = z.object({ watchlistId: z.string().uuid(), instrument: instrumentField, note: text(300) }).parse(raw);
  const [row] = await getDb()
    .update(schema.tradingWatchItem)
    .set({ note: v.note })
    .where(
      and(
        eq(schema.tradingWatchItem.watchlistId, v.watchlistId),
        eq(schema.tradingWatchItem.instrument, v.instrument),
        eq(schema.tradingWatchItem.workspaceId, ctx.workspaceId),
      ),
    )
    .returning();
  if (!row) throw notFound("El activo de la lista");
  return row;
}

/** Listas sugeridas con activos reales del catálogo (no son datos de ejemplo: son activos con fuente). */
export const SUGGESTED_WATCHLISTS: { name: string; items: string[] }[] = [
  { name: "Cripto principales", items: ["binance:BTCUSDT", "binance:ETHUSDT", "binance:SOLUSDT", "binance:BNBUSDT", "binance:XRPUSDT"] },
  {
    name: "Forex mayores",
    items: [
      "frankfurter:EURUSD",
      "frankfurter:GBPUSD",
      "frankfurter:USDJPY",
      "frankfurter:USDCHF",
      "frankfurter:AUDUSD",
      "frankfurter:USDCAD",
      "frankfurter:NZDUSD",
    ],
  },
  { name: "Macro y mercados", items: ["fred:SP500", "fred:NASDAQCOM", "fred:DJIA", "fred:VIXCLS", "fred:DTWEXBGS", "fred:DGS10", "fred:DCOILWTICO"] },
];

export async function createSuggestedWatchlists(ctx: Ctx) {
  assertCan(ctx, "create", "trading");
  const existing = await getDb().select({ name: schema.tradingWatchlist.name }).from(schema.tradingWatchlist).where(scoped(schema.tradingWatchlist, ctx));
  const names = new Set(existing.map((e) => e.name));
  let created = 0;
  for (const s of SUGGESTED_WATCHLISTS) {
    if (names.has(s.name)) continue;
    const wl = await createWatchlist(ctx, { name: s.name });
    for (const it of s.items) await addToWatchlist(ctx, { watchlistId: wl.id, instrument: it });
    created++;
  }
  return { created };
}

// --- Espacios de trabajo del terminal ---

const chartConfig = z.object({
  instrument: instrumentField,
  tf: tfField,
  style: z.enum(["velas", "heikin", "linea", "area", "barras", "huecas"]).default("velas"),
  log: z.boolean().default(false),
  compare: z.array(instrumentField).max(3).default([]),
  indicators: z
    .array(
      z.object({
        id: z.string().max(40),
        key: z.string().max(40),
        params: z.record(z.string(), z.number()).default({}),
        colors: z.record(z.string(), z.string().regex(/^#[0-9a-fA-F]{6}$/)).default({}),
        width: z.number().min(1).max(4).default(1.5),
        hidden: z.boolean().default(false),
      }),
    )
    .max(12)
    .default([]),
});

export const layoutConfig = z.object({
  grid: z.enum(["1", "2", "4"]).default("1"),
  sync: z.object({ symbol: z.boolean(), tf: z.boolean(), crosshair: z.boolean(), range: z.boolean(), drawings: z.boolean() }).default({
    symbol: false,
    tf: false,
    crosshair: true,
    range: false,
    drawings: true,
  }),
  charts: z.array(chartConfig).min(1).max(4),
  panels: z
    .array(z.enum(["lista", "info", "noticias", "ordenes", "indicadores"]))
    .max(5)
    .default(["lista", "info"]),
  watchlistId: z.string().uuid().nullable().default(null),
});
export type LayoutConfig = z.infer<typeof layoutConfig>;

export async function saveLayout(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "trading");
  const v = z
    .object({
      id: z
        .string()
        .uuid()
        .optional()
        .or(z.literal("").transform(() => undefined)),
      name: z.string().trim().min(1, "Poné un nombre").max(60),
      config: jsonField(layoutConfig),
    })
    .parse(raw);
  for (const c of v.config.charts) {
    await ensureInstrument(ctx, c.instrument);
    for (const x of c.compare) await ensureInstrument(ctx, x);
  }
  if (v.id) {
    const [row] = await getDb()
      .update(schema.tradingLayout)
      .set({ name: v.name, config: v.config })
      .where(and(eq(schema.tradingLayout.id, v.id), scoped(schema.tradingLayout, ctx)))
      .returning();
    if (!row) throw notFound("El espacio de trabajo");
    return row;
  }
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.tradingLayout)
      .values({ workspaceId: ctx.workspaceId, createdBy: ctx.userId, name: v.name, config: v.config })
      .returning();
    if (!row) throw new Error("No se pudo guardar");
    await recordEvent(t, ctx, { type: "trading.espacio_creado", entityType: "trading_layout", entityId: row.id, summary: `Guardó el espacio «${v.name}»` });
    return row;
  });
}

export async function setDefaultLayout(ctx: Ctx, id: string) {
  assertCan(ctx, "update", "trading");
  await assertOwned(getDb(), ctx, schema.tradingLayout, id, "El espacio de trabajo");
  await getDb().transaction(async (t) => {
    await t.update(schema.tradingLayout).set({ isDefault: false }).where(eq(schema.tradingLayout.workspaceId, ctx.workspaceId));
    await t.update(schema.tradingLayout).set({ isDefault: true }).where(eq(schema.tradingLayout.id, id));
  });
  return { id };
}

// --- Dibujos ---

export const DRAWING_KINDS = [
  "tendencia",
  "horizontal",
  "vertical",
  "rayo",
  "extendida",
  "canal",
  "rectangulo",
  "zona",
  "fibo_retroceso",
  "fibo_extension",
  "pitchfork",
  "flecha",
  "texto",
  "medida",
  "posicion_larga",
  "posicion_corta",
] as const;
export type DrawingKind = (typeof DRAWING_KINDS)[number];

const point = z.object({ t: z.number().int().positive(), p: z.number().finite() });
const drawingStyle = z
  .object({
    color: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .optional(),
    width: z.number().min(1).max(5).optional(),
    dash: z.boolean().optional(),
    fill: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .optional(),
    text: z.string().max(200).optional(),
  })
  .default({});

const POINTS_NEEDED: Record<DrawingKind, number> = {
  tendencia: 2,
  horizontal: 1,
  vertical: 1,
  rayo: 2,
  extendida: 2,
  canal: 3,
  rectangulo: 2,
  zona: 2,
  fibo_retroceso: 2,
  fibo_extension: 3,
  pitchfork: 3,
  flecha: 2,
  texto: 1,
  medida: 2,
  posicion_larga: 3,
  posicion_corta: 3,
};

export const drawingInput = z
  .object({
    instrument: instrumentField,
    tf: z.preprocess((v) => (v === "" || v == null ? null : v), tfField.nullable()),
    kind: z.enum(DRAWING_KINDS),
    points: jsonField(z.array(point).min(1).max(5)),
    style: jsonField(drawingStyle),
    groupName: z.string().trim().max(40).default("General"),
    label: text(120),
  })
  .refine((d) => d.points.length === POINTS_NEEDED[d.kind], { message: "Faltan puntos para ese dibujo", path: ["points"] });

export async function createDrawing(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "create", "trading");
  const v = drawingInput.parse(raw);
  await ensureInstrument(ctx, v.instrument);
  const [{ n } = { n: 0 }] = await getDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.tradingDrawing)
    .where(and(scoped(schema.tradingDrawing, ctx), eq(schema.tradingDrawing.instrument, v.instrument)));
  if (n >= 300) throw validation("Hay demasiados dibujos en este activo (máximo 300). Borrá o agrupá algunos.");
  const [row] = await getDb()
    .insert(schema.tradingDrawing)
    .values({ workspaceId: ctx.workspaceId, createdBy: ctx.userId, ...v, groupName: v.groupName || "General" })
    .returning();
  return row;
}

export async function updateDrawing(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "trading");
  const v = z
    .object({
      points: jsonField(z.array(point).min(1).max(5)).optional(),
      style: jsonField(drawingStyle).optional(),
      hidden: z.preprocess((x) => (x === "true" ? true : x === "false" ? false : x), z.boolean()).optional(),
      groupName: z.string().trim().min(1).max(40).optional(),
      label: text(120),
    })
    .parse(raw);
  const [cur] = await getDb()
    .select()
    .from(schema.tradingDrawing)
    .where(and(eq(schema.tradingDrawing.id, id), scoped(schema.tradingDrawing, ctx)));
  if (!cur) throw notFound("El dibujo");
  if (v.points && v.points.length !== POINTS_NEEDED[cur.kind as DrawingKind]) throw validation("Ese dibujo necesita otra cantidad de puntos.");
  const [row] = await getDb()
    .update(schema.tradingDrawing)
    .set({
      ...(v.points ? { points: v.points } : {}),
      ...(v.style ? { style: v.style } : {}),
      ...(v.hidden !== undefined ? { hidden: v.hidden } : {}),
      ...(v.groupName ? { groupName: v.groupName } : {}),
      ...(raw && typeof raw === "object" && "label" in raw ? { label: v.label } : {}),
    })
    .where(eq(schema.tradingDrawing.id, id))
    .returning();
  return row;
}

/** Ocultar o mostrar un grupo entero de dibujos. */
export async function setGroupHidden(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "trading");
  const v = z.object({ instrument: instrumentField, groupName: z.string().min(1).max(40), hidden: z.boolean() }).parse(raw);
  await getDb()
    .update(schema.tradingDrawing)
    .set({ hidden: v.hidden })
    .where(and(scoped(schema.tradingDrawing, ctx), eq(schema.tradingDrawing.instrument, v.instrument), eq(schema.tradingDrawing.groupName, v.groupName)));
  return v;
}

// --- Plantillas de indicadores ---

export async function saveIndicatorTemplate(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "create", "trading");
  const v = z.object({ name: z.string().trim().min(1, "Poné un nombre").max(60), indicators: jsonField(chartConfig.shape.indicators) }).parse(raw);
  if (!v.indicators.length) throw validation("La plantilla no tiene indicadores.");
  const [row] = await getDb()
    .insert(schema.tradingIndicatorTemplate)
    .values({ workspaceId: ctx.workspaceId, createdBy: ctx.userId, name: v.name, indicators: v.indicators })
    .returning();
  return row;
}

// --- Alertas ---

export const alertInput = z.object({
  instrument: instrumentField,
  tf: tfField,
  kind: z.enum(ALERT_KINDS as [AlertKind, ...AlertKind[]], { message: "Elegí qué vigilar" }),
  level: optNum,
  fast: optNum,
  slow: optNum,
  n: optNum,
  pct: optNum,
  mult: optNum,
  dir: z.enum(["arriba", "abajo"]).optional(),
  note: text(200),
  cooldownMin: z.coerce.number().int().min(5, "Mínimo 5 minutos").max(10_080).default(240),
});

export async function createAlert(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "create", "trading");
  const v = alertInput.parse(raw);
  const meta = await ensureInstrument(ctx, v.instrument);
  if (!meta.tfs.includes(v.tf)) throw validation(`${meta.label} no tiene datos de esa temporalidad.`, { tf: "Sin datos" });
  if ((v.kind === "precio_arriba" || v.kind === "precio_abajo") && !(v.level && v.level > 0))
    throw validation("Poné el nivel de precio.", { level: "Falta el nivel" });
  if (v.kind === "volumen_alto" && !meta.hasVolume) throw validation(`${meta.label} no trae volumen: esa alerta no se puede evaluar.`);
  const params = Object.fromEntries(
    Object.entries({ level: v.level, fast: v.fast, slow: v.slow, n: v.n, pct: v.pct, mult: v.mult, dir: v.dir }).filter(([, x]) => x != null),
  );
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.tradingAlert)
      .values({
        workspaceId: ctx.workspaceId,
        createdBy: ctx.userId,
        instrument: v.instrument,
        tf: v.tf,
        kind: v.kind,
        params,
        note: v.note,
        cooldownMin: v.cooldownMin,
      })
      .returning();
    if (!row) throw new Error("No se pudo crear la alerta");
    await recordEvent(t, ctx, { type: "trading.alerta_creada", entityType: "trading_alert", entityId: row.id, summary: `Creó una alerta en ${meta.label}` });
    return row;
  });
}

export async function toggleAlert(ctx: Ctx, id: string, active: boolean) {
  assertCan(ctx, "update", "trading");
  const [row] = await getDb()
    .update(schema.tradingAlert)
    .set({ active, lastState: null })
    .where(and(eq(schema.tradingAlert.id, id), scoped(schema.tradingAlert, ctx)))
    .returning();
  if (!row) throw notFound("La alerta");
  return row;
}

/** Evalúa las alertas activas de un workspace con velas cerradas. Avisa una vez por transición. */
export async function evaluateAlerts(workspaceId: string, opts: { fetchImpl?: typeof fetch; now?: number } = {}) {
  const now = opts.now ?? Date.now();
  const alerts = await getDb()
    .select()
    .from(schema.tradingAlert)
    .where(
      and(
        eq(schema.tradingAlert.workspaceId, workspaceId),
        eq(schema.tradingAlert.active, true),
        isNull(schema.tradingAlert.deletedAt),
        isNull(schema.tradingAlert.archivedAt),
      ),
    )
    .orderBy(asc(schema.tradingAlert.createdAt));
  let fired = 0;
  const cache = new Map<string, Awaited<ReturnType<typeof loadCandles>>>();
  for (const a of alerts) {
    const k = `${a.instrument}|${a.tf}`;
    let data = cache.get(k);
    try {
      if (!data) {
        data = await loadCandles(a.instrument, a.tf as TfKey, { workspaceId, limit: 400 }, opts.fetchImpl);
        cache.set(k, data);
      }
    } catch {
      continue;
    }
    const closed = closedCandles(data);
    const ev = evaluateAlert(a.kind as AlertKind, a.params as Record<string, never>, closed, (x) => x.toFixed(data?.meta.decimals ?? 4));
    const fire = shouldFire(a.lastState, ev, a.lastTriggeredAt?.getTime() ?? null, a.cooldownMin, now);
    await getDb()
      .update(schema.tradingAlert)
      .set({ lastState: ev.state, lastCheckedAt: new Date(now), ...(fire ? { lastTriggeredAt: new Date(now) } : {}) })
      .where(eq(schema.tradingAlert.id, a.id));
    if (!fire) continue;
    fired++;
    const msg = `${data.meta.label} (${a.tf}): ${ev.message}`;
    const lastBar = closed[closed.length - 1];
    await getDb()
      .insert(schema.tradingAlertHit)
      .values({ workspaceId, alertId: a.id, barTs: lastBar ? new Date(lastBar.t) : null, value: ev.value, message: msg });
    await notify({
      workspaceId,
      type: "trading.alerta",
      title: `Alerta de trading: ${data.meta.label}`,
      body: `${ev.message} Es un aviso, no una recomendación.`,
      url: "/trading/alertas",
      userIds: await onlyOwnersOf(workspaceId),
      dedupeKey: `trading-alert:${a.id}:${lastBar?.t ?? now}`,
    });
  }
  return { checked: alerts.length, fired };
}

// --- Importar velas (CSV) ---

export const csvInput = z.object({
  label: z.string().trim().min(1, "Poné un nombre").max(80),
  symbol: z
    .string()
    .trim()
    .min(1, "Poné el símbolo")
    .max(30)
    .regex(/^[A-Za-z0-9._-]+$/, "Solo letras, números, punto, guion y guion bajo")
    .transform((s) => s.toUpperCase()),
  kind: z.enum(["forex", "future", "crypto", "index", "stock", "commodity", "rate", "other"]),
  priceType: z.enum(["last", "mid", "settlement", "close"]).default("last"),
  tz: z.string().trim().max(60).default("UTC"),
  contract: text(30),
  text: z.string().min(10, "El archivo está vacío").max(40_000_000, "El archivo es demasiado grande (máx. 40 MB)"),
});

export async function importCsv(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "create", "trading");
  const v = csvInput.parse(raw);
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: v.tz });
  } catch {
    throw validation("Esa zona horaria no existe (por ejemplo: UTC, America/New_York, America/Argentina/Buenos_Aires).", { tz: "Zona inválida" });
  }
  const parsed = parseCandlesCsv(v.text, { tz: v.tz });
  if (!parsed.candles.length) throw validation(parsed.errors[0] ?? "No se pudo leer ninguna vela.");
  if (!parsed.tf) throw validation("No se pudo detectar la temporalidad (las velas no tienen un paso regular reconocible).");
  const tf = parsed.tf;
  const key = seriesKey(ctx.workspaceId, "csv", v.symbol, tf);
  const [existing] = await getDb().select().from(schema.tradingSeries).where(eq(schema.tradingSeries.key, key));
  let seriesId = existing?.id;
  if (existing?.deletedAt) await getDb().update(schema.tradingSeries).set({ deletedAt: null }).where(eq(schema.tradingSeries.id, existing.id));
  if (!seriesId) {
    const [row] = await getDb()
      .insert(schema.tradingSeries)
      .values({
        workspaceId: ctx.workspaceId,
        key,
        provider: "csv",
        symbol: v.symbol,
        tf,
        kind: v.kind,
        priceType: v.priceType,
        label: v.label,
        contract: v.contract,
        delay: "Importado",
      })
      .returning();
    seriesId = row?.id;
  } else {
    await getDb()
      .update(schema.tradingSeries)
      .set({ label: v.label, kind: v.kind, priceType: v.priceType, contract: v.contract })
      .where(eq(schema.tradingSeries.id, seriesId));
  }
  if (!seriesId) throw new Error("No se pudo crear la serie");
  await upsertBars(seriesId, parsed.candles);
  await refreshSeriesStats(seriesId, { fetchedAt: new Date(), lastError: null });
  const [s] = await getDb().select().from(schema.tradingSeries).where(eq(schema.tradingSeries.id, seriesId));
  const quality = s ? await checkSeriesQuality(s) : null;
  await getDb().transaction(async (t) => {
    await recordEvent(t, ctx, {
      type: "trading.velas_importadas",
      entityType: "trading_series",
      entityId: seriesId,
      summary: `Importó ${parsed.candles.length} velas de ${v.symbol} (${tf})`,
    });
  });
  return { seriesId, instrument: `csv:${seriesId}`, tf, bars: parsed.candles.length, skipped: parsed.skipped, errors: parsed.errors, quality };
}

export async function deleteImportedSeries(ctx: Ctx, id: string) {
  assertCan(ctx, "delete", "trading");
  const [row] = await getDb()
    .update(schema.tradingSeries)
    .set({ deletedAt: new Date() })
    .where(and(eq(schema.tradingSeries.id, id), eq(schema.tradingSeries.workspaceId, ctx.workspaceId), eq(schema.tradingSeries.provider, "csv")))
    .returning();
  if (!row) throw notFound("La serie");
  await getDb().transaction((t) =>
    recordEvent(t, ctx, { type: "trading.serie_ocultada", entityType: "trading_series", entityId: id, summary: `Ocultó la serie ${row.label}` }),
  );
  return row;
}

export async function restoreImportedSeries(ctx: Ctx, id: string) {
  assertCan(ctx, "update", "trading");
  const [row] = await getDb()
    .update(schema.tradingSeries)
    .set({ deletedAt: null })
    .where(and(eq(schema.tradingSeries.id, id), eq(schema.tradingSeries.workspaceId, ctx.workspaceId)))
    .returning();
  if (!row) throw notFound("La serie");
  return row;
}
