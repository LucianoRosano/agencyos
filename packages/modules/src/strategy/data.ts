import { AR_PANEL, addDays, type DailyPoint, divideSeries, todayAR, US_POPULAR, US_SECTOR_ETFS } from "@agencyos/core";
import { makeSeries, type PriceSeries } from "@agencyos/core/strategy";
import type { OtherSeries } from "@agencyos/core/strategy-lab";
import { schema } from "@agencyos/db";
import { asc, eq, min } from "drizzle-orm";
import { fetchArBars, fetchUsBars, fetchYahooBars, disabled as marketDisabled } from "../market/data";
import { upsertBars } from "../market/jobs";
import { loadFxSeries, usKey } from "../market/series";
import { getDb } from "../shared/db";

/**
 * Datos del laboratorio de estrategias: el universo para elegir, la historia larga (hasta ~10 años) que se baja la
 * primera vez que la pedís y la serie lista para simular (las argentinas, en dólares contado con liqui o en pesos).
 */

export type UniverseEntry = { key: string; label: string; group: string };

const REF_ETFS: Record<string, string> = {
  SPY: "S&P 500",
  QQQ: "Nasdaq 100",
  DIA: "Dow Jones",
  IWM: "Empresas chicas de EE. UU.",
  EWZ: "Brasil",
  GLD: "Oro",
};

export const STRATEGY_UNIVERSE: UniverseEntry[] = [
  ...Object.entries(REF_ETFS).map(([s, name]) => ({ key: `us:${s}`, label: `${s} · ${name}`, group: "Índices y ETFs" })),
  ...US_SECTOR_ETFS.map((x) => ({ key: `us:${x.symbol}`, label: `${x.symbol} · Sector ${x.name.toLowerCase()}`, group: "Índices y ETFs" })),
  ...AR_PANEL.map((x) => ({ key: `ar:${x.symbol}`, label: `${x.symbol} · ${x.name}`, group: "Acciones argentinas (panel líder)" })),
  ...US_POPULAR.map((x) => ({ key: `us:${x.symbol}`, label: `${x.symbol} · ${x.name}`, group: "Acciones de EE. UU. (y sus CEDEARs)" })),
  { key: "cg:BTC", label: "BTC · Bitcoin", group: "Cripto" },
  { key: "cg:ETH", label: "ETH · Ether", group: "Cripto" },
];
const BY_KEY = new Map(STRATEGY_UNIVERSE.map((u) => [u.key, u]));

/** Símbolo válido: `ar:GGAL`, `us:AAPL`, `us:BRK-B`, `cg:BTC`. Un ticker de EE. UU. escrito a mano también vale. */
export const SYMBOL_RE = /^(ar|us):[A-Z0-9][A-Z0-9.-]{0,11}$|^cg:(BTC|ETH)$/;

export function normalizeSymbol(raw: string): string {
  const t = raw.trim().toUpperCase();
  const m = /^(AR|US|CG):(.+)$/.exec(t);
  if (m) return `${(m[1] as string).toLowerCase()}:${m[1] === "US" ? usKey(m[2] as string) : (m[2] as string)}`;
  // Sin mercado: si es del panel argentino, argentina; si es BTC o ETH, cripto; si no, EE. UU.
  if (AR_PANEL.some((x) => x.symbol === t)) return `ar:${t}`;
  if (t === "BTC" || t === "ETH") return `cg:${t}`;
  return `us:${usKey(t)}`;
}

export const symbolLabel = (key: string) => BY_KEY.get(key)?.label ?? key.replace(/^(ar|us|cg):/, "");
export const symbolTicker = (key: string) => key.replace(/^(ar|us|cg):/, "");
export const marketOf = (key: string) => (key.startsWith("ar:") ? "ar" : key.startsWith("cg:") ? "cripto" : "us");

/** Costo por operación sugerido (en %): broker argentino para acciones y CEDEARs; exchange para cripto. */
export const defaultCostPct = (key: string) => (key.startsWith("cg:") ? 0.25 : 0.5);

const YAHOO: Record<string, string> = { "cg:BTC": "BTC-USD", "cg:ETH": "ETH-USD" };

/** Para no volver a pedir la historia larga del mismo símbolo en un rato (por proceso). */
const tried = new Map<string, number>();

/**
 * Si la base tiene menos de 6 años de un símbolo, baja la historia larga y completa hacia atrás (no pisa lo que ya
 * estaba, para no mezclar fuentes en el mismo día). Sin internet o con las fuentes caídas, sigue con lo que hay.
 */
export async function ensureLongHistory(key: string, opts: { fetchImpl?: typeof fetch; today?: string } = {}) {
  if (marketDisabled()) return { added: 0, skipped: true };
  const today = opts.today ?? todayAR();
  const last = tried.get(key);
  if (last && Date.now() - last < 6 * 3600_000) return { added: 0, skipped: true };
  const [row] = await getDb()
    .select({ first: min(schema.marketBar.day) })
    .from(schema.marketBar)
    .where(eq(schema.marketBar.symbol, key));
  const first = row?.first ?? null;
  if (first && first <= addDays(today, -6 * 365)) return { added: 0, skipped: true };
  tried.set(key, Date.now());
  const f = opts.fetchImpl ?? fetch;
  const t = symbolTicker(key);
  let bars: DailyPoint[] = [];
  try {
    if (key.startsWith("ar:")) bars = await fetchArBars(t, f);
    else if (key.startsWith("cg:")) bars = await fetchYahooBars(YAHOO[key] as string, "10y", f);
    else {
      try {
        bars = await fetchUsBars(t, f);
      } catch {
        bars = [];
      }
      if (!bars.length) bars = await fetchYahooBars(t, "10y", f);
    }
  } catch {
    return { added: 0, skipped: false };
  }
  const since = addDays(today, -15 * 365);
  const older = bars.filter((b) => b.day >= since && b.day <= today && (!first || b.day < first));
  // Un símbolo nuevo (escrito a mano) se guarda entero; uno conocido, solo hacia atrás.
  const added = await upsertBars(key, older);
  return { added, skipped: false };
}

export type LoadedSeries = { key: string; unit: "USD" | "ARS"; s: PriceSeries; bars: DailyPoint[] };

/** Cierres de un símbolo listos para simular. Las argentinas en dólares se dividen por el contado con liqui de cada día. */
export async function loadStrategySeries(key: string, unit: "USD" | "ARS"): Promise<LoadedSeries> {
  const rows = await getDb()
    .select({ day: schema.marketBar.day, close: schema.marketBar.close })
    .from(schema.marketBar)
    .where(eq(schema.marketBar.symbol, key))
    .orderBy(asc(schema.marketBar.day));
  let bars: DailyPoint[] = rows.map((r) => ({ day: r.day, close: Number(r.close) })).filter((b) => b.close > 0);
  const realUnit: "USD" | "ARS" = key.startsWith("ar:") ? unit : "USD";
  if (key.startsWith("ar:") && realUnit === "USD" && bars.length) {
    const ccl = await loadFxSeries("contadoconliqui", bars[0]?.day ?? "2000-01-01");
    if (ccl.length) {
      const firstCcl = ccl[0]?.day ?? "";
      bars = divideSeries(
        bars.filter((b) => b.day >= firstCcl),
        ccl,
      );
    } else bars = [];
  }
  return { key, unit: realUnit, s: makeSeries(bars), bars };
}

/** Otros activos del mismo mercado (ya guardados, sin bajar nada) para la prueba «en otros activos». */
export async function peersOf(key: string, unit: "USD" | "ARS", max = 8): Promise<OtherSeries[]> {
  const market = marketOf(key);
  const pool =
    market === "ar"
      ? AR_PANEL.map((x) => `ar:${x.symbol}`)
      : market === "cripto"
        ? ["cg:BTC", "cg:ETH"]
        : [...US_POPULAR.map((x) => `us:${x.symbol}`), "us:SPY", "us:QQQ", "us:DIA", "us:IWM"];
  const out: OtherSeries[] = [];
  for (const k of pool) {
    if (k === key || out.length >= max) continue;
    const l = await loadStrategySeries(k, unit);
    if (l.s.c.length >= 400) out.push({ key: k, label: symbolTicker(k), s: l.s });
  }
  return out;
}
