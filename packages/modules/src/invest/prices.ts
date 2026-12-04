import { type InvestKind, todayAR } from "@agencyos/core";
import { schema } from "@agencyos/db";
import { and, eq, inArray, isNull, ne } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../shared/db";
import { checkPriceAlerts } from "./alerts";

/**
 * Precios automáticos, gratis y sin cuenta:
 * - Cripto: CoinGecko (api.coingecko.com, precio en USD o ARS y variación de 24 h).
 * - Mercado argentino (CEDEARs, acciones, bonos, ONs y letras) y EE. UU. (acciones y ADRs): data912.com, un servicio
 *   público y gratuito sin garantía (datos con demora). Si deja de responder, el activo queda con el último precio
 *   y se puede cargar a mano.
 * Nunca compra ni vende nada: solo lee precios.
 */

/** Ids de CoinGecko de las criptos más comunes (evita una búsqueda por cada alta). */
const COIN_IDS: Record<string, string> = {
  BTC: "bitcoin",
  ETH: "ethereum",
  USDT: "tether",
  USDC: "usd-coin",
  DAI: "dai",
  SOL: "solana",
  BNB: "binancecoin",
  XRP: "ripple",
  ADA: "cardano",
  DOGE: "dogecoin",
  DOT: "polkadot",
  TRX: "tron",
  TON: "the-open-network",
  AVAX: "avalanche-2",
  LINK: "chainlink",
  LTC: "litecoin",
  MATIC: "matic-network",
  POL: "polygon-ecosystem-token",
  ATOM: "cosmos",
  XLM: "stellar",
  UNI: "uniswap",
  SHIB: "shiba-inu",
  BCH: "bitcoin-cash",
  NEAR: "near",
  ARB: "arbitrum",
  OP: "optimism",
  SUI: "sui",
  APT: "aptos",
  PAXG: "pax-gold",
  WLD: "worldcoin-wld",
};

const cgBase = () => process.env.INVEST_COINGECKO_URL ?? "https://api.coingecko.com/api/v3";
const d912Base = () => process.env.INVEST_DATA912_URL ?? "https://data912.com";
const disabled = () => process.env.INVEST_PRICES_DISABLED === "1";

/** Fuente sugerida según el tipo y la moneda. */
export function defaultPriceSource(kind: InvestKind, currency: string): "manual" | "coingecko" | "byma" | "usa" {
  if (kind === "crypto") return "coingecko";
  if (kind === "cedear" || kind === "stock_ar" || kind === "bond") return "byma";
  if (kind === "stock_us" || kind === "etf") return currency === "USD" ? "usa" : "byma";
  return "manual";
}

/** Tipos con precio automático (para mostrar la opción en el formulario). */
export const AUTO_PRICE_KINDS: InvestKind[] = ["crypto", "cedear", "stock_ar", "bond", "stock_us", "etf"];

/** Id de CoinGecko para un símbolo (tabla propia y, si no está, la búsqueda pública). */
export async function resolveCoinId(symbol: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const s = symbol.toUpperCase();
  if (COIN_IDS[s]) return COIN_IDS[s];
  if (disabled()) return s.toLowerCase();
  try {
    const res = await fetchImpl(`${cgBase()}/search?query=${encodeURIComponent(s)}`, {
      signal: AbortSignal.timeout(8000),
      headers: { accept: "application/json" },
    });
    if (res.ok) {
      const data = z.object({ coins: z.array(z.object({ id: z.string(), symbol: z.string() })) }).parse(await res.json());
      const hit = data.coins.find((c) => c.symbol.toUpperCase() === s);
      if (hit) return hit.id;
    }
  } catch {
    // Sin conexión o sin respuesta: queda el símbolo; se puede corregir el id en «Avanzado».
  }
  return s.toLowerCase();
}

type Quote = { price: number; changePct: number | null };

const cgRow = z.record(z.string(), z.number().nullable().optional());

/** Precios de CoinGecko por id, en USD y ARS, con la variación de 24 h. */
export async function fetchCoingecko(ids: string[], fetchImpl: typeof fetch = fetch): Promise<Map<string, { USD?: Quote; ARS?: Quote }>> {
  const out = new Map<string, { USD?: Quote; ARS?: Quote }>();
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const url = `${cgBase()}/simple/price?ids=${chunk.map(encodeURIComponent).join(",")}&vs_currencies=usd,ars&include_24hr_change=true`;
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(10_000), headers: { accept: "application/json" } });
    if (!res.ok) throw new Error(`CoinGecko respondió ${res.status}`);
    const data = z.record(z.string(), cgRow).parse(await res.json());
    for (const [id, r] of Object.entries(data)) {
      const q: { USD?: Quote; ARS?: Quote } = {};
      if (typeof r.usd === "number") q.USD = { price: r.usd, changePct: r.usd_24h_change ?? null };
      if (typeof r.ars === "number") q.ARS = { price: r.ars, changePct: r.ars_24h_change ?? null };
      out.set(id, q);
    }
  }
  return out;
}

const d912Row = z.object({
  symbol: z.string(),
  c: z.number().nullable().optional(),
  px_bid: z.number().nullable().optional(),
  px_ask: z.number().nullable().optional(),
  pct_change: z.number().nullable().optional(),
});

const PANELS = { byma: ["arg_cedears", "arg_stocks", "arg_bonds", "arg_corp", "arg_notes"], usa: ["usa_stocks", "usa_adrs"] } as const;

/** Último precio por símbolo de los paneles de data912 (el primero que lo tenga gana). */
export async function fetchData912(source: "byma" | "usa", fetchImpl: typeof fetch = fetch): Promise<Map<string, Quote>> {
  const out = new Map<string, Quote>();
  const errors: string[] = [];
  for (const panel of PANELS[source]) {
    try {
      const res = await fetchImpl(`${d912Base()}/live/${panel}`, { signal: AbortSignal.timeout(10_000), headers: { accept: "application/json" } });
      if (!res.ok) {
        errors.push(`${panel}: ${res.status}`);
        continue;
      }
      const rows = z.array(d912Row).parse(await res.json());
      for (const r of rows) {
        const sym = r.symbol.toUpperCase();
        if (out.has(sym)) continue;
        const mid = r.px_bid && r.px_ask ? (r.px_bid + r.px_ask) / 2 : null;
        const price = r.c && r.c > 0 ? r.c : mid;
        if (price && price > 0) out.set(sym, { price, changePct: r.pct_change ?? null });
      }
    } catch (e) {
      errors.push(`${panel}: ${(e as Error).message}`);
    }
  }
  if (!out.size && errors.length) throw new Error(`data912 no respondió (${errors.join("; ")})`);
  return out;
}

const num = (n: number) => {
  // Hasta 10 decimales sin notación científica.
  const s = n.toFixed(10).replace(/0+$/, "").replace(/\.$/, "");
  return s === "" ? "0" : s;
};

/**
 * Trae los precios de todos los activos con fuente automática (de todos los workspaces, o de uno) y los guarda como
 * precio del día. Después revisa las alertas de cada activo. Devuelve cuántos se actualizaron y los que no se encontraron.
 */
export async function refreshInvestPrices(opts: { workspaceId?: string; fetchImpl?: typeof fetch; now?: Date } = {}) {
  if (disabled()) return { updated: 0, missing: [] as string[], skipped: true, errors: [] as string[] };
  const db = getDb();
  const now = opts.now ?? new Date();
  const day = todayAR(now);
  const assets = await db
    .select()
    .from(schema.investAsset)
    .where(
      and(
        isNull(schema.investAsset.deletedAt),
        ne(schema.investAsset.priceSource, "manual"),
        opts.workspaceId ? eq(schema.investAsset.workspaceId, opts.workspaceId) : undefined,
      ),
    );
  if (!assets.length) return { updated: 0, missing: [], skipped: false, errors: [] };
  const fetchImpl = opts.fetchImpl ?? fetch;
  const errors: string[] = [];
  const bySource = (s: string) => assets.filter((a) => a.priceSource === s && a.priceKey);

  const cg = bySource("coingecko");
  const cgQuotes = cg.length
    ? await fetchCoingecko([...new Set(cg.map((a) => a.priceKey as string))], fetchImpl).catch((e: Error) => {
        errors.push(e.message);
        return new Map();
      })
    : new Map();
  const markets: Record<"byma" | "usa", Map<string, Quote>> = { byma: new Map(), usa: new Map() };
  for (const s of ["byma", "usa"] as const)
    if (bySource(s).length)
      markets[s] = await fetchData912(s, fetchImpl).catch((e: Error) => {
        errors.push(e.message);
        return new Map();
      });

  let updated = 0;
  const missing: string[] = [];
  for (const a of assets) {
    const key = a.priceKey ?? "";
    const q: Quote | undefined =
      a.priceSource === "coingecko" ? cgQuotes.get(key)?.[a.currency as "USD" | "ARS"] : markets[a.priceSource as "byma" | "usa"]?.get(key.toUpperCase());
    if (!q) {
      missing.push(a.symbol);
      continue;
    }
    const price = num(q.price);
    await db.transaction(async (t) => {
      await t
        .insert(schema.investPrice)
        .values({ workspaceId: a.workspaceId, assetId: a.id, day, price, source: a.priceSource })
        .onConflictDoUpdate({ target: [schema.investPrice.assetId, schema.investPrice.day], set: { price, source: a.priceSource } });
      await t
        .update(schema.investAsset)
        .set({ lastPrice: price, lastPriceAt: now, changePct: q.changePct === null ? null : q.changePct.toFixed(2) })
        .where(eq(schema.investAsset.id, a.id));
    });
    updated++;
  }
  const fresh = await db
    .select()
    .from(schema.investAsset)
    .where(
      inArray(
        schema.investAsset.id,
        assets.map((a) => a.id),
      ),
    );
  for (const a of fresh) await checkPriceAlerts(a, now);
  return { updated, missing, skipped: false, errors };
}
