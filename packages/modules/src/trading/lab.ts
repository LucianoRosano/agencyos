import { assertCan, type Ctx, notFound, validation } from "@agencyos/core";
import { recordEvent } from "@agencyos/core/events";
import {
  assumptionsText,
  breakdowns,
  type ExecConfig,
  metricsOf,
  rHistogram,
  runBacktest,
  type StrategySpec,
  specProblem,
} from "@agencyos/core/trading/backtest";
import type { Candle, TfKey } from "@agencyos/core/trading/candles";
import { FUTURE_BY_ROOT, FX_BY_SYMBOL } from "@agencyos/core/trading/instruments";
import { regimeSeries } from "@agencyos/core/trading/regime";
import { TEMPLATE_BY_KEY } from "@agencyos/core/trading/templates";
import {
  byRegime,
  DEFAULT_WEIGHTS,
  inOutSample,
  leaderboard,
  monteCarlo,
  runArena,
  type ScoreWeights,
  sensitivity,
  tunableParams,
  walkForward,
} from "@agencyos/core/trading/validation";
import { schema } from "@agencyos/db";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { assertOwned, getDb, scoped } from "../shared/db";
import { closedCandles, type InstrumentMeta, loadCandles } from "./data";
import { instrumentField, tfField } from "./service";

/** Máximo de velas por prueba (para que el servidor responda en segundos). */
export const MAX_BACKTEST_BARS = 20_000;

// --- Costos y ejecución por defecto según el activo ---

/** Conversión de la moneda cotizada a USD con el último tipo de referencia del BCE (1 si ya es USD). */
export async function quoteToUsd(quote: string): Promise<number | null> {
  if (quote === "USD" || quote === "USDT") return 1;
  const pair = FX_BY_SYMBOL.get(`USD${quote}`) ? `USD${quote}` : FX_BY_SYMBOL.get(`${quote}USD`) ? `${quote}USD` : null;
  if (!pair) return null;
  const [row] = await getDb()
    .select({ c: schema.tradingBar.c })
    .from(schema.tradingBar)
    .innerJoin(schema.tradingSeries, eq(schema.tradingSeries.id, schema.tradingBar.seriesId))
    .where(eq(schema.tradingSeries.key, `pub|frankfurter|${pair}|1D`))
    .orderBy(desc(schema.tradingBar.ts))
    .limit(1);
  if (!row) return null;
  return pair.startsWith("USD") ? 1 / row.c : row.c;
}

export type ExecDefaults = ExecConfig & { notes: string[] };

/** Ejecución por defecto (editable). Los costos son estimaciones prudentes, no del broker del dueño. */
export async function defaultExec(meta: InstrumentMeta, price: number, contract: string | null = null): Promise<ExecDefaults> {
  const base = { capital: 10_000, qtyStep: 1, minQty: 1, commissionPerUnit: 0, commissionPct: 0, annualDays: 252 };
  if (meta.kind === "crypto") {
    return {
      ...base,
      pointValue: 1,
      qtyStep: 0.00001,
      minQty: 0.00001,
      commissionPct: 0.1,
      spread: price * 0.0002,
      slippage: price * 0.0001,
      annualDays: 365,
      notes: ["Comisión 0,1 % por lado (tarifa base de spot).", "Spread 0,02 % y deslizamiento 0,01 % del precio (estimados).", "1 USDT se toma como 1 USD."],
    };
  }
  if (meta.kind === "forex") {
    const fx = FX_BY_SYMBOL.get(meta.key.split(":")[1] ?? "");
    const pip = fx?.pip ?? 0.0001;
    const conv = (await quoteToUsd(fx?.quote ?? "USD")) ?? 1;
    return {
      ...base,
      pointValue: 100_000 * conv,
      qtyStep: 0.01,
      minQty: 0.01,
      commissionPerUnit: 3.5,
      spread: pip,
      slippage: pip * 0.5,
      notes: [
        "Cantidad en lotes de 100 000 unidades de la moneda base.",
        "Spread 1 pip, deslizamiento 0,5 pip y comisión 3,5 USD por lote y lado (estimados).",
        `Resultado pasado a USD con el último tipo del BCE (1 ${fx?.quote ?? "USD"} = ${conv.toPrecision(5)} USD).`,
        "Los precios son de referencia diaria del BCE: sin máximos ni mínimos reales, stops y objetivos se evalúan solo con el cierre.",
      ],
    };
  }
  const root = (contract ?? meta.label).toUpperCase().replace(/[FGHJKMNQUVXZ]\d{1,4}$/, "");
  const fut = FUTURE_BY_ROOT.get(root);
  if (fut) {
    return {
      ...base,
      pointValue: fut.pointValue,
      commissionPerUnit: 2.5,
      spread: fut.tick,
      slippage: fut.tick,
      notes: [
        `${fut.name}: valor del punto ${fut.pointValue} USD, tick ${fut.tick} = ${fut.tickValue} USD.`,
        "Spread 1 tick, deslizamiento 1 tick por lado y comisión 2,5 USD por contrato y lado (estimados).",
      ],
    };
  }
  return {
    ...base,
    pointValue: 1,
    qtyStep: 0.01,
    minQty: 0.01,
    spread: price * 0.0005,
    slippage: price * 0.0002,
    notes: [
      "Unidades de precio (valor del punto 1).",
      "Spread 0,05 % y deslizamiento 0,02 % del precio (estimados).",
      "Las series de FRED son cierres publicados: no se pueden operar tal cual.",
    ],
  };
}

export const execInput = z.object({
  capital: z.coerce.number().positive("El capital tiene que ser positivo").max(1e10),
  pointValue: z.coerce.number().positive().max(1e9),
  qtyStep: z.coerce.number().positive().max(1e6),
  minQty: z.coerce.number().positive().max(1e6),
  commissionPerUnit: z.coerce.number().min(0).max(1e6),
  commissionPct: z.coerce.number().min(0).max(10),
  spread: z.coerce.number().min(0).max(1e9),
  slippage: z.coerce.number().min(0).max(1e9),
  annualDays: z.coerce.number().int().min(200).max(366),
});

const specField = z.preprocess(
  (v) => {
    if (typeof v !== "string") return v;
    try {
      return JSON.parse(v);
    } catch {
      return null;
    }
  },
  z.custom<StrategySpec>((v) => v != null && typeof v === "object" && specProblem(v as StrategySpec) === null, { message: "La estrategia no es válida" }),
);

// --- Estrategias (versionadas) ---

export const strategyInput = z.object({
  name: z.string().trim().min(1, "Poné un nombre").max(80),
  description: z
    .string()
    .trim()
    .max(2000)
    .optional()
    .transform((v) => v || null),
  category: z.string().trim().max(30).default("propia"),
  instrument: instrumentField,
  tf: tfField,
  spec: specField,
  templateKey: z.string().max(40).optional(),
});

export async function createStrategy(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "create", "trading");
  const v = strategyInput.parse(raw);
  const problem = specProblem(v.spec);
  if (problem) throw validation(problem);
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.tradingStrategy)
      .values({
        workspaceId: ctx.workspaceId,
        createdBy: ctx.userId,
        name: v.name,
        description: v.description,
        category: v.category,
        instrument: v.instrument,
        tf: v.tf,
        templateKey: v.templateKey ?? null,
      })
      .returning();
    if (!row) throw new Error("No se pudo crear la estrategia");
    await t
      .insert(schema.tradingStrategyVersion)
      .values({ workspaceId: ctx.workspaceId, strategyId: row.id, version: 1, spec: v.spec, note: "Versión inicial", createdBy: ctx.userId });
    await recordEvent(t, ctx, {
      type: "trading.estrategia_creada",
      entityType: "trading_strategy",
      entityId: row.id,
      summary: `Creó la estrategia «${v.name}»`,
    });
    return row;
  });
}

export async function createFromTemplate(ctx: Ctx, raw: unknown) {
  const v = z.object({ templateKey: z.string().min(1, "Elegí una plantilla"), instrument: instrumentField, tf: tfField }).parse(raw);
  const tpl = TEMPLATE_BY_KEY.get(v.templateKey);
  if (!tpl) throw validation("Esa plantilla no existe.");
  return createStrategy(ctx, {
    name: tpl.name,
    description: tpl.description,
    category: tpl.category,
    instrument: v.instrument,
    tf: v.tf,
    spec: tpl.spec,
    templateKey: tpl.key,
  });
}

/** Nueva versión: la anterior queda intacta (para comparar y volver). */
export async function saveVersion(ctx: Ctx, strategyId: string, raw: unknown) {
  assertCan(ctx, "update", "trading");
  const v = z
    .object({
      spec: specField,
      note: z
        .string()
        .trim()
        .max(500)
        .optional()
        .transform((x) => x || null),
    })
    .parse(raw);
  return getDb().transaction(async (t) => {
    const [s] = await t
      .select()
      .from(schema.tradingStrategy)
      .where(and(eq(schema.tradingStrategy.id, strategyId), scoped(schema.tradingStrategy, ctx)))
      .for("update");
    if (!s) throw notFound("La estrategia");
    const [prev] = await t
      .select()
      .from(schema.tradingStrategyVersion)
      .where(and(eq(schema.tradingStrategyVersion.strategyId, strategyId), eq(schema.tradingStrategyVersion.version, s.currentVersion)));
    if (prev && JSON.stringify(prev.spec) === JSON.stringify(v.spec)) throw validation("No hay cambios respecto de la versión actual.");
    const version = s.currentVersion + 1;
    await t
      .insert(schema.tradingStrategyVersion)
      .values({ workspaceId: ctx.workspaceId, strategyId, version, spec: v.spec, note: v.note, createdBy: ctx.userId });
    // Una versión nueva vuelve a borrador: hay que probarla otra vez antes de considerarla validada.
    const [row] = await t
      .update(schema.tradingStrategy)
      .set({ currentVersion: version, status: "borrador" })
      .where(eq(schema.tradingStrategy.id, strategyId))
      .returning();
    await recordEvent(t, ctx, {
      type: "trading.estrategia_version",
      entityType: "trading_strategy",
      entityId: strategyId,
      summary: `Guardó la versión ${version} de «${s.name}»`,
    });
    return row;
  });
}

export async function updateStrategyInfo(ctx: Ctx, strategyId: string, raw: unknown) {
  assertCan(ctx, "update", "trading");
  const v = strategyInput.pick({ name: true, description: true, instrument: true, tf: true }).parse(raw);
  const [row] = await getDb()
    .update(schema.tradingStrategy)
    .set(v)
    .where(and(eq(schema.tradingStrategy.id, strategyId), scoped(schema.tradingStrategy, ctx)))
    .returning();
  if (!row) throw notFound("La estrategia");
  return row;
}

export const STRATEGY_STATUS = ["borrador", "en_prueba", "validada", "descartada"] as const;

export async function setStrategyStatus(ctx: Ctx, strategyId: string, status: string) {
  assertCan(ctx, "update", "trading");
  if (ctx.actor.type !== "user") throw validation("El estado de una estrategia lo decide el dueño.");
  const st = z.enum(STRATEGY_STATUS).parse(status);
  if (st === "validada") {
    // No se marca como validada sin una prueba con validación fuera de muestra de la versión actual.
    const [s] = await getDb()
      .select()
      .from(schema.tradingStrategy)
      .where(and(eq(schema.tradingStrategy.id, strategyId), scoped(schema.tradingStrategy, ctx)));
    if (!s) throw notFound("La estrategia");
    const [bt] = await getDb()
      .select({ id: schema.tradingBacktest.id, validation: schema.tradingBacktest.validation })
      .from(schema.tradingBacktest)
      .where(and(eq(schema.tradingBacktest.strategyId, strategyId), eq(schema.tradingBacktest.version, s.currentVersion), scoped(schema.tradingBacktest, ctx)))
      .orderBy(desc(schema.tradingBacktest.createdAt))
      .limit(1);
    if (!bt?.validation || !(bt.validation as { oos?: unknown }).oos)
      throw validation("Antes de marcarla como validada, probá la versión actual con la validación fuera de muestra.");
  }
  return getDb().transaction(async (t) => {
    const [row] = await t
      .update(schema.tradingStrategy)
      .set({ status: st })
      .where(and(eq(schema.tradingStrategy.id, strategyId), scoped(schema.tradingStrategy, ctx)))
      .returning();
    if (!row) throw notFound("La estrategia");
    await recordEvent(t, ctx, {
      type: "trading.estrategia_estado",
      entityType: "trading_strategy",
      entityId: strategyId,
      summary: `Marcó «${row.name}» como ${st.replace("_", " ")}`,
    });
    return row;
  });
}

export async function strategyVersion(ctx: Ctx, strategyId: string, version?: number) {
  assertCan(ctx, "read", "trading");
  const [s] = await getDb()
    .select()
    .from(schema.tradingStrategy)
    .where(and(eq(schema.tradingStrategy.id, strategyId), scoped(schema.tradingStrategy, ctx)));
  if (!s) throw notFound("La estrategia");
  const [ver] = await getDb()
    .select()
    .from(schema.tradingStrategyVersion)
    .where(and(eq(schema.tradingStrategyVersion.strategyId, strategyId), eq(schema.tradingStrategyVersion.version, version ?? s.currentVersion)));
  if (!ver) throw notFound("La versión");
  return { strategy: s, version: ver, spec: ver.spec as unknown as StrategySpec };
}

// --- Pruebas ---

export const backtestInput = z.object({
  strategyId: z
    .string()
    .uuid()
    .optional()
    .or(z.literal("").transform(() => undefined)),
  version: z.coerce.number().int().positive().optional(),
  spec: specField.optional(),
  instrument: instrumentField,
  tf: tfField,
  from: z.string().optional(),
  to: z.string().optional(),
  exec: z.preprocess((v) => (typeof v === "string" ? JSON.parse(v) : v), execInput).optional(),
  validate: z.preprocess((v) => v === true || v === "on" || v === "true", z.boolean()).default(true),
});

const toMs = (s: string | undefined, end = false) => {
  if (!s) return undefined;
  const t = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T${end ? "23:59:59" : "00:00:00"}Z` : s);
  return Number.isFinite(t) ? t : undefined;
};

/** Velas cerradas de un activo para probar (hasta MAX_BACKTEST_BARS). */
export async function loadForTest(ctx: Ctx, instrument: string, tf: TfKey, range: { from?: number; to?: number } = {}) {
  const data = await loadCandles(instrument, tf, { workspaceId: ctx.workspaceId, limit: MAX_BACKTEST_BARS });
  let c = closedCandles(data);
  if (range.from != null) c = c.filter((k) => k.t >= (range.from as number));
  if (range.to != null) c = c.filter((k) => k.t <= (range.to as number));
  return { data, candles: c };
}

const downsample = (eq: { t: number; v: number }[], max = 1500): [number, number][] => {
  if (eq.length <= max) return eq.map((p) => [p.t, Math.round(p.v * 100) / 100]);
  const step = eq.length / max;
  const out: [number, number][] = [];
  for (let i = 0; i < max; i++) {
    const p = eq[Math.floor(i * step)] as { t: number; v: number };
    out.push([p.t, Math.round(p.v * 100) / 100]);
  }
  const last = eq[eq.length - 1] as { t: number; v: number };
  out.push([last.t, Math.round(last.v * 100) / 100]);
  return out;
};

export function costWarnings(x: ExecConfig): string[] {
  const w: string[] = [];
  if (x.spread === 0 && x.slippage === 0 && x.commissionPerUnit === 0 && x.commissionPct === 0)
    w.push("La prueba no tiene costos (spread, deslizamiento ni comisiones): no es un resultado realista.");
  return w;
}

/** Corre una prueba (y, si se pide, la validación completa) y la guarda con sus supuestos exactos. */
export async function runBacktestSvc(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "create", "trading");
  const v = backtestInput.parse(raw);
  let spec = v.spec;
  let strategyId: string | null = null;
  let version: number | null = null;
  if (v.strategyId) {
    const sv = await strategyVersion(ctx, v.strategyId, v.version);
    spec = sv.spec;
    strategyId = sv.strategy.id;
    version = sv.version.version;
  }
  if (!spec) throw validation("Elegí una estrategia o armá las reglas.");
  const problem = specProblem(spec);
  if (problem) throw validation(problem);
  const { data, candles } = await loadForTest(ctx, v.instrument, v.tf, { from: toMs(v.from), to: toMs(v.to, true) });
  if (candles.length < 200) throw validation(`Hay ${candles.length} velas cerradas en ese rango: hacen falta al menos 200 para que la prueba diga algo.`);
  const last = candles[candles.length - 1] as Candle;
  const exec: ExecConfig = v.exec ?? (await defaultExec(data.meta, last.c));
  const started = Date.now();
  const res = runBacktest(candles, spec, exec);
  const metrics = metricsOf(res, exec);
  metrics.warnings.push(...costWarnings(exec));
  if (!data.meta.hasRange) metrics.warnings.push("El activo no tiene máximos ni mínimos reales: stops y objetivos solo se miden con el cierre.");
  let validationOut: Record<string, unknown> | null = null;
  if (v.validate) {
    const split = inOutSample(candles, spec, exec, 0.7);
    const grid = tunableParams(spec).slice(0, 3);
    const wf = grid.length ? walkForward(candles, spec, exec, { grid, windows: 4, maxCombos: 24 }) : null;
    const mc = res.trades.length >= 10 ? monteCarlo(res.trades, exec.capital, { runs: 1000, seed: 11 }) : null;
    const sens = grid.length ? sensitivity(candles, spec, exec, grid, 24) : null;
    const reg = byRegime(res.trades, regimeSeries(candles));
    validationOut = {
      oos: { splitT: split.splitT, is: split.isMetrics, oos: split.oosMetrics },
      walkForward: wf,
      monteCarlo: mc,
      sensitivity: sens,
      byRegime: reg,
    };
  }
  const durationMs = Date.now() - started;
  const assumptions = [
    ...assumptionsText(
      exec,
      `${data.meta.label}, ${v.tf} (${data.meta.provider === "csv" ? "importado" : data.meta.provider}), ${candles.length} velas cerradas`,
    ),
    ...(v.exec ? [] : ((exec as ExecDefaults).notes ?? [])),
  ].join("\n");
  const { notes: _n, ...execStored } = exec as ExecDefaults;
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.tradingBacktest)
      .values({
        workspaceId: ctx.workspaceId,
        createdBy: ctx.userId,
        strategyId,
        version,
        seriesId: data.meta.seriesId ?? (await seriesIdOf(data.meta.key, data.sourceTf)),
        instrument: v.instrument,
        tf: v.tf,
        fromTs: new Date((candles[0] as Candle).t),
        toTs: new Date(last.t),
        spec: spec as unknown as Record<string, unknown>,
        exec: execStored as unknown as Record<string, unknown>,
        metrics: { ...metrics, breakdowns: breakdowns(res.trades), histogram: rHistogram(res.trades) } as unknown as Record<string, unknown>,
        trades: res.trades.slice(-2000) as unknown as Record<string, unknown>[],
        equity: downsample(res.equity),
        validation: validationOut,
        assumptions,
        barCount: candles.length,
        durationMs,
      })
      .returning();
    if (!row) throw new Error("No se pudo guardar la prueba");
    if (strategyId) {
      await t
        .update(schema.tradingStrategy)
        .set({ status: sql`case when ${schema.tradingStrategy.status} = 'borrador' then 'en_prueba' else ${schema.tradingStrategy.status} end` })
        .where(eq(schema.tradingStrategy.id, strategyId));
    }
    await recordEvent(t, ctx, {
      type: "trading.prueba",
      entityType: "trading_backtest",
      entityId: row.id,
      summary: `Probó una estrategia en ${data.meta.label} ${v.tf}: ${metrics.trades} operaciones`,
    });
    return row;
  });
}

async function seriesIdOf(instrument: string, tf: TfKey): Promise<string> {
  const [provider, symbol] = instrument.split(":");
  const [s] = await getDb()
    .select({ id: schema.tradingSeries.id })
    .from(schema.tradingSeries)
    .where(eq(schema.tradingSeries.key, `pub|${provider}|${symbol}|${tf}`));
  if (!s) throw validation("No hay serie de datos para ese activo.");
  return s.id;
}

// --- Arena ---

export const competitionInput = z.object({
  name: z.string().trim().min(1, "Poné un nombre").max(80),
  instrument: instrumentField,
  tf: tfField,
  from: z.string().optional(),
  to: z.string().optional(),
  strategyIds: z.preprocess(
    (v) => (typeof v === "string" ? v.split(",").filter(Boolean) : v),
    z.array(z.string().uuid()).min(2, "Elegí al menos 2 estrategias").max(20, "Hasta 20 estrategias"),
  ),
  exec: z.preprocess((v) => (typeof v === "string" ? JSON.parse(v) : v), execInput).optional(),
  weights: z.preprocess((v) => (typeof v === "string" ? JSON.parse(v) : v), z.record(z.string(), z.number().min(0).max(5))).optional(),
});

/** Todas las estrategias con los mismos datos, período, costos y ejecución. */
export async function runCompetition(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "create", "trading");
  const v = competitionInput.parse(raw);
  const entries: { key: string; name: string; spec: StrategySpec; strategyId: string; version: number }[] = [];
  for (const id of v.strategyIds) {
    await assertOwned(getDb(), ctx, schema.tradingStrategy, id, "La estrategia");
    const sv = await strategyVersion(ctx, id);
    entries.push({ key: id, name: `${sv.strategy.name} v${sv.version.version}`, spec: sv.spec, strategyId: id, version: sv.version.version });
  }
  const { data, candles } = await loadForTest(ctx, v.instrument, v.tf, { from: toMs(v.from), to: toMs(v.to, true) });
  if (candles.length < 300) throw validation(`Hay ${candles.length} velas cerradas: hacen falta al menos 300 para comparar.`);
  const last = candles[candles.length - 1] as Candle;
  const exec: ExecConfig = v.exec ?? (await defaultExec(data.meta, last.c));
  const weights: ScoreWeights = { ...DEFAULT_WEIGHTS, ...(v.weights ?? {}) };
  const started = Date.now();
  const arena = runArena(candles, entries, exec, 0.7);
  const results = leaderboard(arena, weights);
  const { notes: _n, ...execStored } = exec as ExecDefaults;
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.tradingCompetition)
      .values({
        workspaceId: ctx.workspaceId,
        createdBy: ctx.userId,
        name: v.name,
        seriesId: data.meta.seriesId ?? (await seriesIdOf(data.meta.key, data.sourceTf)),
        instrument: v.instrument,
        tf: v.tf,
        fromTs: new Date((candles[0] as Candle).t),
        toTs: new Date(last.t),
        exec: { ...execStored, warnings: costWarnings(exec) } as unknown as Record<string, unknown>,
        weights: weights as unknown as Record<string, number>,
        entries: entries.map((e) => ({ strategyId: e.strategyId, version: e.version, name: e.name, spec: e.spec })) as unknown as Record<string, unknown>[],
        results: results as unknown as Record<string, unknown>[],
        durationMs: Date.now() - started,
      })
      .returning();
    if (!row) throw new Error("No se pudo guardar la competencia");
    await recordEvent(t, ctx, {
      type: "trading.arena",
      entityType: "trading_competition",
      entityId: row.id,
      summary: `Comparó ${entries.length} estrategias en ${data.meta.label} ${v.tf}`,
    });
    return row;
  });
}
