import type { Candle, TfKey } from "@agencyos/core/trading/candles";
import { CURRENCIES, type Currency } from "@agencyos/core/trading/instruments";
import { z } from "zod";

/**
 * Proveedores reales y gratuitos (verificados 09/12/2026, docs/DATA_SOURCES.md). Todo con tiempo límite.
 * - Binance (data-api.binance.vision): velas de cripto con volumen comprador, cotización y compra/venta en vivo.
 * - Frankfurter (BCE): tipos de referencia diarios (no operados, sin compra/venta).
 * - FRED: series diarias y mensuales publicadas (CSV público sin clave).
 * - CFTC (Socrata): informe de compromisos de los operadores (Legacy, futuros).
 * - RSS de la Fed y del BCE: comunicados oficiales.
 * Con `TRADING_PROVIDERS_DISABLED=1` no se sale a internet (pruebas y e2e).
 */

export const providersDisabled = () => process.env.TRADING_PROVIDERS_DISABLED === "1";
const binanceBase = () => process.env.TRADING_BINANCE_URL ?? "https://data-api.binance.vision";
const frankBase = () => process.env.TRADING_FRANKFURTER_URL ?? "https://api.frankfurter.dev";
const fredBase = () => process.env.TRADING_FRED_URL ?? "https://fred.stlouisfed.org";
const cftcBase = () => process.env.TRADING_CFTC_URL ?? "https://publicreporting.cftc.gov";

const HEADERS = { "user-agent": "AGENCYOS/1.0 (uso personal)", accept: "application/json, text/csv, application/xml, */*" };

export class ProviderError extends Error {}

async function get(url: string, fetchImpl: typeof fetch, timeout = 15_000): Promise<Response> {
  if (providersDisabled()) throw new ProviderError("Proveedores desactivados en este entorno");
  let res: Response;
  try {
    res = await fetchImpl(url, { signal: AbortSignal.timeout(timeout), headers: HEADERS });
  } catch (e) {
    throw new ProviderError(`${new URL(url).host} no respondió (${(e as Error).message})`);
  }
  if (!res.ok) throw new ProviderError(`${new URL(url).host} respondió ${res.status}`);
  return res;
}

// --- Binance ---

const BINANCE_INTERVAL: Partial<Record<TfKey, string>> = {
  "1s": "1s",
  "1m": "1m",
  "3m": "3m",
  "5m": "5m",
  "15m": "15m",
  "30m": "30m",
  "1h": "1h",
  "2h": "2h",
  "4h": "4h",
  "1D": "1d",
  "1W": "1w",
  "1M": "1M",
};

const kline = z.tuple([
  z.number(),
  z.string(),
  z.string(),
  z.string(),
  z.string(),
  z.string(),
  z.number(),
  z.string(),
  z.number(),
  z.string(),
  z.string(),
  z.string(),
]);

/**
 * Velas de Binance. `closedOnly` descarta la vela en formación (la última si su cierre es futuro).
 * Devuelve hasta `limit` (máx. 1000) desde `startTime` o las últimas si no se indica.
 */
export async function fetchBinanceKlines(
  symbol: string,
  tf: TfKey,
  opts: { startTime?: number; endTime?: number; limit?: number; now?: number } = {},
  fetchImpl: typeof fetch = fetch,
): Promise<{ candles: Candle[]; formingFrom: number | null }> {
  const interval = BINANCE_INTERVAL[tf];
  if (!interval) throw new ProviderError(`Binance no tiene velas de ${tf}`);
  const q = new URLSearchParams({ symbol, interval, limit: String(Math.min(opts.limit ?? 1000, 1000)) });
  if (opts.startTime != null) q.set("startTime", String(opts.startTime));
  if (opts.endTime != null) q.set("endTime", String(opts.endTime));
  const data = z.array(kline).parse(await (await get(`${binanceBase()}/api/v3/klines?${q}`, fetchImpl)).json());
  const now = opts.now ?? Date.now();
  let formingFrom: number | null = null;
  const candles = data.map((k) => {
    if (k[6] > now) formingFrom = k[0];
    return { t: k[0], o: Number(k[1]), h: Number(k[2]), l: Number(k[3]), c: Number(k[4]), v: Number(k[5]), bv: Number(k[9]) };
  });
  return { candles, formingFrom };
}

const ticker = z.object({
  symbol: z.string(),
  lastPrice: z.string(),
  priceChange: z.string(),
  priceChangePercent: z.string(),
  highPrice: z.string(),
  lowPrice: z.string(),
  volume: z.string(),
  quoteVolume: z.string(),
  bidPrice: z.string(),
  askPrice: z.string(),
  closeTime: z.number(),
});

export type LiveQuote = {
  symbol: string;
  last: number;
  change: number;
  changePct: number;
  high: number;
  low: number;
  volume: number;
  quoteVolume: number;
  bid: number | null;
  ask: number | null;
  /** Momento del dato según el proveedor (ms UTC). */
  at: number;
};

/** Cotización de las últimas 24 h con compra/venta (Binance, varios símbolos en un pedido). */
export async function fetchBinanceTickers(symbols: string[], fetchImpl: typeof fetch = fetch): Promise<LiveQuote[]> {
  if (!symbols.length) return [];
  const q = encodeURIComponent(JSON.stringify(symbols));
  const data = z.array(ticker).parse(await (await get(`${binanceBase()}/api/v3/ticker/24hr?symbols=${q}`, fetchImpl)).json());
  return data.map((t) => ({
    symbol: t.symbol,
    last: Number(t.lastPrice),
    change: Number(t.priceChange),
    changePct: Number(t.priceChangePercent),
    high: Number(t.highPrice),
    low: Number(t.lowPrice),
    volume: Number(t.volume),
    quoteVolume: Number(t.quoteVolume),
    bid: Number(t.bidPrice) || null,
    ask: Number(t.askPrice) || null,
    at: t.closeTime,
  }));
}

const depth = z.object({ lastUpdateId: z.number(), bids: z.array(z.tuple([z.string(), z.string()])), asks: z.array(z.tuple([z.string(), z.string()])) });

/** Profundidad del libro (Binance, hasta 100 niveles). Solo para cripto: para futuros de CME no hay fuente gratuita. */
export async function fetchBinanceDepth(symbol: string, limit = 50, fetchImpl: typeof fetch = fetch) {
  const d = depth.parse(await (await get(`${binanceBase()}/api/v3/depth?symbol=${symbol}&limit=${limit}`, fetchImpl)).json());
  return {
    at: Date.now(),
    bids: d.bids.map(([p, q]) => ({ price: Number(p), qty: Number(q) })),
    asks: d.asks.map(([p, q]) => ({ price: Number(p), qty: Number(q) })),
  };
}

const aggTrade = z.object({ a: z.number(), p: z.string(), q: z.string(), T: z.number(), m: z.boolean() });

/** Últimas operaciones (tiempo y ventas). `m` = el comprador era el que dejó la orden (o sea, golpeó un vendedor). */
export async function fetchBinanceTrades(symbol: string, limit = 100, fetchImpl: typeof fetch = fetch) {
  const d = z.array(aggTrade).parse(await (await get(`${binanceBase()}/api/v3/aggTrades?symbol=${symbol}&limit=${limit}`, fetchImpl)).json());
  return d.map((x) => ({ id: x.a, price: Number(x.p), qty: Number(x.q), t: x.T, side: x.m ? ("venta" as const) : ("compra" as const) }));
}

// --- Frankfurter (BCE) ---

const frankSeries = z.object({ base: z.string(), rates: z.record(z.string(), z.record(z.string(), z.number())) });

/**
 * Tipos de referencia del BCE con base USD para las 8 monedas, por día hábil. Devuelve por fecha cuántas unidades de
 * cada moneda vale 1 USD (USD = 1).
 */
export async function fetchEcbRates(from: string, to: string | null, fetchImpl: typeof fetch = fetch): Promise<Map<string, Record<Currency, number>>> {
  const symbols = CURRENCIES.filter((c) => c !== "USD").join(",");
  const range = `${from}..${to ?? ""}`;
  const d = frankSeries.parse(await (await get(`${frankBase()}/v1/${range}?base=USD&symbols=${symbols}`, fetchImpl, 30_000)).json());
  const out = new Map<string, Record<Currency, number>>();
  for (const [day, r] of Object.entries(d.rates)) {
    const row = { USD: 1 } as Record<Currency, number>;
    let ok = true;
    for (const c of CURRENCIES) {
      if (c === "USD") continue;
      const v = r[c];
      if (typeof v !== "number" || v <= 0) ok = false;
      else row[c] = v;
    }
    if (ok) out.set(day, row);
  }
  return out;
}

/** Precio de BASE/QUOTE a partir de las cotizaciones contra el dólar (cuántos QUOTE por 1 BASE). */
export const crossRate = (r: Record<Currency, number>, base: Currency, quote: Currency) => r[quote] / r[base];

// --- FRED ---

/** Serie de FRED desde el CSV público (sin clave). Las observaciones vacías («.») se saltean. */
export async function fetchFredSeries(code: string, from: string | null, fetchImpl: typeof fetch = fetch): Promise<{ day: string; value: number }[]> {
  const q = new URLSearchParams({ id: code });
  if (from) q.set("cosd", from);
  const text = await (await get(`${fredBase()}/graph/fredgraph.csv?${q}`, fetchImpl, 30_000)).text();
  const lines = text.trim().split(/\r?\n/);
  const head = (lines[0] ?? "").toLowerCase();
  if (!head.includes("date")) throw new ProviderError(`FRED devolvió un formato inesperado para ${code}`);
  const out: { day: string; value: number }[] = [];
  for (const line of lines.slice(1)) {
    const [day, raw] = line.split(",");
    const v = Number(raw);
    if (day && /^\d{4}-\d{2}-\d{2}$/.test(day) && raw !== "." && Number.isFinite(v)) out.push({ day, value: v });
  }
  return out;
}

// --- CFTC (COT Legacy, solo futuros) ---

const cotRow = z.object({
  report_date_as_yyyy_mm_dd: z.string(),
  cftc_contract_market_code: z.string(),
  market_and_exchange_names: z.string(),
  open_interest_all: z.string().optional(),
  noncomm_positions_long_all: z.string().optional(),
  noncomm_positions_short_all: z.string().optional(),
  comm_positions_long_all: z.string().optional(),
  comm_positions_short_all: z.string().optional(),
  nonrept_positions_long_all: z.string().optional(),
  nonrept_positions_short_all: z.string().optional(),
});

export type CotRow = {
  code: string;
  reportDate: string;
  market: string;
  openInterest: number | null;
  commLong: number | null;
  commShort: number | null;
  noncommLong: number | null;
  noncommShort: number | null;
  nonreptLong: number | null;
  nonreptShort: number | null;
};

const n = (s: string | undefined) => (s == null || s === "" ? null : Number(s));

export async function fetchCot(codes: string[], from: string, fetchImpl: typeof fetch = fetch): Promise<CotRow[]> {
  if (!codes.length) return [];
  const where = `cftc_contract_market_code in(${codes.map((c) => `'${c.replace(/[^0-9A-Z]/g, "")}'`).join(",")}) AND report_date_as_yyyy_mm_dd >= '${from}T00:00:00'`;
  const data: z.infer<typeof cotRow>[] = [];
  for (let page = 0; page < 10; page++) {
    const q = new URLSearchParams({
      $where: where,
      $order: "report_date_as_yyyy_mm_dd DESC, cftc_contract_market_code",
      $limit: "5000",
      $offset: String(page * 5000),
    });
    const rows = z.array(cotRow).parse(await (await get(`${cftcBase()}/resource/6dca-aqww.json?${q}`, fetchImpl, 30_000)).json());
    data.push(...rows);
    if (rows.length < 5000) break;
  }
  return data.map((r) => ({
    code: r.cftc_contract_market_code,
    reportDate: r.report_date_as_yyyy_mm_dd.slice(0, 10),
    market: r.market_and_exchange_names,
    openInterest: n(r.open_interest_all),
    commLong: n(r.comm_positions_long_all),
    commShort: n(r.comm_positions_short_all),
    noncommLong: n(r.noncomm_positions_long_all),
    noncommShort: n(r.noncomm_positions_short_all),
    nonreptLong: n(r.nonrept_positions_long_all),
    nonreptShort: n(r.nonrept_positions_short_all),
  }));
}

// --- RSS oficiales ---

export const NEWS_FEEDS = [
  {
    source: "fed",
    label: "Reserva Federal (política monetaria)",
    url: () => process.env.TRADING_FED_RSS ?? "https://www.federalreserve.gov/feeds/press_monetary.xml",
  },
  {
    source: "fed_speech",
    label: "Reserva Federal (discursos)",
    url: () => process.env.TRADING_FED_SPEECH_RSS ?? "https://www.federalreserve.gov/feeds/speeches.xml",
  },
  { source: "ecb", label: "Banco Central Europeo", url: () => process.env.TRADING_ECB_RSS ?? "https://www.ecb.europa.eu/rss/press.html" },
] as const;

const decode = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();

export type FeedItem = { guid: string; title: string; url: string | null; publishedAt: Date | null };

/** Lee un RSS 2.0 sin ejecutar nada de lo que trae (solo texto). */
export function parseRss(xml: string): FeedItem[] {
  const out: FeedItem[] = [];
  for (const m of xml.matchAll(/<item\b[\s\S]*?<\/item>/g)) {
    const it = m[0];
    const pick = (tag: string) => it.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`))?.[1];
    const title = decode(pick("title") ?? "");
    const link = decode(pick("link") ?? "");
    const guid = decode(pick("guid") ?? "") || link || title;
    const pub = pick("pubDate");
    const d = pub ? new Date(decode(pub)) : null;
    if (title)
      out.push({
        guid: guid.slice(0, 500),
        title: title.slice(0, 500),
        url: /^https:\/\//.test(link) ? link.slice(0, 1000) : null,
        publishedAt: d && !Number.isNaN(d.getTime()) ? d : null,
      });
  }
  return out;
}

export async function fetchFeed(url: string, fetchImpl: typeof fetch = fetch): Promise<FeedItem[]> {
  return parseRss(await (await get(url, fetchImpl)).text());
}

/** Clasificación por palabras (sin IA): solo orienta, no interpreta. */
export function classifyNews(title: string): "monetaria" | "regulacion" | "macro" | "discurso" | "otros" {
  const t = title.toLowerCase();
  if (/\b(speech|remarks|testimony|interview|discurso)\b/.test(t)) return "discurso";
  if (/\b(rate|monetary|fomc|policy decision|interest|tasas?|balance sheet)\b/.test(t)) return "monetaria";
  if (/\b(regulat|supervis|bank capital|enforcement|sanction|rule)\b/.test(t)) return "regulacion";
  if (/\b(inflation|economic|projections|employment|gdp|growth|outlook)\b/.test(t)) return "macro";
  return "otros";
}
