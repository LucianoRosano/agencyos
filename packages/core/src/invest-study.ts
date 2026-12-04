import { addDays } from "./dates";
import { formatPct, formatPrice, type InvestKind } from "./invest";

/**
 * Estudio de un activo (cripto, acción, CEDEAR, ETF, bono): convierte el historial de precios en una explicación en
 * castellano simple — qué está pasando, por qué se mueve, qué mirar y qué suele convenir según el momento —, con cada
 * número acompañado de qué significa. Funciones puras: los datos los trae `modules/invest/study`.
 * Nunca es una recomendación: explica los números y deja la decisión a la persona.
 */

export type DailyPoint = { day: string; close: number; volume?: number | null };
export type NewsItem = { title: string; url: string; source: string | null; day: string | null };
export type CoinFacts = {
  name: string | null;
  rank: number | null;
  marketCapUsd: number | null;
  athUsd: number | null;
  athDate: string | null;
  athChangePct: number | null;
  circulating: number | null;
  maxSupply: number | null;
  categories: string[];
  genesis: string | null;
};

export type StudyPosition = {
  quantity: number;
  avgCost: number | null;
  targetPrice: number | null;
  stopPrice: number | null;
  buyBelow: number | null;
  watch: boolean;
  thesis: string | null;
  /** Peso en la cartera (%). */
  weight: number | null;
};

export type StudyInput = {
  kind: InvestKind;
  symbol: string;
  name?: string | null;
  currency: string;
  series: DailyPoint[];
  /** Con qué comparar («el mercado»): S&P 500, Bitcoin, Nasdaq… en la misma moneda. */
  bench?: { label: string; series: DailyPoint[] } | null;
  /** CEDEAR: la acción original en EE. UU. (en dólares), para separar el efecto del dólar. */
  underlying?: { label: string; series: DailyPoint[] } | null;
  /** Dólar MEP por día (pesos por dólar), para medir en dólares los activos en pesos. */
  usd?: DailyPoint[] | null;
  position?: StudyPosition | null;
  coin?: CoinFacts | null;
  news?: NewsItem[];
};

export type StudyTone = "good" | "bad" | "neutral";
export type MoodLevel = "up_strong" | "up" | "flat" | "down" | "down_strong" | "unknown";
export type StudyFact = { key: string; label: string; value: string; tone: StudyTone; meaning: string };
export type StudyMove = { day: string; pct: number; benchPct: number | null; note: string; news: NewsItem[] };
export type StudyLevel = { key: string; label: string; value: number; text: string; tone: "muted" | "success" | "danger" };
export type StudyAdvice = { title: string; text: string };

export type StudyResult = {
  points: number;
  enough: boolean;
  from: string | null;
  to: string | null;
  last: number | null;
  headline: string;
  mood: { level: MoodLevel; label: string };
  changes: { key: string; label: string; pct: number | null }[];
  happening: string[];
  why: string[];
  moves: StudyMove[];
  facts: StudyFact[];
  pros: string[];
  cons: string[];
  levels: StudyLevel[];
  advice: StudyAdvice[];
  position: string[];
  /** Medias móviles alineadas con `series` (para el gráfico). */
  lines: { sma50: (number | null)[]; sma200: (number | null)[] };
  glossary: { term: string; text: string }[];
};

// --- Indicadores (puros) ---

export function sma(values: number[], k: number): (number | null)[] {
  const out: (number | null)[] = [];
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i] as number;
    if (i >= k) sum -= values[i - k] as number;
    out.push(i >= k - 1 ? sum / k : null);
  }
  return out;
}

/** RSI de Wilder (14 por defecto). Null si hay pocos datos. */
export function rsi(values: number[], k = 14): number | null {
  if (values.length <= k) return null;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= k; i++) {
    const d = (values[i] as number) - (values[i - 1] as number);
    if (d >= 0) gain += d;
    else loss -= d;
  }
  gain /= k;
  loss /= k;
  for (let i = k + 1; i < values.length; i++) {
    const d = (values[i] as number) - (values[i - 1] as number);
    gain = (gain * (k - 1) + Math.max(d, 0)) / k;
    loss = (loss * (k - 1) + Math.max(-d, 0)) / k;
  }
  if (loss === 0) return gain === 0 ? 50 : 100;
  return 100 - 100 / (1 + gain / loss);
}

export function returns(values: number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < values.length; i++) {
    const prev = values[i - 1] as number;
    if (prev > 0) out.push((values[i] as number) / prev - 1);
  }
  return out;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);
function stdev(xs: number[]) {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1));
}

/** Peor caída desde un pico (fracción negativa, p. ej. -0,32). */
export function maxDrawdown(values: number[]): number {
  let peak = Number.NEGATIVE_INFINITY;
  let worst = 0;
  for (const v of values) {
    peak = Math.max(peak, v);
    if (peak > 0) worst = Math.min(worst, v / peak - 1);
  }
  return worst;
}

/** Variación desde el último cierre en o antes de `days` días atrás (calendario). Null si no hay dato tan viejo. */
export function changeSince(series: DailyPoint[], days: number): number | null {
  const last = series.at(-1);
  if (!last) return null;
  const target = addDays(last.day, -days);
  let base: DailyPoint | undefined;
  for (let i = series.length - 2; i >= 0; i--) {
    const p = series[i] as DailyPoint;
    if (p.day <= target) {
      base = p;
      break;
    }
  }
  return base && base.close > 0 ? last.close / base.close - 1 : null;
}

/** Retornos diarios de dos series en los días que tienen en común (de un día común al siguiente). */
export function pairedReturns(a: DailyPoint[], b: DailyPoint[], since?: string) {
  const bm = new Map(b.map((p) => [p.day, p.close]));
  const common = a.filter((p) => bm.has(p.day) && (!since || p.day >= since));
  const ra: number[] = [];
  const rb: number[] = [];
  for (let i = 1; i < common.length; i++) {
    const pa = common[i - 1] as DailyPoint;
    const ca = common[i] as DailyPoint;
    const pb = bm.get(pa.day) as number;
    const cb = bm.get(ca.day) as number;
    if (pa.close > 0 && pb > 0) {
      ra.push(ca.close / pa.close - 1);
      rb.push(cb / pb - 1);
    }
  }
  return { ra, rb };
}

export function correlation(x: number[], y: number[]): number | null {
  if (x.length < 20 || x.length !== y.length) return null;
  const mx = mean(x);
  const my = mean(y);
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < x.length; i++) {
    const dx = (x[i] as number) - mx;
    const dy = (y[i] as number) - my;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null;
}

export function beta(x: number[], y: number[]): number | null {
  if (x.length < 20 || x.length !== y.length) return null;
  const mx = mean(x);
  const my = mean(y);
  let cov = 0;
  let vy = 0;
  for (let i = 0; i < x.length; i++) {
    cov += ((x[i] as number) - mx) * ((y[i] as number) - my);
    vy += ((y[i] as number) - my) ** 2;
  }
  return vy ? cov / vy : null;
}

/** Orden por día, sin repetidos (gana el último) y sin precios no positivos. */
export function cleanSeries(series: DailyPoint[]): DailyPoint[] {
  const m = new Map<string, DailyPoint>();
  for (const p of series) if (Number.isFinite(p.close) && p.close > 0 && /^\d{4}-\d{2}-\d{2}$/.test(p.day)) m.set(p.day, p);
  return [...m.values()].sort((x, y) => x.day.localeCompare(y.day));
}

// --- Textos ---

const pct = (f: number | null, decimals = 1) => formatPct(f === null ? null : f * 100, { sign: true, decimals });
const pctAbs = (f: number, decimals = 0) => formatPct(Math.abs(f) * 100, { decimals });
const dmy = (d: string) => d.split("-").reverse().join("/");
const num2 = (n: number) => new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2, minimumFractionDigits: 2 }).format(n);
const compact = (n: number) =>
  n >= 1e12
    ? `${num2(n / 1e12)} billones`
    : n >= 1e9
      ? `${num2(n / 1e9)} mil millones`
      : n >= 1e6
        ? `${num2(n / 1e6)} millones`
        : new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 }).format(n);
const upDown = (f: number, up = "subió", down = "bajó") => (f >= 0 ? up : down);

const MOOD_LABEL: Record<MoodLevel, string> = {
  up_strong: "En suba firme",
  up: "En suba",
  flat: "De costado",
  down: "En baja",
  down_strong: "En baja fuerte",
  unknown: "Sin datos suficientes",
};

const KIND_NOUN: Partial<Record<InvestKind, string>> = {
  crypto: "la cripto",
  cedear: "el CEDEAR",
  stock_ar: "la acción",
  stock_us: "la acción",
  etf: "el ETF",
  bond: "el bono",
  fci: "el fondo",
};

/** Volatilidad anual de referencia por tipo (para decir si «se mueve mucho»). */
const NORMAL_VOL: Partial<Record<InvestKind, number>> = { crypto: 0.6, bond: 0.15, etf: 0.2, fci: 0.1 };

export const STUDY_GLOSSARY: { term: string; text: string }[] = [
  {
    term: "Media móvil (50 y 200 días)",
    text: "El promedio del precio de los últimos 50 o 200 días. Suaviza el ruido diario: si el precio está arriba de su media, la tendencia es alcista; abajo, bajista. La de 200 días mira el fondo (casi un año); la de 50, los últimos meses.",
  },
  {
    term: "Cruce dorado y cruce de la muerte",
    text: "Cuando la media de 50 días pasa por arriba de la de 200 se llama «cruce dorado» (señal de que la suba toma fuerza). Al revés, «cruce de la muerte» (la baja toma fuerza). Son señales lentas: confirman, no adivinan.",
  },
  {
    term: "RSI (índice de fuerza relativa)",
    text: "Va de 0 a 100 y mide si subió o bajó muy rápido en las últimas 2–3 semanas. Arriba de 70: «sobrecomprado» (subió mucho, es común una pausa). Debajo de 30: «sobrevendido» (cayó mucho, puede rebotar). No dice cuándo cambia la tendencia.",
  },
  {
    term: "Volatilidad",
    text: "Cuánto se mueve el precio. Una volatilidad anual del 40 % quiere decir que en un año normal puede terminar bastante más arriba o más abajo; cuanto más alta, más nervios y más riesgo. Referencia: bonos 5–15 %, acciones 20–35 %, cripto 50–90 %.",
  },
  {
    term: "Caída máxima",
    text: "La peor caída desde un pico hasta un piso en el período. Sirve para preguntarte: ¿aguantaría ver mi inversión así sin vender por miedo?",
  },
  {
    term: "Correlación y beta",
    text: "La correlación (de -1 a 1) dice cuánto se mueve junto con el mercado: cerca de 1, casi igual; cerca de 0, por su cuenta. La beta dice cuánto más: beta 1,5 quiere decir que si el mercado se mueve 1 %, este suele moverse 1,5 %.",
  },
  {
    term: "Soporte y resistencia",
    text: "Un soporte es un precio donde antes dejó de caer (aparecieron compradores); una resistencia, donde antes dejó de subir. Si se rompen, el movimiento suele seguir en esa dirección.",
  },
  {
    term: "CEDEAR y dólar CCL",
    text: "Un CEDEAR es una acción del exterior que se compra en pesos en Argentina. Su precio en pesos sigue a la acción en dólares multiplicada por el dólar CCL (contado con liquidación): por eso un CEDEAR puede subir en pesos aunque la empresa no suba, solo porque subió el dólar.",
  },
  {
    term: "Dólar MEP",
    text: "El dólar que se obtiene comprando y vendiendo bonos en la bolsa. Medir en dólares MEP un activo en pesos te dice si de verdad ganaste o si solo le ganó a la inflación.",
  },
  {
    term: "Capitalización y suministro (cripto)",
    text: "Capitalización = precio × cantidad de monedas en circulación: el «tamaño» de la cripto. Suministro máximo: cuántas monedas van a existir como máximo (Bitcoin: 21 millones); si no hay máximo, se pueden seguir emitiendo y eso diluye.",
  },
  {
    term: "Máximo histórico (ATH)",
    text: "El precio más alto que alcanzó alguna vez. Estar muy lejos puede ser oportunidad o señal de que el interés se fue: depende de por qué cayó.",
  },
  {
    term: "Aportes periódicos (promediar)",
    text: "Comprar un monto fijo cada semana o mes, suba o baje. Evita la tentación de adivinar el mejor momento y baja el riesgo de entrar todo justo en un pico.",
  },
];

// --- Estudio ---

export function analyzeStudy(input: StudyInput): StudyResult {
  const s = cleanSeries(input.series);
  const cur = input.currency;
  const name = input.name || input.coin?.name || input.symbol;
  const noun = KIND_NOUN[input.kind] ?? "el activo";
  const price = (v: number) => formatPrice(String(v), cur);
  const closes = s.map((p) => p.close);
  const last = closes.at(-1) ?? null;
  const lastDay = s.at(-1)?.day ?? null;
  const empty: StudyResult = {
    points: s.length,
    enough: false,
    from: s[0]?.day ?? null,
    to: lastDay,
    last,
    headline: `Todavía no hay precios de ${name} para estudiar.`,
    mood: { level: "unknown", label: MOOD_LABEL.unknown },
    changes: [],
    happening: [],
    why: [],
    moves: [],
    facts: [],
    pros: [],
    cons: [],
    levels: [],
    advice: [],
    position: [],
    lines: { sma50: [], sma200: [] },
    glossary: STUDY_GLOSSARY,
  };
  if (s.length < 2 || last === null || lastDay === null) return { ...empty, position: positionLines(input, null, price) };

  const isCrypto = input.kind === "crypto";
  const perYear = isCrypto ? 365 : 252;
  const rets = returns(closes);
  const ch = {
    d1: changeSince(s, 1) ?? (rets.length ? (rets.at(-1) as number) : null),
    d7: changeSince(s, 7),
    d30: changeSince(s, 30),
    d90: changeSince(s, 90),
    y1: changeSince(s, 365),
  };
  const year = lastDay.slice(0, 4);
  const prevYear = [...s].reverse().find((p) => p.day < `${year}-01-01`);
  const ytd = prevYear ? last / prevYear.close - 1 : null;
  const changes = [
    { key: "d1", label: "Último día", pct: ch.d1 },
    { key: "d7", label: "7 días", pct: ch.d7 },
    { key: "d30", label: "30 días", pct: ch.d30 },
    { key: "d90", label: "3 meses", pct: ch.d90 },
    { key: "ytd", label: `En ${year}`, pct: ytd },
    { key: "y1", label: "1 año", pct: ch.y1 },
  ];

  const s50 = sma(closes, 50);
  const s200 = sma(closes, 200);
  const m50 = s50.at(-1) ?? null;
  const m200 = s200.at(-1) ?? null;
  const m50Prev = s50.length > 20 ? (s50[s50.length - 21] ?? null) : null;
  const slope50 = m50 !== null && m50Prev ? m50 / m50Prev - 1 : null;
  const r14 = rsi(closes);
  const vol = rets.length >= 20 ? stdev(rets.slice(-30)) * Math.sqrt(perYear) : null;
  const typical = rets.length >= 10 ? mean(rets.slice(-60).map(Math.abs)) : null;
  const yearAgo = addDays(lastDay, -365);
  const lastYear = s.filter((p) => p.day >= yearAgo);
  const hiP = lastYear.reduce((a, p) => (p.close > a.close ? p : a), lastYear[0] as DailyPoint);
  const loP = lastYear.reduce((a, p) => (p.close < a.close ? p : a), lastYear[0] as DailyPoint);
  const fromHigh = last / hiP.close - 1;
  const fromLow = last / loP.close - 1;
  const dd = maxDrawdown(lastYear.map((p) => p.close));
  const enough = s.length >= 30;

  // Tendencia
  let mood: MoodLevel = "flat";
  if (m200 !== null && m50 !== null) {
    if (last > m200 && m50 > m200 && last > m50 && (slope50 ?? 0) > 0) mood = "up_strong";
    else if (last < m200 && m50 < m200 && last < m50 && (slope50 ?? 0) < 0) mood = "down_strong";
    else if (last > m200 && (ch.d90 ?? 0) > -0.05) mood = "up";
    else if (last < m200 && (ch.d90 ?? 0) < 0.05) mood = "down";
  } else if (m50 !== null) {
    const r = ch.d90 ?? ch.d30 ?? 0;
    if (last > m50 && r > 0.15) mood = "up_strong";
    else if (last < m50 && r < -0.15) mood = "down_strong";
    else if (last > m50 && r > 0.03) mood = "up";
    else if (last < m50 && r < -0.03) mood = "down";
  } else if (!enough) {
    const r = changeSince(s, 30) ?? last / (closes[0] as number) - 1;
    mood = r > 0.1 ? "up_strong" : r > 0.02 ? "up" : r < -0.1 ? "down_strong" : r < -0.02 ? "down" : "flat";
  }
  if (mood !== "up_strong" && mood !== "down_strong" && Math.abs(ch.d90 ?? ch.d30 ?? 0) < 0.04 && (m50 === null || Math.abs(last / m50 - 1) < 0.03))
    mood = "flat";

  // Cruces de medias en los últimos 30 datos
  let cross: "golden" | "death" | null = null;
  for (let i = Math.max(1, s.length - 30); i < s.length; i++) {
    const a0 = s50[i - 1];
    const b0 = s200[i - 1];
    const a1 = s50[i];
    const b1 = s200[i];
    if (a0 == null || b0 == null || a1 == null || b1 == null) continue;
    if (a0 <= b0 && a1 > b1) cross = "golden";
    if (a0 >= b0 && a1 < b1) cross = "death";
  }

  // Mercado de referencia
  const bench = input.bench && input.bench.series.length > 1 ? { ...input.bench, series: cleanSeries(input.bench.series) } : null;
  const bench30 = bench ? changeSince(bench.series, 30) : null;
  const pairs = bench ? pairedReturns(s, bench.series, addDays(lastDay, -180)) : null;
  const corr = pairs ? correlation(pairs.ra, pairs.rb) : null;
  const bta = pairs ? beta(pairs.ra, pairs.rb) : null;
  const benchMap = new Map((bench?.series ?? []).map((p, i, arr) => [p.day, i > 0 ? p.close / (arr[i - 1] as DailyPoint).close - 1 : null]));

  // --- Qué está pasando ---
  const happening: string[] = [];
  const moodText: Record<MoodLevel, string> = {
    up_strong: `${cap(noun)} viene en una suba firme: está arriba de sus promedios de corto y largo plazo y los promedios apuntan para arriba.`,
    up: `La tendencia de fondo es alcista, aunque sin mucha fuerza en el corto plazo.`,
    flat: `Está de costado: sin una dirección clara en los últimos meses.`,
    down: `La tendencia es bajista: está debajo de su promedio de largo plazo.`,
    down_strong: `${cap(noun)} viene en una baja fuerte: está debajo de sus promedios de corto y largo plazo y siguen apuntando para abajo.`,
    unknown: "",
  };
  if (enough) happening.push(moodText[mood]);
  if (ch.d30 !== null)
    happening.push(
      `En los últimos 30 días ${upDown(ch.d30)} ${pctAbs(ch.d30, 1)}${ch.d7 !== null ? `; en la última semana ${upDown(ch.d7)} ${pctAbs(ch.d7, 1)}` : ""}.`,
    );
  else if (s.length >= 2)
    happening.push(`Desde el ${dmy(s[0]?.day as string)} ${upDown(last / (closes[0] as number) - 1)} ${pctAbs(last / (closes[0] as number) - 1, 1)}.`);
  if (lastYear.length >= 20) {
    if (fromHigh > -0.03) happening.push(`Está en la zona de su máximo del año (${price(hiP.close)}, ${dmy(hiP.day)}).`);
    else if (fromLow < 0.03)
      happening.push(
        `Está en la zona de su mínimo del año (${price(loP.close)}, ${dmy(loP.day)}) y ${pctAbs(fromHigh)} debajo del máximo (${price(hiP.close)} el ${dmy(hiP.day)}).`,
      );
    else
      happening.push(
        `Está ${pctAbs(fromHigh)} debajo de su máximo del año (${price(hiP.close)} el ${dmy(hiP.day)}) y ${pctAbs(fromLow)} arriba del mínimo (${price(loP.close)} el ${dmy(loP.day)}).`,
      );
  }
  if (cross === "golden") happening.push("En el último mes la media de 50 días cruzó por arriba a la de 200 («cruce dorado»): la suba está tomando fuerza.");
  if (cross === "death")
    happening.push("En el último mes la media de 50 días cruzó por debajo a la de 200 («cruce de la muerte»): la baja está tomando fuerza.");
  if (r14 !== null && r14 >= 70) happening.push(`Subió mucho y rápido (RSI ${Math.round(r14)}): está «sobrecomprado» y es común que haga una pausa o corrija.`);
  if (r14 !== null && r14 <= 30) happening.push(`Cayó mucho y rápido (RSI ${Math.round(r14)}): está «sobrevendido» y a veces rebota, aunque no hay garantía.`);
  const normalVol = NORMAL_VOL[input.kind] ?? 0.3;
  if (vol !== null && typical !== null && vol > normalVol * 1.4)
    happening.push(`Se está moviendo más de lo normal: un día típico se mueve ±${pctAbs(typical, 1)}.`);
  if (isCrypto && input.coin?.athUsd && input.coin.athChangePct !== null && input.coin.athChangePct < -10)
    happening.push(
      `Está ${pctAbs(input.coin.athChangePct / 100)} debajo de su máximo histórico (US$ ${new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 }).format(input.coin.athUsd)}${input.coin.athDate ? `, ${dmy(input.coin.athDate)}` : ""}).`,
    );
  const vols = s.map((p) => p.volume ?? null);
  let volTrend: number | null = null;
  if (vols.slice(-37).every((v) => v !== null && v > 0) && vols.length >= 37) {
    const recent = mean(vols.slice(-7) as number[]);
    const before = mean(vols.slice(-37, -7) as number[]);
    volTrend = before ? recent / before - 1 : null;
    if (volTrend !== null && volTrend > 0.3)
      happening.push(`Se está operando ${pctAbs(volTrend)} más que el mes anterior: hay más interés (de compradores o de vendedores).`);
    if (volTrend !== null && volTrend < -0.3) happening.push(`Se está operando ${pctAbs(volTrend)} menos que el mes anterior: el interés bajó.`);
  }

  // --- Por qué se mueve ---
  const why: string[] = [];
  if (bench && ch.d30 !== null && bench30 !== null) {
    const diff = ch.d30 - bench30;
    const similar = Math.sign(ch.d30) === Math.sign(bench30) && Math.abs(diff) <= Math.max(0.03, Math.abs(ch.d30) * 0.4);
    if (similar)
      why.push(
        `En 30 días se movió parecido a ${bench.label} (${pct(ch.d30)} contra ${pct(bench30)}): buena parte del movimiento es el clima general del mercado, no algo propio.`,
      );
    else if (diff > 0)
      why.push(
        `Le fue mejor que ${bench.label} en 30 días (${pct(ch.d30)} contra ${pct(bench30)}): hay algo propio empujando — noticias, resultados, más demanda —. Mirá las noticias de abajo.`,
      );
    else
      why.push(
        `Le fue peor que ${bench.label} en 30 días (${pct(ch.d30)} contra ${pct(bench30)}): algo propio lo está frenando más allá del mercado. Mirá las noticias de abajo.`,
      );
  }
  if (corr !== null && bench) {
    if (corr >= 0.6)
      why.push(
        `Suele moverse junto con ${bench.label} (correlación ${num2(corr)}${bta !== null ? `, beta ${num2(bta)}` : ""}): si el mercado cae, lo más probable es que también caiga${bta !== null && bta > 1.2 ? ", y más fuerte" : ""}.`,
      );
    else if (corr < 0.3)
      why.push(`Se mueve bastante por su cuenta respecto de ${bench.label} (correlación ${num2(corr)}): pesan más sus propias noticias que el mercado.`);
  }
  if (input.underlying && input.underlying.series.length > 1 && ch.d30 !== null) {
    const u30 = changeSince(cleanSeries(input.underlying.series), 30);
    if (u30 !== null) {
      const fx = (1 + ch.d30) / (1 + u30) - 1;
      why.push(
        `En pesos ${upDown(ch.d30)} ${pctAbs(ch.d30, 1)} en 30 días; ${input.underlying.label} en EE. UU. ${upDown(u30)} ${pctAbs(u30, 1)} en dólares. La diferencia (${pct(fx)}) es el dólar CCL: el CEDEAR sigue a la empresa y además al dólar.`,
      );
    }
  }
  let inUsd30: number | null = null;
  let inUsd1y: number | null = null;
  if (cur === "ARS" && input.usd && input.usd.length > 1) {
    const usd = cleanSeries(input.usd);
    const um = new Map(usd.map((p) => [p.day, p.close]));
    const rateAt = (day: string) => {
      if (um.has(day)) return um.get(day) as number;
      const prev = [...usd].reverse().find((p) => p.day <= day);
      return prev?.close ?? null;
    };
    const inUsd = s
      .map((p) => ({ day: p.day, close: rateAt(p.day) ? p.close / (rateAt(p.day) as number) : Number.NaN }))
      .filter((p) => Number.isFinite(p.close));
    inUsd30 = changeSince(inUsd, 30);
    inUsd1y = changeSince(inUsd, 365);
    if (inUsd30 !== null && ch.d30 !== null)
      why.push(
        `Medido en dólares MEP ${upDown(inUsd30, "ganó", "perdió")} ${pctAbs(inUsd30, 1)} en 30 días${inUsd1y !== null ? ` (en un año: ${pct(inUsd1y)})` : ""}. En pesos casi todo sube con la inflación y el dólar; en dólares se ve si de verdad rindió.`,
      );
  }
  if (input.kind === "bond")
    why.push(
      "Los bonos se mueven sobre todo por el riesgo país (la confianza en que el Estado pague), las tasas de interés y el dólar. Si baja el riesgo país, los bonos suben.",
    );
  if (isCrypto && input.symbol.toUpperCase() !== "BTC" && !bench) why.push("Las criptos suelen seguir a Bitcoin: cuando Bitcoin cae fuerte, casi todas caen.");

  // Días de movimientos grandes (últimos 90 días) con noticias de esos días
  const moves: StudyMove[] = [];
  if (typical !== null && s.length > 5) {
    const since = addDays(lastDay, -90);
    const threshold = Math.max(typical * 2.2, isCrypto ? 0.04 : 0.025);
    const cands: { day: string; pct: number }[] = [];
    for (let i = 1; i < s.length; i++) {
      const p = s[i] as DailyPoint;
      if (p.day < since) continue;
      const r = p.close / (s[i - 1] as DailyPoint).close - 1;
      if (Math.abs(r) >= threshold) cands.push({ day: p.day, pct: r });
    }
    cands.sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct));
    for (const c of cands.slice(0, 5).sort((a, b) => b.day.localeCompare(a.day))) {
      const bp = benchMap.get(c.day) ?? null;
      let note: string;
      if (bp === null || !bench) note = c.pct > 0 ? "Fue una suba fuera de lo común." : "Fue una caída fuera de lo común.";
      else if (Math.sign(bp) === Math.sign(c.pct) && Math.abs(bp) >= Math.abs(c.pct) * 0.45)
        note = `Ese día ${bench.label} también ${upDown(bp)} (${pct(bp)}): fue un movimiento de todo el mercado.`;
      else note = `Ese día ${bench.label} se movió ${pct(bp)}: fue algo propio, no del mercado.`;
      const from = addDays(c.day, -1);
      const to = addDays(c.day, 1);
      const news = (input.news ?? []).filter((n) => n.day && n.day >= from && n.day <= to).slice(0, 3);
      moves.push({ day: c.day, pct: c.pct, benchPct: bp, note, news });
    }
  }
  if (moves.length && !moves.some((m) => m.news.length) && (input.news ?? []).length)
    why.push("Las noticias de abajo son las más recientes: los titulares de los días con grandes movimientos no siempre aparecen.");

  // --- Números clave con su significado ---
  const facts: StudyFact[] = [];
  if (m200 !== null) {
    const d = last / m200 - 1;
    facts.push({
      key: "sma200",
      label: "Tendencia de fondo (media de 200 días)",
      value: `${d >= 0 ? "Arriba" : "Abajo"} (${pct(d)}) · ${price(m200)}`,
      tone: d >= 0 ? "good" : "bad",
      meaning:
        d >= 0
          ? `El precio está ${pctAbs(d, 1)} arriba de su promedio de los últimos ~10 meses: la tendencia de fondo es alcista. Mientras se mantenga arriba de ${price(m200)}, la suba de fondo sigue en pie.`
          : `El precio está ${pctAbs(d, 1)} debajo de su promedio de los últimos ~10 meses: la tendencia de fondo es bajista. Volver arriba de ${price(m200)} sería la primera señal de cambio.`,
    });
  }
  if (m50 !== null) {
    const d = last / m50 - 1;
    facts.push({
      key: "sma50",
      label: "Tendencia de corto (media de 50 días)",
      value: `${d >= 0 ? "Arriba" : "Abajo"} (${pct(d)}) · ${price(m50)}`,
      tone: d >= 0 ? "good" : "bad",
      meaning: `El promedio de los últimos 2–3 meses ${slope50 !== null ? `${slope50 >= 0 ? "sube" : "baja"} (${pct(slope50)} en 20 días)` : ""}. ${d >= 0 ? "Estar arriba indica que en los últimos meses dominan los compradores." : "Estar abajo indica que en los últimos meses dominan los vendedores."}`,
    });
  }
  if (r14 !== null)
    facts.push({
      key: "rsi",
      label: "Fuerza relativa (RSI 14)",
      value: String(Math.round(r14)),
      tone: r14 >= 70 ? "bad" : r14 <= 30 ? "good" : "neutral",
      meaning:
        r14 >= 70
          ? "Más de 70: subió muy rápido. No quiere decir que vaya a caer, pero comprar acá es comprar «caro» respecto de hace unas semanas."
          : r14 <= 30
            ? "Menos de 30: cayó muy rápido. A veces rebota; otras veces sigue cayendo. Es más barato que hace unas semanas, no necesariamente barato."
            : "Entre 30 y 70: ni subió ni bajó de forma exagerada últimamente.",
    });
  if (vol !== null)
    facts.push({
      key: "vol",
      label: "Volatilidad anual",
      value: pctAbs(vol),
      tone: vol > normalVol * 1.4 ? "bad" : "neutral",
      meaning: `Cuánto se mueve. ${typical !== null ? `Un día normal se mueve ±${pctAbs(typical, 1)}. ` : ""}Para ${noun} lo habitual ronda el ${pctAbs(normalVol)}: ${vol > normalVol * 1.4 ? "ahora está más nervioso de lo normal." : vol < normalVol * 0.7 ? "ahora está más tranquilo de lo normal." : "está dentro de lo normal."}`,
    });
  if (lastYear.length >= 20)
    facts.push({
      key: "dd",
      label: "Peor caída del año",
      value: pctAbs(dd),
      tone: dd < -0.3 ? "bad" : "neutral",
      meaning: `En el último año llegó a caer ${pctAbs(dd)} desde un pico. Si hubieras invertido $ 100 en el peor momento, habrías visto $ ${Math.round(100 * (1 + dd))}. Preguntate si lo aguantarías sin vender por miedo.`,
    });
  if (lastYear.length >= 20)
    facts.push({
      key: "range",
      label: "Rango del año",
      value: `${price(loP.close)} – ${price(hiP.close)}`,
      tone: "neutral",
      meaning: `Hoy está ${pctAbs(fromHigh)} debajo del máximo y ${pctAbs(fromLow)} arriba del mínimo de los últimos 12 meses. ${fromHigh > -0.05 ? "Cerca del máximo: hay optimismo; también más riesgo de corrección." : fromLow < 0.1 ? "Cerca del mínimo: hay pesimismo; puede ser oportunidad o señal de que algo anda mal." : "En el medio del rango."}`,
    });
  if (corr !== null && bench)
    facts.push({
      key: "corr",
      label: `Relación con ${bench.label}`,
      value: `Correlación ${num2(corr)}${bta !== null ? ` · beta ${num2(bta)}` : ""}`,
      tone: "neutral",
      meaning:
        `${corr >= 0.6 ? "Se mueve muy parecido al mercado." : corr >= 0.3 ? "Se mueve algo parecido al mercado." : "Se mueve bastante por su cuenta."}${bta !== null ? ` Cuando ${bench.label} se mueve 1 %, este suele moverse ${num2(bta)} %.` : ""} ${corr < 0.3 ? "Eso ayuda a diversificar la cartera." : ""}`.trim(),
    });
  if (inUsd1y !== null || inUsd30 !== null)
    facts.push({
      key: "usd",
      label: "En dólares MEP",
      value: `${inUsd30 !== null ? `${pct(inUsd30)} en 30 días` : ""}${inUsd30 !== null && inUsd1y !== null ? " · " : ""}${inUsd1y !== null ? `${pct(inUsd1y)} en 1 año` : ""}`,
      tone: (inUsd1y ?? inUsd30 ?? 0) >= 0 ? "good" : "bad",
      meaning: "Lo que rindió medido en dólares: la forma más honesta de ver si un activo en pesos te hizo ganar.",
    });
  if (isCrypto && input.coin) {
    const c = input.coin;
    if (c.marketCapUsd)
      facts.push({
        key: "mcap",
        label: "Tamaño (capitalización)",
        value: `US$ ${compact(c.marketCapUsd)}${c.rank ? ` · puesto ${c.rank}` : ""}`,
        tone: "neutral",
        meaning: `Precio × monedas en circulación. ${c.rank && c.rank <= 10 ? "Está entre las 10 más grandes: más líquida y, en general, menos riesgosa que las chicas." : c.rank && c.rank > 100 ? "Es chica: puede subir mucho, pero también desaparecer; más riesgo." : "Mediana: más riesgo que Bitcoin o Ethereum."}`,
      });
    if (c.circulating && c.maxSupply)
      facts.push({
        key: "supply",
        label: "Monedas emitidas",
        value: `${pctAbs(c.circulating / c.maxSupply)} del máximo`,
        tone: "neutral",
        meaning: `Hay ${compact(c.circulating)} en circulación de un máximo de ${compact(c.maxSupply)}. Con máximo fijo, no te diluyen: no pueden inventar más monedas sin límite.`,
      });
    else if (c.circulating && !c.maxSupply)
      facts.push({
        key: "supply",
        label: "Monedas emitidas",
        value: `${compact(c.circulating)} · sin máximo`,
        tone: "neutral",
        meaning: "No tiene un máximo de monedas: se pueden seguir emitiendo, y eso puede diluir el valor de las que tenés.",
      });
  }

  // --- A favor y en contra ---
  const pros: string[] = [];
  const cons: string[] = [];
  if (m200 !== null)
    (last > m200 ? pros : cons).push(
      last > m200 ? "Está arriba de su media de 200 días (tendencia de fondo alcista)." : "Está debajo de su media de 200 días (tendencia de fondo bajista).",
    );
  if (cross === "golden") pros.push("Cruce dorado reciente: la suba gana fuerza.");
  if (cross === "death") cons.push("Cruce de la muerte reciente: la baja gana fuerza.");
  if (r14 !== null && r14 >= 70) cons.push("Sobrecomprado: subió muy rápido, es común una pausa.");
  if (r14 !== null && r14 <= 30) pros.push("Sobrevendido: cayó muy rápido, a veces rebota.");
  if (bench && ch.d30 !== null && bench30 !== null) {
    if (ch.d30 - bench30 > 0.03) pros.push(`Le está ganando a ${bench.label}.`);
    if (ch.d30 - bench30 < -0.03) cons.push(`Le está perdiendo contra ${bench.label}.`);
  }
  if (corr !== null && corr < 0.3) pros.push("Se mueve por su cuenta: ayuda a diversificar.");
  if (vol !== null && vol > normalVol * 1.4) cons.push("Más volátil que lo normal: más riesgo de sustos.");
  if (dd < -0.35) cons.push(`Tuvo caídas grandes en el año (hasta ${pctAbs(dd)}).`);
  if (lastYear.length >= 20 && fromHigh > -0.03) cons.push("Está en máximos del año: comprar acá deja poco margen si corrige.");
  if (lastYear.length >= 20 && fromLow < 0.08 && mood !== "down_strong") pros.push("Está cerca del mínimo del año: más barato que en los últimos meses.");
  if (volTrend !== null && volTrend > 0.3 && (ch.d7 ?? 0) > 0) pros.push("Sube con más volumen: la suba tiene respaldo.");
  if (volTrend !== null && volTrend > 0.3 && (ch.d7 ?? 0) < 0) cons.push("Baja con más volumen: hay muchos vendiendo.");
  if (inUsd1y !== null) (inUsd1y >= 0 ? pros : cons).push(inUsd1y >= 0 ? "En dólares viene ganando en el año." : "En dólares viene perdiendo en el año.");
  if (isCrypto && input.coin?.maxSupply) pros.push("Tiene un máximo fijo de monedas.");

  // --- Niveles para mirar ---
  const levels: StudyLevel[] = [];
  const last90 = s.filter((p) => p.day >= addDays(lastDay, -90));
  if (last90.length >= 15) {
    const lo = Math.min(...last90.map((p) => p.close));
    const hi = Math.max(...last90.map((p) => p.close));
    if (lo < last)
      levels.push({
        key: "support",
        label: "Piso de 3 meses",
        value: lo,
        text: `Si baja de ${price(lo)} (lo más bajo de los últimos 3 meses), rompería un piso que ya se defendió: puede seguir cayendo.`,
        tone: "danger",
      });
    if (hi > last)
      levels.push({
        key: "resistance",
        label: "Techo de 3 meses",
        value: hi,
        text: `Si supera ${price(hi)} (lo más alto de los últimos 3 meses), mostraría fuerza nueva.`,
        tone: "success",
      });
  }
  if (m200 !== null)
    levels.push({
      key: "sma200",
      label: "Media 200",
      value: m200,
      text: `${price(m200)}: la línea que separa tendencia alcista de bajista de fondo.`,
      tone: "muted",
    });
  const pos = input.position;
  if (pos?.targetPrice)
    levels.push({ key: "target", label: "Tu objetivo", value: pos.targetPrice, text: `Tu precio objetivo: ${price(pos.targetPrice)}.`, tone: "success" });
  if (pos?.stopPrice)
    levels.push({ key: "stop", label: "Tu revisión", value: pos.stopPrice, text: `Tu precio para revisar el plan: ${price(pos.stopPrice)}.`, tone: "danger" });
  if (pos?.watch && pos.buyBelow)
    levels.push({ key: "buy", label: "Comprarías a", value: pos.buyBelow, text: `Dijiste que comprarías a ${price(pos.buyBelow)}.`, tone: "success" });

  // --- ¿Qué conviene? (escenarios, no recomendaciones) ---
  const advice: StudyAdvice[] = [];
  const up = mood === "up" || mood === "up_strong";
  const down = mood === "down" || mood === "down_strong";
  const hot = r14 !== null && r14 >= 70;
  const cold = r14 !== null && r14 <= 30;
  advice.push({
    title: "Si pensás a largo plazo (años)",
    text: up
      ? "La tendencia acompaña. Lo más prudente suele ser comprar de a poco (aportes periódicos) en vez de todo junto: así no dependés de acertar el día."
      : down
        ? "Está en baja. Si confiás en el activo por razones claras (tu tesis), comprar en partes durante la caída baja tu precio promedio. Si no tenés una razón clara, esperar a que deje de caer (que vuelva arriba de su media de 50 días) evita «atajar un cuchillo que cae»."
        : "No hay una tendencia clara. Es buen momento para definir tu tesis y comprar de a poco si te convence.",
  });
  advice.push({
    title: "Si querés comprar ahora",
    text: hot
      ? "Viene de subir fuerte y rápido: es común una pausa o una corrección. Entrar con una parte y dejar resto para más adelante reduce el riesgo de comprar en el pico."
      : cold
        ? "Cayó mucho en poco tiempo: puede rebotar, pero nadie sabe cuándo termina una caída. Si entrás, que sea una parte y con un precio de revisión definido."
        : up
          ? "El momento no está exagerado para ningún lado. Definí antes a qué precio revisarías la decisión si baja."
          : down
            ? "La tendencia juega en contra: si comprás, hacelo con un monto chico y un plan de qué hacer si sigue bajando."
            : "Sin señales fuertes: decidí por tu tesis y tu plazo, no por el gráfico.",
  });
  if (pos && pos.quantity > 0 && pos.avgCost) {
    const res = last / pos.avgCost - 1;
    let text = res >= 0 ? `Vas ganando ${pctAbs(res, 1)} sobre tu promedio.` : `Vas perdiendo ${pctAbs(res, 1)} sobre tu promedio.`;
    if (pos.targetPrice && last >= pos.targetPrice * 0.95)
      text += ` Está cerca (o arriba) de tu objetivo de ${price(pos.targetPrice)}: decidí qué hacer — vender una parte, subir el objetivo o mantener — antes de que el mercado decida por vos.`;
    else if (pos.stopPrice && last <= pos.stopPrice * 1.05)
      text += ` Está cerca de tu precio de revisión (${price(pos.stopPrice)}): releé tu tesis. Si sigue valiendo, mantener; si cambió, salir no es un fracaso.`;
    else if (down && res < -0.2) text += " Antes de vender por miedo o comprar más por enojo, preguntate si la razón por la que compraste sigue siendo cierta.";
    else if (up && res > 0.3) text += " Tomar una parte de la ganancia es una forma de asegurar algo sin salir del todo.";
    if (pos.weight !== null && pos.weight > 25) text += ` Además es el ${pctAbs(pos.weight / 100)} de tu cartera: mucho en un solo activo.`;
    advice.push({ title: "Si ya lo tenés", text });
  }
  advice.push({
    title: "Siempre",
    text: "Nadie sabe qué va a pasar mañana. Invertí solo lo que no vas a necesitar en el plazo que elegiste, repartí entre varios activos y anotá por qué comprás: te ayuda a no decidir por impulso.",
  });

  const headline = enough
    ? `${name}: ${MOOD_LABEL[mood].toLowerCase()}${ch.d30 !== null ? `, ${pct(ch.d30)} en 30 días` : ""}${lastYear.length >= 20 && fromHigh <= -0.03 ? ` y ${pctAbs(fromHigh)} debajo de su máximo del año` : lastYear.length >= 20 ? " y en la zona de su máximo del año" : ""}.`
    : `${name}: hay pocos datos (${s.length} días), así que el estudio es parcial.`;

  return {
    points: s.length,
    enough,
    from: s[0]?.day ?? null,
    to: lastDay,
    last,
    headline,
    mood: { level: enough ? mood : "unknown", label: enough ? MOOD_LABEL[mood] : MOOD_LABEL.unknown },
    changes,
    happening,
    why,
    moves,
    facts,
    pros,
    cons,
    levels,
    advice,
    position: positionLines(input, last, price),
    lines: { sma50: s50, sma200: s200 },
    glossary: STUDY_GLOSSARY,
  };
}

function positionLines(input: StudyInput, last: number | null, price: (v: number) => string): string[] {
  const p = input.position;
  if (!p) return [];
  const out: string[] = [];
  if (p.quantity > 0 && p.avgCost && last !== null) {
    const r = last / p.avgCost - 1;
    out.push(
      `Tenés ${new Intl.NumberFormat("es-AR", { maximumFractionDigits: 8 }).format(p.quantity)} a un precio promedio de ${price(p.avgCost)}: vas ${pct(r)}.`,
    );
  } else if (p.watch) out.push("Lo tenés en seguimiento: todavía no compraste.");
  if (p.targetPrice && last !== null) out.push(`Tu objetivo (${price(p.targetPrice)}) está a ${pct(p.targetPrice / last - 1)} del precio actual.`);
  if (p.stopPrice && last !== null) out.push(`Tu precio de revisión (${price(p.stopPrice)}) está a ${pct(p.stopPrice / last - 1)}.`);
  if (p.watch && p.buyBelow && last !== null)
    out.push(
      `Comprarías a ${price(p.buyBelow)}: ${p.buyBelow >= last ? "ya está en ese precio o debajo." : `falta que baje ${pctAbs(p.buyBelow / last - 1, 1)}.`}`,
    );
  if (p.thesis) out.push(`Tu tesis: «${p.thesis.trim().slice(0, 400)}». ¿Sigue siendo cierta con lo que está pasando?`);
  else out.push("Todavía no escribiste por qué lo tenés (tu tesis). Anotarlo te ayuda a decidir con la cabeza fría cuando se mueve fuerte.");
  return out;
}

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
