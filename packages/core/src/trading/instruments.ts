/**
 * Catálogo de instrumentos (puro, seguro para el cliente): pares Forex, futuros con su especificación real,
 * cripto de Binance. Un solo catálogo para el gráfico, la calculadora, el backtest y el paper trading.
 *
 * Futuros: tamaño, tick, valor del tick y meses salen de la especificación publicada por CME Group (consultada para
 * esta versión). Los **vencimientos se calculan con la regla del contrato** y un calendario de feriados de EE. UU.
 * aproximado (Año Nuevo, Luther King, Presidentes, Viernes Santo, Memorial Day, Juneteenth, Independencia, Trabajo,
 * Acción de Gracias, Navidad): la bolsa puede cambiar fechas. Siempre se muestran como «calculado: verificá en la
 * bolsa». Los márgenes no tienen una fuente gratuita confiable: no se muestran.
 */
import { easterSunday } from "../holidays";

export type AssetClass = "forex" | "future" | "crypto" | "index" | "rate" | "commodity";

export const ASSET_CLASS_LABEL: Record<AssetClass, string> = {
  forex: "Forex",
  future: "Futuros",
  crypto: "Cripto",
  index: "Índices",
  rate: "Tasas y bonos",
  commodity: "Materias primas",
};

export const CURRENCIES = ["USD", "EUR", "GBP", "JPY", "CHF", "AUD", "CAD", "NZD"] as const;
export type Currency = (typeof CURRENCIES)[number];

export type FxPair = {
  symbol: string;
  base: Currency;
  quote: Currency;
  group: "major" | "cross";
  /** Tamaño del pip (0,0001; 0,01 en pares contra yen). */
  pip: number;
};

const pair = (base: Currency, quote: Currency, group: FxPair["group"]): FxPair => ({
  symbol: `${base}${quote}`,
  base,
  quote,
  group,
  pip: quote === "JPY" ? 0.01 : 0.0001,
});

export const FX_PAIRS: FxPair[] = [
  pair("EUR", "USD", "major"),
  pair("GBP", "USD", "major"),
  pair("USD", "JPY", "major"),
  pair("USD", "CHF", "major"),
  pair("AUD", "USD", "major"),
  pair("USD", "CAD", "major"),
  pair("NZD", "USD", "major"),
  pair("EUR", "GBP", "cross"),
  pair("EUR", "JPY", "cross"),
  pair("GBP", "JPY", "cross"),
  pair("AUD", "JPY", "cross"),
  pair("EUR", "AUD", "cross"),
  pair("GBP", "AUD", "cross"),
  pair("EUR", "CHF", "cross"),
  pair("EUR", "CAD", "cross"),
  pair("AUD", "NZD", "cross"),
  pair("CAD", "JPY", "cross"),
  pair("CHF", "JPY", "cross"),
  pair("NZD", "JPY", "cross"),
  pair("GBP", "CHF", "cross"),
];
export const FX_BY_SYMBOL = new Map(FX_PAIRS.map((p) => [p.symbol, p]));

/** Un lote estándar son 100.000 unidades de la moneda base. */
export const FX_LOT = 100_000;

// --- Futuros ---

export const MONTH_CODES = ["F", "G", "H", "J", "K", "M", "N", "Q", "U", "V", "X", "Z"] as const;
export type MonthCode = (typeof MONTH_CODES)[number];
export const MONTH_CODE_LABEL: Record<MonthCode, string> = {
  F: "ene",
  G: "feb",
  H: "mar",
  J: "abr",
  K: "may",
  M: "jun",
  N: "jul",
  Q: "ago",
  U: "sep",
  V: "oct",
  X: "nov",
  Z: "dic",
};

export type ExpiryRule =
  /** Tercer viernes del mes del contrato (índices accionarios). */
  | { kind: "third_friday" }
  /** El día hábil N contado desde el final del mes del contrato (1 = último). */
  | { kind: "nth_last_bday"; n: number; monthOffset?: number }
  /** N días hábiles antes del día `day` del mes (monthOffset −1 = mes anterior al del contrato). */
  | { kind: "bdays_before_day"; n: number; day: number; monthOffset: number }
  /** N días hábiles antes del día hábil `before` contado desde el final del mes. */
  | { kind: "bdays_before_last_bday"; n: number }
  /** WTI: 3 días hábiles antes del 25 del mes anterior (4 si el 25 no es hábil). `extra` corre días antes (micro). */
  | { kind: "wti"; extra: number };

export type FutureSpec = {
  root: string;
  name: string;
  exchange: "CME" | "CBOT" | "NYMEX" | "COMEX";
  cls: "index" | "commodity" | "rate";
  sector: "Índices" | "Energía" | "Metales" | "Agrícolas" | "Tasas";
  /** Qué es un contrato, en texto. */
  size: string;
  /** Valor de un punto de precio, en USD. */
  pointValue: number;
  tick: number;
  /** Valor del tick en USD (= tick × punto). */
  tickValue: number;
  /** Cómo se cotiza (para mostrar). */
  quote: string;
  months: MonthCode[];
  expiry: ExpiryRule;
  /** Primer día de aviso (contratos con entrega física). */
  firstNotice: ExpiryRule | null;
  settlement: "efectivo" | "física";
  hours: string;
  /** Contrato «hermano» (micro o grande). */
  sibling: string | null;
  /** Código del reporte COT de la CFTC (Legacy). */
  cot: string | null;
  /** Días antes del vencimiento en que se suele pasar al siguiente (si no hay volumen por contrato para detectarlo). */
  rollDaysBefore: number;
};

const QUARTERS: MonthCode[] = ["H", "M", "U", "Z"];
const ALL_MONTHS: MonthCode[] = [...MONTH_CODES];
const GLOBEX_INDEX = "Domingo a viernes 18:00–17:00 (Nueva York), pausa diaria 17:00–18:00";
const GLOBEX_ENERGY = "Domingo a viernes 18:00–17:00 (Nueva York), pausa diaria 17:00–18:00";
const CBOT_GRAINS = "Domingo a viernes 19:00–7:45 y lunes a viernes 8:30–13:20 (Chicago)";
const LAST_PREV_BDAY: ExpiryRule = { kind: "nth_last_bday", n: 1, monthOffset: -1 };

export const FUTURES: FutureSpec[] = [
  {
    root: "ES",
    name: "E-mini S&P 500",
    exchange: "CME",
    cls: "index",
    sector: "Índices",
    size: "USD 50 × índice S&P 500",
    pointValue: 50,
    tick: 0.25,
    tickValue: 12.5,
    quote: "puntos de índice",
    months: QUARTERS,
    expiry: { kind: "third_friday" },
    firstNotice: null,
    settlement: "efectivo",
    hours: GLOBEX_INDEX,
    sibling: "MES",
    cot: "13874A",
    rollDaysBefore: 8,
  },
  {
    root: "MES",
    name: "Micro E-mini S&P 500",
    exchange: "CME",
    cls: "index",
    sector: "Índices",
    size: "USD 5 × índice S&P 500",
    pointValue: 5,
    tick: 0.25,
    tickValue: 1.25,
    quote: "puntos de índice",
    months: QUARTERS,
    expiry: { kind: "third_friday" },
    firstNotice: null,
    settlement: "efectivo",
    hours: GLOBEX_INDEX,
    sibling: "ES",
    cot: "13874U",
    rollDaysBefore: 8,
  },
  {
    root: "NQ",
    name: "E-mini Nasdaq-100",
    exchange: "CME",
    cls: "index",
    sector: "Índices",
    size: "USD 20 × índice Nasdaq-100",
    pointValue: 20,
    tick: 0.25,
    tickValue: 5,
    quote: "puntos de índice",
    months: QUARTERS,
    expiry: { kind: "third_friday" },
    firstNotice: null,
    settlement: "efectivo",
    hours: GLOBEX_INDEX,
    sibling: "MNQ",
    cot: "209742",
    rollDaysBefore: 8,
  },
  {
    root: "MNQ",
    name: "Micro E-mini Nasdaq-100",
    exchange: "CME",
    cls: "index",
    sector: "Índices",
    size: "USD 2 × índice Nasdaq-100",
    pointValue: 2,
    tick: 0.25,
    tickValue: 0.5,
    quote: "puntos de índice",
    months: QUARTERS,
    expiry: { kind: "third_friday" },
    firstNotice: null,
    settlement: "efectivo",
    hours: GLOBEX_INDEX,
    sibling: "NQ",
    cot: "209747",
    rollDaysBefore: 8,
  },
  {
    root: "YM",
    name: "E-mini Dow ($5)",
    exchange: "CBOT",
    cls: "index",
    sector: "Índices",
    size: "USD 5 × índice Dow Jones",
    pointValue: 5,
    tick: 1,
    tickValue: 5,
    quote: "puntos de índice",
    months: QUARTERS,
    expiry: { kind: "third_friday" },
    firstNotice: null,
    settlement: "efectivo",
    hours: GLOBEX_INDEX,
    sibling: "MYM",
    cot: null,
    rollDaysBefore: 8,
  },
  {
    root: "MYM",
    name: "Micro E-mini Dow",
    exchange: "CBOT",
    cls: "index",
    sector: "Índices",
    size: "USD 0,50 × índice Dow Jones",
    pointValue: 0.5,
    tick: 1,
    tickValue: 0.5,
    quote: "puntos de índice",
    months: QUARTERS,
    expiry: { kind: "third_friday" },
    firstNotice: null,
    settlement: "efectivo",
    hours: GLOBEX_INDEX,
    sibling: "YM",
    cot: "124608",
    rollDaysBefore: 8,
  },
  {
    root: "RTY",
    name: "E-mini Russell 2000",
    exchange: "CME",
    cls: "index",
    sector: "Índices",
    size: "USD 50 × índice Russell 2000",
    pointValue: 50,
    tick: 0.1,
    tickValue: 5,
    quote: "puntos de índice",
    months: QUARTERS,
    expiry: { kind: "third_friday" },
    firstNotice: null,
    settlement: "efectivo",
    hours: GLOBEX_INDEX,
    sibling: "M2K",
    cot: "239742",
    rollDaysBefore: 8,
  },
  {
    root: "M2K",
    name: "Micro E-mini Russell 2000",
    exchange: "CME",
    cls: "index",
    sector: "Índices",
    size: "USD 5 × índice Russell 2000",
    pointValue: 5,
    tick: 0.1,
    tickValue: 0.5,
    quote: "puntos de índice",
    months: QUARTERS,
    expiry: { kind: "third_friday" },
    firstNotice: null,
    settlement: "efectivo",
    hours: GLOBEX_INDEX,
    sibling: "RTY",
    cot: "239747",
    rollDaysBefore: 8,
  },
  {
    root: "CL",
    name: "Crude Oil WTI",
    exchange: "NYMEX",
    cls: "commodity",
    sector: "Energía",
    size: "1.000 barriles",
    pointValue: 1000,
    tick: 0.01,
    tickValue: 10,
    quote: "USD por barril",
    months: ALL_MONTHS,
    expiry: { kind: "wti", extra: 0 },
    firstNotice: null,
    settlement: "física",
    hours: GLOBEX_ENERGY,
    sibling: "MCL",
    cot: "067651",
    rollDaysBefore: 5,
  },
  {
    root: "MCL",
    name: "Micro WTI Crude Oil",
    exchange: "NYMEX",
    cls: "commodity",
    sector: "Energía",
    size: "100 barriles",
    pointValue: 100,
    tick: 0.01,
    tickValue: 1,
    quote: "USD por barril",
    months: ALL_MONTHS,
    expiry: { kind: "wti", extra: 1 },
    firstNotice: null,
    settlement: "efectivo",
    hours: GLOBEX_ENERGY,
    sibling: "CL",
    cot: null,
    rollDaysBefore: 5,
  },
  {
    root: "NG",
    name: "Henry Hub Natural Gas",
    exchange: "NYMEX",
    cls: "commodity",
    sector: "Energía",
    size: "10.000 MMBtu",
    pointValue: 10000,
    tick: 0.001,
    tickValue: 10,
    quote: "USD por MMBtu",
    months: ALL_MONTHS,
    expiry: { kind: "bdays_before_day", n: 3, day: 1, monthOffset: 0 },
    firstNotice: null,
    settlement: "física",
    hours: GLOBEX_ENERGY,
    sibling: null,
    cot: "023651",
    rollDaysBefore: 5,
  },
  {
    root: "GC",
    name: "Gold",
    exchange: "COMEX",
    cls: "commodity",
    sector: "Metales",
    size: "100 onzas troy",
    pointValue: 100,
    tick: 0.1,
    tickValue: 10,
    quote: "USD por onza",
    months: ["G", "J", "M", "Q", "V", "Z"],
    expiry: { kind: "nth_last_bday", n: 3 },
    firstNotice: LAST_PREV_BDAY,
    settlement: "física",
    hours: GLOBEX_ENERGY,
    sibling: "MGC",
    cot: "088691",
    rollDaysBefore: 3,
  },
  {
    root: "MGC",
    name: "Micro Gold",
    exchange: "COMEX",
    cls: "commodity",
    sector: "Metales",
    size: "10 onzas troy",
    pointValue: 10,
    tick: 0.1,
    tickValue: 1,
    quote: "USD por onza",
    months: ["G", "J", "M", "Q", "V", "Z"],
    expiry: { kind: "nth_last_bday", n: 3 },
    firstNotice: LAST_PREV_BDAY,
    settlement: "física",
    hours: GLOBEX_ENERGY,
    sibling: "GC",
    cot: "088695",
    rollDaysBefore: 3,
  },
  {
    root: "SI",
    name: "Silver",
    exchange: "COMEX",
    cls: "commodity",
    sector: "Metales",
    size: "5.000 onzas troy",
    pointValue: 5000,
    tick: 0.005,
    tickValue: 25,
    quote: "USD por onza",
    months: ["H", "K", "N", "U", "Z"],
    expiry: { kind: "nth_last_bday", n: 3 },
    firstNotice: LAST_PREV_BDAY,
    settlement: "física",
    hours: GLOBEX_ENERGY,
    sibling: null,
    cot: "084691",
    rollDaysBefore: 3,
  },
  {
    root: "ZC",
    name: "Corn",
    exchange: "CBOT",
    cls: "commodity",
    sector: "Agrícolas",
    size: "5.000 bushels",
    pointValue: 50,
    tick: 0.25,
    tickValue: 12.5,
    quote: "centavos de USD por bushel",
    months: ["H", "K", "N", "U", "Z"],
    expiry: { kind: "bdays_before_day", n: 1, day: 15, monthOffset: 0 },
    firstNotice: LAST_PREV_BDAY,
    settlement: "física",
    hours: CBOT_GRAINS,
    sibling: null,
    cot: "002602",
    rollDaysBefore: 3,
  },
  {
    root: "ZS",
    name: "Soybeans",
    exchange: "CBOT",
    cls: "commodity",
    sector: "Agrícolas",
    size: "5.000 bushels",
    pointValue: 50,
    tick: 0.25,
    tickValue: 12.5,
    quote: "centavos de USD por bushel",
    months: ["F", "H", "K", "N", "Q", "U", "X"],
    expiry: { kind: "bdays_before_day", n: 1, day: 15, monthOffset: 0 },
    firstNotice: LAST_PREV_BDAY,
    settlement: "física",
    hours: CBOT_GRAINS,
    sibling: null,
    cot: "005602",
    rollDaysBefore: 3,
  },
  {
    root: "ZW",
    name: "Chicago SRW Wheat",
    exchange: "CBOT",
    cls: "commodity",
    sector: "Agrícolas",
    size: "5.000 bushels",
    pointValue: 50,
    tick: 0.25,
    tickValue: 12.5,
    quote: "centavos de USD por bushel",
    months: ["H", "K", "N", "U", "Z"],
    expiry: { kind: "bdays_before_day", n: 1, day: 15, monthOffset: 0 },
    firstNotice: LAST_PREV_BDAY,
    settlement: "física",
    hours: CBOT_GRAINS,
    sibling: null,
    cot: "001602",
    rollDaysBefore: 3,
  },
  {
    root: "ZT",
    name: "2-Year T-Note",
    exchange: "CBOT",
    cls: "rate",
    sector: "Tasas",
    size: "USD 200.000 nominales",
    pointValue: 2000,
    tick: 1 / 256,
    tickValue: 7.8125,
    quote: "puntos y 32avos (1/8 de 32avo)",
    months: QUARTERS,
    expiry: { kind: "nth_last_bday", n: 1 },
    firstNotice: LAST_PREV_BDAY,
    settlement: "física",
    hours: GLOBEX_INDEX,
    sibling: null,
    cot: "042601",
    rollDaysBefore: 3,
  },
  {
    root: "ZF",
    name: "5-Year T-Note",
    exchange: "CBOT",
    cls: "rate",
    sector: "Tasas",
    size: "USD 100.000 nominales",
    pointValue: 1000,
    tick: 1 / 128,
    tickValue: 7.8125,
    quote: "puntos y 32avos (1/4 de 32avo)",
    months: QUARTERS,
    expiry: { kind: "nth_last_bday", n: 1 },
    firstNotice: LAST_PREV_BDAY,
    settlement: "física",
    hours: GLOBEX_INDEX,
    sibling: null,
    cot: "044601",
    rollDaysBefore: 3,
  },
  {
    root: "ZN",
    name: "10-Year T-Note",
    exchange: "CBOT",
    cls: "rate",
    sector: "Tasas",
    size: "USD 100.000 nominales",
    pointValue: 1000,
    tick: 1 / 64,
    tickValue: 15.625,
    quote: "puntos y 32avos (1/2 de 32avo)",
    months: QUARTERS,
    expiry: { kind: "bdays_before_last_bday", n: 7 },
    firstNotice: LAST_PREV_BDAY,
    settlement: "física",
    hours: GLOBEX_INDEX,
    sibling: null,
    cot: "043602",
    rollDaysBefore: 3,
  },
  {
    root: "ZB",
    name: "U.S. Treasury Bond",
    exchange: "CBOT",
    cls: "rate",
    sector: "Tasas",
    size: "USD 100.000 nominales",
    pointValue: 1000,
    tick: 1 / 32,
    tickValue: 31.25,
    quote: "puntos y 32avos",
    months: QUARTERS,
    expiry: { kind: "bdays_before_last_bday", n: 7 },
    firstNotice: LAST_PREV_BDAY,
    settlement: "física",
    hours: GLOBEX_INDEX,
    sibling: null,
    cot: "020601",
    rollDaysBefore: 3,
  },
];
export const FUTURE_BY_ROOT = new Map(FUTURES.map((f) => [f.root, f]));

// --- Cripto (Binance spot) ---

export type CryptoSpec = { symbol: string; base: string; quote: "USDT"; name: string };
export const CRYPTO: CryptoSpec[] = [
  { symbol: "BTCUSDT", base: "BTC", quote: "USDT", name: "Bitcoin" },
  { symbol: "ETHUSDT", base: "ETH", quote: "USDT", name: "Ether" },
  { symbol: "SOLUSDT", base: "SOL", quote: "USDT", name: "Solana" },
  { symbol: "BNBUSDT", base: "BNB", quote: "USDT", name: "BNB" },
  { symbol: "XRPUSDT", base: "XRP", quote: "USDT", name: "XRP" },
  { symbol: "ADAUSDT", base: "ADA", quote: "USDT", name: "Cardano" },
  { symbol: "DOGEUSDT", base: "DOGE", quote: "USDT", name: "Dogecoin" },
  { symbol: "LINKUSDT", base: "LINK", quote: "USDT", name: "Chainlink" },
];
export const CRYPTO_BY_SYMBOL = new Map(CRYPTO.map((c) => [c.symbol, c]));

// --- Calendario hábil de EE. UU. (aproximado) ---

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const dateOf = (s: string) => new Date(`${s}T00:00:00Z`);
const dow = (s: string) => dateOf(s).getUTCDay();
const addD = (s: string, n: number) => {
  const d = dateOf(s);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** N-ésimo día de semana `wd` (0 = domingo) del mes; n = −1 → el último. */
function nthWeekday(y: number, m: number, wd: number, n: number): string {
  if (n > 0) {
    const first = dow(iso(y, m, 1));
    return iso(y, m, 1 + ((wd - first + 7) % 7) + 7 * (n - 1));
  }
  const lastDay = daysIn(y, m);
  const last = dow(iso(y, m, lastDay));
  return iso(y, m, lastDay - ((last - wd + 7) % 7));
}

/** Si cae sábado se corre al viernes; si cae domingo, al lunes. */
function observed(s: string): string {
  const w = dow(s);
  return w === 6 ? addD(s, -1) : w === 0 ? addD(s, 1) : s;
}

const holidayCache = new Map<number, Set<string>>();
export function usMarketHolidays(y: number): Set<string> {
  const hit = holidayCache.get(y);
  if (hit) return hit;
  const set = new Set<string>([
    observed(iso(y, 1, 1)),
    nthWeekday(y, 1, 1, 3),
    nthWeekday(y, 2, 1, 3),
    addD(easterSunday(y), -2),
    nthWeekday(y, 5, 1, -1),
    observed(iso(y, 6, 19)),
    observed(iso(y, 7, 4)),
    nthWeekday(y, 9, 1, 1),
    nthWeekday(y, 11, 4, 4),
    observed(iso(y, 12, 25)),
  ]);
  holidayCache.set(y, set);
  return set;
}

export function isBusinessDay(s: string): boolean {
  const w = dow(s);
  if (w === 0 || w === 6) return false;
  return !usMarketHolidays(Number(s.slice(0, 4))).has(s);
}

function prevBusinessDay(s: string, n = 1): string {
  let d = s;
  let k = 0;
  while (k < n) {
    d = addD(d, -1);
    if (isBusinessDay(d)) k++;
  }
  return d;
}

function lastBusinessDay(y: number, m: number): string {
  let d = iso(y, m, daysIn(y, m));
  while (!isBusinessDay(d)) d = addD(d, -1);
  return d;
}

function shiftMonth(y: number, m: number, off: number): [number, number] {
  const z = y * 12 + (m - 1) + off;
  return [Math.floor(z / 12), (z % 12) + 1];
}

/** Aplica una regla de vencimiento a un contrato (año y mes 1–12). Devuelve «AAAA-MM-DD». */
export function applyRule(rule: ExpiryRule, y: number, m: number): string {
  switch (rule.kind) {
    case "third_friday": {
      const d = nthWeekday(y, m, 5, 3);
      return isBusinessDay(d) ? d : prevBusinessDay(d);
    }
    case "nth_last_bday": {
      const [yy, mm] = shiftMonth(y, m, rule.monthOffset ?? 0);
      const last = lastBusinessDay(yy, mm);
      return rule.n <= 1 ? last : prevBusinessDay(last, rule.n - 1);
    }
    case "bdays_before_day": {
      const [yy, mm] = shiftMonth(y, m, rule.monthOffset);
      return prevBusinessDay(iso(yy, mm, rule.day), rule.n);
    }
    case "bdays_before_last_bday":
      return prevBusinessDay(lastBusinessDay(y, m), rule.n);
    case "wti": {
      const [yy, mm] = shiftMonth(y, m, -1);
      const d25 = iso(yy, mm, 25);
      const base = isBusinessDay(d25) ? prevBusinessDay(d25, 3) : prevBusinessDay(d25, 4);
      return rule.extra ? prevBusinessDay(base, rule.extra) : base;
    }
  }
}

export type Contract = {
  root: string;
  /** «ESZ6» */
  code: string;
  /** «ESZ2026» (sin ambigüedad de década) */
  fullCode: string;
  year: number;
  month: number;
  monthCode: MonthCode;
  lastTrade: string;
  firstNotice: string | null;
  /** Día sugerido para pasar al siguiente (si no se puede detectar por volumen). */
  rollDate: string;
};

export function contractOf(spec: FutureSpec, year: number, month: number): Contract {
  const monthCode = MONTH_CODES[month - 1] as MonthCode;
  const lastTrade = applyRule(spec.expiry, year, month);
  const firstNotice = spec.firstNotice ? applyRule(spec.firstNotice, year, month) : null;
  const limit = firstNotice && firstNotice < lastTrade ? firstNotice : lastTrade;
  return {
    root: spec.root,
    code: `${spec.root}${monthCode}${year % 10}`,
    fullCode: `${spec.root}${monthCode}${year}`,
    year,
    month,
    monthCode,
    lastTrade,
    firstNotice,
    rollDate: prevBusinessDay(limit, spec.rollDaysBefore),
  };
}

/** Próximos `count` contratos que todavía no vencieron a `today` (incluye el que vence hoy). */
export function upcomingContracts(spec: FutureSpec, today: string, count = 4): Contract[] {
  const out: Contract[] = [];
  let y = Number(today.slice(0, 4));
  let m = Number(today.slice(5, 7));
  for (let guard = 0; out.length < count && guard < 60; guard++) {
    const code = MONTH_CODES[m - 1] as MonthCode;
    if (spec.months.includes(code)) {
      const c = contractOf(spec, y, m);
      if (c.lastTrade >= today) out.push(c);
    }
    [y, m] = shiftMonth(y, m, 1);
  }
  return out;
}

/** Contrato «frente» para operar hoy: el primero cuyo día de rollover sugerido todavía no llegó. */
export function frontContract(spec: FutureSpec, today: string): { front: Contract; next: Contract; rollIn: number } {
  const list = upcomingContracts(spec, today, 3);
  const [a, b, c] = list as [Contract, Contract, Contract];
  const front = today >= a.rollDate ? b : a;
  const next = front === a ? b : c;
  const rollIn = Math.round((dateOf(front.rollDate).getTime() - dateOf(today).getTime()) / 86_400_000);
  return { front, next, rollIn };
}

/** Interpreta «ESZ6», «ESZ2026», «MNQH27». `today` resuelve la década de los códigos de un dígito. */
export function parseContractCode(raw: string, today: string): Contract | null {
  const s = raw.trim().toUpperCase();
  const m = s.match(/^([A-Z0-9]{1,3}?)([FGHJKMNQUVXZ])(\d{1,4})$/);
  if (!m) return null;
  const spec = FUTURE_BY_ROOT.get(m[1] as string);
  if (!spec) return null;
  const month = MONTH_CODES.indexOf(m[2] as MonthCode) + 1;
  const digits = m[3] as string;
  let year: number;
  if (digits.length === 4) year = Number(digits);
  else if (digits.length === 2) year = 2000 + Number(digits);
  else {
    const ty = Number(today.slice(0, 4));
    const d = Number(digits);
    year = ty - (ty % 10) + d;
    if (year < ty - 1) year += 10;
  }
  return contractOf(spec, year, month);
}

// --- Series continuas ---

export type ContinuousMethod = "sin_ajuste" | "ajuste_diferencia" | "ajuste_ratio";
export const CONTINUOUS_LABEL: Record<ContinuousMethod, string> = {
  sin_ajuste: "Continua sin ajustar (saltos reales en cada cambio de contrato)",
  ajuste_diferencia: "Continua ajustada hacia atrás por diferencia (precios viejos corridos; distancias en puntos correctas)",
  ajuste_ratio: "Continua ajustada hacia atrás por proporción (porcentajes correctos; precios viejos no negociados)",
};

type Bar = { t: number; o: number; h: number; l: number; c: number; v: number | null };
export type RollEvent = { t: number; from: string; to: string; gap: number; ratio: number; reason: "volumen" | "calendario" };

/**
 * Detecta el día en que el contrato siguiente pasa a tener más volumen que el actual (compara velas del mismo tiempo).
 * Devuelve `null` si nunca pasa o si falta volumen.
 */
export function liquidityRollTime(current: Bar[], next: Bar[]): number | null {
  const byT = new Map(next.map((b) => [b.t, b]));
  for (const b of current) {
    const n = byT.get(b.t);
    if (!n || b.v === null || n.v === null) continue;
    if (n.v > b.v) return b.t;
  }
  return null;
}

/**
 * Arma una serie continua a partir de contratos ordenados por vencimiento. En cada cambio usa el primer tiempo
 * común a partir del rollover (por volumen si hay, si no por calendario) y mide el salto entre cierres de ese tiempo.
 * Los ajustes se aplican hacia atrás; la última parte queda con precios reales.
 */
export function buildContinuous(contracts: { contract: Contract; bars: Bar[] }[], method: ContinuousMethod): { bars: Bar[]; rolls: RollEvent[] } {
  if (contracts.length === 0) return { bars: [], rolls: [] };
  const segments: Bar[][] = [];
  const rolls: RollEvent[] = [];
  let startT = -Infinity;
  for (let i = 0; i < contracts.length; i++) {
    const cur = contracts[i] as { contract: Contract; bars: Bar[] };
    const nxt = contracts[i + 1];
    if (!nxt) {
      segments.push(cur.bars.filter((b) => b.t >= startT));
      break;
    }
    let rollT = liquidityRollTime(
      cur.bars.filter((b) => b.t >= startT),
      nxt.bars,
    );
    let reason: RollEvent["reason"] = "volumen";
    if (rollT === null) {
      const cal = dateOf(cur.contract.rollDate).getTime();
      const common = nxt.bars.find((b) => b.t >= cal && cur.bars.some((x) => x.t === b.t));
      rollT = common?.t ?? null;
      reason = "calendario";
    }
    if (rollT === null) {
      segments.push(cur.bars.filter((b) => b.t >= startT));
      startT = (cur.bars.at(-1)?.t ?? startT) + 1;
      continue;
    }
    const a = cur.bars.find((b) => b.t === rollT);
    const b = nxt.bars.find((x) => x.t === rollT);
    segments.push(cur.bars.filter((x) => x.t >= startT && x.t < (rollT as number)));
    if (a && b) rolls.push({ t: rollT, from: cur.contract.code, to: nxt.contract.code, gap: b.c - a.c, ratio: b.c / a.c, reason });
    startT = rollT;
  }
  // Ajuste hacia atrás: cada segmento se corrige con la suma (o producto) de los saltos posteriores.
  const out: Bar[] = [];
  for (let s = 0; s < segments.length; s++) {
    const later = rolls.slice(s);
    const gap = later.reduce((acc, r) => acc + r.gap, 0);
    const ratio = later.reduce((acc, r) => acc * r.ratio, 1);
    for (const b of segments[s] as Bar[]) {
      if (method === "sin_ajuste") out.push(b);
      else if (method === "ajuste_diferencia") out.push({ ...b, o: b.o + gap, h: b.h + gap, l: b.l + gap, c: b.c + gap });
      else out.push({ ...b, o: b.o * ratio, h: b.h * ratio, l: b.l * ratio, c: b.c * ratio });
    }
  }
  return { bars: out, rolls };
}

// --- Búsqueda general ---

export type InstrumentInfo = {
  symbol: string;
  name: string;
  cls: AssetClass;
  /** Para mostrar el precio con los decimales correctos. */
  decimals: number;
  /** Paso mínimo de precio, si se conoce. */
  tick: number | null;
};

export function instrumentInfo(symbol: string, today: string): InstrumentInfo {
  const s = symbol.toUpperCase();
  const fx = FX_BY_SYMBOL.get(s);
  if (fx) return { symbol: s, name: `${fx.base}/${fx.quote}`, cls: "forex", decimals: fx.quote === "JPY" ? 3 : 5, tick: fx.pip / 10 };
  const cr = CRYPTO_BY_SYMBOL.get(s);
  if (cr) return { symbol: s, name: `${cr.name} (${cr.base}/${cr.quote})`, cls: "crypto", decimals: 2, tick: null };
  const root = FUTURE_BY_ROOT.get(s) ?? FUTURE_BY_ROOT.get(s.replace(/[!1]+$/, ""));
  const contract = root ? null : parseContractCode(s, today);
  const spec = root ?? (contract ? FUTURE_BY_ROOT.get(contract.root) : undefined);
  if (spec) {
    const dec = Math.max(0, Math.ceil(-Math.log10(spec.tick) - 1e-9));
    return {
      symbol: s,
      name: contract ? `${spec.name} ${MONTH_CODE_LABEL[contract.monthCode]} ${contract.year}` : `${spec.name} (continuo)`,
      cls: "future",
      decimals: Math.min(6, dec),
      tick: spec.tick,
    };
  }
  return { symbol: s, name: s, cls: "index", decimals: 4, tick: null };
}

/** Redondea un precio al tick (para órdenes y stops). */
export const roundToTick = (price: number, tick: number) => Math.round(price / tick) * tick;
