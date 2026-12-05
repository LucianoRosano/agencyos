import {
  AR_PANEL,
  addDays,
  type DailyPoint,
  divideSeries,
  equalWeightIndex,
  type InvestKind,
  type StockSignal,
  stockSignal,
  US_POPULAR,
  US_SECTOR_ETFS,
} from "@agencyos/core";
import { schema } from "@agencyos/db";
import { and, asc, eq, gte, inArray, sql } from "drizzle-orm";
import { getDb } from "../shared/db";

type Bar = DailyPoint;

/** Símbolos fijos del mercado (sin contar los activos de cada persona). */
export const AR_SYMBOLS = AR_PANEL.map((x) => `ar:${x.symbol}`);
export const US_STOCK_SYMBOLS = US_POPULAR.map((x) => `us:${x.symbol}`);
export const US_ETF_SYMBOLS = US_SECTOR_ETFS.map((x) => `us:${x.symbol}`);
export const IDX = { VIX: "idx:VIX", TNX: "idx:TNX" } as const;
export const COINS = { "cg:BTC": "bitcoin", "cg:ETH": "ethereum" } as const;

/** Normaliza un ticker de EE. UU. al formato del universo (BRK.B → BRK-B). */
export const usKey = (s: string) => s.toUpperCase().replace(".", "-");

const AR_SET = new Set(AR_PANEL.map((x) => x.symbol));

/**
 * Símbolo del mercado que sigue a un activo de la cartera (para darle el indicador):
 * acciones argentinas → `ar:`, acciones/ETFs de EE. UU. y CEDEARs → la acción de EE. UU. (`us:`), Bitcoin y Ether → `cg:`.
 * Lo demás (bonos, fondos, otras cripto) usa su propio historial de precios (`asset:<id>`).
 */
export function marketSymbolOf(a: { id: string; kind: InvestKind | string; priceSource: string; priceKey: string | null; symbol: string }): string {
  const key = (a.priceKey ?? a.symbol).toUpperCase();
  if (a.kind === "stock_ar" && a.priceSource !== "manual") {
    const base = key.endsWith("D") && AR_SET.has(key.slice(0, -1)) ? key.slice(0, -1) : key;
    return `ar:${base}`;
  }
  if ((a.kind === "stock_us" || a.kind === "etf") && a.priceSource === "usa") return `us:${usKey(key)}`;
  if (a.kind === "cedear") {
    // Las especies en dólares de un CEDEAR terminan en D (AAPLD = AAPL); Berkshire en BYMA es BRKB.
    const base = key === "BRKB" ? "BRK-B" : key.endsWith("D") && key.length > 2 ? key.slice(0, -1) : key;
    return `us:${usKey(base)}`;
  }
  if (a.kind === "crypto") {
    if (key === "BITCOIN" || a.symbol.toUpperCase() === "BTC") return "cg:BTC";
    if (key === "ETHEREUM" || a.symbol.toUpperCase() === "ETH") return "cg:ETH";
  }
  return `asset:${a.id}`;
}

/** Cierres por símbolo desde `since` (ordenados por día). */
export async function loadBars(symbols: string[], since: string): Promise<Map<string, Bar[]>> {
  const out = new Map<string, Bar[]>();
  if (!symbols.length) return out;
  const rows = await getDb()
    .select({ symbol: schema.marketBar.symbol, day: schema.marketBar.day, close: schema.marketBar.close })
    .from(schema.marketBar)
    .where(and(inArray(schema.marketBar.symbol, symbols), gte(schema.marketBar.day, since)))
    .orderBy(asc(schema.marketBar.symbol), asc(schema.marketBar.day));
  for (const r of rows) {
    const list = out.get(r.symbol) ?? [];
    list.push({ day: r.day, close: Number(r.close) });
    out.set(r.symbol, list);
  }
  return out;
}

/** Dólar por día (pesos por dólar, venta) de `fx_rate`: «contadoconliqui» (CCL) o «bolsa» (MEP). */
export async function loadFxSeries(source: "contadoconliqui" | "bolsa", since: string): Promise<Bar[]> {
  const rows = await getDb()
    .select({ day: schema.fxRate.day, sell: schema.fxRate.sell, buy: schema.fxRate.buy })
    .from(schema.fxRate)
    .where(and(eq(schema.fxRate.source, source), gte(schema.fxRate.day, since)))
    .orderBy(asc(schema.fxRate.day));
  return rows.map((r) => ({ day: String(r.day), close: Number(r.sell ?? r.buy ?? 0) })).filter((p) => p.close > 0);
}

/** Serie económica (`econ_series`) desde `since`. */
export async function loadEcon(series: string, since: string): Promise<Bar[]> {
  const rows = await getDb()
    .select({ day: schema.econSeries.day, value: schema.econSeries.value })
    .from(schema.econSeries)
    .where(and(eq(schema.econSeries.series, series), gte(schema.econSeries.day, since)))
    .orderBy(asc(schema.econSeries.day));
  return rows.map((r) => ({ day: r.day, close: Number(r.value) }));
}

/** Historial de precios guardado de activos de la cartera (en su moneda), por id. */
export async function loadAssetPrices(workspaceId: string, assetIds: string[], since: string): Promise<Map<string, Bar[]>> {
  const out = new Map<string, Bar[]>();
  if (!assetIds.length) return out;
  const rows = await getDb()
    .select({ assetId: schema.investPrice.assetId, day: schema.investPrice.day, price: schema.investPrice.price })
    .from(schema.investPrice)
    .where(and(eq(schema.investPrice.workspaceId, workspaceId), inArray(schema.investPrice.assetId, assetIds), gte(schema.investPrice.day, since)))
    .orderBy(asc(schema.investPrice.assetId), asc(schema.investPrice.day));
  for (const r of rows) {
    const list = out.get(r.assetId) ?? [];
    list.push({ day: r.day, close: Number(r.price) });
    out.set(r.assetId, list);
  }
  return out;
}

/** Último día con barras guardadas (para mostrar «datos al …»). */
export async function lastBarDay(): Promise<string | null> {
  const [r] = await getDb()
    .select({ d: sql<string | null>`max(${schema.marketBar.day})::text` })
    .from(schema.marketBar);
  return r?.d ?? null;
}

/**
 * Panel líder argentino en pesos y en dólares (÷ CCL), y cada acción del panel en dólares.
 * Sin CCL, todo queda en pesos (y se avisa en la pantalla).
 */
export function arPanelSeries(bars: Map<string, Bar[]>, ccl: Bar[]) {
  const ars = AR_SYMBOLS.map((s) => bars.get(s) ?? []);
  const usdOk = ccl.length > 20;
  const usd = new Map<string, Bar[]>();
  for (const s of AR_SYMBOLS) usd.set(s, usdOk ? divideSeries(bars.get(s) ?? [], ccl) : (bars.get(s) ?? []));
  return {
    indexArs: equalWeightIndex(ars),
    indexUsd: usdOk ? equalWeightIndex(AR_SYMBOLS.map((s) => usd.get(s) ?? [])) : [],
    membersUsd: usd,
    inUsd: usdOk,
  };
}

/**
 * Indicador de todos los símbolos pedidos. Las acciones argentinas se miden en dólares CCL contra el panel en dólares
 * (así la inflación no las hace parecer alcistas); las de EE. UU., contra el S&P 500 (SPY).
 */
export function signalsFor(symbols: string[], bars: Map<string, Bar[]>, ccl: Bar[], extra?: Map<string, Bar[]>): Map<string, StockSignal> {
  const panel = arPanelSeries(bars, ccl);
  const spy = bars.get("us:SPY") ?? [];
  const btc = bars.get("cg:BTC") ?? [];
  const out = new Map<string, StockSignal>();
  for (const s of symbols) {
    if (s.startsWith("ar:")) {
      const own = panel.membersUsd.get(s) ?? (panel.inUsd ? divideSeries(bars.get(s) ?? [], ccl) : (bars.get(s) ?? []));
      out.set(s, stockSignal(own, panel.inUsd ? panel.indexUsd : panel.indexArs));
    } else if (s.startsWith("us:")) out.set(s, stockSignal(bars.get(s) ?? [], s === "us:SPY" ? null : spy));
    else if (s.startsWith("cg:")) out.set(s, stockSignal(bars.get(s) ?? [], s === "cg:BTC" ? null : btc));
    else out.set(s, stockSignal(extra?.get(s) ?? bars.get(s) ?? [], null));
  }
  return out;
}

export const sinceDays = (today: string, days: number) => addDays(today, -days);
