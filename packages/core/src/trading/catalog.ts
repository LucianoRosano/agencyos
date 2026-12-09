/**
 * Catálogo de activos con su fuente real. Cada activo dice de dónde sale el dato, qué tipo de precio es, con qué demora
 * llega y qué temporalidades existen de verdad (las demás se arman agregando velas, nunca inventando).
 * Clave de activo: `<proveedor>:<símbolo>` (`binance:BTCUSDT`, `ecb:EURUSD`, `fred:DGS10`, `csv:<id de serie>`).
 */
import { canDerive, type TfKey } from "./candles";
import { CRYPTO, FX_PAIRS } from "./instruments";

export type Provider = "binance" | "frankfurter" | "fred" | "csv";
export type PriceType = "last" | "mid" | "reference" | "settlement" | "close";
export type CatalogKind = "crypto" | "forex" | "future" | "index" | "rate" | "commodity" | "macro" | "stock" | "other";

export const PROVIDER_LABEL: Record<Provider, string> = {
  binance: "Binance (datos públicos)",
  frankfurter: "Banco Central Europeo (vía Frankfurter)",
  fred: "FRED (Reserva Federal de St. Louis)",
  csv: "Importado por vos (CSV)",
};

export const PRICE_TYPE_LABEL: Record<PriceType, string> = {
  last: "Último precio operado",
  mid: "Precio medio (compra/venta)",
  reference: "Tipo de cambio de referencia (fijación diaria, no operado)",
  settlement: "Precio de ajuste",
  close: "Cierre diario publicado",
};

export const KIND_LABEL: Record<CatalogKind, string> = {
  crypto: "Cripto",
  forex: "Forex",
  future: "Futuros",
  index: "Índices",
  rate: "Tasas y bonos",
  commodity: "Materias primas",
  macro: "Macro",
  stock: "Acciones",
  other: "Otros",
};

export type CatalogItem = {
  key: string;
  provider: Provider;
  symbol: string;
  label: string;
  kind: CatalogKind;
  /** Subgrupo para el mapa (ej. "Mayores", "Cruces", "Índices de EE. UU."). */
  group: string;
  priceType: PriceType;
  /** Demora y frecuencia conocidas. */
  delay: string;
  /** Temporalidades que el proveedor da de verdad. */
  nativeTfs: TfKey[];
  /** Moneda en la que cotiza. */
  quote: string;
  /** ¿Trae volumen? ¿Trae volumen comprador (para delta)? ¿Hay máximos y mínimos reales? */
  hasVolume: boolean;
  hasBuyVolume: boolean;
  hasRange: boolean;
  decimals: number;
  /** Notas de licencia o uso. */
  license: string;
};

const BINANCE_TFS: TfKey[] = ["1s", "1m", "3m", "5m", "15m", "30m", "1h", "2h", "4h", "1D", "1W", "1M"];

const crypto: CatalogItem[] = CRYPTO.map((c) => ({
  key: `binance:${c.symbol}`,
  provider: "binance",
  symbol: c.symbol,
  label: `${c.name} (${c.base}/USDT)`,
  kind: "crypto",
  group: "Cripto contra USDT",
  priceType: "last",
  delay: "Tiempo real del exchange (se actualiza al abrir la pantalla)",
  nativeTfs: BINANCE_TFS,
  quote: "USDT",
  hasVolume: true,
  hasBuyVolume: true,
  hasRange: true,
  decimals: c.symbol === "DOGEUSDT" || c.symbol === "ADAUSDT" || c.symbol === "XRPUSDT" ? 4 : 2,
  license: "Datos de mercado públicos de Binance (data-api.binance.vision). Precio de Binance, no un precio universal.",
}));

const fx: CatalogItem[] = FX_PAIRS.map((p) => ({
  key: `frankfurter:${p.symbol}`,
  provider: "frankfurter",
  symbol: p.symbol,
  label: `${p.base}/${p.quote}`,
  kind: "forex",
  group: p.group === "major" ? "Mayores" : "Cruces",
  priceType: "reference",
  delay: "Una vez por día hábil (~16:00 hora de Europa central)",
  nativeTfs: ["1D"],
  quote: p.quote,
  hasVolume: false,
  hasBuyVolume: false,
  hasRange: false,
  decimals: p.quote === "JPY" ? 3 : 5,
  license:
    "Tipos de referencia del BCE (uso libre citando la fuente). Los cruces se calculan desde las cotizaciones contra el euro. No hay compra/venta ni velas intradía.",
}));

type FredDef = [code: string, label: string, kind: CatalogKind, group: string, quote: string, decimals: number];
const FRED_DEFS: FredDef[] = [
  ["SP500", "S&P 500", "index", "Índices de EE. UU.", "USD", 2],
  ["NASDAQCOM", "Nasdaq Composite", "index", "Índices de EE. UU.", "USD", 2],
  ["DJIA", "Dow Jones Industrial", "index", "Índices de EE. UU.", "USD", 2],
  ["VIXCLS", "VIX (volatilidad del S&P 500)", "index", "Volatilidad", "pts", 2],
  ["DTWEXBGS", "Índice del dólar (amplio, Fed)", "index", "Dólar", "pts", 3],
  ["DGS2", "Bono del Tesoro a 2 años (rendimiento %)", "rate", "Tasas de EE. UU.", "%", 2],
  ["DGS10", "Bono del Tesoro a 10 años (rendimiento %)", "rate", "Tasas de EE. UU.", "%", 2],
  ["DGS30", "Bono del Tesoro a 30 años (rendimiento %)", "rate", "Tasas de EE. UU.", "%", 2],
  ["DCOILWTICO", "Petróleo WTI (contado, Cushing)", "commodity", "Energía", "USD", 2],
  ["DCOILBRENTEU", "Petróleo Brent (contado)", "commodity", "Energía", "USD", 2],
  ["DHHNGSP", "Gas natural Henry Hub (contado)", "commodity", "Energía", "USD", 3],
];

const fred: CatalogItem[] = FRED_DEFS.map(([code, label, kind, group, quote, decimals]) => ({
  key: `fred:${code}`,
  provider: "fred",
  symbol: code,
  label,
  kind,
  group,
  priceType: "close",
  delay: "Diario, publicado al día hábil siguiente",
  nativeTfs: ["1D"],
  quote,
  hasVolume: false,
  hasBuyVolume: false,
  hasRange: false,
  decimals,
  license: "FRED. Algunas series (S&P, Dow Jones, Nasdaq) tienen derechos de su dueño: solo uso personal, sin redistribuir.",
}));

export const CATALOG: CatalogItem[] = [...crypto, ...fx, ...fred];
export const CATALOG_BY_KEY = new Map(CATALOG.map((c) => [c.key, c]));

/** Indicadores macro que se guardan como datos (no como gráfico). Valores reales publicados, sin consenso. */
export const MACRO_SERIES: { code: string; label: string; unit: string; country: string; currency: string; transform: "nivel" | "yoy" | "mom_diff" }[] = [
  { code: "CPIAUCSL", label: "Inflación (IPC) de EE. UU., interanual", unit: "%", country: "EE. UU.", currency: "USD", transform: "yoy" },
  { code: "PCEPI", label: "Inflación PCE de EE. UU., interanual", unit: "%", country: "EE. UU.", currency: "USD", transform: "yoy" },
  { code: "UNRATE", label: "Desempleo de EE. UU.", unit: "%", country: "EE. UU.", currency: "USD", transform: "nivel" },
  { code: "PAYEMS", label: "Empleo no agrícola (NFP), variación mensual", unit: "miles", country: "EE. UU.", currency: "USD", transform: "mom_diff" },
  { code: "FEDFUNDS", label: "Tasa de fondos federales (efectiva)", unit: "%", country: "EE. UU.", currency: "USD", transform: "nivel" },
  { code: "GDPC1", label: "PIB real de EE. UU., interanual", unit: "%", country: "EE. UU.", currency: "USD", transform: "yoy" },
  { code: "RSAFS", label: "Ventas minoristas de EE. UU., interanual", unit: "%", country: "EE. UU.", currency: "USD", transform: "yoy" },
  { code: "ECBDFR", label: "Tasa de depósito del BCE", unit: "%", country: "Zona euro", currency: "EUR", transform: "nivel" },
];

/** Para una temporalidad pedida, qué resolución real hay que traer (la más grande que la arma sin inventar). */
export function sourceTfFor(item: Pick<CatalogItem, "nativeTfs">, tf: TfKey): TfKey | null {
  if (item.nativeTfs.includes(tf)) return tf;
  const candidates = item.nativeTfs.filter((b) => canDerive(b, tf));
  return candidates.length ? (candidates[candidates.length - 1] as TfKey) : null;
}

/** Temporalidades disponibles de verdad para un activo. */
export function tfsFor(item: Pick<CatalogItem, "nativeTfs">): TfKey[] {
  const all: TfKey[] = ["1s", "5s", "15s", "30s", "1m", "3m", "5m", "15m", "30m", "45m", "1h", "2h", "4h", "1D", "1W", "1M"];
  return all.filter((tf) => sourceTfFor(item, tf) !== null);
}

export const instrumentKeyRe = /^(binance|frankfurter|fred|csv):[A-Za-z0-9._-]{1,40}$/;
