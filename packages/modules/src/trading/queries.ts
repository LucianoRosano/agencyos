import { assertCan, type Ctx } from "@agencyos/core";
import type { Candle, TfKey } from "@agencyos/core/trading/candles";
import { CATALOG, CATALOG_BY_KEY, type CatalogItem, MACRO_SERIES } from "@agencyos/core/trading/catalog";
import { atr, rsi } from "@agencyos/core/trading/indicators";
import { CURRENCIES, FUTURE_BY_ROOT, FUTURES, frontContract, liquidityRollTime, upcomingContracts } from "@agencyos/core/trading/instruments";
import { behaviorPatterns, type JournalTrade, journalStats } from "@agencyos/core/trading/journal";
import { type MtfRow, mtfSummary, regimeForwardStats, regimeSegments, regimeSeries } from "@agencyos/core/trading/regime";
import { type OpenRisk, riskDashboard } from "@agencyos/core/trading/risk";
import { fxSessionsAt, type MarketState, marketState, overlapsOfDay, sessionRanges } from "@agencyos/core/trading/sessions";
import { correlationMatrix, correlationShifts, currencyStrength, detectAnomalies, type Point, percentileOfLast } from "@agencyos/core/trading/stats";
import { schema } from "@agencyos/db";
import { and, asc, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { getDb, scoped } from "../shared/db";
import { type CandlesResult, COT_MARKETS, closedCandles, csvMeta, type InstrumentMeta, instrumentMeta, listSeries, loadCandles } from "./data";
import { fetchBinanceTickers, type LiveQuote, providersDisabled } from "./providers";
import { getSettings } from "./service";
import { accountState, unitOf } from "./sim";

/**
 * Lecturas de Trading para las pantallas y la IA. Nada acá escribe datos de negocio (solo puede traer velas nuevas
 * del proveedor a través de loadCandles, que tiene su propio freno de frecuencia).
 */

const DAY = 86_400_000;
const n2 = (v: string | number | null | undefined) => (v == null ? null : Number(v));

/** Instrumentos que el espacio puede abrir: el catálogo público + sus series importadas. */
export async function instrumentsFor(ctx: Ctx) {
  assertCan(ctx, "read", "trading");
  const rows = await getDb()
    .select()
    .from(schema.tradingSeries)
    .where(and(eq(schema.tradingSeries.workspaceId, ctx.workspaceId), eq(schema.tradingSeries.provider, "csv"), isNull(schema.tradingSeries.deletedAt)));
  const imported = rows.map(csvMeta);
  const pub = await Promise.all(CATALOG.map((c) => instrumentMeta(c.key, null)));
  return [...pub.filter((m): m is InstrumentMeta => m !== null), ...imported];
}

// ───────────────────────── Cotizaciones ─────────────────────────

export type Quote = {
  key: string;
  label: string;
  kind: string;
  group: string;
  provider: string;
  priceType: string;
  delay: string;
  decimals: number;
  last: number | null;
  /** Variación contra el cierre anterior (o 24 h móviles en Binance). */
  change: number | null;
  changePct: number | null;
  changeBasis: string;
  bid: number | null;
  ask: number | null;
  spread: number | null;
  volume: number | null;
  high: number | null;
  low: number | null;
  at: number | null;
  state: MarketState | null;
  stale: boolean;
  error: string | null;
};

function stateOf(meta: InstrumentMeta, t: number): MarketState | null {
  if (meta.kind === "crypto") return "abierto";
  if (meta.kind === "forex") return marketState("forex", t);
  if (meta.kind === "future" && meta.contract) {
    const root = meta.contract.replace(/[FGHJKMNQUVXZ]\d{1,2}$/, "");
    const spec = FUTURE_BY_ROOT.get(root);
    return spec ? marketState("future", t, spec) : null;
  }
  return null;
}

function quoteFromCandles(meta: InstrumentMeta, r: CandlesResult | null, live?: LiveQuote): Quote {
  const now = Date.now();
  const base: Quote = {
    key: meta.key,
    label: meta.label,
    kind: meta.kind,
    group: meta.group,
    provider: meta.provider,
    priceType: meta.priceType,
    delay: meta.delay,
    decimals: meta.decimals,
    last: null,
    change: null,
    changePct: null,
    changeBasis: "cierre anterior",
    bid: null,
    ask: null,
    spread: null,
    volume: null,
    high: null,
    low: null,
    at: null,
    state: stateOf(meta, now),
    stale: r?.stale ?? false,
    error: r?.error ?? null,
  };
  if (live) {
    return {
      ...base,
      last: live.last,
      change: live.change,
      changePct: live.changePct / 100,
      changeBasis: "24 h móviles",
      bid: live.bid,
      ask: live.ask,
      spread: live.bid != null && live.ask != null ? live.ask - live.bid : null,
      volume: live.volume,
      high: live.high,
      low: live.low,
      at: live.at,
      stale: false,
      error: null,
    };
  }
  const c = r?.candles ?? [];
  const last = c.at(-1);
  const prev = c.at(-2);
  if (!last) return base;
  return {
    ...base,
    last: last.c,
    change: prev ? last.c - prev.c : null,
    changePct: prev && prev.c !== 0 ? last.c / prev.c - 1 : null,
    volume: meta.hasVolume ? (last.v ?? null) : null,
    high: meta.hasRange ? last.h : null,
    low: meta.hasRange ? last.l : null,
    at: last.t,
  };
}

/** Cotizaciones de varios activos. Binance: en vivo (bid/ask); el resto, último dato guardado con su fecha. */
export async function quotes(ctx: Ctx, keys: string[]): Promise<Quote[]> {
  assertCan(ctx, "read", "trading");
  const uniq = [...new Set(keys)].slice(0, 80);
  const metas = (await Promise.all(uniq.map((k) => instrumentMeta(k, ctx.workspaceId)))).filter((m): m is InstrumentMeta => m !== null);
  const binance = metas.filter((m) => m.provider === "binance");
  let live = new Map<string, LiveQuote>();
  if (binance.length && !providersDisabled()) {
    try {
      const qs = await fetchBinanceTickers(binance.map((m) => m.key.split(":")[1] as string));
      live = new Map(qs.map((q) => [q.symbol, q]));
    } catch {
      live = new Map();
    }
  }
  return Promise.all(
    metas.map(async (m) => {
      const sym = m.key.split(":")[1] as string;
      const lq = live.get(sym);
      if (lq) return quoteFromCandles(m, null, lq);
      const tf: TfKey = m.tfs.includes("1D") ? "1D" : (m.tfs.at(-1) as TfKey);
      try {
        const r = await loadCandles(m.key, tf, { workspaceId: ctx.workspaceId, limit: 3 });
        return quoteFromCandles(m, r);
      } catch (e) {
        return { ...quoteFromCandles(m, null), error: e instanceof Error ? e.message : String(e) };
      }
    }),
  );
}

// ───────────────────────── Listas, espacios, dibujos ─────────────────────────

export async function listWatchlists(ctx: Ctx) {
  assertCan(ctx, "read", "trading");
  const lists = await getDb()
    .select()
    .from(schema.tradingWatchlist)
    .where(scoped(schema.tradingWatchlist, ctx))
    .orderBy(asc(schema.tradingWatchlist.position), asc(schema.tradingWatchlist.createdAt));
  if (!lists.length) return [];
  const items = await getDb()
    .select()
    .from(schema.tradingWatchItem)
    .where(
      inArray(
        schema.tradingWatchItem.watchlistId,
        lists.map((l) => l.id),
      ),
    )
    .orderBy(asc(schema.tradingWatchItem.position), asc(schema.tradingWatchItem.createdAt));
  return lists.map((l) => ({ ...l, items: items.filter((i) => i.watchlistId === l.id) }));
}

export async function listLayouts(ctx: Ctx) {
  assertCan(ctx, "read", "trading");
  return getDb()
    .select()
    .from(schema.tradingLayout)
    .where(scoped(schema.tradingLayout, ctx))
    .orderBy(desc(schema.tradingLayout.isDefault), asc(schema.tradingLayout.name));
}

export async function listDrawings(ctx: Ctx, instrument: string) {
  assertCan(ctx, "read", "trading");
  return getDb()
    .select()
    .from(schema.tradingDrawing)
    .where(and(scoped(schema.tradingDrawing, ctx), eq(schema.tradingDrawing.instrument, instrument)))
    .orderBy(asc(schema.tradingDrawing.createdAt));
}

export async function listIndicatorTemplates(ctx: Ctx) {
  assertCan(ctx, "read", "trading");
  return getDb()
    .select()
    .from(schema.tradingIndicatorTemplate)
    .where(scoped(schema.tradingIndicatorTemplate, ctx))
    .orderBy(asc(schema.tradingIndicatorTemplate.name));
}

// ───────────────────────── Mapa de mercados ─────────────────────────

export const HEATMAP_PERIODS = {
  "1h": { label: "1 hora", ms: 3_600_000, intraday: true },
  "4h": { label: "4 horas", ms: 4 * 3_600_000, intraday: true },
  "1D": { label: "1 día", ms: DAY, intraday: false },
  "1W": { label: "1 semana", ms: 7 * DAY, intraday: false },
  "1M": { label: "1 mes", ms: 30 * DAY, intraday: false },
  "3M": { label: "3 meses", ms: 91 * DAY, intraday: false },
  YTD: { label: "En el año", ms: 0, intraday: false },
  "1Y": { label: "1 año", ms: 365 * DAY, intraday: false },
} as const;
export type HeatPeriod = keyof typeof HEATMAP_PERIODS;

export type HeatCell = {
  key: string;
  label: string;
  kind: string;
  group: string;
  provider: string;
  priceType: string;
  last: number | null;
  changePct: number | null;
  /** Volatilidad diaria anualizada de 20 días (desvío de retornos log × √252). */
  vol20: number | null;
  /** Volumen en moneda de cotización (solo donde la fuente lo da). */
  activity: number | null;
  at: number | null;
  rsi14: number | null;
  trend: "alcista" | "bajista" | "lateral" | null;
  anomalies: ReturnType<typeof detectAnomalies>;
  note: string | null;
};

const yearStart = (t: number) => Date.UTC(new Date(t).getUTCFullYear(), 0, 1);

function cellOf(meta: InstrumentMeta, daily: Candle[], intraday: Candle[] | null, period: HeatPeriod, err: string | null): HeatCell {
  const now = Date.now();
  const p = HEATMAP_PERIODS[period];
  const src = p.intraday ? intraday : daily;
  let changePct: number | null = null;
  let note: string | null = err;
  const last = (src ?? daily).at(-1) ?? null;
  if (!src) note = note ?? "Sin datos intradía (la fuente es diaria).";
  else if (last) {
    const since = period === "YTD" ? yearStart(now) : last.t - p.ms + (p.intraday ? 1 : 0);
    let ref: Candle | undefined;
    for (const k of src) {
      if (k.t > since) break;
      ref = k;
    }
    if (period === "1D") ref = src.at(-2);
    changePct = ref && ref.c !== 0 && ref !== last ? last.c / ref.c - 1 : null;
  }
  const closes = daily.map((k) => k.c);
  const rets: number[] = [];
  for (let i = Math.max(1, closes.length - 20); i < closes.length; i++) {
    const a = closes[i - 1] as number;
    const b = closes[i] as number;
    if (a > 0 && b > 0) rets.push(Math.log(b / a));
  }
  const mean = rets.reduce((s, x) => s + x, 0) / (rets.length || 1);
  const sd = rets.length > 5 ? Math.sqrt(rets.reduce((s, x) => s + (x - mean) ** 2, 0) / (rets.length - 1)) : null;
  const r = rsi(closes, 14).at(-1) ?? null;
  const sma50 = closes.length >= 50 ? closes.slice(-50).reduce((s, x) => s + x, 0) / 50 : null;
  const lc = closes.at(-1);
  const trend = sma50 == null || lc == null ? null : lc > sma50 * 1.01 ? "alcista" : lc < sma50 * 0.99 ? "bajista" : "lateral";
  const lastDaily = daily.at(-1);
  return {
    key: meta.key,
    label: meta.label,
    kind: meta.kind,
    group: meta.group,
    provider: meta.provider,
    priceType: meta.priceType,
    last: last?.c ?? null,
    changePct,
    vol20: sd == null ? null : sd * Math.sqrt(meta.kind === "crypto" ? 365 : 252),
    activity: meta.hasVolume && lastDaily?.v != null ? lastDaily.v * lastDaily.c : null,
    at: last?.t ?? null,
    rsi14: r,
    trend,
    anomalies: meta.hasRange || meta.hasVolume ? detectAnomalies(daily, { lookback: 120 }).filter((a) => a.t >= (lastDaily?.t ?? 0) - 3 * DAY) : [],
    note,
  };
}

/** Mapa de mercados: todos los activos con variación del período, volatilidad, tendencia simple y anomalías. */
export async function heatmap(ctx: Ctx, period: HeatPeriod) {
  assertCan(ctx, "read", "trading");
  const metas = await instrumentsFor(ctx);
  const cells = await Promise.all(
    metas.map(async (m) => {
      try {
        const daily = m.tfs.includes("1D") ? (await loadCandles(m.key, "1D", { workspaceId: ctx.workspaceId, limit: 400 })).candles : [];
        let intraday: Candle[] | null = null;
        if (HEATMAP_PERIODS[period].intraday && m.tfs.includes("1h")) {
          intraday = (await loadCandles(m.key, "1h", { workspaceId: ctx.workspaceId, limit: 30 })).candles;
        }
        return cellOf(m, daily, intraday, period, null);
      } catch (e) {
        return cellOf(m, [], null, period, e instanceof Error ? e.message : String(e));
      }
    }),
  );
  return { period, cells, at: Date.now() };
}

// ───────────────────────── Forex ─────────────────────────

async function fxDailyPoints(ctx: Ctx, limit: number) {
  const fx = CATALOG.filter((c) => c.kind === "forex");
  const series: Record<string, Point[]> = {};
  const candlesBy: Record<string, Candle[]> = {};
  for (const item of fx) {
    try {
      const r = await loadCandles(item.key, "1D", { workspaceId: ctx.workspaceId, limit });
      candlesBy[item.symbol] = r.candles;
      series[item.symbol] = r.candles.map((k) => ({ t: k.t, v: k.c }));
    } catch {
      // sin datos de ese par: queda afuera del cálculo
    }
  }
  return { series, candlesBy, items: fx };
}

/** Forex: sesiones, fortaleza relativa (método documentado), correlaciones y cambios de correlación. */
export async function forexView(ctx: Ctx, opts: { lookback?: number } = {}) {
  assertCan(ctx, "read", "trading");
  const lookback = Math.min(Math.max(opts.lookback ?? 20, 5), 250);
  const now = Date.now();
  const { series, items } = await fxDailyPoints(ctx, 400);
  // Fortaleza: cada moneda valuada en USD con los pares de la tabla de referencia del BCE (USD = 1, constante).
  // El puntaje es su variación logarítmica en `lookback` días menos el promedio de las demás (en %).
  const ccySeries: Record<string, Point[]> = {};
  const usdTimes = series.EURUSD?.map((p) => p.t) ?? [];
  for (const ccy of CURRENCIES) {
    if (ccy === "USD") {
      ccySeries.USD = usdTimes.map((t) => ({ t, v: 1 }));
      continue;
    }
    const direct = series[`${ccy}USD`];
    const inverse = series[`USD${ccy}`];
    if (direct) ccySeries[ccy] = direct;
    else if (inverse) ccySeries[ccy] = inverse.filter((p) => p.v > 0).map((p) => ({ t: p.t, v: 1 / p.v }));
  }
  const strength = currencyStrength(ccySeries, lookback);
  const history = strength.history.filter((_, i, a) => (a.length - 1 - i) % 5 === 0).slice(-52);
  const majors = items.filter((i) => i.group === "Principales").map((i) => i.symbol);
  const corrSeries = Object.fromEntries(Object.entries(series).filter(([k]) => majors.includes(k) || ["EURGBP", "EURJPY", "GBPJPY", "AUDJPY"].includes(k)));
  const corr = correlationMatrix(corrSeries, Math.max(lookback, 20));
  const shifts = correlationShifts(corrSeries, 20, 120);
  // Volatilidad por sesión: necesita velas intradía. El BCE es diario → se calcula solo con series importadas.
  const imported = (await listSeries(ctx)).filter((s) => s.provider === "csv" && s.kind === "forex" && s.workspaceId === ctx.workspaceId);
  const sessionVol: { label: string; key: string; tf: string; rows: ReturnType<typeof sessionRanges> }[] = [];
  for (const s of imported.slice(0, 4)) {
    if (["1D", "1W", "1M"].includes(s.tf)) continue;
    try {
      const r = await loadCandles(`csv:${s.id}`, s.tf as TfKey, { workspaceId: ctx.workspaceId, limit: 5000 });
      sessionVol.push({ label: s.label, key: `csv:${s.id}`, tf: s.tf, rows: sessionRanges(r.candles) });
    } catch {
      // serie con problemas: se ve en Datos
    }
  }
  return {
    at: now,
    sessions: fxSessionsAt(now),
    overlaps: overlapsOfDay(now),
    weekOpen: marketState("forex", now) === "abierto",
    strength,
    strengthHistory: history,
    currencies: CURRENCIES,
    corr,
    shifts,
    sessionVol,
    lookback,
    hasData: Object.keys(series).length > 0,
  };
}

// ───────────────────────── Futuros ─────────────────────────

/** Futuros: especificaciones, vencimientos, fechas de rollover y posicionamiento COT (datos oficiales de la CFTC). */
export async function futuresView(ctx: Ctx, at: Date = new Date()) {
  assertCan(ctx, "read", "trading");
  const day = at.toISOString().slice(0, 10);
  const specs = FUTURES.map((f) => {
    const front = frontContract(f, day);
    const next = upcomingContracts(f, day, 3);
    return { spec: f, front, next, state: marketState("future", at.getTime(), f) };
  });
  const cot = await cotSummary();
  const imported = (await listSeries(ctx)).filter((s) => s.provider === "csv" && s.kind === "future" && s.workspaceId === ctx.workspaceId);
  return { at: at.getTime(), specs, cot, imported, liquidityRoll: liquidityRollTime };
}

export async function cotSummary() {
  const rows = await getDb()
    .select()
    .from(schema.tradingCot)
    .where(gte(schema.tradingCot.reportDate, new Date(Date.now() - 3 * 365 * DAY).toISOString().slice(0, 10)))
    .orderBy(asc(schema.tradingCot.reportDate));
  const by = new Map<string, typeof rows>();
  for (const r of rows) by.set(r.code, [...(by.get(r.code) ?? []), r]);
  return COT_MARKETS.map((m) => {
    const hist = by.get(m.code) ?? [];
    const net = hist.map((h) => ({
      date: h.reportDate,
      spec: (h.noncommLong ?? 0) - (h.noncommShort ?? 0),
      comm: (h.commLong ?? 0) - (h.commShort ?? 0),
      small: (h.nonreptLong ?? 0) - (h.nonreptShort ?? 0),
      oi: h.openInterest ?? null,
    }));
    const last = net.at(-1) ?? null;
    const prev = net.at(-2) ?? null;
    const specVals = net.map((x) => x.spec);
    const min = specVals.length ? Math.min(...specVals) : null;
    const max = specVals.length ? Math.max(...specVals) : null;
    // Índice COT (0–100): dónde está el neto especulativo dentro del rango de 3 años.
    const index = last && min !== null && max !== null && max > min ? (100 * (last.spec - min)) / (max - min) : null;
    return { ...m, last, change: last && prev ? last.spec - prev.spec : null, index, history: net.slice(-156), weeks: net.length };
  });
}

// ───────────────────────── Macro y noticias ─────────────────────────

export async function macroView(ctx: Ctx) {
  assertCan(ctx, "read", "trading");
  const rows = await getDb()
    .select()
    .from(schema.tradingMacro)
    .where(
      inArray(
        schema.tradingMacro.seriesCode,
        MACRO_SERIES.map((m) => m.code),
      ),
    )
    .orderBy(asc(schema.tradingMacro.day));
  const by = new Map<string, { day: string; value: number }[]>();
  for (const r of rows) by.set(r.seriesCode, [...(by.get(r.seriesCode) ?? []), { day: r.day, value: r.value }]);
  const series = MACRO_SERIES.map((m) => {
    const h = by.get(m.code) ?? [];
    const val = (i: number): number | null => {
      const cur = h[i];
      if (!cur) return null;
      if (m.transform === "yoy") {
        const target = `${Number(cur.day.slice(0, 4)) - 1}${cur.day.slice(4)}`;
        const ref = [...h.slice(0, i)].reverse().find((x) => x.day <= target);
        return ref && ref.value !== 0 ? 100 * (cur.value / ref.value - 1) : null;
      }
      if (m.transform === "mom_diff") {
        const ref = h[i - 1];
        return ref ? cur.value - ref.value : null;
      }
      return cur.value;
    };
    const i = h.length - 1;
    return {
      ...m,
      last: i >= 0 ? { day: h[i]?.day as string, value: val(i) } : null,
      prev: i >= 1 ? { day: h[i - 1]?.day as string, value: val(i - 1) } : null,
      history: h.slice(-36).map((x, k) => ({ day: x.day, value: val(h.length - Math.min(36, h.length) + k) })),
      fetchedAt: null as string | null,
    };
  });
  const [fx] = await getDb()
    .select({ at: sql<Date | null>`max(${schema.tradingMacro.fetchedAt})` })
    .from(schema.tradingMacro);
  return { series, fetchedAt: fx?.at ?? null };
}

export async function newsView(ctx: Ctx, opts: { category?: string; source?: string; limit?: number } = {}) {
  assertCan(ctx, "read", "trading");
  const conds = [];
  if (opts.category) conds.push(eq(schema.tradingNews.category, opts.category));
  if (opts.source) conds.push(eq(schema.tradingNews.source, opts.source));
  const items = await getDb()
    .select()
    .from(schema.tradingNews)
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(schema.tradingNews.publishedAt))
    .limit(Math.min(opts.limit ?? 60, 200));
  const counts = await getDb()
    .select({ category: schema.tradingNews.category, n: sql<number>`count(*)::int` })
    .from(schema.tradingNews)
    .groupBy(schema.tradingNews.category);
  return { items, counts };
}

// ───────────────────────── Régimen ─────────────────────────

const REGIME_TFS: TfKey[] = ["5m", "15m", "1h", "4h", "1D", "1W"];

/** Régimen de mercado de un activo: actual, por timeframe, historia de segmentos y estadística posterior por régimen. */
export async function regimeView(ctx: Ctx, key: string, tf: TfKey) {
  assertCan(ctx, "read", "trading");
  const r = await loadCandles(key, tf, { workspaceId: ctx.workspaceId, limit: 1500 });
  const c = closedCandles(r);
  const reg = regimeSeries(c);
  const segments = regimeSegments(c, reg).slice(-40);
  const forward = regimeForwardStats(c, reg, 10);
  const mtf: (MtfRow & { bars: number; error?: string })[] = [];
  for (const t of REGIME_TFS.filter((x) => r.meta.tfs.includes(x))) {
    try {
      const x = t === tf ? r : await loadCandles(key, t, { workspaceId: ctx.workspaceId, limit: 600 });
      const cc = closedCandles(x);
      const last = regimeSeries(cc).at(-1);
      mtf.push(
        last
          ? { tf: t, trend: last.trend, vol: last.vol, range: last.range, agree: last.agree / Math.max(1, last.total), bars: cc.length }
          : { tf: t, trend: "sin_datos" as const, vol: "sin_datos" as const, range: "sin_datos" as const, agree: 0, bars: cc.length },
      );
    } catch (e) {
      mtf.push({ tf: t, trend: "sin_datos", vol: "sin_datos", range: "sin_datos", agree: 0, bars: 0, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return { meta: r.meta, tf, at: c.at(-1)?.t ?? null, current: reg.at(-1) ?? null, segments, forward, mtf, summary: mtfSummary(mtf), bars: c.length };
}

/** Régimen actual de varios activos (para el Panel): solo con datos ya guardados, sin pedir al proveedor. */
export async function regimeSnapshot(ctx: Ctx, keys: string[]) {
  assertCan(ctx, "read", "trading");
  const out: { key: string; label: string; trend: string; vol: string; agree: number; total: number; at: number | null }[] = [];
  for (const key of keys.slice(0, 12)) {
    try {
      const r = await loadCandles(key, "1D", { workspaceId: ctx.workspaceId, limit: 300, refresh: false });
      const c = closedCandles(r);
      const last = regimeSeries(c).at(-1);
      if (last) out.push({ key, label: r.meta.label, trend: last.trend, vol: last.vol, agree: last.agree, total: last.total, at: last.t });
    } catch {
      // activo sin datos todavía
    }
  }
  return out;
}

// ───────────────────────── Estrategias, pruebas, arena ─────────────────────────

export async function listStrategies(ctx: Ctx) {
  assertCan(ctx, "read", "trading");
  const rows = await getDb().select().from(schema.tradingStrategy).where(scoped(schema.tradingStrategy, ctx)).orderBy(desc(schema.tradingStrategy.updatedAt));
  if (!rows.length) return [];
  const tests = await getDb()
    .select({
      id: schema.tradingBacktest.id,
      strategyId: schema.tradingBacktest.strategyId,
      version: schema.tradingBacktest.version,
      metrics: schema.tradingBacktest.metrics,
      createdAt: schema.tradingBacktest.createdAt,
      hasValidation: sql<boolean>`${schema.tradingBacktest.validation} is not null`,
    })
    .from(schema.tradingBacktest)
    .where(
      and(
        scoped(schema.tradingBacktest, ctx),
        inArray(
          schema.tradingBacktest.strategyId,
          rows.map((r) => r.id),
        ),
      ),
    )
    .orderBy(desc(schema.tradingBacktest.createdAt));
  return rows.map((s) => ({ ...s, lastTest: tests.find((t) => t.strategyId === s.id) ?? null, tests: tests.filter((t) => t.strategyId === s.id).length }));
}

export async function getStrategy(ctx: Ctx, id: string) {
  assertCan(ctx, "read", "trading");
  const [s] = await getDb()
    .select()
    .from(schema.tradingStrategy)
    .where(and(eq(schema.tradingStrategy.id, id), scoped(schema.tradingStrategy, ctx)));
  if (!s) return null;
  const versions = await getDb()
    .select()
    .from(schema.tradingStrategyVersion)
    .where(eq(schema.tradingStrategyVersion.strategyId, id))
    .orderBy(desc(schema.tradingStrategyVersion.version));
  const tests = await getDb()
    .select({
      id: schema.tradingBacktest.id,
      version: schema.tradingBacktest.version,
      instrument: schema.tradingBacktest.instrument,
      tf: schema.tradingBacktest.tf,
      fromTs: schema.tradingBacktest.fromTs,
      toTs: schema.tradingBacktest.toTs,
      metrics: schema.tradingBacktest.metrics,
      createdAt: schema.tradingBacktest.createdAt,
      hasValidation: sql<boolean>`${schema.tradingBacktest.validation} is not null`,
    })
    .from(schema.tradingBacktest)
    .where(and(scoped(schema.tradingBacktest, ctx), eq(schema.tradingBacktest.strategyId, id)))
    .orderBy(desc(schema.tradingBacktest.createdAt))
    .limit(50);
  const trades = await getDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.tradingTrade)
    .where(and(scoped(schema.tradingTrade, ctx), eq(schema.tradingTrade.strategyId, id)));
  return { strategy: s, versions, tests, journalTrades: trades[0]?.n ?? 0 };
}

export async function getBacktest(ctx: Ctx, id: string) {
  assertCan(ctx, "read", "trading");
  const [b] = await getDb()
    .select()
    .from(schema.tradingBacktest)
    .where(and(eq(schema.tradingBacktest.id, id), scoped(schema.tradingBacktest, ctx)));
  if (!b) return null;
  const [s] = b.strategyId ? await getDb().select().from(schema.tradingStrategy).where(eq(schema.tradingStrategy.id, b.strategyId)) : [];
  return { backtest: b, strategy: s ?? null };
}

export async function listCompetitions(ctx: Ctx) {
  assertCan(ctx, "read", "trading");
  return getDb()
    .select({
      id: schema.tradingCompetition.id,
      name: schema.tradingCompetition.name,
      instrument: schema.tradingCompetition.instrument,
      tf: schema.tradingCompetition.tf,
      fromTs: schema.tradingCompetition.fromTs,
      toTs: schema.tradingCompetition.toTs,
      results: schema.tradingCompetition.results,
      createdAt: schema.tradingCompetition.createdAt,
    })
    .from(schema.tradingCompetition)
    .where(scoped(schema.tradingCompetition, ctx))
    .orderBy(desc(schema.tradingCompetition.createdAt))
    .limit(50);
}

export async function getCompetition(ctx: Ctx, id: string) {
  assertCan(ctx, "read", "trading");
  const [c] = await getDb()
    .select()
    .from(schema.tradingCompetition)
    .where(and(eq(schema.tradingCompetition.id, id), scoped(schema.tradingCompetition, ctx)));
  return c ?? null;
}

/** Compatibilidad estrategia × régimen: de la última prueba validada de cada estrategia. */
export async function strategyRegimeMatrix(ctx: Ctx) {
  const list = await listStrategies(ctx);
  const out: { id: string; name: string; rows: { regime: string; trades: number; net: number; pf: number | null; winRate: number | null }[] }[] = [];
  for (const s of list) {
    if (!s.lastTest?.hasValidation) continue;
    const [b] = await getDb()
      .select({ validation: schema.tradingBacktest.validation })
      .from(schema.tradingBacktest)
      .where(eq(schema.tradingBacktest.id, s.lastTest.id));
    const by = (b?.validation as { byRegime?: { regime: string; trades: number; net: number; profitFactor: number | null; winRate: number | null }[] } | null)
      ?.byRegime;
    if (by)
      out.push({ id: s.id, name: s.name, rows: by.map((r) => ({ regime: r.regime, trades: r.trades, net: r.net, pf: r.profitFactor, winRate: r.winRate })) });
  }
  return out;
}

// ───────────────────────── Papel, repaso, diario ─────────────────────────

export async function paperView(ctx: Ctx) {
  assertCan(ctx, "read", "trading");
  const accounts = await getDb()
    .select()
    .from(schema.tradingAccount)
    .where(and(scoped(schema.tradingAccount, ctx), eq(schema.tradingAccount.kind, "paper")))
    .orderBy(asc(schema.tradingAccount.createdAt));
  const ids = accounts.map((a) => a.id);
  const trades = ids.length
    ? await getDb()
        .select()
        .from(schema.tradingTrade)
        .where(and(scoped(schema.tradingTrade, ctx), inArray(schema.tradingTrade.accountId, ids)))
        .orderBy(desc(schema.tradingTrade.openedAt))
        .limit(300)
    : [];
  const orders = ids.length
    ? await getDb()
        .select()
        .from(schema.tradingOrder)
        .where(and(eq(schema.tradingOrder.workspaceId, ctx.workspaceId), inArray(schema.tradingOrder.accountId, ids)))
        .orderBy(desc(schema.tradingOrder.createdAt))
        .limit(100)
    : [];
  const now = Date.now();
  const states = await Promise.all(accounts.map((a) => accountState(a.id, Number(a.initialCapital), now)));
  const open = trades.filter((t) => t.status === "abierta");
  const marks = await quotes(ctx, [...new Set(open.map((t) => t.instrument))]);
  const markOf = new Map(marks.map((q) => [q.key, q]));
  return {
    accounts: accounts.map((a, i) => ({ ...a, state: states[i] })),
    open: open.map((t) => {
      const q = markOf.get(t.instrument);
      const mark = q ? (t.side === "long" ? (q.bid ?? q.last) : (q.ask ?? q.last)) : null;
      const upnl = mark == null ? null : (t.side === "long" ? mark - t.entry : t.entry - mark) * t.qty * t.pointValue;
      return { ...t, mark, markAt: q?.at ?? null, upnl };
    }),
    closed: trades.filter((t) => t.status === "cerrada"),
    orders,
  };
}

export async function listReplays(ctx: Ctx) {
  assertCan(ctx, "read", "trading");
  return getDb().select().from(schema.tradingReplay).where(scoped(schema.tradingReplay, ctx)).orderBy(desc(schema.tradingReplay.createdAt)).limit(50);
}

const toJournal = (t: typeof schema.tradingTrade.$inferSelect, strategyName: Map<string, string>): JournalTrade => ({
  id: t.id,
  symbol: t.instrument,
  side: t.side as "long" | "short",
  entryAt: t.openedAt.getTime(),
  exitAt: t.closedAt?.getTime() ?? null,
  pnl: t.pnl == null ? null : Number(t.pnl) - Number(t.fees ?? 0),
  r: t.r,
  riskMoney: n2(t.riskAmount),
  strategy: t.strategyId ? (strategyName.get(t.strategyId) ?? null) : null,
  timeframe: t.tf,
  planFollowed: t.planFollowed,
  mistakes: t.mistakes ?? [],
  emotion: t.emotion,
});

/** Diario: operaciones (papel, repaso y reales cargadas a mano, siempre separadas), estadísticas y patrones. */
export async function journalView(ctx: Ctx, opts: { source?: "paper" | "replay" | "manual" | "todas" } = {}) {
  assertCan(ctx, "read", "trading");
  const src = opts.source ?? "todas";
  const rows = await getDb()
    .select()
    .from(schema.tradingTrade)
    .where(and(scoped(schema.tradingTrade, ctx), src === "todas" ? undefined : eq(schema.tradingTrade.source, src)))
    .orderBy(desc(schema.tradingTrade.openedAt))
    .limit(2000);
  const strategies = await getDb()
    .select({ id: schema.tradingStrategy.id, name: schema.tradingStrategy.name })
    .from(schema.tradingStrategy)
    .where(scoped(schema.tradingStrategy, ctx));
  const names = new Map(strategies.map((s) => [s.id, s.name]));
  const settings = await getSettings(ctx);
  const hours = settings.rules.allowedHours;
  const outside = hours.length
    ? (t: number) => {
        const d = new Date(t - 3 * 3_600_000);
        const hm = `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
        return !hours.some((h) => (h.from <= h.to ? hm >= h.from && hm < h.to : hm >= h.from || hm < h.to));
      }
    : undefined;
  // Las estadísticas nunca mezclan dinero real con simulado: si se piden «todas», se calculan solo con lo simulado.
  const forStats = src === "todas" ? rows.filter((r) => r.source !== "manual") : rows;
  const jt = forStats.map((t) => toJournal(t, names));
  return {
    source: src,
    trades: rows.map((t) => ({ ...t, strategyName: t.strategyId ? (names.get(t.strategyId) ?? null) : null })),
    stats: journalStats(jt),
    patterns: behaviorPatterns(jt, { maxPerDay: settings.rules.maxTradesPerDay ?? 6, outsideHours: outside }),
    strategies,
    counts: {
      paper: rows.filter((r) => r.source === "paper").length,
      replay: rows.filter((r) => r.source === "replay").length,
      manual: rows.filter((r) => r.source === "manual").length,
    },
  };
}

// ───────────────────────── Riesgo ─────────────────────────

/** Centro de riesgo: reglas, freno, modo y exposición de cada cuenta simulada (nunca se suman cuentas distintas). */
export async function riskView(ctx: Ctx) {
  assertCan(ctx, "read", "trading");
  const settings = await getSettings(ctx);
  const paper = await paperView(ctx);
  const accounts = await Promise.all(
    paper.accounts.map(async (a) => {
      const open = paper.open.filter((t) => t.accountId === a.id);
      const positions: OpenRisk[] = [];
      for (const t of open) {
        const meta = await instrumentMeta(t.instrument, ctx.workspaceId);
        const u = meta ? unitOf(meta) : null;
        const fx = meta?.kind === "forex" ? [t.instrument.slice(-6, -3), t.instrument.slice(-3)] : [meta?.quote ?? "USD"];
        positions.push({
          symbol: meta?.label ?? t.instrument,
          side: t.side as "long" | "short",
          qty: t.qty,
          riskMoney: n2(t.riskAmount),
          notional: Math.abs((t.mark ?? t.entry) * t.qty * (u?.pointValue ?? t.pointValue)),
          market: meta?.kind ?? "otro",
          currencies: fx,
        });
      }
      const st = a.state;
      const balance = st?.balance ?? Number(a.initialCapital);
      const dd = st && st.peakBalance > 0 ? (100 * (st.peakBalance - st.balance)) / st.peakBalance : 0;
      return { account: a, dash: riskDashboard(positions, balance), drawdownPct: dd, state: st };
    }),
  );
  return { settings, accounts };
}

// ───────────────────────── Alertas ─────────────────────────

export async function alertsView(ctx: Ctx) {
  assertCan(ctx, "read", "trading");
  const alerts = await getDb().select().from(schema.tradingAlert).where(scoped(schema.tradingAlert, ctx)).orderBy(desc(schema.tradingAlert.createdAt));
  const hits = await getDb()
    .select()
    .from(schema.tradingAlertHit)
    .where(eq(schema.tradingAlertHit.workspaceId, ctx.workspaceId))
    .orderBy(desc(schema.tradingAlertHit.at))
    .limit(100);
  return { alerts, hits };
}

// ───────────────────────── Datos ─────────────────────────

/** Fuentes y calidad: cada serie con su proveedor, tipo de precio, demora, última actualización y problemas. */
export async function dataView(ctx: Ctx) {
  assertCan(ctx, "read", "trading");
  const series = await listSeries(ctx);
  const [cot] = await getDb()
    .select({
      n: sql<number>`count(*)::int`,
      last: sql<string | null>`max(${schema.tradingCot.reportDate})`,
      at: sql<Date | null>`max(${schema.tradingCot.fetchedAt})`,
    })
    .from(schema.tradingCot);
  const [macro] = await getDb()
    .select({ n: sql<number>`count(*)::int`, at: sql<Date | null>`max(${schema.tradingMacro.fetchedAt})` })
    .from(schema.tradingMacro);
  const news = await getDb()
    .select({ source: schema.tradingNews.source, n: sql<number>`count(*)::int`, at: sql<Date | null>`max(${schema.tradingNews.fetchedAt})` })
    .from(schema.tradingNews)
    .groupBy(schema.tradingNews.source);
  return { series, cot, macro, news, providersDisabled: providersDisabled(), catalog: CATALOG as CatalogItem[] };
}

// ───────────────────────── Panel (Command Center) ─────────────────────────

export const PANEL_DEFAULT_KEYS = [
  "fred:SP500",
  "fred:NASDAQCOM",
  "fred:VIXCLS",
  "fred:DGS10",
  "fred:DCOILWTICO",
  "frankfurter:EURUSD",
  "frankfurter:USDJPY",
  "frankfurter:GBPUSD",
  "binance:BTCUSDT",
  "binance:ETHUSDT",
];

/** Todo lo del Panel en una lectura: mercado, listas, sesiones, riesgo, posiciones, alertas, estrategias, noticias. */
export async function commandCenter(ctx: Ctx) {
  assertCan(ctx, "read", "trading");
  const lists = await listWatchlists(ctx);
  const listKeys = lists.flatMap((l) => l.items.map((i) => i.instrument)).slice(0, 30);
  const [market, watch] = await Promise.all([
    quotes(
      ctx,
      PANEL_DEFAULT_KEYS.filter((k) => CATALOG_BY_KEY.has(k)),
    ),
    quotes(ctx, listKeys),
  ]);
  const risk = await riskView(ctx);
  const paper = await paperView(ctx);
  const alerts = await alertsView(ctx);
  const news = await newsView(ctx, { limit: 8 });
  const strategies = await listStrategies(ctx);
  const regimes = await regimeSnapshot(ctx, [...new Set([...PANEL_DEFAULT_KEYS, ...listKeys])].slice(0, 10));
  const macro = await macroView(ctx);
  const now = Date.now();
  return {
    at: now,
    market,
    lists,
    watch,
    sessions: fxSessionsAt(now),
    risk,
    paper,
    alerts: { active: alerts.alerts.filter((a) => a.active).length, total: alerts.alerts.length, hits: alerts.hits.slice(0, 10) },
    news: news.items,
    strategies: strategies.slice(0, 8),
    regimes,
    macro: macro.series.filter((s) => s.last),
  };
}

/** Volatilidad diaria de los últimos días comparada con su historia (para el briefing y alertas). */
export function volatilityContext(c: Candle[]) {
  const a = atr(c, 14);
  const last = a.at(-1) ?? null;
  const pct = percentileOfLast(a, 252);
  return { atr: last, atrPct: last != null && c.at(-1) ? last / (c.at(-1) as Candle).c : null, percentile: pct };
}
