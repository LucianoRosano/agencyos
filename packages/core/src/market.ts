/**
 * Indicador de acciones y termómetro del mercado (puro, sin red): con el historial diario de cierres arma
 * un puntaje de 0 a 100 por acción (tendencia, impulso, fuerza contra el mercado, RSI, distancia al máximo y
 * volatilidad) y un termómetro de «miedo y codicia» por mercado (impulso, amplitud, máximos contra mínimos,
 * volatilidad y RSI del índice). Es análisis técnico explicado: nunca es una recomendación.
 */
import { addDays } from "./dates";
import { type DailyPoint, maxDrawdown, returns, rsi, sma } from "./invest-study";

export type Bar = DailyPoint;

// --- Universo: qué acciones mira el indicador ---

export const SECTORS = [
  "tech",
  "finance",
  "energy",
  "health",
  "consumer",
  "staples",
  "industrial",
  "materials",
  "utilities",
  "realestate",
  "communication",
  "broad",
  "crypto",
  "other",
] as const;
export type Sector = (typeof SECTORS)[number];
export const SECTOR_LABEL: Record<Sector, string> = {
  tech: "Tecnología",
  finance: "Bancos y finanzas",
  energy: "Energía y petróleo",
  health: "Salud",
  consumer: "Consumo",
  staples: "Consumo básico",
  industrial: "Industria",
  materials: "Materiales y acero",
  utilities: "Servicios públicos",
  realestate: "Inmobiliario",
  communication: "Comunicaciones",
  broad: "Índice / diversificado",
  crypto: "Cripto",
  other: "Otro",
};

export type MarketKey = "ar" | "us";
export type UniverseItem = { symbol: string; name: string; market: MarketKey; sector: Sector };

/** Panel líder argentino (las del S&P Merval más operadas), en pesos en BYMA. */
export const AR_PANEL: UniverseItem[] = [
  { symbol: "ALUA", name: "Aluar", sector: "materials" },
  { symbol: "BBAR", name: "BBVA Argentina", sector: "finance" },
  { symbol: "BMA", name: "Banco Macro", sector: "finance" },
  { symbol: "BYMA", name: "BYMA", sector: "finance" },
  { symbol: "CEPU", name: "Central Puerto", sector: "utilities" },
  { symbol: "COME", name: "Comercial del Plata", sector: "industrial" },
  { symbol: "CRES", name: "Cresud", sector: "realestate" },
  { symbol: "CVH", name: "Cablevisión Holding", sector: "communication" },
  { symbol: "EDN", name: "Edenor", sector: "utilities" },
  { symbol: "GGAL", name: "Grupo Galicia", sector: "finance" },
  { symbol: "IRSA", name: "IRSA", sector: "realestate" },
  { symbol: "LOMA", name: "Loma Negra", sector: "materials" },
  { symbol: "METR", name: "Metrogas", sector: "utilities" },
  { symbol: "PAMP", name: "Pampa Energía", sector: "energy" },
  { symbol: "SUPV", name: "Supervielle", sector: "finance" },
  { symbol: "TECO2", name: "Telecom Argentina", sector: "communication" },
  { symbol: "TGNO4", name: "Transportadora Gas del Norte", sector: "utilities" },
  { symbol: "TGSU2", name: "Transportadora Gas del Sur", sector: "energy" },
  { symbol: "TRAN", name: "Transener", sector: "utilities" },
  { symbol: "TXAR", name: "Ternium Argentina", sector: "materials" },
  { symbol: "VALO", name: "Grupo Valores", sector: "finance" },
  { symbol: "YPFD", name: "YPF", sector: "energy" },
].map((x) => ({ ...x, market: "ar" as const, sector: x.sector as Sector }));

/** Acciones de EE. UU. más seguidas en Argentina (todas tienen CEDEAR), en dólares. */
export const US_POPULAR: UniverseItem[] = [
  { symbol: "AAPL", name: "Apple", sector: "tech" },
  { symbol: "MSFT", name: "Microsoft", sector: "tech" },
  { symbol: "NVDA", name: "Nvidia", sector: "tech" },
  { symbol: "GOOGL", name: "Alphabet (Google)", sector: "communication" },
  { symbol: "AMZN", name: "Amazon", sector: "consumer" },
  { symbol: "META", name: "Meta", sector: "communication" },
  { symbol: "TSLA", name: "Tesla", sector: "consumer" },
  { symbol: "MELI", name: "Mercado Libre", sector: "consumer" },
  { symbol: "AMD", name: "AMD", sector: "tech" },
  { symbol: "NFLX", name: "Netflix", sector: "communication" },
  { symbol: "KO", name: "Coca-Cola", sector: "staples" },
  { symbol: "WMT", name: "Walmart", sector: "staples" },
  { symbol: "JPM", name: "JPMorgan", sector: "finance" },
  { symbol: "BRK-B", name: "Berkshire Hathaway", sector: "finance" },
  { symbol: "V", name: "Visa", sector: "finance" },
  { symbol: "XOM", name: "ExxonMobil", sector: "energy" },
  { symbol: "VIST", name: "Vista Energy", sector: "energy" },
  { symbol: "JNJ", name: "Johnson & Johnson", sector: "health" },
  { symbol: "PFE", name: "Pfizer", sector: "health" },
  { symbol: "DIS", name: "Disney", sector: "communication" },
  { symbol: "BABA", name: "Alibaba", sector: "consumer" },
  { symbol: "PBR", name: "Petrobras", sector: "energy" },
  { symbol: "VALE", name: "Vale", sector: "materials" },
  { symbol: "GLOB", name: "Globant", sector: "tech" },
  { symbol: "MSTR", name: "MicroStrategy", sector: "tech" },
  { symbol: "SPY", name: "S&P 500 (ETF)", sector: "broad" },
  { symbol: "QQQ", name: "Nasdaq 100 (ETF)", sector: "broad" },
  { symbol: "DIA", name: "Dow Jones (ETF)", sector: "broad" },
  { symbol: "IWM", name: "Russell 2000 (ETF)", sector: "broad" },
  { symbol: "EWZ", name: "Brasil (ETF)", sector: "broad" },
  { symbol: "GLD", name: "Oro (ETF)", sector: "materials" },
].map((x) => ({ ...x, market: "us" as const, sector: x.sector as Sector }));

/** Sectores de EE. UU. (ETFs SPDR) para el mapa de calor. */
export const US_SECTOR_ETFS: { symbol: string; sector: Sector; name: string }[] = [
  { symbol: "XLK", sector: "tech", name: "Tecnología" },
  { symbol: "XLF", sector: "finance", name: "Finanzas" },
  { symbol: "XLE", sector: "energy", name: "Energía" },
  { symbol: "XLV", sector: "health", name: "Salud" },
  { symbol: "XLY", sector: "consumer", name: "Consumo discrecional" },
  { symbol: "XLP", sector: "staples", name: "Consumo básico" },
  { symbol: "XLI", sector: "industrial", name: "Industria" },
  { symbol: "XLB", sector: "materials", name: "Materiales" },
  { symbol: "XLU", sector: "utilities", name: "Servicios públicos" },
  { symbol: "XLRE", sector: "realestate", name: "Inmobiliario" },
  { symbol: "XLC", sector: "communication", name: "Comunicaciones" },
];

const SECTOR_BY_SYMBOL = new Map<string, Sector>([...AR_PANEL, ...US_POPULAR].map((x) => [x.symbol, x.sector]));
/** Sector conocido de un símbolo (panel, populares y algunos más); `other` si no se sabe. */
export function sectorOf(symbol: string, kind?: string): Sector {
  if (kind === "crypto") return "crypto";
  const s = symbol.toUpperCase();
  // Las especies en dólares de BYMA terminan en D (GGALD = GGAL).
  const hit = SECTOR_BY_SYMBOL.get(s) ?? (s.endsWith("D") ? SECTOR_BY_SYMBOL.get(s.slice(0, -1)) : undefined);
  if (hit) return hit;
  return kind === "etf" ? "broad" : "other";
}

// --- Indicador por acción ---

export const SIGNAL_LEVELS = ["muy_alcista", "alcista", "neutral", "bajista", "muy_bajista"] as const;
export type SignalLevel = (typeof SIGNAL_LEVELS)[number] | "sin_datos";
export const SIGNAL_LABEL: Record<SignalLevel, string> = {
  muy_alcista: "Muy alcista",
  alcista: "Alcista",
  neutral: "Neutral",
  bajista: "Bajista",
  muy_bajista: "Muy bajista",
  sin_datos: "Sin datos",
};
export const levelOfScore = (s: number | null): SignalLevel =>
  s === null ? "sin_datos" : s >= 75 ? "muy_alcista" : s >= 60 ? "alcista" : s >= 40 ? "neutral" : s >= 25 ? "bajista" : "muy_bajista";

export type SignalPart = { key: string; label: string; points: number; max: number; text: string };
export type StockSignal = {
  score: number | null;
  level: SignalLevel;
  price: number | null;
  day: string | null;
  d1: number | null;
  w1: number | null;
  m1: number | null;
  m3: number | null;
  m6: number | null;
  y1: number | null;
  ytd: number | null;
  rsi: number | null;
  sma50: number | null;
  sma200: number | null;
  /** Fracción desde el máximo de 52 semanas (≤ 0). */
  fromHigh: number | null;
  /** Fracción sobre el mínimo de 52 semanas (≥ 0). */
  fromLow: number | null;
  /** Volatilidad anual (fracción). */
  vol: number | null;
  /** Rendimiento de 3 meses menos el del mercado (fracción). */
  relative3m: number | null;
  /** Cruce de medias en las últimas 15 ruedas. */
  cross: "dorado" | "muerte" | null;
  parts: SignalPart[];
  /** Una línea para la tabla. */
  summary: string;
};

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const lerp01 = (x: number, lo: number, hi: number) => clamp01((x - lo) / (hi - lo));
const fmtPct = (f: number, sign = true) => `${sign && f > 0 ? "+" : ""}${(f * 100).toLocaleString("es-AR", { maximumFractionDigits: 1 })} %`;

/** Cierre en o antes de `day` (búsqueda binaria; la serie va ordenada por día). */
export function closeAt(series: Bar[], day: string): number | null {
  let lo = 0;
  let hi = series.length - 1;
  let found: number | null = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const p = series[mid] as Bar;
    if (p.day <= day) {
      found = p.close;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}

const changeFrom = (series: Bar[], days: number) => {
  const last = series.at(-1);
  if (!last) return null;
  const first = series[0] as Bar;
  const target = addDays(last.day, -days);
  if (first.day > target) return null;
  const base = closeAt(series, target);
  return base && base > 0 ? last.close / base - 1 : null;
};

/**
 * Puntaje técnico de 0 a 100 con el porqué de cada parte. Hace falta al menos 60 ruedas; con menos de 200 las
 * partes que usan la media de 200 no cuentan y el puntaje se escala sobre lo que sí se pudo medir.
 */
export function stockSignal(series: Bar[], bench?: Bar[] | null): StockSignal {
  const s = series.filter((p) => Number.isFinite(p.close) && p.close > 0);
  const closes = s.map((p) => p.close);
  const last = s.at(-1) ?? null;
  const price = last?.close ?? null;
  const empty: StockSignal = {
    score: null,
    level: "sin_datos",
    price,
    day: last?.day ?? null,
    d1: s.length > 1 ? (price as number) / (s[s.length - 2] as Bar).close - 1 : null,
    w1: null,
    m1: null,
    m3: null,
    m6: null,
    y1: null,
    ytd: null,
    rsi: null,
    sma50: null,
    sma200: null,
    fromHigh: null,
    fromLow: null,
    vol: null,
    relative3m: null,
    cross: null,
    parts: [],
    summary: "Todavía no hay historia suficiente (hacen falta unos 3 meses de precios).",
  };
  if (!last || s.length < 60) return empty;

  const s50 = sma(closes, 50);
  const s200 = sma(closes, 200);
  const m50 = s50.at(-1) ?? null;
  const m200 = s200.at(-1) ?? null;
  const r = rsi(closes.slice(-120), 14);
  const yearAgo = addDays(last.day, -365);
  const year = s.filter((p) => p.day > yearAgo);
  const hi = Math.max(...year.map((p) => p.close));
  const lo = Math.min(...year.map((p) => p.close));
  const daily = returns(closes.slice(-64));
  const vol =
    daily.length > 20
      ? Math.sqrt(daily.reduce((a, x) => a + x * x, 0) / daily.length - (daily.reduce((a, x) => a + x, 0) / daily.length) ** 2) * Math.sqrt(252)
      : null;
  const m1 = changeFrom(s, 30);
  const m3 = changeFrom(s, 91);
  const m6 = changeFrom(s, 182);
  const y1 = changeFrom(s, 365);
  const startYear = `${last.day.slice(0, 4)}-01-01`;
  const ytdBase = s.filter((p) => p.day < startYear).at(-1)?.close ?? null;
  const ytd = ytdBase ? last.close / ytdBase - 1 : null;
  const bench3 = bench?.length ? changeFrom(bench, 91) : null;
  const relative3m = m3 !== null && bench3 !== null ? m3 - bench3 : null;

  let cross: StockSignal["cross"] = null;
  for (let i = Math.max(200, s.length - 15); i < s.length; i++) {
    const a0 = s50[i - 1];
    const b0 = s200[i - 1];
    const a1 = s50[i];
    const b1 = s200[i];
    if (a0 == null || b0 == null || a1 == null || b1 == null) continue;
    if (a0 <= b0 && a1 > b1) cross = "dorado";
    if (a0 >= b0 && a1 < b1) cross = "muerte";
  }

  const parts: SignalPart[] = [];
  // Tendencia (30)
  if (m200 !== null && m50 !== null) {
    const pts = (price as number) > m200 ? 12 : 0;
    const p2 = (price as number) > m50 ? 8 : 0;
    const p3 = m50 > m200 ? 10 : 0;
    parts.push({
      key: "tendencia",
      label: "Tendencia",
      points: pts + p2 + p3,
      max: 30,
      text:
        pts && p3
          ? `Arriba de su media de 200 días y con la de 50 por encima: tendencia de fondo alcista${p2 ? "" : ", aunque en el corto plazo está flojo (debajo de la media de 50)"}.`
          : !pts && !p3
            ? `Debajo de su media de 200 días y con la de 50 por debajo: tendencia de fondo bajista${p2 ? ", con un rebote de corto plazo" : ""}.`
            : `Tendencia mixta: ${pts ? "arriba" : "debajo"} de la media de 200 días y ${p2 ? "arriba" : "debajo"} de la de 50.`,
    });
  } else if (m50 !== null) {
    const p2 = (price as number) > m50 ? 12 : 0;
    parts.push({
      key: "tendencia",
      label: "Tendencia",
      points: p2,
      max: 12,
      text: `${p2 ? "Arriba" : "Debajo"} de su media de 50 días (todavía no hay 200 días de historia).`,
    });
  }
  // Impulso (25)
  const mom12 = y1 !== null && m1 !== null ? (1 + y1) / (1 + m1) - 1 : null;
  if (mom12 !== null || m3 !== null) {
    const a = mom12 !== null ? lerp01(mom12, -0.4, 0.6) * 15 : null;
    const b = m3 !== null ? lerp01(m3, -0.2, 0.3) * 10 : null;
    parts.push({
      key: "impulso",
      label: "Impulso",
      points: (a ?? 0) + (b ?? 0),
      max: (a !== null ? 15 : 0) + (b !== null ? 10 : 0),
      text: [y1 !== null ? `En 12 meses ${fmtPct(y1)}` : null, m3 !== null ? `en 3 meses ${fmtPct(m3)}` : null]
        .filter(Boolean)
        .join(", ")
        .concat(". Lo que viene subiendo con fuerza suele seguir un tiempo más (y al revés)."),
    });
  }
  // Fuerza contra el mercado (15)
  if (relative3m !== null) {
    parts.push({
      key: "relativa",
      label: "Contra el mercado",
      points: lerp01(relative3m, -0.15, 0.15) * 15,
      max: 15,
      text: `En 3 meses le ${relative3m >= 0 ? "ganó" : "perdió"} al mercado por ${fmtPct(Math.abs(relative3m), false)}.`,
    });
  }
  // RSI (10)
  if (r !== null) {
    const pts = r < 30 ? 4 : r < 45 ? 5 : r <= 70 ? 10 : r <= 80 ? 6 : 2;
    parts.push({
      key: "rsi",
      label: "RSI",
      points: pts,
      max: 10,
      text:
        r > 70
          ? `RSI ${Math.round(r)}: sobrecomprada, subió rápido y suele tomar un respiro.`
          : r < 30
            ? `RSI ${Math.round(r)}: sobrevendida, cayó rápido; puede rebotar, pero la tendencia manda.`
            : `RSI ${Math.round(r)}: ni sobrecomprada ni sobrevendida.`,
    });
  }
  // Distancia al máximo (10)
  const fromHigh = hi > 0 ? (price as number) / hi - 1 : null;
  const fromLow = lo > 0 ? (price as number) / lo - 1 : null;
  if (fromHigh !== null) {
    const pts = fromHigh >= -0.05 ? 10 : fromHigh >= -0.15 ? 7 : fromHigh >= -0.3 ? 4 : 1;
    parts.push({
      key: "maximo",
      label: "Máximo del año",
      points: pts,
      max: 10,
      text: fromHigh >= -0.02 ? "En máximos del año." : `A ${fmtPct(Math.abs(fromHigh), false)} de su máximo del año.`,
    });
  }
  // Volatilidad (10)
  if (vol !== null) {
    const pts = vol < 0.25 ? 10 : vol < 0.4 ? 7 : vol < 0.6 ? 4 : 2;
    parts.push({
      key: "volatilidad",
      label: "Volatilidad",
      points: pts,
      max: 10,
      text: `Se mueve ${fmtPct(vol, false)} al año: ${vol < 0.25 ? "tranquila" : vol < 0.4 ? "normal para una acción" : vol < 0.6 ? "movida" : "muy movida"}.`,
    });
  }
  for (const p of parts) p.points = Math.round(p.points * 10) / 10;
  const got = parts.reduce((a, p) => a + p.points, 0);
  const max = parts.reduce((a, p) => a + p.max, 0);
  const score = max >= 40 ? Math.round((got / max) * 100) : null;
  const level = levelOfScore(score);
  const why = [...parts].sort((a, b) => b.points / b.max - a.points / a.max);
  const best = why[0];
  const worst = why.at(-1);
  // «RSI» queda en mayúsculas; el resto de las etiquetas va en minúscula dentro de la frase.
  const low = (t: string) => t.replace(/^\p{Lu}(?!\p{Lu})/u, (c) => c.toLowerCase());
  const summary =
    score === null
      ? empty.summary
      : `${SIGNAL_LABEL[level]}: ${best ? `${low(best.label)} a favor` : ""}${worst && worst !== best && worst.points / worst.max < 0.5 ? `, ${low(worst.label)} en contra` : ""}${cross === "dorado" ? ". Cruce dorado reciente" : cross === "muerte" ? ". Cruce de la muerte reciente" : ""}.`;

  return {
    score,
    level,
    price,
    day: last.day,
    d1: empty.d1,
    w1: changeFrom(s, 7),
    m1,
    m3,
    m6,
    y1,
    ytd,
    rsi: r,
    sma50: m50,
    sma200: m200,
    fromHigh,
    fromLow,
    vol,
    relative3m,
    cross,
    parts,
    summary,
  };
}

// --- Índice propio y termómetro ---

/**
 * Índice de igual peso (base 100) con varias series: cada día promedia el rendimiento acumulado de las que
 * tienen precio (arrastrando el último cierre). Sirve para el «panel líder» sin depender de una fuente del Merval.
 */
export function equalWeightIndex(members: Bar[][], minShare = 0.6): Bar[] {
  const ok = members.filter((m) => m.length > 1);
  if (!ok.length) return [];
  const days = [...new Set(ok.flatMap((m) => m.map((p) => p.day)))].sort();
  const pos = ok.map(() => 0);
  const lastClose: (number | null)[] = ok.map(() => null);
  const out: Bar[] = [];
  let level = 100;
  for (const day of days) {
    let sum = 0;
    let n = 0;
    let present = 0;
    ok.forEach((m, i) => {
      let p = pos[i] as number;
      while (p < m.length && (m[p] as Bar).day < day) p++;
      pos[i] = p;
      const bar = m[p];
      if (bar && bar.day === day) {
        present++;
        const prev = lastClose[i];
        if (prev && prev > 0) {
          sum += bar.close / prev - 1;
          n++;
        }
        lastClose[i] = bar.close;
      }
    });
    if (present / ok.length < minShare) continue;
    if (n) level *= 1 + sum / n;
    out.push({ day, close: level });
  }
  return out;
}

/** Divide una serie por otra del mismo día (por ejemplo, pesos ÷ dólar CCL = en dólares). */
export function divideSeries(a: Bar[], b: Bar[]): Bar[] {
  return a.map((p) => ({ day: p.day, close: p.close / (closeAt(b, p.day) ?? Number.NaN) })).filter((p) => Number.isFinite(p.close) && p.close > 0);
}

export const THERMO_LEVELS = ["miedo_extremo", "miedo", "neutral", "codicia", "codicia_extrema"] as const;
export type ThermoLevel = (typeof THERMO_LEVELS)[number] | "sin_datos";
export const THERMO_LABEL: Record<ThermoLevel, string> = {
  miedo_extremo: "Miedo extremo",
  miedo: "Miedo",
  neutral: "Neutral",
  codicia: "Codicia",
  codicia_extrema: "Codicia extrema",
  sin_datos: "Sin datos",
};
export const thermoLevel = (v: number | null): ThermoLevel =>
  v === null ? "sin_datos" : v < 25 ? "miedo_extremo" : v < 45 ? "miedo" : v <= 55 ? "neutral" : v <= 75 ? "codicia" : "codicia_extrema";

export type ThermoPart = { key: string; label: string; value: number; text: string };
export type Thermometer = { score: number | null; level: ThermoLevel; parts: ThermoPart[]; reading: string };

/**
 * Termómetro de 0 (miedo extremo) a 100 (codicia extrema), al estilo del índice de CNN pero con datos propios:
 * impulso del índice contra su media de 125 días, amplitud (cuántas acciones están arriba de su media de 50),
 * máximos contra mínimos de 52 semanas, volatilidad (VIX o la del índice contra su promedio) y RSI del índice.
 */
export function marketThermometer(input: { index: Bar[]; members: Bar[][]; vix?: Bar[] | null }): Thermometer {
  const parts: ThermoPart[] = [];
  const idx = input.index;
  const closes = idx.map((p) => p.close);
  const last = idx.at(-1);
  if (last && closes.length >= 125) {
    const m125 = sma(closes, 125).at(-1) as number;
    const diff = last.close / m125 - 1;
    parts.push({
      key: "impulso",
      label: "Impulso",
      value: Math.round(lerp01(diff, -0.1, 0.1) * 100),
      text: `El índice está ${fmtPct(Math.abs(diff), false)} ${diff >= 0 ? "arriba" : "debajo"} de su media de 125 días.`,
    });
  }
  const withData = input.members.filter((m) => m.length >= 60);
  if (withData.length >= 5) {
    const above = withData.filter((m) => {
      const c = m.map((p) => p.close);
      const a = sma(c, 50).at(-1);
      return a != null && (c.at(-1) as number) > a;
    }).length;
    const share = above / withData.length;
    parts.push({
      key: "amplitud",
      label: "Amplitud",
      value: Math.round(share * 100),
      text: `${above} de ${withData.length} acciones están arriba de su media de 50 días.`,
    });
    let highs = 0;
    let lows = 0;
    for (const m of withData) {
      const lastBar = m.at(-1) as Bar;
      const year = m.filter((p) => p.day > addDays(lastBar.day, -365)).map((p) => p.close);
      const h = Math.max(...year);
      const l = Math.min(...year);
      if (lastBar.close >= h * 0.95) highs++;
      else if (lastBar.close <= l * 1.05) lows++;
    }
    parts.push({
      key: "maximos",
      label: "Máximos vs. mínimos",
      value: highs + lows ? Math.round((highs / (highs + lows)) * 100) : 50,
      text: `${highs} cerca de su máximo del año y ${lows} cerca de su mínimo.`,
    });
  }
  const vixNow = input.vix?.at(-1)?.close ?? null;
  if (vixNow !== null) {
    parts.push({
      key: "volatilidad",
      label: "Volatilidad (VIX)",
      value: Math.round((1 - lerp01(vixNow, 12, 35)) * 100),
      text: `El VIX («índice del miedo» de Wall Street) está en ${vixNow.toLocaleString("es-AR", { maximumFractionDigits: 1 })}: ${vixNow < 15 ? "calma" : vixNow < 20 ? "normal" : vixNow < 30 ? "nervios" : "pánico"}.`,
    });
  } else if (closes.length >= 260) {
    const r = returns(closes);
    const sd = (xs: number[]) => {
      const m = xs.reduce((a, x) => a + x, 0) / xs.length;
      return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / xs.length);
    };
    const now = sd(r.slice(-20));
    const year = sd(r.slice(-252));
    const ratio = year > 0 ? now / year : 1;
    parts.push({
      key: "volatilidad",
      label: "Volatilidad",
      value: Math.round((1 - lerp01(ratio, 0.6, 1.6)) * 100),
      text: `Se está moviendo ${ratio >= 1 ? `${ratio.toLocaleString("es-AR", { maximumFractionDigits: 1 })} veces más` : "menos"} que su promedio del año.`,
    });
  }
  const r = closes.length > 30 ? rsi(closes.slice(-120), 14) : null;
  if (r !== null) {
    parts.push({ key: "rsi", label: "RSI del índice", value: Math.round(lerp01(r, 30, 70) * 100), text: `RSI de 14 días en ${Math.round(r)}.` });
  }
  const score = parts.length >= 2 ? Math.round(parts.reduce((a, p) => a + p.value, 0) / parts.length) : null;
  const level = thermoLevel(score);
  const reading =
    score === null
      ? "Todavía no hay datos suficientes."
      : level === "miedo_extremo" || level === "miedo"
        ? "Hay miedo: muchos venden por nervios. Históricamente, los momentos de miedo fueron mejores para comprar de a poco que para vender, pero el miedo puede durar."
        : level === "neutral"
          ? "Ni miedo ni euforia: el mercado está tranquilo."
          : "Hay codicia: todo sube y todos quieren entrar. Es buen momento para revisar el plan y no comprar apurado; en la euforia los precios suelen estar más caros.";
  return { score, level, parts, reading };
}

/** Clasificación del índice de miedo y codicia cripto (alternative.me) en castellano. */
export function cryptoFearLabel(value: number): string {
  return THERMO_LABEL[thermoLevel(value)];
}

/** Peor caída de una serie (fracción ≤ 0), reexportada para las pantallas del mercado. */
export const seriesDrawdown = (series: Bar[]) => maxDrawdown(series.map((p) => p.close));
