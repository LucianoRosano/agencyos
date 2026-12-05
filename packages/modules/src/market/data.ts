import { type DailyPoint, todayAR } from "@agencyos/core";
import { z } from "zod";

/**
 * Fuentes públicas y gratis del mercado (solo lectura, sin cuenta):
 * - data912 (https://data912.com): historial diario de acciones argentinas (BYMA, en pesos) y de EE. UU. (incluye ETFs),
 *   y los paneles en vivo de BYMA y EE. UU.
 * - Yahoo Finance (gráfico público, sin garantía): VIX, tasa a 10 años, cotización en vivo de ETFs y dividendos.
 * - CoinGecko: historial de Bitcoin y Ether.
 * - alternative.me: índice de miedo y codicia cripto (pide citar la fuente al lado del dato).
 * Todo con tiempo límite; si una fuente falla, se sigue con las demás.
 */

export const disabled = () => process.env.INVEST_PRICES_DISABLED === "1";
const d912Base = () => process.env.INVEST_DATA912_URL ?? "https://data912.com";
const cgBase = () => process.env.INVEST_COINGECKO_URL ?? "https://api.coingecko.com/api/v3";
const yahooBase = () => process.env.MARKET_YAHOO_URL ?? "https://query1.finance.yahoo.com";
const fngBase = () => process.env.MARKET_FNG_URL ?? "https://api.alternative.me";

const UA = { "user-agent": "Mozilla/5.0 (AGENCYOS)", accept: "application/json" };

async function getJson(url: string, fetchImpl: typeof fetch, timeout = 15_000): Promise<unknown> {
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(timeout), headers: UA });
  if (!res.ok) throw new Error(`${new URL(url).host} respondió ${res.status}`);
  return res.json();
}

/** Símbolo de data912 para EE. UU. (Berkshire es BRK.B, no BRK-B). */
export const d912UsSymbol = (s: string) => s.toUpperCase().replace("-", ".");

const usaHist = z.object({ dates: z.array(z.string()), prices: z.array(z.number().nullable()) });
const arHist = z.array(z.object({ date: z.string(), c: z.number().nullable().optional(), v: z.number().nullable().optional() }));

/** Historial diario de una acción o ETF de EE. UU. (en dólares). */
export async function fetchUsBars(symbol: string, fetchImpl: typeof fetch = fetch): Promise<DailyPoint[]> {
  const d = usaHist.parse(await getJson(`${d912Base()}/historical/usa_stocks/${encodeURIComponent(d912UsSymbol(symbol))}`, fetchImpl));
  return d.dates
    .map((day, i) => ({ day: day.slice(0, 10), close: d.prices[i] ?? 0 }))
    .filter((p) => p.close > 0)
    .sort((a, b) => a.day.localeCompare(b.day));
}

/** Historial diario de una acción argentina (en pesos, BYMA). */
export async function fetchArBars(symbol: string, fetchImpl: typeof fetch = fetch): Promise<DailyPoint[]> {
  return arHist
    .parse(await getJson(`${d912Base()}/historical/stocks/${encodeURIComponent(symbol.toUpperCase())}`, fetchImpl))
    .filter((r) => (r.c ?? 0) > 0)
    .map((r) => ({ day: r.date.slice(0, 10), close: r.c as number, volume: r.v ?? null }))
    .sort((a, b) => a.day.localeCompare(b.day));
}

const yahooChart = z.object({
  chart: z.object({
    result: z
      .array(
        z.object({
          meta: z.object({ regularMarketPrice: z.number().nullable().optional() }).passthrough(),
          timestamp: z.array(z.number()).optional(),
          indicators: z.object({ quote: z.array(z.object({ close: z.array(z.number().nullable()).optional() })) }).optional(),
          events: z.object({ dividends: z.record(z.string(), z.object({ amount: z.number(), date: z.number() })).optional() }).optional(),
        }),
      )
      .nullable(),
  }),
});

/** Historial diario de Yahoo (índices como ^VIX o ^TNX). */
export async function fetchYahooBars(symbol: string, range = "2y", fetchImpl: typeof fetch = fetch): Promise<DailyPoint[]> {
  const d = yahooChart.parse(await getJson(`${yahooBase()}/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=1d`, fetchImpl));
  const r = d.chart.result?.[0];
  if (!r?.timestamp) return [];
  const closes = r.indicators?.quote[0]?.close ?? [];
  const out = new Map<string, DailyPoint>();
  r.timestamp.forEach((t, i) => {
    const c = closes[i];
    if (c && c > 0) out.set(todayAR(new Date(t * 1000)), { day: todayAR(new Date(t * 1000)), close: c });
  });
  return [...out.values()].sort((a, b) => a.day.localeCompare(b.day));
}

/** Dividendos pagados (por acción, en dólares) de los últimos 2 años, según Yahoo. */
export async function fetchDividends(symbol: string, fetchImpl: typeof fetch = fetch): Promise<{ day: string; amount: number }[]> {
  const d = yahooChart.parse(await getJson(`${yahooBase()}/v8/finance/chart/${encodeURIComponent(symbol)}?range=2y&interval=1mo&events=div`, fetchImpl));
  const divs = d.chart.result?.[0]?.events?.dividends ?? {};
  return Object.values(divs)
    .map((x) => ({ day: todayAR(new Date(x.date * 1000)), amount: x.amount }))
    .sort((a, b) => a.day.localeCompare(b.day));
}

const spark = z.object({
  spark: z.object({
    result: z
      .array(
        z.object({
          symbol: z.string(),
          response: z.array(
            z.object({ meta: z.object({ regularMarketPrice: z.number().nullable().optional(), regularMarketTime: z.number().optional() }).passthrough() }),
          ),
        }),
      )
      .nullable(),
  }),
});

/** Último precio de varios símbolos de Yahoo (ETFs en vivo). Hasta 20 por pedido. */
export async function fetchYahooQuotes(symbols: string[], fetchImpl: typeof fetch = fetch): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  for (let i = 0; i < symbols.length; i += 20) {
    const chunk = symbols.slice(i, i + 20);
    const d = spark.parse(await getJson(`${yahooBase()}/v7/finance/spark?symbols=${chunk.map(encodeURIComponent).join(",")}&range=1d&interval=1d`, fetchImpl));
    for (const r of d.spark.result ?? []) {
      const p = r.response[0]?.meta.regularMarketPrice;
      if (p && p > 0) out.set(r.symbol.toUpperCase(), p);
    }
  }
  return out;
}

const live = z.array(z.object({ symbol: z.string(), c: z.number().nullable().optional(), v: z.number().nullable().optional() }));

/** Panel en vivo de data912: `arg_stocks` (pesos) o `usa_stocks` (dólares). Símbolo → último precio. */
export async function fetchLivePanel(panel: "arg_stocks" | "usa_stocks", fetchImpl: typeof fetch = fetch): Promise<Map<string, number>> {
  const rows = live.parse(await getJson(`${d912Base()}/live/${panel}`, fetchImpl));
  const out = new Map<string, number>();
  for (const r of rows) if (r.c && r.c > 0) out.set(r.symbol.toUpperCase(), r.c);
  return out;
}

/** Historial diario de una cripto en dólares (CoinGecko, último año). */
export async function fetchCoinBars(id: string, fetchImpl: typeof fetch = fetch): Promise<DailyPoint[]> {
  const d = z
    .object({ prices: z.array(z.tuple([z.number(), z.number()])) })
    .parse(await getJson(`${cgBase()}/coins/${encodeURIComponent(id)}/market_chart?vs_currency=usd&days=365&interval=daily`, fetchImpl));
  const out = new Map<string, DailyPoint>();
  for (const [t, p] of d.prices) if (p > 0) out.set(todayAR(new Date(t)), { day: todayAR(new Date(t)), close: p });
  return [...out.values()].sort((a, b) => a.day.localeCompare(b.day));
}

/** Índice de miedo y codicia cripto (alternative.me), por día. */
export async function fetchCryptoFng(limit = 400, fetchImpl: typeof fetch = fetch): Promise<DailyPoint[]> {
  const d = z
    .object({ data: z.array(z.object({ value: z.string(), timestamp: z.string() })) })
    .parse(await getJson(`${fngBase()}/fng/?limit=${limit}`, fetchImpl));
  return d.data
    .map((x) => ({ day: todayAR(new Date(Number(x.timestamp) * 1000)), close: Number(x.value) }))
    .filter((p) => Number.isFinite(p.close))
    .sort((a, b) => a.day.localeCompare(b.day));
}

/** Tamaño total del mercado cripto y dominancia de Bitcoin (CoinGecko). */
export async function fetchCryptoGlobal(
  fetchImpl: typeof fetch = fetch,
): Promise<{ capUsd: number | null; btcDominance: number | null; change24h: number | null }> {
  const d = z
    .object({
      data: z.object({
        total_market_cap: z.record(z.string(), z.number()).optional(),
        market_cap_percentage: z.record(z.string(), z.number()).optional(),
        market_cap_change_percentage_24h_usd: z.number().nullable().optional(),
      }),
    })
    .parse(await getJson(`${cgBase()}/global`, fetchImpl));
  return {
    capUsd: d.data.total_market_cap?.usd ?? null,
    btcDominance: d.data.market_cap_percentage?.btc ?? null,
    change24h: d.data.market_cap_change_percentage_24h_usd ?? null,
  };
}

/** Corre tareas con un máximo en paralelo (para no saturar las fuentes). */
export async function pool<T, R>(items: T[], limit: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  const worker = async () => {
    while (i < items.length) {
      const k = i++;
      out[k] = await fn(items[k] as T);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}
