import { addDays, type CoinFacts, type DailyPoint, type InvestKind, type NewsItem, todayAR } from "@agencyos/core";
import { z } from "zod";

/**
 * Datos de mercado para estudiar un activo, gratis y sin cuenta (solo lectura):
 * - Historial diario: CoinGecko (cripto) y data912 (CEDEARs, acciones y bonos argentinos; acciones y ETFs de EE. UU.).
 * - Dólar MEP y CCL por día: argentinadatos.com.
 * - Noticias: Google Noticias (RSS público), en castellano y, si hay pocas, en inglés.
 * - Datos de la cripto (tamaño, máximo histórico, suministro): CoinGecko.
 * Todo con tiempo límite y caché en memoria; si una fuente no responde, el estudio sigue con lo que haya.
 */

const disabled = () => process.env.INVEST_PRICES_DISABLED === "1";
const cgBase = () => process.env.INVEST_COINGECKO_URL ?? "https://api.coingecko.com/api/v3";
const d912Base = () => process.env.INVEST_DATA912_URL ?? "https://data912.com";
const adBase = () => process.env.INVEST_ARGDATOS_URL ?? "https://api.argentinadatos.com";
const newsBase = () => process.env.INVEST_NEWS_URL ?? "https://news.google.com";

const HOUR = 3_600_000;
const cache = new Map<string, { at: number; ttl: number; value: unknown }>();

/** Caché en memoria por clave (los fallos se recuerdan 5 minutos para no insistir). */
async function cached<T>(key: string, ttl: number, fn: () => Promise<T | null>): Promise<T | null> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.value as T | null;
  let value: T | null = null;
  try {
    value = await fn();
  } catch {
    value = null;
  }
  cache.set(key, { at: Date.now(), ttl: value === null ? 5 * 60_000 : ttl, value });
  if (cache.size > 500) cache.delete(cache.keys().next().value as string);
  return value;
}

/** Solo para pruebas. */
export function clearMarketCache() {
  cache.clear();
}

async function getJson(url: string, fetchImpl: typeof fetch, timeout = 10_000): Promise<unknown> {
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(timeout), headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`${new URL(url).host} respondió ${res.status}`);
  return res.json();
}

const trim = (series: DailyPoint[], days = 420) => {
  const since = addDays(todayAR(), -days);
  return series.filter((p) => p.day >= since);
};

const msDay = (ms: number) => todayAR(new Date(ms));

/** Panel de data912 para el historial según tipo y fuente. */
function d912Path(kind: InvestKind, source: string, key: string): string | null {
  const t = encodeURIComponent(key.toUpperCase());
  if (source === "usa") return `/historical/usa_stocks/${t}`;
  if (source !== "byma") return null;
  if (kind === "stock_ar") return `/historical/stocks/${t}`;
  if (kind === "bond") return `/historical/bonds/${t}`;
  return `/historical/cedears/${t}`;
}

const d912Rows = z.array(z.object({ date: z.string(), c: z.number().nullable().optional(), v: z.number().nullable().optional() }));
const d912Usa = z.object({ dates: z.array(z.string()), prices: z.array(z.number().nullable()) });

/** Historial diario (≈ 14 meses) de un activo con fuente automática. Null si no hay fuente o no respondió. */
export async function fetchHistory(
  a: { kind: InvestKind; priceSource: string; priceKey: string | null; currency: string },
  fetchImpl: typeof fetch = fetch,
): Promise<DailyPoint[] | null> {
  if (disabled() || !a.priceKey || a.priceSource === "manual") return null;
  const key = `h:${a.priceSource}:${a.kind}:${a.priceKey}:${a.currency}`;
  return cached(key, 6 * HOUR, async () => {
    if (a.priceSource === "coingecko") {
      const vs = a.currency.toLowerCase();
      const data = z
        .object({ prices: z.array(z.tuple([z.number(), z.number()])), total_volumes: z.array(z.tuple([z.number(), z.number()])).optional() })
        .parse(
          await getJson(`${cgBase()}/coins/${encodeURIComponent(a.priceKey as string)}/market_chart?vs_currency=${vs}&days=365&interval=daily`, fetchImpl),
        );
      const vol = new Map((data.total_volumes ?? []).map(([t, v]) => [msDay(t), v]));
      const out = new Map<string, DailyPoint>();
      for (const [t, p] of data.prices) out.set(msDay(t), { day: msDay(t), close: p, volume: vol.get(msDay(t)) ?? null });
      return trim([...out.values()]);
    }
    const path = d912Path(a.kind, a.priceSource, a.priceKey as string);
    if (!path) return null;
    const raw = await getJson(`${d912Base()}${path}`, fetchImpl, 15_000);
    if (a.priceSource === "usa") {
      const d = d912Usa.parse(raw);
      return trim(d.dates.map((day, i) => ({ day, close: d.prices[i] ?? 0 })).filter((p) => p.close > 0));
    }
    return trim(
      d912Rows
        .parse(raw)
        .filter((r) => (r.c ?? 0) > 0)
        .map((r) => ({ day: r.date.slice(0, 10), close: r.c as number, volume: r.v ?? null })),
    );
  });
}

/** Dólar por día (pesos por dólar, venta): «bolsa» = MEP, «contadoconliqui» = CCL. */
export async function fetchUsdHistory(kind: "bolsa" | "contadoconliqui" = "bolsa", fetchImpl: typeof fetch = fetch): Promise<DailyPoint[] | null> {
  if (disabled()) return null;
  return cached(`usd:${kind}`, 6 * HOUR, async () => {
    const rows = z
      .array(z.object({ fecha: z.string(), venta: z.number().nullable().optional(), compra: z.number().nullable().optional() }))
      .parse(await getJson(`${adBase()}/v1/cotizaciones/dolares/${kind}`, fetchImpl, 15_000));
    return trim(rows.map((r) => ({ day: r.fecha.slice(0, 10), close: r.venta ?? r.compra ?? 0 })).filter((p) => p.close > 0));
  });
}

const cgCoin = z.object({
  name: z.string().nullable().optional(),
  market_cap_rank: z.number().nullable().optional(),
  categories: z.array(z.string().nullable()).nullable().optional(),
  genesis_date: z.string().nullable().optional(),
  market_data: z
    .object({
      market_cap: z.record(z.string(), z.number().nullable()).optional(),
      ath: z.record(z.string(), z.number().nullable()).optional(),
      ath_date: z.record(z.string(), z.string().nullable()).optional(),
      ath_change_percentage: z.record(z.string(), z.number().nullable()).optional(),
      circulating_supply: z.number().nullable().optional(),
      max_supply: z.number().nullable().optional(),
    })
    .optional(),
});

/** Datos de una cripto: tamaño, puesto, máximo histórico y monedas emitidas. */
export async function fetchCoinFacts(id: string, fetchImpl: typeof fetch = fetch): Promise<CoinFacts | null> {
  if (disabled()) return null;
  return cached(`coin:${id}`, 6 * HOUR, async () => {
    const c = cgCoin.parse(
      await getJson(
        `${cgBase()}/coins/${encodeURIComponent(id)}?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false&sparkline=false`,
        fetchImpl,
      ),
    );
    const md = c.market_data;
    return {
      name: c.name ?? null,
      rank: c.market_cap_rank ?? null,
      marketCapUsd: md?.market_cap?.usd ?? null,
      athUsd: md?.ath?.usd ?? null,
      athDate: md?.ath_date?.usd?.slice(0, 10) ?? null,
      athChangePct: md?.ath_change_percentage?.usd ?? null,
      circulating: md?.circulating_supply ?? null,
      maxSupply: md?.max_supply ?? null,
      categories: (c.categories ?? []).filter((x): x is string => !!x).slice(0, 4),
      genesis: c.genesis_date ?? null,
    };
  });
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(Number.parseInt(n, 16)))
    .replace(/&(\w+);/g, (m, n) => ENTITIES[n] ?? m)
    .replace(/<[^>]+>/g, "")
    .trim();
const tag = (xml: string, name: string) => {
  const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`));
  return m ? decode(m[1] as string) : null;
};

/** Lee un RSS (Google Noticias) y devuelve titulares con fecha (día de Argentina) y medio. */
export function parseNewsRss(xml: string): NewsItem[] {
  const items = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];
  const out: NewsItem[] = [];
  for (const it of items) {
    const source = tag(it, "source");
    let title = tag(it, "title") ?? "";
    if (source && title.endsWith(` - ${source}`)) title = title.slice(0, -(source.length + 3));
    const url = tag(it, "link") ?? "";
    const pub = tag(it, "pubDate");
    const d = pub ? new Date(pub) : null;
    if (!title || !/^https?:\/\//.test(url)) continue;
    out.push({ title, url, source, day: d && !Number.isNaN(d.getTime()) ? todayAR(d) : null });
  }
  return out;
}

/** Titulares recientes (≈ 60 días) sobre un activo. */
export async function fetchNews(query: string, lang: "es" | "en" = "es", fetchImpl: typeof fetch = fetch): Promise<NewsItem[] | null> {
  if (disabled() || !query.trim()) return null;
  const loc = lang === "es" ? "hl=es-419&gl=AR&ceid=AR:es-419" : "hl=en-US&gl=US&ceid=US:en";
  return cached(`news:${lang}:${query}`, HOUR, async () => {
    const res = await fetchImpl(`${newsBase()}/rss/search?q=${encodeURIComponent(`${query} when:60d`)}&${loc}`, {
      signal: AbortSignal.timeout(8000),
      headers: { accept: "application/rss+xml, application/xml" },
    });
    if (!res.ok) throw new Error(`Noticias respondió ${res.status}`);
    const seen = new Set<string>();
    return parseNewsRss(await res.text())
      .filter((n) => {
        const k = n.title.toLowerCase().slice(0, 80);
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .sort((a, b) => (b.day ?? "").localeCompare(a.day ?? ""))
      .slice(0, 30);
  });
}
