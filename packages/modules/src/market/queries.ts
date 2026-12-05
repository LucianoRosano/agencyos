import {
  AR_PANEL,
  addDays,
  assertCan,
  type Ctx,
  changeBetween,
  closeAt,
  concentration,
  correlationMatrix,
  cryptoFearLabel,
  type DailyPoint,
  dividendProfile,
  divideSeries,
  type InvestKind,
  marketThermometer,
  type PaAsset,
  PERIODS,
  type PeriodKey,
  periodStart,
  portfolioHealth,
  portfolioHistory,
  riskStats,
  SECTOR_LABEL,
  type Sector,
  type StockSignal,
  sectorOf,
  shareBy,
  sma,
  stockSignal,
  type Thermometer,
  thermoLevel,
  todayAR,
  twrIndex,
  type UniverseItem,
  US_POPULAR,
  US_SECTOR_ETFS,
} from "@agencyos/core";
import { schema } from "@agencyos/db";
import { and, asc, desc, eq, gte } from "drizzle-orm";
import { type AssetView, asTx, getPortfolio, loadInvest } from "../invest/queries";
import { getDb } from "../shared/db";
import { disabled, fetchDividends } from "./data";
import {
  AR_SYMBOLS,
  arPanelSeries,
  COINS,
  IDX,
  lastBarDay,
  loadAssetPrices,
  loadBars,
  loadEcon,
  loadFxSeries,
  marketSymbolOf,
  signalsFor,
  US_ETF_SYMBOLS,
  US_STOCK_SYMBOLS,
} from "./series";

type Bar = DailyPoint;

// --- Rendimientos de una serie ---

export type Perf = {
  price: number;
  day: string;
  d1: number | null;
  w1: number | null;
  m1: number | null;
  m3: number | null;
  ytd: number | null;
  y1: number | null;
  /** Últimos ~3 meses de cierres (para la minilínea). */
  spark: number[];
};

export function perf(series: Bar[]): Perf | null {
  const last = series.at(-1);
  if (!last) return null;
  const first = series[0] as Bar;
  const prev = series.at(-2);
  const at = (days: number) => {
    const t = addDays(last.day, -days);
    if (first.day > t) return null;
    const b = closeAt(series, t);
    return b && b > 0 ? last.close / b - 1 : null;
  };
  const yearEnd = `${Number(last.day.slice(0, 4)) - 1}-12-31`;
  const ytdBase = first.day <= yearEnd ? closeAt(series, yearEnd) : null;
  return {
    price: last.close,
    day: last.day,
    d1: prev && prev.close > 0 ? last.close / prev.close - 1 : null,
    w1: at(7),
    m1: at(30),
    m3: at(91),
    ytd: ytdBase ? last.close / ytdBase - 1 : null,
    y1: at(365),
    spark: series.slice(-66).map((p) => p.close),
  };
}

// --- Resumen del mercado + indicador de acciones ---

export type SignalRow = {
  /** Símbolo del mercado (`ar:GGAL`, `us:AAPL`, `cg:BTC`, `asset:<id>`). */
  key: string;
  ticker: string;
  name: string;
  market: "ar" | "us" | "cripto" | "otro";
  sector: Sector;
  /** En qué moneda se mide (las argentinas, en dólares CCL). */
  unit: "USD" | "ARS" | "USD CCL";
  signal: Omit<StockSignal, "parts">;
  /** Si está en tu cartera o en tu lista de seguimiento. */
  mine: "tengo" | "sigo" | null;
  assetId: string | null;
};

const NAMES = new Map<string, UniverseItem>([...AR_PANEL.map((x) => [`ar:${x.symbol}`, x] as const), ...US_POPULAR.map((x) => [`us:${x.symbol}`, x] as const)]);

const tickerOf = (key: string) => key.replace(/^(ar|us|cg|idx):/, "");

const strip = (s: StockSignal): Omit<StockSignal, "parts"> => {
  const { parts: _parts, ...rest } = s;
  return rest;
};

type Mine = { key: string; v: AssetView; mine: "tengo" | "sigo" };

/** Activos de la cartera y la lista de seguimiento con el símbolo del mercado que los sigue. */
function mineOf(p: Awaited<ReturnType<typeof getPortfolio>>): Mine[] {
  return [
    ...p.holdings.filter((v) => Number(v.position.quantity) > 0).map((v) => ({ key: marketSymbolOf(v), v, mine: "tengo" as const })),
    ...p.watch.map((v) => ({ key: marketSymbolOf(v), v, mine: "sigo" as const })),
  ];
}

/**
 * Todo el mercado en una pantalla: termómetro de miedo y codicia (Argentina, EE. UU. y cripto), referencias
 * (S&P 500, Nasdaq, panel líder, Bitcoin, oro, VIX, tasa a 10 años), sectores, mapa del panel y el indicador
 * de cada acción (las del panel, las más seguidas de EE. UU. y las tuyas).
 */
export async function marketOverview(ctx: Ctx, opts: { today?: string } = {}) {
  assertCan(ctx, "read", "investment");
  const today = opts.today ?? todayAR();
  const since = addDays(today, -420);
  const p = await getPortfolio(ctx, { today });
  const mine = mineOf(p);
  const extraKeys = [...new Set(mine.map((m) => m.key).filter((k) => !k.startsWith("asset:")))];
  const fixed = [...AR_SYMBOLS, ...US_STOCK_SYMBOLS, ...US_ETF_SYMBOLS, ...Object.keys(COINS), IDX.VIX, IDX.TNX];
  const [bars, ccl, fng, cap, dom, dataDay] = await Promise.all([
    loadBars([...new Set([...fixed, ...extraKeys])], since),
    loadFxSeries("contadoconliqui", since),
    loadEcon("fng_cripto", addDays(today, -400)),
    loadEcon("cripto_cap_mm", addDays(today, -10)),
    loadEcon("btc_dominancia", addDays(today, -10)),
    lastBarDay(),
  ]);
  const assetBars = await loadAssetPrices(
    ctx.workspaceId,
    mine.filter((m) => m.key.startsWith("asset:")).map((m) => m.v.id),
    since,
  );
  const extra = new Map([...assetBars].map(([id, b]) => [`asset:${id}`, b]));
  const panel = arPanelSeries(bars, ccl);
  const spy = bars.get("us:SPY") ?? [];

  // Termómetros
  const thermoAr = marketThermometer({ index: panel.inUsd ? panel.indexUsd : panel.indexArs, members: AR_SYMBOLS.map((s) => panel.membersUsd.get(s) ?? []) });
  const thermoUs = marketThermometer({
    index: spy,
    members: US_POPULAR.filter((x) => x.sector !== "broad" && x.symbol !== "GLD").map((x) => bars.get(`us:${x.symbol}`) ?? []),
    vix: bars.get(IDX.VIX),
  });
  const fngLast = fng.at(-1) ?? null;
  const avg = (xs: Bar[]) => (xs.length ? xs.reduce((a, x) => a + x.close, 0) / xs.length : null);
  const crypto = fngLast
    ? {
        value: fngLast.close,
        day: fngLast.day,
        label: cryptoFearLabel(fngLast.close),
        level: thermoLevel(fngLast.close),
        week: avg(fng.slice(-7)),
        month: avg(fng.slice(-30)),
        yearHigh: Math.max(...fng.slice(-365).map((x) => x.close)),
        yearLow: Math.min(...fng.slice(-365).map((x) => x.close)),
        spark: fng.slice(-90).map((x) => x.close),
        capMm: cap.at(-1)?.close ?? null,
        btcDominance: dom.at(-1)?.close ?? null,
      }
    : null;

  // Referencias
  const ref = (key: string, label: string, series: Bar[] | undefined, unit: "USD" | "ARS" | "pts" | "%") => {
    const pf = perf(series ?? []);
    return pf ? { key, label, unit, ...pf } : null;
  };
  const refs = [
    ref("us:SPY", "S&P 500 (SPY)", spy, "USD"),
    ref("us:QQQ", "Nasdaq 100 (QQQ)", bars.get("us:QQQ"), "USD"),
    ref("us:DIA", "Dow Jones (DIA)", bars.get("us:DIA"), "USD"),
    ref("us:IWM", "Empresas chicas (IWM)", bars.get("us:IWM"), "USD"),
    panel.inUsd ? ref("panel:usd", "Panel líder en dólares", panel.indexUsd, "pts") : null,
    ref("panel:ars", "Panel líder en pesos", panel.indexArs, "pts"),
    ref("cg:BTC", "Bitcoin", bars.get("cg:BTC"), "USD"),
    ref("cg:ETH", "Ether", bars.get("cg:ETH"), "USD"),
    ref("us:GLD", "Oro (GLD)", bars.get("us:GLD"), "USD"),
    ref("us:EWZ", "Brasil (EWZ)", bars.get("us:EWZ"), "USD"),
    ref(IDX.VIX, "VIX (miedo en Wall Street)", bars.get(IDX.VIX), "pts"),
    ref(IDX.TNX, "Tasa a 10 años de EE. UU.", bars.get(IDX.TNX), "%"),
  ].filter((x): x is NonNullable<typeof x> => x !== null);

  // Sectores de EE. UU. y mapa del panel argentino (en dólares)
  const sectorsUs = US_SECTOR_ETFS.map((s) => ({ ...s, perf: perf(bars.get(`us:${s.symbol}`) ?? []) })).filter((s) => s.perf);
  const arHeat = AR_PANEL.map((x) => ({ ...x, perf: perf(panel.membersUsd.get(`ar:${x.symbol}`) ?? []) })).filter((x) => x.perf);

  // Indicador de cada acción
  const universe = [...AR_SYMBOLS, ...US_STOCK_SYMBOLS, ...Object.keys(COINS)];
  const allKeys = [...new Set([...universe, ...mine.map((m) => m.key)])];
  const signals = signalsFor(allKeys, bars, ccl, extra);
  const mineBy = new Map<string, Mine>();
  for (const m of mine) if (!mineBy.has(m.key) || m.mine === "tengo") mineBy.set(m.key, m);
  const rows: SignalRow[] = allKeys.map((key) => {
    const m = mineBy.get(key);
    const u = NAMES.get(key);
    const market: SignalRow["market"] = key.startsWith("ar:")
      ? "ar"
      : key.startsWith("us:")
        ? "us"
        : key.startsWith("cg:")
          ? "cripto"
          : m?.v.kind === "crypto"
            ? "cripto"
            : "otro";
    const s = signals.get(key) as StockSignal;
    return {
      key,
      ticker: m && !u && !key.startsWith("cg:") ? m.v.symbol : tickerOf(key),
      name: u?.name ?? (key === "cg:BTC" ? "Bitcoin" : key === "cg:ETH" ? "Ether" : (m?.v.name ?? tickerOf(key))),
      market,
      sector: u?.sector ?? (market === "cripto" ? "crypto" : sectorOf(m?.v.priceKey ?? m?.v.symbol ?? tickerOf(key), m?.v.kind)),
      unit: key.startsWith("ar:") ? (panel.inUsd ? "USD CCL" : "ARS") : key.startsWith("asset:") ? (m?.v.currency === "ARS" ? "ARS" : "USD") : "USD",
      signal: strip(s),
      mine: m?.mine ?? null,
      assetId: m?.v.id ?? null,
    };
  });
  const withData = rows.filter((r) => r.signal.score !== null);
  const count = (pred: (r: SignalRow) => boolean) => withData.filter(pred).length;
  return {
    today,
    dataDay,
    empty: !dataDay && !fngLast,
    cclOk: panel.inUsd,
    thermo: { ar: thermoAr, us: thermoUs, crypto },
    refs,
    sectorsUs,
    arHeat,
    rows,
    breadth: {
      total: withData.length,
      up: count((r) => r.signal.level === "alcista" || r.signal.level === "muy_alcista"),
      neutral: count((r) => r.signal.level === "neutral"),
      down: count((r) => r.signal.level === "bajista" || r.signal.level === "muy_bajista"),
    },
    charts: {
      panelUsd: panel.indexUsd.filter((x) => x.day >= addDays(today, -365)),
      spy: spy.filter((x) => x.day >= addDays(today, -365)),
    },
  };
}

export type MarketOverview = Awaited<ReturnType<typeof marketOverview>>;
export type { Thermometer };

// --- Ficha del indicador de un símbolo ---

const KEY_RE = /^(ar|us|cg|idx):[A-Z0-9.-]{1,20}$/;
const ASSET_RE = /^asset:[0-9a-f-]{36}$/;

/** Detalle del indicador de un símbolo: puntaje con el porqué, precio con medias, contra el mercado y parecidas. */
export async function marketSymbolDetail(ctx: Ctx, rawKey: string, opts: { today?: string } = {}) {
  assertCan(ctx, "read", "investment");
  const key = rawKey.startsWith("asset:") ? rawKey.toLowerCase() : rawKey.toUpperCase().replace(/^(AR|US|CG|IDX):/, (m) => m.toLowerCase());
  if (!KEY_RE.test(key) && !ASSET_RE.test(key)) return null;
  const today = opts.today ?? todayAR();
  const since = addDays(today, -760);
  const p = await getPortfolio(ctx, { today });
  const mine = mineOf(p).filter((m) => m.key === key);
  let asset: AssetView | null = null;
  if (key.startsWith("asset:")) {
    const id = key.slice(6);
    asset = [...p.holdings, ...p.watch, ...p.closed].find((v) => v.id === id) ?? null;
    if (!asset) return null;
  }
  const u = NAMES.get(key);
  const sector: Sector = u?.sector ?? (key.startsWith("cg:") ? "crypto" : sectorOf(asset?.priceKey ?? tickerOf(key), asset?.kind));
  const peersKeys = [...AR_PANEL, ...US_POPULAR]
    .filter((x) => x.sector === sector && x.sector !== "broad")
    .map((x) => `${x.market}:${x.symbol}`)
    .filter((k) => k !== key)
    .slice(0, 8);
  const [bars, ccl, signalHistory] = await Promise.all([
    loadBars([...new Set([key, ...AR_SYMBOLS, "us:SPY", "cg:BTC", ...peersKeys])], since),
    loadFxSeries("contadoconliqui", since),
    getDb()
      .select({ day: schema.marketSignal.day, score: schema.marketSignal.score, level: schema.marketSignal.level })
      .from(schema.marketSignal)
      .where(and(eq(schema.marketSignal.symbol, key), gte(schema.marketSignal.day, addDays(today, -120))))
      .orderBy(asc(schema.marketSignal.day)),
  ]);
  const extra = new Map<string, Bar[]>();
  if (asset) extra.set(key, (await loadAssetPrices(ctx.workspaceId, [asset.id], since)).get(asset.id) ?? []);
  const own = key.startsWith("asset:") ? (extra.get(key) ?? []) : (bars.get(key) ?? []);
  if (!own.length && !mine.length && !u && !key.startsWith("cg:")) return null;

  const panel = arPanelSeries(bars, ccl);
  const measured = key.startsWith("ar:") && panel.inUsd ? divideSeries(own, ccl) : own;
  const bench = key.startsWith("ar:")
    ? { label: panel.inUsd ? "Panel líder (en dólares)" : "Panel líder (en pesos)", series: panel.inUsd ? panel.indexUsd : panel.indexArs }
    : key.startsWith("us:") && key !== "us:SPY"
      ? { label: "S&P 500", series: bars.get("us:SPY") ?? [] }
      : key === "cg:ETH"
        ? { label: "Bitcoin", series: bars.get("cg:BTC") ?? [] }
        : null;
  const signal = stockSignal(measured, bench?.series ?? null);
  const closes = measured.map((x) => x.close);
  const s50 = sma(closes, 50);
  const s200 = sma(closes, 200);
  const from = addDays(today, -365);
  const chart = measured.map((b, i) => ({ day: b.day, value: b.close, sma50: s50[i] ?? null, sma200: s200[i] ?? null })).filter((x) => x.day >= from);
  // Contra el mercado: ambas series en base 100 desde el inicio del gráfico.
  let relative: { day: string; own: number; bench: number | null }[] = [];
  if (bench && chart.length > 1) {
    const b0 = closeAt(bench.series, (chart[0] as { day: string }).day);
    const o0 = (chart[0] as { value: number }).value;
    relative = chart.map((c) => {
      const bv = closeAt(bench.series, c.day);
      return { day: c.day, own: (c.value / o0) * 100, bench: b0 && bv ? (bv / b0) * 100 : null };
    });
  }
  const peerSignals = signalsFor(peersKeys, bars, ccl);
  const peers = peersKeys
    .map((k) => ({ key: k, ticker: tickerOf(k), name: NAMES.get(k)?.name ?? tickerOf(k), signal: strip(peerSignals.get(k) as StockSignal) }))
    .filter((x) => x.signal.score !== null)
    .sort((a, b) => (b.signal.score ?? 0) - (a.signal.score ?? 0));
  return {
    key,
    ticker: asset ? asset.symbol : tickerOf(key),
    name: u?.name ?? asset?.name ?? (key === "cg:BTC" ? "Bitcoin" : key === "cg:ETH" ? "Ether" : tickerOf(key)),
    sector,
    sectorLabel: SECTOR_LABEL[sector],
    market: key.startsWith("ar:") ? "ar" : key.startsWith("us:") ? "us" : key.startsWith("cg:") ? "cripto" : "otro",
    unit: key.startsWith("ar:") ? (panel.inUsd ? "USD CCL" : "ARS") : asset?.currency === "ARS" ? "ARS" : "USD",
    priceArs: key.startsWith("ar:") ? (own.at(-1)?.close ?? null) : null,
    signal,
    perf: perf(measured),
    chart,
    relative,
    benchLabel: bench?.label ?? null,
    peers,
    signalHistory: signalHistory.map((r) => ({ day: r.day, score: Number(r.score ?? 0), level: r.level })),
    mine: mine.map((m) => ({ assetId: m.v.id, symbol: m.v.symbol, mine: m.mine })),
    asset: asset ? { id: asset.id, symbol: asset.symbol } : null,
  };
}

export type MarketSymbolDetail = NonNullable<Awaited<ReturnType<typeof marketSymbolDetail>>>;

// --- Análisis de la cartera ---

/** Exposición real a la moneda: CEDEARs, acciones de afuera y cripto siguen al dólar aunque se paguen en pesos. */
export function currencyExposure(kind: string, currency: string): "Dólar" | "Peso" {
  if (kind === "cedear" || kind === "stock_us" || kind === "etf" || kind === "crypto") return "Dólar";
  return currency === "USD" ? "Dólar" : "Peso";
}

const REGION: Record<string, string> = {
  stock_ar: "Argentina",
  bond: "Argentina",
  cedear: "EE. UU. y el mundo",
  stock_us: "EE. UU. y el mundo",
  etf: "EE. UU. y el mundo",
  crypto: "Cripto",
  fci: "Argentina",
  fixed_term: "Argentina",
  cash: "Liquidez",
  other: "Otro",
};

const divCache = new Map<string, { at: number; value: { day: string; amount: number }[] | null }>();
async function dividendsOf(symbol: string, fetchImpl: typeof fetch) {
  if (disabled()) return null;
  const hit = divCache.get(symbol);
  if (hit && Date.now() - hit.at < 24 * 3_600_000) return hit.value;
  const value = await fetchDividends(symbol, fetchImpl).catch(() => null);
  divCache.set(symbol, { at: Date.now(), value });
  return value;
}

const MONTHS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

/** Rendimiento de cada mes (fracción) a partir de un índice diario: { año → 12 meses + total del año }. */
export function monthlyReturns(index: Bar[]) {
  const ends = new Map<string, number>();
  for (const b of index) ends.set(b.day.slice(0, 7), b.close);
  const months = [...ends.keys()].sort();
  const out = new Map<string, (number | null)[]>();
  let prev: number | null = index[0]?.close ?? null;
  for (const m of months) {
    const y = m.slice(0, 4);
    const row = out.get(y) ?? Array<number | null>(13).fill(null);
    const v = ends.get(m) as number;
    if (prev) row[Number(m.slice(5, 7)) - 1] = v / prev - 1;
    prev = v;
    out.set(y, row);
  }
  for (const [y, row] of out) {
    const vals = row.slice(0, 12).filter((x): x is number => x !== null);
    row[12] = vals.length ? vals.reduce((a, r) => a * (1 + r), 1) - 1 : null;
    out.set(y, row);
  }
  return { months: MONTHS, years: [...out.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([year, values]) => ({ year, values })) };
}

/**
 * Análisis profundo de la cartera: evolución en dólares, rendimiento real (ponderado por tiempo) contra el S&P 500,
 * el panel líder, Bitcoin y el oro; en pesos contra la inflación y el dólar; riesgo, concentración, exposición real
 * (moneda, región, sector, tipo, broker), correlación, chequeo de salud, dividendos y rendimiento mes a mes.
 */
export async function portfolioAnalysis(ctx: Ctx, opts: { period?: PeriodKey; today?: string; fetchImpl?: typeof fetch } = {}) {
  assertCan(ctx, "read", "investment");
  const today = opts.today ?? todayAR();
  const period: PeriodKey = opts.period ?? "1a";
  const [p, { assets, byAsset }] = await Promise.all([getPortfolio(ctx, { today }), loadInvest(ctx)]);
  const owned = assets.filter((a) => !a.watch && (byAsset.get(a.id)?.length ?? 0) > 0);
  const firstTx = owned
    .flatMap((a) => (byAsset.get(a.id) ?? []).map((t) => t.date))
    .sort()
    .at(0);
  if (!firstTx) return { empty: true as const, today };

  const histSince = addDays(firstTx, -10);
  const [prices, mep] = await Promise.all([
    loadAssetPrices(
      ctx.workspaceId,
      owned.map((a) => a.id),
      histSince,
    ),
    loadFxSeries("bolsa", addDays(histSince, -30)),
  ]);
  const pa: PaAsset[] = owned.map((a) => ({
    id: a.id,
    symbol: a.symbol,
    kind: a.kind,
    currency: a.currency,
    pricePer: a.pricePer,
    txs: (byAsset.get(a.id) ?? []).map(asTx),
    prices: prices.get(a.id) ?? [],
  }));
  const history = portfolioHistory(pa, mep, { to: today });
  const twr = twrIndex(history);
  const start = periodStart(period, today, firstTx);
  const inPeriod = twr.filter((x) => x.day >= start);
  const base = inPeriod[0]?.close ?? 100;
  const index = inPeriod.map((x) => ({ day: x.day, close: (x.close / base) * 100 }));
  const benchSince = addDays(start, -7);
  const [bars, ccl, infl] = await Promise.all([
    loadBars([...AR_SYMBOLS, "us:SPY", "cg:BTC", "us:GLD"], benchSince),
    loadFxSeries("contadoconliqui", benchSince),
    loadEcon("inflacion", addDays(start, -40)),
  ]);
  const panel = arPanelSeries(bars, ccl);
  const rebase = (s: Bar[]) => {
    if (!index.length) return [];
    const b0 = closeAt(s, (index[0] as Bar).day);
    return b0 ? index.map((x) => ({ day: x.day, close: ((closeAt(s, x.day) ?? b0) / b0) * 100 })) : [];
  };
  const benches = [
    { key: "spy", label: "S&P 500", color: "#5F7FA0", series: rebase(bars.get("us:SPY") ?? []) },
    { key: "panel", label: "Panel líder (USD)", color: "#B7791F", series: panel.inUsd ? rebase(panel.indexUsd) : [] },
    { key: "btc", label: "Bitcoin", color: "#C2703D", series: rebase(bars.get("cg:BTC") ?? []) },
    { key: "gld", label: "Oro", color: "#8C6A4F", series: rebase(bars.get("us:GLD") ?? []) },
  ].filter((b) => b.series.length > 1);
  const ret = index.length > 1 ? (index.at(-1) as Bar).close / 100 - 1 : null;
  const vsBenches = benches.map((b) => ({ key: b.key, label: b.label, ret: (b.series.at(-1) as Bar).close / 100 - 1 }));

  // En pesos: rendimiento en pesos (con el MEP) contra la inflación y el dólar del período.
  const endDay = index.at(-1)?.day ?? today;
  const startDay = index[0]?.day ?? start;
  const mepStart = closeAt(mep, startDay);
  const mepEnd = closeAt(mep, endDay);
  const mepChange = mepStart && mepEnd ? mepEnd / mepStart - 1 : null;
  const inflMonths = infl.filter((x) => x.day > startDay.slice(0, 7) && x.day <= endDay);
  const inflation = inflMonths.length ? inflMonths.reduce((a, x) => a * (1 + x.close / 100), 1) - 1 : null;
  const arsReturn = ret !== null && mepChange !== null ? (1 + ret) * (1 + mepChange) - 1 : null;

  const risk = riskStats(index, rebase(bars.get("us:SPY") ?? []));
  const risk1y = riskStats(twr.filter((x) => x.day >= addDays(today, -365)));
  const spy1y = changeBetween(bars.get("us:SPY") ?? [], addDays(today, -365));
  const twr1y = changeBetween(twr, addDays(today, -365));

  // Posiciones de hoy
  const holdings = p.holdings.filter((v) => (v.valueUsd ?? 0) > 0);
  const total = holdings.reduce((a, v) => a + (v.valueUsd ?? 0), 0);
  const conc = concentration(holdings.map((v) => ({ key: v.id, label: v.symbol, value: v.valueUsd ?? 0 })));
  const exposure = {
    moneda: shareBy(
      holdings,
      (v) => currencyExposure(v.kind, v.currency),
      (v) => v.valueUsd ?? 0,
    ),
    region: shareBy(
      holdings,
      (v) => REGION[v.kind] ?? "Otro",
      (v) => v.valueUsd ?? 0,
    ),
    sector: shareBy(
      holdings,
      (v) => SECTOR_LABEL[sectorOf(v.priceKey ?? v.symbol, v.kind)],
      (v) => v.valueUsd ?? 0,
    ),
    tipo: shareBy(
      holdings,
      (v) => v.kind,
      (v) => v.valueUsd ?? 0,
    ),
    broker: shareBy(
      holdings,
      (v) => v.broker?.trim() || "Sin broker",
      (v) => v.valueUsd ?? 0,
    ),
  };
  const pct = (pred: (v: AssetView) => boolean) => (total ? (holdings.filter(pred).reduce((a, v) => a + (v.valueUsd ?? 0), 0) / total) * 100 : 0);
  const driftMax = p.allocation.reduce<number | null>((m, r) => (r.drift === null ? m : Math.max(m ?? 0, Math.abs(r.drift))), null);
  const stale = (v: AssetView) => v.priceSource === "manual" && (!v.lastPriceAt || Date.now() - v.lastPriceAt.getTime() > 30 * 86_400_000);
  const health = portfolioHealth({
    totalUsd: total,
    positions: holdings.map((v) => ({
      label: v.symbol,
      pct: v.weight ?? 0,
      kind: v.kind,
      currency: v.currency,
      hasPlan: !!(v.thesisMd || v.targetPrice || v.stopPrice),
      unrealizedPct: v.position.unrealizedPct,
      stale: stale(v),
    })),
    effectiveN: conc.effectiveN,
    arsPct: pct((v) => currencyExposure(v.kind, v.currency) === "Peso" && v.kind !== "cash"),
    cashPct: pct((v) => v.kind === "cash" || v.kind === "fixed_term"),
    cryptoPct: pct((v) => v.kind === "crypto"),
    driftMax,
    vol: risk1y.vol,
    vsBench1y: twr1y !== null && spy1y !== null ? twr1y - spy1y : null,
  });

  // Correlación entre las posiciones más grandes (último año, en dólares).
  const yearAgo = addDays(today, -365);
  const top = holdings
    .filter((v) => v.kind !== "cash" && v.kind !== "fixed_term")
    .slice(0, 8)
    .map((v) => {
      const s = (prices.get(v.id) ?? []).filter((x) => x.day >= yearAgo);
      return { key: v.id, label: v.symbol, bars: v.currency === "ARS" ? divideSeries(s, mep) : s };
    })
    .filter((s) => s.bars.length >= 40);
  const corr = top.length >= 2 ? correlationMatrix(top, yearAgo) : null;

  // Dividendos: cobrados (registrados) y estimados por la historia de pagos de cada acción de EE. UU.
  const yearAgoTx = addDays(today, -365);
  const received = owned
    .flatMap((a) =>
      (byAsset.get(a.id) ?? [])
        .filter((t) => (t.kind === "dividend" || t.kind === "interest") && t.date > yearAgoTx)
        .map((t) => ({ symbol: a.symbol, currency: a.currency, day: t.date, amount: Number(t.amount ?? 0) })),
    )
    .sort((a, b) => b.day.localeCompare(a.day));
  const receivedUsd = received.reduce((s, r) => s + (r.currency === "USD" ? r.amount : mepEnd ? r.amount / mepEnd : 0), 0);
  const usLike = holdings.filter((v) => ["cedear", "stock_us", "etf"].includes(v.kind)).slice(0, 15);
  const usBars = await loadBars(
    usLike.map((v) => marketSymbolOf(v)).filter((k) => k.startsWith("us:")),
    addDays(today, -10),
  );
  const estimates = (
    await Promise.all(
      usLike.map(async (v) => {
        const k = marketSymbolOf(v);
        if (!k.startsWith("us:")) return null;
        const divs = await dividendsOf(k.slice(3), opts.fetchImpl ?? fetch);
        if (!divs?.length) return null;
        const prof = dividendProfile(divs, today);
        const px = usBars.get(k)?.at(-1)?.close ?? null;
        if (!prof.perYear || !px) return null;
        const yieldPct = (prof.perYear / px) * 100;
        return { symbol: v.symbol, ticker: k.slice(3), yieldPct, annualUsd: ((v.valueUsd ?? 0) * yieldPct) / 100, frequency: prof.frequency, next: prof.next };
      }),
    )
  ).filter((x): x is NonNullable<typeof x> => x !== null);

  return {
    empty: false as const,
    today,
    period,
    periods: PERIODS,
    firstTx,
    start: startDay,
    valueUsd: total,
    ret,
    index,
    benches,
    vsBenches,
    ars: { ret: arsReturn, inflation, mep: mepChange, mepNow: mepEnd },
    evolution: history.filter((x) => x.day >= start).map((x) => ({ day: x.day, value: x.value, invested: x.invested })),
    risk,
    risk1y,
    concentration: conc,
    exposure,
    health,
    corr,
    dividends: { received, receivedUsd, estimates, estimatedUsd: estimates.reduce((a, e) => a + e.annualUsd, 0) },
    monthly: monthlyReturns(twr),
    holdings: holdings.map((v) => ({ id: v.id, symbol: v.symbol, kind: v.kind as InvestKind, weight: v.weight ?? 0, valueUsd: v.valueUsd ?? 0 })),
    /** Aporte promedio por mes del último año (para el simulador). */
    monthlyContribution: history.filter((x) => x.day >= yearAgo).reduce((a, x) => a + x.flow, 0) / 12,
  };
}

export type PortfolioAnalysis = Extract<Awaited<ReturnType<typeof portfolioAnalysis>>, { empty: false }>;

/** Punto de partida del simulador: valor de hoy, aporte promedio y la volatilidad real de la cartera. */
export async function simulatorSeed(ctx: Ctx, opts: { today?: string } = {}) {
  assertCan(ctx, "read", "investment");
  const today = opts.today ?? todayAR();
  const p = await getPortfolio(ctx, { today });
  const [{ assets, byAsset }] = await Promise.all([loadInvest(ctx)]);
  const yearAgo = addDays(today, -365);
  let flows = 0;
  for (const a of assets.filter((x) => !x.watch))
    for (const t of byAsset.get(a.id) ?? [])
      if (t.date > yearAgo && (t.kind === "buy" || t.kind === "sell")) {
        const amount = ((Number(t.quantity) * Number(t.price)) / a.pricePer) * (t.kind === "buy" ? 1 : -1);
        flows += a.currency === "USD" ? amount : p.fx ? amount / p.fx.rate : 0;
      }
  return { valueUsd: p.totals.valueUsd, monthlyUsd: Math.max(0, flows / 12), empty: p.empty };
}

/** Lo último guardado del indicador para un símbolo (para MCP y avisos). */
export async function latestSignal(symbol: string) {
  const [r] = await getDb().select().from(schema.marketSignal).where(eq(schema.marketSignal.symbol, symbol)).orderBy(desc(schema.marketSignal.day)).limit(1);
  return r ?? null;
}
