/**
 * Laboratorio de estrategias (puro, sin red, seguro para el cliente): reglas de compra y venta escritas como datos,
 * indicadores sobre cierres diarios, simulación con costos, métricas, explicación en castellano, plantillas clásicas
 * y exportación a TradingView (Pine Script v5) y Python. El generador y las pruebas de robustez están en
 * `strategy-lab.ts`.
 *
 * Supuestos (los dice la pantalla): solo compras (sin ventas en corto), todo el capital en cada operación, se miran
 * los cierres diarios; la señal se calcula al cierre y se opera al cierre de la rueda siguiente; el stop y el
 * arrastre se miran al cierre (se vende a ese cierre) y el objetivo se cobra a su precio.
 */

export type Bar = { day: string; close: number };

// --- Reglas ---

export type IndKind = "precio" | "sma" | "ema" | "rsi" | "roc" | "max" | "min" | "boll_sup" | "boll_inf" | "macd" | "macd_senal" | "vol" | "valor";
export type Ind =
  | { k: "precio" }
  | { k: "sma" | "ema" | "rsi" | "roc" | "max" | "min" | "vol"; n: number }
  | { k: "boll_sup" | "boll_inf"; n: number; d: number }
  | { k: "macd" | "macd_senal" }
  | { k: "valor"; v: number };
export type Op = "mayor" | "menor" | "cruza_arriba" | "cruza_abajo";
export type Cond = { a: Ind; op: Op; b: Ind };
export type Rules = {
  /** Todas tienen que cumplirse para comprar. */
  entry: Cond[];
  /** Con que se cumpla una, se vende. */
  exit: Cond[];
  /** Stop: vender si cae esta fracción desde la compra (0,08 = 8 %). */
  stop: number | null;
  /** Objetivo: vender si sube esta fracción desde la compra. */
  target: number | null;
  /** Stop que acompaña: vender si cae esta fracción desde el mejor cierre desde la compra. */
  trail: number | null;
  /** Vender después de estas ruedas como máximo. */
  maxDays: number | null;
};

export const OP_LABEL: Record<Op, string> = {
  mayor: "está arriba de",
  menor: "está debajo de",
  cruza_arriba: "cruza hacia arriba",
  cruza_abajo: "cruza hacia abajo",
};

export type Family = "precio" | "rsi" | "roc" | "vol" | "macd" | "valor";
export function familyOf(i: Ind): Family {
  switch (i.k) {
    case "rsi":
      return "rsi";
    case "roc":
      return "roc";
    case "vol":
      return "vol";
    case "macd":
    case "macd_senal":
      return "macd";
    case "valor":
      return "valor";
    default:
      return "precio";
  }
}

/** Valores «lindos» que usan el generador, la sensibilidad y el armado a mano. */
export const NICE = {
  ma: [5, 8, 10, 13, 15, 20, 25, 30, 40, 50, 60, 80, 100, 120, 150, 200],
  rsiN: [2, 3, 4, 5, 7, 9, 14, 21],
  rsiV: [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95],
  rocN: [5, 10, 20, 40, 60, 90, 126, 180, 252],
  rocV: [-20, -15, -10, -5, -2, 0, 2, 5, 10, 15, 20],
  chan: [5, 10, 15, 20, 30, 40, 55, 80, 100],
  bollN: [10, 15, 20, 30, 50],
  bollD: [1.5, 2, 2.5, 3],
  volN: [10, 20, 40, 60],
  volV: [10, 15, 20, 25, 30, 40, 50, 60, 80, 100],
  macdV: [0],
  stop: [0.03, 0.05, 0.07, 0.1, 0.15, 0.2, 0.25, 0.3],
  target: [0.05, 0.1, 0.15, 0.2, 0.3, 0.5, 1],
  trail: [0.05, 0.08, 0.1, 0.15, 0.2, 0.25, 0.3],
  maxDays: [3, 5, 10, 20, 40, 60, 120, 250],
} as const;

/** Lista de valores para un parámetro de un indicador (n, d o v según con qué se compara). */
export function niceFor(i: Ind, field: "n" | "d" | "v", other?: Ind): readonly number[] {
  if (field === "d") return NICE.bollD;
  if (field === "v") {
    const f = other ? familyOf(other) : "rsi";
    return f === "rsi" ? NICE.rsiV : f === "roc" ? NICE.rocV : f === "vol" ? NICE.volV : f === "macd" ? NICE.macdV : NICE.rsiV;
  }
  switch (i.k) {
    case "rsi":
      return NICE.rsiN;
    case "roc":
      return NICE.rocN;
    case "max":
    case "min":
      return NICE.chan;
    case "boll_sup":
    case "boll_inf":
      return NICE.bollN;
    case "vol":
      return NICE.volN;
    default:
      return NICE.ma;
  }
}

// --- Validación (las reglas llegan del formulario, del MCP o de la base) ---

const N_MAX = 260;
const okN = (n: unknown) => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= N_MAX;
const okFrac = (x: unknown, max: number) => x === null || (typeof x === "number" && Number.isFinite(x) && x > 0 && x <= max);

export function validInd(i: unknown): i is Ind {
  if (!i || typeof i !== "object") return false;
  const x = i as Record<string, unknown>;
  switch (x.k) {
    case "precio":
    case "macd":
    case "macd_senal":
      return true;
    case "sma":
    case "ema":
    case "rsi":
    case "roc":
    case "max":
    case "min":
    case "vol":
      return okN(x.n) && (x.k !== "rsi" || (x.n as number) >= 2) && (x.k !== "vol" || (x.n as number) >= 2);
    case "boll_sup":
    case "boll_inf":
      return okN(x.n) && (x.n as number) >= 2 && typeof x.d === "number" && x.d > 0 && x.d <= 5;
    case "valor":
      return typeof x.v === "number" && Number.isFinite(x.v) && Math.abs(x.v) <= 1000;
    default:
      return false;
  }
}

/** Una comparación tiene sentido si los dos lados son de la misma familia (o uno es un número para un oscilador). */
export function validCond(c: unknown): c is Cond {
  if (!c || typeof c !== "object") return false;
  const x = c as Record<string, unknown>;
  if (!validInd(x.a) || !validInd(x.b) || !["mayor", "menor", "cruza_arriba", "cruza_abajo"].includes(x.op as string)) return false;
  const fa = familyOf(x.a);
  const fb = familyOf(x.b);
  if (fa === "valor") return false;
  if (fb === "valor") return fa !== "precio";
  return fa === fb;
}

/** Revisa unas reglas; devuelve el primer problema en castellano o null. */
export function rulesProblem(r: unknown): string | null {
  if (!r || typeof r !== "object") return "Faltan las reglas";
  const x = r as Record<string, unknown>;
  if (!Array.isArray(x.entry) || x.entry.length < 1) return "Poné al menos una condición para comprar";
  if (x.entry.length > 4) return "Hasta 4 condiciones para comprar";
  if (!Array.isArray(x.exit) || x.exit.length > 3) return "Hasta 3 condiciones para vender";
  if (!x.entry.every(validCond)) return "Hay una condición para comprar que no tiene sentido (compará precio con precio y osciladores con un número)";
  if (!x.exit.every(validCond)) return "Hay una condición para vender que no tiene sentido (compará precio con precio y osciladores con un número)";
  if (!okFrac(x.stop ?? null, 0.9)) return "El stop tiene que estar entre 0 y 90 %";
  if (!okFrac(x.target ?? null, 10)) return "El objetivo tiene que estar entre 0 y 1000 %";
  if (!okFrac(x.trail ?? null, 0.9)) return "El stop que acompaña tiene que estar entre 0 y 90 %";
  const md = x.maxDays ?? null;
  if (md !== null && !(Number.isInteger(md) && (md as number) >= 1 && (md as number) <= 2000)) return "El máximo de ruedas tiene que ser un número entero";
  if (!x.exit.length && x.stop == null && x.target == null && x.trail == null && md == null)
    return "Poné al menos una forma de salir (una condición, stop, objetivo, stop que acompaña o máximo de ruedas)";
  return null;
}

export function normalizeRules(r: Rules): Rules {
  return { entry: r.entry, exit: r.exit, stop: r.stop ?? null, target: r.target ?? null, trail: r.trail ?? null, maxDays: r.maxDays ?? null };
}

/** Clave estable de unas reglas (para no repetir). */
export const rulesKey = (r: Rules) => JSON.stringify(normalizeRules(r));

// --- Indicadores ---

const indKey = (i: Ind): string => {
  switch (i.k) {
    case "precio":
    case "macd":
    case "macd_senal":
      return i.k;
    case "valor":
      return `v${i.v}`;
    case "boll_sup":
    case "boll_inf":
      return `${i.k}${i.n}_${i.d}`;
    default:
      return `${i.k}${i.n}`;
  }
};

/** Cuántas ruedas necesita un indicador antes de tener valor. */
export function lookbackOf(i: Ind): number {
  switch (i.k) {
    case "precio":
    case "valor":
      return 0;
    case "macd":
      return 26;
    case "macd_senal":
      return 35;
    case "ema":
      return i.n * 2;
    case "rsi":
      return i.n * 3;
    default:
      return i.n + 1;
  }
}
export const rulesLookback = (r: Rules) => Math.max(1, ...[...r.entry, ...r.exit].flatMap((c) => [lookbackOf(c.a), lookbackOf(c.b)]));

function smaArr(c: ArrayLike<number>, n: number): Float64Array {
  const out = new Float64Array(c.length).fill(Number.NaN);
  let s = 0;
  let valid = 0;
  for (let i = 0; i < c.length; i++) {
    const v = c[i] as number;
    if (Number.isNaN(v)) {
      s = 0;
      valid = 0;
      continue;
    }
    s += v;
    valid++;
    if (valid > n) s -= c[i - n] as number;
    if (valid >= n) out[i] = s / n;
  }
  return out;
}

function emaArr(c: ArrayLike<number>, n: number): Float64Array {
  const out = new Float64Array(c.length).fill(Number.NaN);
  const k = 2 / (n + 1);
  let prev = Number.NaN;
  let s = 0;
  let cnt = 0;
  for (let i = 0; i < c.length; i++) {
    const v = c[i] as number;
    if (Number.isNaN(v)) continue;
    if (Number.isNaN(prev)) {
      s += v;
      cnt++;
      if (cnt === n) {
        prev = s / n;
        out[i] = prev;
      }
      continue;
    }
    prev = v * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

function rsiArr(c: ArrayLike<number>, n: number): Float64Array {
  const out = new Float64Array(c.length).fill(Number.NaN);
  let g = 0;
  let l = 0;
  for (let i = 1; i < c.length; i++) {
    const d = (c[i] as number) - (c[i - 1] as number);
    const up = d > 0 ? d : 0;
    const dn = d < 0 ? -d : 0;
    if (i <= n) {
      g += up;
      l += dn;
      if (i === n) {
        g /= n;
        l /= n;
        out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
      }
      continue;
    }
    g = (g * (n - 1) + up) / n;
    l = (l * (n - 1) + dn) / n;
    out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
  }
  return out;
}

function stdArr(c: ArrayLike<number>, n: number, mean: Float64Array): Float64Array {
  const out = new Float64Array(c.length).fill(Number.NaN);
  for (let i = n - 1; i < c.length; i++) {
    const m = mean[i] as number;
    if (Number.isNaN(m)) continue;
    let s = 0;
    for (let j = i - n + 1; j <= i; j++) s += ((c[j] as number) - m) ** 2;
    out[i] = Math.sqrt(s / n);
  }
  return out;
}

/** Serie lista para simular: días, cierres y los indicadores ya calculados (se calculan una vez). */
export type PriceSeries = { days: string[]; c: Float64Array; cache: Map<string, Float64Array> };

export function makeSeries(bars: Bar[]): PriceSeries {
  const clean = bars.filter((b) => Number.isFinite(b.close) && b.close > 0);
  return { days: clean.map((b) => b.day), c: Float64Array.from(clean.map((b) => b.close)), cache: new Map() };
}

export function indicator(s: PriceSeries, i: Ind): Float64Array {
  const key = indKey(i);
  const hit = s.cache.get(key);
  if (hit) return hit;
  const c = s.c;
  const N = c.length;
  let out: Float64Array;
  switch (i.k) {
    case "precio":
      out = c;
      break;
    case "valor":
      out = new Float64Array(N).fill(i.v);
      break;
    case "sma":
      out = smaArr(c, i.n);
      break;
    case "ema":
      out = emaArr(c, i.n);
      break;
    case "rsi":
      out = rsiArr(c, i.n);
      break;
    case "roc":
      out = new Float64Array(N).fill(Number.NaN);
      for (let j = i.n; j < N; j++) out[j] = ((c[j] as number) / (c[j - i.n] as number) - 1) * 100;
      break;
    case "max":
    case "min": {
      out = new Float64Array(N).fill(Number.NaN);
      for (let j = i.n; j < N; j++) {
        let m = c[j - 1] as number;
        for (let q = j - i.n; q < j; q++) m = i.k === "max" ? Math.max(m, c[q] as number) : Math.min(m, c[q] as number);
        out[j] = m;
      }
      break;
    }
    case "boll_sup":
    case "boll_inf": {
      const m = indicator(s, { k: "sma", n: i.n });
      const sd = stdArr(c, i.n, m);
      out = new Float64Array(N).fill(Number.NaN);
      const sign = i.k === "boll_sup" ? 1 : -1;
      for (let j = 0; j < N; j++) out[j] = (m[j] as number) + sign * i.d * (sd[j] as number);
      break;
    }
    case "macd": {
      const e12 = indicator(s, { k: "ema", n: 12 });
      const e26 = indicator(s, { k: "ema", n: 26 });
      out = new Float64Array(N);
      for (let j = 0; j < N; j++) out[j] = (e12[j] as number) - (e26[j] as number);
      break;
    }
    case "macd_senal":
      out = emaArr(indicator(s, { k: "macd" }), 9);
      break;
    case "vol": {
      const r = new Float64Array(N).fill(Number.NaN);
      for (let j = 1; j < N; j++) r[j] = Math.log((c[j] as number) / (c[j - 1] as number));
      out = new Float64Array(N).fill(Number.NaN);
      for (let j = i.n; j < N; j++) {
        let m = 0;
        for (let q = j - i.n + 1; q <= j; q++) m += r[q] as number;
        m /= i.n;
        let v = 0;
        for (let q = j - i.n + 1; q <= j; q++) v += ((r[q] as number) - m) ** 2;
        out[j] = Math.sqrt(v / i.n) * Math.sqrt(252) * 100;
      }
      break;
    }
  }
  s.cache.set(key, out);
  return out;
}

/** ¿Se cumple la condición al cierre de la rueda i? (sin datos → no). */
export function condAt(s: PriceSeries, c: Cond, i: number): boolean {
  const a = indicator(s, c.a);
  const b = indicator(s, c.b);
  const ai = a[i] as number;
  const bi = b[i] as number;
  if (Number.isNaN(ai) || Number.isNaN(bi)) return false;
  if (c.op === "mayor") return ai > bi;
  if (c.op === "menor") return ai < bi;
  if (i < 1) return false;
  const ap = a[i - 1] as number;
  const bp = b[i - 1] as number;
  if (Number.isNaN(ap) || Number.isNaN(bp)) return false;
  return c.op === "cruza_arriba" ? ai > bi && ap <= bp : ai < bi && ap >= bp;
}

// --- Simulación ---

export type ExitReason = "regla" | "stop" | "objetivo" | "arrastre" | "tiempo" | "abierta";
export const EXIT_LABEL: Record<ExitReason, string> = {
  regla: "Regla de venta",
  stop: "Stop",
  objetivo: "Objetivo",
  arrastre: "Stop que acompaña",
  tiempo: "Máximo de ruedas",
  abierta: "Sigue abierta",
};
export type Trade = { entryDay: string; entryPrice: number; exitDay: string; exitPrice: number; ret: number; bars: number; reason: ExitReason };

export type BacktestOpts = {
  /** Costo por operación (compra o venta), como fracción: 0,005 = 0,5 %. */
  cost: number;
  /** Primera y última rueda a simular (índices). Por defecto, desde que todos los indicadores tienen valor. */
  from?: number;
  to?: number;
};

export type BacktestResult = {
  from: number;
  to: number;
  /** Capital día a día (arranca en 1). */
  equity: Float64Array;
  trades: Trade[];
  /** Días comprado sobre el total. */
  exposure: number;
  /** Estado al final: comprado, con orden de compra o de venta pendiente para la próxima rueda. */
  end: { inPosition: boolean; pendingEntry: boolean; pendingExit: boolean; entryDay: string | null; entryPrice: number | null; stopLevel: number | null };
};

export function backtest(s: PriceSeries, rules: Rules, opts: BacktestOpts): BacktestResult {
  const N = s.c.length;
  const from = Math.max(opts.from ?? rulesLookback(rules), 1);
  const to = Math.min(opts.to ?? N - 1, N - 1);
  const len = Math.max(0, to - from + 1);
  const equity = new Float64Array(len);
  const trades: Trade[] = [];
  const cost = Math.max(0, opts.cost);
  const c = s.c;
  let eq = 1;
  let units = 0;
  let inPos = false;
  let entryIdx = -1;
  let entryPrice = 0;
  let peak = 0;
  let pendingEntry = false;
  let pendingExit: ExitReason | null = null;
  let daysIn = 0;
  const close = (i: number, price: number, reason: ExitReason) => {
    eq = units * price * (1 - cost);
    trades.push({
      entryDay: s.days[entryIdx] as string,
      entryPrice,
      exitDay: s.days[i] as string,
      exitPrice: price,
      ret: (price * (1 - cost)) / (entryPrice / (1 - cost)) - 1,
      bars: i - entryIdx,
      reason,
    });
    inPos = false;
    units = 0;
  };
  for (let i = from; i <= to; i++) {
    const px = c[i] as number;
    let enteredNow = false;
    let exitedNow = false;
    if (inPos && pendingExit) {
      close(i, px, pendingExit);
      exitedNow = true;
    } else if (!inPos && pendingEntry) {
      eq *= 1 - cost;
      units = eq / px;
      inPos = true;
      entryIdx = i;
      entryPrice = px;
      peak = px;
      enteredNow = true;
    }
    pendingEntry = false;
    pendingExit = null;
    if (inPos && !enteredNow) {
      peak = Math.max(peak, px);
      if (rules.stop !== null && px <= entryPrice * (1 - rules.stop)) {
        close(i, px, "stop");
        exitedNow = true;
      } else if (rules.target !== null && px >= entryPrice * (1 + rules.target)) {
        close(i, entryPrice * (1 + rules.target), "objetivo");
        exitedNow = true;
      } else if (rules.trail !== null && px <= peak * (1 - rules.trail)) {
        close(i, px, "arrastre");
        exitedNow = true;
      }
    }
    if (inPos) {
      eq = units * px;
      daysIn++;
      if (rules.maxDays !== null && i - entryIdx >= rules.maxDays) pendingExit = "tiempo";
      else if (rules.exit.some((x) => condAt(s, x, i))) pendingExit = "regla";
    } else if (!exitedNow && rules.entry.every((x) => condAt(s, x, i))) pendingEntry = true;
    equity[i - from] = eq;
  }
  // La que sigue abierta: se cuenta para las estadísticas al último cierre (sin el costo de salida).
  if (inPos) {
    const last = c[to] as number;
    trades.push({
      entryDay: s.days[entryIdx] as string,
      entryPrice,
      exitDay: s.days[to] as string,
      exitPrice: last,
      ret: last / (entryPrice / (1 - cost)) - 1,
      bars: to - entryIdx,
      reason: "abierta",
    });
  }
  const stopLevel = inPos
    ? Math.max(rules.stop !== null ? entryPrice * (1 - rules.stop) : 0, rules.trail !== null ? peak * (1 - rules.trail) : 0) || null
    : null;
  return {
    from,
    to,
    equity,
    trades,
    exposure: len ? daysIn / len : 0,
    end: {
      inPosition: inPos,
      pendingEntry,
      pendingExit: pendingExit !== null,
      entryDay: inPos ? (s.days[entryIdx] as string) : null,
      entryPrice: inPos ? entryPrice : null,
      stopLevel,
    },
  };
}

// --- Métricas ---

export type Metrics = {
  from: string;
  to: string;
  years: number;
  totalReturn: number;
  cagr: number;
  maxDrawdown: number;
  /** Ruedas máximas sin hacer un nuevo máximo de capital. */
  longestFlat: number;
  sharpe: number | null;
  /** Rendimiento anual sobre la peor caída (cuanto más alto, mejor). */
  retDD: number | null;
  /** Qué tan pareja sube la curva (0 a 1). */
  stability: number;
  trades: number;
  tradesPerYear: number;
  winRate: number | null;
  profitFactor: number | null;
  avgTrade: number | null;
  avgWin: number | null;
  avgLoss: number | null;
  avgBars: number | null;
  exposure: number;
  buyHold: { totalReturn: number; cagr: number; maxDrawdown: number };
};

const yearsBetween = (a: string, b: string) => Math.max((Date.parse(b) - Date.parse(a)) / (365.25 * 86_400_000), 1 / 365);

function ddOf(eq: ArrayLike<number>) {
  let peak = eq[0] ?? 1;
  let dd = 0;
  let flat = 0;
  let longest = 0;
  for (let i = 0; i < eq.length; i++) {
    const v = eq[i] as number;
    if (v >= peak) {
      peak = v;
      flat = 0;
    } else {
      flat++;
      longest = Math.max(longest, flat);
      dd = Math.min(dd, v / peak - 1);
    }
  }
  return { dd, longest };
}

/** R² de la recta sobre el logaritmo del capital: 1 = sube parejo, 0 = no hay tendencia. */
function stabilityOf(eq: ArrayLike<number>): number {
  const n = eq.length;
  if (n < 3) return 0;
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const y = Math.log(eq[i] as number);
    sx += i;
    sy += y;
    sxx += i * i;
    sxy += i * y;
    syy += y * y;
  }
  const cov = sxy - (sx * sy) / n;
  const vx = sxx - (sx * sx) / n;
  const vy = syy - (sy * sy) / n;
  if (vx <= 0 || vy <= 1e-12) return 0;
  const slope = cov / vx;
  if (slope <= 0) return 0;
  return Math.min(1, (cov * cov) / (vx * vy));
}

export function metricsOf(s: PriceSeries, r: BacktestResult): Metrics {
  const from = s.days[r.from] as string;
  const to = s.days[r.to] as string;
  const years = yearsBetween(from, to);
  const eq = r.equity;
  const last = eq.length ? (eq[eq.length - 1] as number) : 1;
  const totalReturn = last - 1;
  const cagr = last > 0 ? last ** (1 / years) - 1 : -1;
  const { dd, longest } = ddOf(eq);
  const rets: number[] = [];
  for (let i = 1; i < eq.length; i++) rets.push((eq[i] as number) / (eq[i - 1] as number) - 1);
  const mean = rets.reduce((a, b) => a + b, 0) / (rets.length || 1);
  const sd = Math.sqrt(rets.reduce((a, b) => a + (b - mean) ** 2, 0) / (rets.length || 1));
  const perYear = eq.length / years;
  const closed = r.trades;
  const wins = closed.filter((t) => t.ret > 0);
  const losses = closed.filter((t) => t.ret <= 0);
  const gw = wins.reduce((a, t) => a + t.ret, 0);
  const gl = -losses.reduce((a, t) => a + t.ret, 0);
  const p0 = s.c[r.from] as number;
  const p1 = s.c[r.to] as number;
  const bhEq = Array.from(s.c.subarray(r.from, r.to + 1), (v) => v / p0);
  return {
    from,
    to,
    years,
    totalReturn,
    cagr,
    maxDrawdown: dd,
    longestFlat: longest,
    sharpe: sd > 0 && rets.length > 20 ? (mean / sd) * Math.sqrt(perYear) : null,
    retDD: dd < 0 ? cagr / -dd : null,
    stability: stabilityOf(eq),
    trades: closed.length,
    tradesPerYear: closed.length / years,
    winRate: closed.length ? wins.length / closed.length : null,
    profitFactor: gl > 0 ? gw / gl : null,
    avgTrade: closed.length ? closed.reduce((a, t) => a + t.ret, 0) / closed.length : null,
    avgWin: wins.length ? gw / wins.length : null,
    avgLoss: losses.length ? -gl / losses.length : null,
    avgBars: closed.length ? closed.reduce((a, t) => a + t.bars, 0) / closed.length : null,
    exposure: r.exposure,
    buyHold: { totalReturn: p1 / p0 - 1, cagr: (p1 / p0) ** (1 / years) - 1, maxDrawdown: ddOf(bhEq).dd },
  };
}

/** Rendimiento por año calendario de la estrategia y de comprar y quedarse. */
export function yearlyReturns(s: PriceSeries, r: BacktestResult): { year: string; strategy: number; buyHold: number }[] {
  const out: { year: string; strategy: number; buyHold: number }[] = [];
  let y = "";
  let eq0 = 1;
  let px0 = s.c[r.from] as number;
  let prevEq = 1;
  let prevPx = px0;
  for (let i = r.from; i <= r.to; i++) {
    const year = (s.days[i] as string).slice(0, 4);
    const eq = r.equity[i - r.from] as number;
    const px = s.c[i] as number;
    if (year !== y) {
      if (y) out.push({ year: y, strategy: prevEq / eq0 - 1, buyHold: prevPx / px0 - 1 });
      y = year;
      eq0 = i === r.from ? 1 : prevEq;
      px0 = i === r.from ? px : prevPx;
    }
    prevEq = eq;
    prevPx = px;
  }
  if (y) out.push({ year: y, strategy: prevEq / eq0 - 1, buyHold: prevPx / px0 - 1 });
  return out;
}

/** Curva para el gráfico (a lo sumo `max` puntos), estrategia contra comprar y quedarse, base 100. */
export function equityChart(s: PriceSeries, r: BacktestResult, max = 260): { day: string; strategy: number; buyHold: number }[] {
  const len = r.equity.length;
  if (!len) return [];
  const step = Math.max(1, Math.ceil(len / max));
  const p0 = s.c[r.from] as number;
  const out: { day: string; strategy: number; buyHold: number }[] = [];
  for (let j = 0; j < len; j += step)
    out.push({ day: s.days[r.from + j] as string, strategy: (r.equity[j] as number) * 100, buyHold: ((s.c[r.from + j] as number) / p0) * 100 });
  if ((len - 1) % step !== 0)
    out.push({ day: s.days[r.to] as string, strategy: (r.equity[len - 1] as number) * 100, buyHold: ((s.c[r.to] as number) / p0) * 100 });
  return out;
}

// --- Qué dice hoy ---

export type TodayAction = "comprar" | "vender" | "mantener" | "esperar";
export const ACTION_LABEL: Record<TodayAction, string> = {
  comprar: "Comprar",
  vender: "Vender",
  mantener: "Mantener",
  esperar: "Esperar",
};

/** Qué dice la estrategia con el último cierre (para operar en la próxima rueda). */
export function todaySignal(s: PriceSeries, rules: Rules, cost = 0) {
  const r = backtest(s, rules, { cost });
  const last = r.trades.at(-1);
  const lastDay = s.days[r.to] ?? null;
  const exitedToday = last && last.reason !== "abierta" && last.exitDay === lastDay;
  const action: TodayAction = r.end.pendingEntry ? "comprar" : r.end.pendingExit ? "vender" : r.end.inPosition ? "mantener" : "esperar";
  return {
    day: lastDay,
    price: lastDay ? (s.c[r.to] as number) : null,
    action: exitedToday && !r.end.pendingEntry ? ("vender" as TodayAction) : action,
    /** Si vendió hoy por stop u objetivo (se vende a ese cierre). */
    exitReason: exitedToday ? last.reason : null,
    inPosition: r.end.inPosition,
    entryDay: r.end.entryDay,
    entryPrice: r.end.entryPrice,
    openReturn: r.end.inPosition && r.end.entryPrice && lastDay ? (s.c[r.to] as number) / r.end.entryPrice - 1 : null,
    stopLevel: r.end.stopLevel,
  };
}

// --- En castellano ---

const fmtN = (v: number) => v.toLocaleString("es-AR", { maximumFractionDigits: 2 });

export function indLabel(i: Ind, other?: Ind): string {
  switch (i.k) {
    case "precio":
      return "el precio";
    case "sma":
      return `la media de ${i.n} días`;
    case "ema":
      return `la media exponencial de ${i.n} días`;
    case "rsi":
      return `el RSI de ${i.n} días`;
    case "roc":
      return `la variación de ${i.n} días`;
    case "max":
      return `el máximo de los ${i.n} días anteriores`;
    case "min":
      return `el mínimo de los ${i.n} días anteriores`;
    case "boll_sup":
      return `la banda de Bollinger de arriba (${i.n} días, ${fmtN(i.d)} desvíos)`;
    case "boll_inf":
      return `la banda de Bollinger de abajo (${i.n} días, ${fmtN(i.d)} desvíos)`;
    case "macd":
      return "el MACD";
    case "macd_senal":
      return "la señal del MACD";
    case "vol":
      return `la volatilidad de ${i.n} días`;
    case "valor": {
      const f = other ? familyOf(other) : "rsi";
      return f === "roc" || f === "vol" ? `${fmtN(i.v)} %` : fmtN(i.v);
    }
  }
}

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

export function condText(c: Cond): string {
  return cap(`${indLabel(c.a, c.b)} ${OP_LABEL[c.op]} ${indLabel(c.b, c.a)}`.replace(/\bde el\b/g, "del").replace(/\ba el\b/g, "al"));
}

const pctTxt = (f: number) => `${(f * 100).toLocaleString("es-AR", { maximumFractionDigits: 1 })} %`;

/** Las reglas en palabras, para leerlas sin saber de trading. */
export function describeRules(r: Rules): { entry: string[]; exit: string[]; risk: string[] } {
  const risk: string[] = [];
  if (r.stop !== null) risk.push(`Stop: si cae ${pctTxt(r.stop)} desde la compra, se vende.`);
  if (r.trail !== null) risk.push(`Stop que acompaña: si cae ${pctTxt(r.trail)} desde el mejor cierre desde que compraste, se vende.`);
  if (r.target !== null) risk.push(`Objetivo: si sube ${pctTxt(r.target)} desde la compra, se vende.`);
  if (r.maxDays !== null) risk.push(`Como máximo ${r.maxDays} ${r.maxDays === 1 ? "rueda" : "ruedas"} comprado.`);
  return { entry: r.entry.map(condText), exit: r.exit.map(condText), risk };
}

/** Nombre corto según lo que hace. */
export function nameOf(r: Rules): string {
  const e = r.entry;
  const first = (pred: (c: Cond) => boolean) => e.find(pred);
  const brk = first((c) => c.a.k === "precio" && c.b.k === "max" && (c.op === "cruza_arriba" || c.op === "mayor"));
  const rsiLow = first((c) => c.a.k === "rsi" && (c.op === "menor" || c.op === "cruza_abajo"));
  const bollLow = first((c) => c.b.k === "boll_inf" && (c.op === "menor" || c.op === "cruza_abajo"));
  const cross = first((c) => (c.a.k === "sma" || c.a.k === "ema") && (c.b.k === "sma" || c.b.k === "ema"));
  const overMa = first((c) => c.a.k === "precio" && (c.b.k === "sma" || c.b.k === "ema") && (c.op === "mayor" || c.op === "cruza_arriba"));
  const macd = first((c) => c.a.k === "macd");
  const roc = first((c) => c.a.k === "roc" && (c.op === "mayor" || c.op === "cruza_arriba"));
  const rocDip = first((c) => c.a.k === "roc" && (c.op === "menor" || c.op === "cruza_abajo"));
  let base = "Estrategia combinada";
  if (brk && brk.b.k === "max") base = `Ruptura de ${brk.b.n} días`;
  else if (rsiLow && rsiLow.a.k === "rsi") base = `Rebote con RSI de ${rsiLow.a.n}`;
  else if (bollLow) base = "Rebote en la banda de Bollinger";
  else if (cross && "n" in cross.a && "n" in cross.b) base = `Cruce de medias ${cross.a.n}/${cross.b.n}`;
  else if (overMa && "n" in overMa.b) base = `Tendencia sobre la media de ${overMa.b.n}`;
  else if (macd) base = "Cruce del MACD";
  else if (roc && roc.a.k === "roc") base = `Impulso de ${roc.a.n} días`;
  else if (rocDip && rocDip.a.k === "roc") base = `Rebote tras una caída de ${rocDip.a.n} días`;
  return e.length > 1 ? `${base} con filtro` : base;
}

export type Style = "tendencia" | "rebote" | "ruptura";
export const STYLE_LABEL: Record<Style | "cualquiera", string> = {
  tendencia: "Seguir la tendencia",
  rebote: "Comprar caídas",
  ruptura: "Rupturas",
  cualquiera: "Cualquiera (que busque)",
};
export const STYLE_HINT: Record<Style | "cualquiera", string> = {
  tendencia: "Compra cuando ya viene subiendo y se queda mientras dure. Pocas operaciones largas; aguanta caídas.",
  rebote: "Compra después de una caída fuerte esperando el rebote. Muchas operaciones cortas; gana seguido de a poco.",
  ruptura: "Compra cuando supera el máximo de varias semanas. Pierde seguido de a poco y gana fuerte cuando arranca.",
  cualquiera: "Prueba de todo y se queda con lo que mejor resiste las pruebas.",
};

// --- Plantillas clásicas (punto de partida para probar o modificar) ---

const P = { k: "precio" } as const;
const sma = (n: number) => ({ k: "sma" as const, n });
const ema = (n: number) => ({ k: "ema" as const, n });
const val = (v: number) => ({ k: "valor" as const, v });

export type Template = { key: string; name: string; style: Style; text: string; source: string; rules: Rules };
export const TEMPLATES: Template[] = [
  {
    key: "media-200",
    name: "Arriba de la media de 200",
    style: "tendencia",
    text: "Comprado mientras el precio esté arriba de su media de 200 días; afuera cuando la pierde. Evita las caídas largas a cambio de algunas salidas en falso.",
    source: "Meb Faber, «A Quantitative Approach to Tactical Asset Allocation» (2007).",
    rules: { entry: [{ a: P, op: "mayor", b: sma(200) }], exit: [{ a: P, op: "menor", b: sma(200) }], stop: null, target: null, trail: null, maxDays: null },
  },
  {
    key: "cruce-dorado",
    name: "Cruce dorado 50/200",
    style: "tendencia",
    text: "Compra cuando la media de 50 días cruza hacia arriba la de 200 y vende con el cruce contrario. Muy pocas operaciones.",
    source: "Clásico del análisis técnico (cruce dorado y cruce de la muerte).",
    rules: {
      entry: [{ a: sma(50), op: "mayor", b: sma(200) }],
      exit: [{ a: sma(50), op: "menor", b: sma(200) }],
      stop: null,
      target: null,
      trail: null,
      maxDays: null,
    },
  },
  {
    key: "ema-10-30",
    name: "Cruce de medias rápidas 10/30",
    style: "tendencia",
    text: "Sigue tendencias de semanas: comprado mientras la media exponencial de 10 esté arriba de la de 30.",
    source: "Cruce de medias exponenciales (Appel, Murphy).",
    rules: {
      entry: [{ a: ema(10), op: "mayor", b: ema(30) }],
      exit: [{ a: ema(10), op: "menor", b: ema(30) }],
      stop: null,
      target: null,
      trail: null,
      maxDays: null,
    },
  },
  {
    key: "rsi-2",
    name: "RSI de 2 días (rebote corto)",
    style: "rebote",
    text: "En tendencia de fondo alcista (arriba de la media de 200), compra tras 2 o 3 días de caída fuerte (RSI de 2 bajo 10) y vende cuando supera la media de 5.",
    source: "Larry Connors y Cesar Alvarez, «Short Term Trading Strategies That Work» (2008).",
    rules: {
      entry: [
        { a: { k: "rsi", n: 2 }, op: "menor", b: val(10) },
        { a: P, op: "mayor", b: sma(200) },
      ],
      exit: [{ a: P, op: "mayor", b: sma(5) }],
      stop: null,
      target: null,
      trail: null,
      maxDays: 10,
    },
  },
  {
    key: "bollinger",
    name: "Rebote en la banda de Bollinger",
    style: "rebote",
    text: "Compra cuando el precio cierra debajo de la banda de abajo (2 desvíos) y vende cuando vuelve a la media de 20 días.",
    source: "John Bollinger, «Bollinger on Bollinger Bands» (2001).",
    rules: {
      entry: [{ a: P, op: "menor", b: { k: "boll_inf", n: 20, d: 2 } }],
      exit: [{ a: P, op: "mayor", b: sma(20) }],
      stop: 0.15,
      target: null,
      trail: null,
      maxDays: 30,
    },
  },
  {
    key: "ruptura-55",
    name: "Ruptura de 55 días",
    style: "ruptura",
    text: "Compra cuando el precio supera el máximo de los 55 días anteriores y vende cuando pierde el mínimo de los 20 anteriores. Sistema de canales de Donchian.",
    source: "Richard Donchian; popularizado por los «Turtle Traders» (Curtis Faith, «Way of the Turtle», 2007).",
    rules: {
      entry: [{ a: P, op: "cruza_arriba", b: { k: "max", n: 55 } }],
      exit: [{ a: P, op: "cruza_abajo", b: { k: "min", n: 20 } }],
      stop: null,
      target: null,
      trail: null,
      maxDays: null,
    },
  },
  {
    key: "macd",
    name: "MACD con filtro de tendencia",
    style: "tendencia",
    text: "Compra cuando el MACD cruza hacia arriba su señal estando arriba de la media de 200, y vende con el cruce contrario.",
    source: "Gerald Appel (MACD, década de 1970).",
    rules: {
      entry: [
        { a: { k: "macd" }, op: "cruza_arriba", b: { k: "macd_senal" } },
        { a: P, op: "mayor", b: sma(200) },
      ],
      exit: [{ a: { k: "macd" }, op: "cruza_abajo", b: { k: "macd_senal" } }],
      stop: 0.1,
      target: null,
      trail: null,
      maxDays: null,
    },
  },
  {
    key: "impulso",
    name: "Impulso de 6 meses",
    style: "tendencia",
    text: "Comprado mientras suba en los últimos 6 meses (126 ruedas) y esté arriba de la media de 100; afuera cuando el impulso se da vuelta.",
    source: "Momentum de serie temporal: Moskowitz, Ooi y Pedersen, «Time Series Momentum» (2012).",
    rules: {
      entry: [
        { a: { k: "roc", n: 126 }, op: "mayor", b: val(0) },
        { a: P, op: "mayor", b: sma(100) },
      ],
      exit: [{ a: { k: "roc", n: 126 }, op: "menor", b: val(0) }],
      stop: null,
      target: null,
      trail: 0.2,
      maxDays: null,
    },
  },
];

// --- Exportar ---

function pineInd(i: Ind): string {
  switch (i.k) {
    case "precio":
      return "close";
    case "sma":
      return `ta.sma(close, ${i.n})`;
    case "ema":
      return `ta.ema(close, ${i.n})`;
    case "rsi":
      return `ta.rsi(close, ${i.n})`;
    case "roc":
      return `ta.roc(close, ${i.n})`;
    case "max":
      return `ta.highest(close, ${i.n})[1]`;
    case "min":
      return `ta.lowest(close, ${i.n})[1]`;
    case "boll_sup":
      return `(ta.sma(close, ${i.n}) + ${i.d} * ta.stdev(close, ${i.n}))`;
    case "boll_inf":
      return `(ta.sma(close, ${i.n}) - ${i.d} * ta.stdev(close, ${i.n}))`;
    case "macd":
      return "macdLine";
    case "macd_senal":
      return "signalLine";
    case "vol":
      return `(ta.stdev(math.log(close / close[1]), ${i.n}) * math.sqrt(252) * 100)`;
    case "valor":
      return String(i.v);
  }
}
const pineCond = (c: Cond) =>
  c.op === "mayor"
    ? `${pineInd(c.a)} > ${pineInd(c.b)}`
    : c.op === "menor"
      ? `${pineInd(c.a)} < ${pineInd(c.b)}`
      : c.op === "cruza_arriba"
        ? `ta.crossover(${pineInd(c.a)}, ${pineInd(c.b)})`
        : `ta.crossunder(${pineInd(c.a)}, ${pineInd(c.b)})`;

/** Código para TradingView (Pine Script v5): pegalo en el editor de Pine y agregalo al gráfico. */
export function toPine(r: Rules, name: string, costPct: number): string {
  const usesMacd = [...r.entry, ...r.exit].some((c) => c.a.k === "macd" || c.b.k === "macd" || c.a.k === "macd_senal" || c.b.k === "macd_senal");
  const d = describeRules(r);
  const lines = [
    "//@version=5",
    `// ${name} — armada en AGENCYOS (Laboratorio de estrategias).`,
    "// Compra:",
    ...d.entry.map((t) => `//   · ${t}`),
    ...(d.exit.length ? ["// Vende:", ...d.exit.map((t) => `//   · ${t}`)] : []),
    ...d.risk.map((t) => `// ${t}`),
    "// Análisis técnico del pasado: no es una recomendación de inversión.",
    `strategy("${name.replace(/"/g, "'")}", overlay = true, initial_capital = 10000, default_qty_type = strategy.percent_of_equity, default_qty_value = 100, commission_type = strategy.commission.percent, commission_value = ${costPct}, process_orders_on_close = false)`,
    "",
  ];
  if (usesMacd) lines.push("[macdLine, signalLine, _] = ta.macd(close, 12, 26, 9)");
  lines.push(`entryOk = ${r.entry.map(pineCond).join(" and ")}`);
  lines.push(`exitOk = ${r.exit.length ? r.exit.map(pineCond).join(" or ") : "false"}`);
  lines.push("var float peak = na");
  lines.push("if strategy.position_size > 0");
  lines.push("    peak := na(peak) ? close : math.max(peak, close)");
  lines.push("else");
  lines.push("    peak := na");
  lines.push("inTrade = strategy.position_size > 0");
  lines.push("entryPx = strategy.position_avg_price");
  lines.push("barsIn = inTrade ? bar_index - strategy.opentrades.entry_bar_index(0) : 0");
  const risk: string[] = [];
  if (r.stop !== null) risk.push(`close <= entryPx * ${1 - r.stop}`);
  if (r.trail !== null) risk.push(`close <= peak * ${1 - r.trail}`);
  if (r.maxDays !== null) risk.push(`barsIn >= ${r.maxDays}`);
  lines.push(`riskExit = inTrade and (${risk.length ? risk.join(" or ") : "false"})`);
  lines.push("if not inTrade and entryOk");
  lines.push('    strategy.entry("Compra", strategy.long)');
  lines.push("if inTrade and (exitOk or riskExit)");
  lines.push('    strategy.close("Compra")');
  if (r.target !== null) {
    lines.push("if inTrade");
    lines.push(`    strategy.exit("Objetivo", "Compra", limit = entryPx * ${1 + r.target})`);
  }
  return `${lines.join("\n")}\n`;
}

function pyInd(i: Ind): string {
  switch (i.k) {
    case "precio":
      return "c";
    case "sma":
      return `c.rolling(${i.n}).mean()`;
    case "ema":
      return `c.ewm(span=${i.n}, adjust=False).mean()`;
    case "rsi":
      return `rsi(c, ${i.n})`;
    case "roc":
      return `(c / c.shift(${i.n}) - 1) * 100`;
    case "max":
      return `c.shift(1).rolling(${i.n}).max()`;
    case "min":
      return `c.shift(1).rolling(${i.n}).min()`;
    case "boll_sup":
      return `(c.rolling(${i.n}).mean() + ${i.d} * c.rolling(${i.n}).std(ddof=0))`;
    case "boll_inf":
      return `(c.rolling(${i.n}).mean() - ${i.d} * c.rolling(${i.n}).std(ddof=0))`;
    case "macd":
      return "macd_line";
    case "macd_senal":
      return "macd_signal";
    case "vol":
      return `(np.log(c / c.shift(1)).rolling(${i.n}).std(ddof=0) * np.sqrt(252) * 100)`;
    case "valor":
      return String(i.v);
  }
}
const pyCond = (c: Cond) => {
  const a = `ser(${pyInd(c.a)})`;
  const b = `ser(${pyInd(c.b)})`;
  if (c.op === "mayor") return `(${a} > ${b})`;
  if (c.op === "menor") return `(${a} < ${b})`;
  if (c.op === "cruza_arriba") return `((${a} > ${b}) & (${a}.shift(1) <= ${b}.shift(1)))`;
  return `((${a} < ${b}) & (${a}.shift(1) >= ${b}.shift(1)))`;
};

/** Script de Python (pandas) que repite la simulación con un CSV de fecha y cierre. */
export function toPython(r: Rules, name: string, cost: number): string {
  const d = describeRules(r);
  return `"""${name} — armada en AGENCYOS (Laboratorio de estrategias).
Compra: ${d.entry.join("; ")}.
${d.exit.length ? `Vende: ${d.exit.join("; ")}.` : ""}
${d.risk.join(" ")}
Uso: python estrategia.py precios.csv   (columnas: date, close)
Análisis técnico del pasado: no es una recomendación de inversión.
"""
import sys
import numpy as np
import pandas as pd

COST = ${cost}  # costo por operación (fracción)
STOP, TARGET, TRAIL, MAX_DAYS = ${r.stop ?? "None"}, ${r.target ?? "None"}, ${r.trail ?? "None"}, ${r.maxDays ?? "None"}

def rsi(c, n):
    d = c.diff()
    up = d.clip(lower=0).ewm(alpha=1 / n, adjust=False).mean()
    dn = (-d.clip(upper=0)).ewm(alpha=1 / n, adjust=False).mean()
    return 100 - 100 / (1 + up / dn)

df = pd.read_csv(sys.argv[1], parse_dates=["date"]).sort_values("date").reset_index(drop=True)
c = df["close"].astype(float)
ser = lambda x: x if isinstance(x, pd.Series) else pd.Series(float(x), index=c.index)
macd_line = c.ewm(span=12, adjust=False).mean() - c.ewm(span=26, adjust=False).mean()
macd_signal = macd_line.ewm(span=9, adjust=False).mean()
entry = ${r.entry.map(pyCond).join(" & ")}
exit_ = ${r.exit.length ? r.exit.map(pyCond).join(" | ") : "pd.Series(False, index=c.index)"}

eq, units, in_pos, pending_in, pending_out = 1.0, 0.0, False, False, False
entry_px, entry_i, peak, curve, trades = 0.0, 0, 0.0, [], []
for i in range(len(c)):
    px = c.iloc[i]
    just_in = False
    if in_pos and pending_out:
        eq = units * px * (1 - COST); in_pos = False; trades.append(px / entry_px - 1)
    elif not in_pos and pending_in:
        eq *= 1 - COST; units = eq / px; in_pos, entry_px, entry_i, peak, just_in = True, px, i, px, True
    pending_in = pending_out = False
    if in_pos and not just_in:
        peak = max(peak, px)
        if STOP and px <= entry_px * (1 - STOP):
            eq = units * px * (1 - COST); in_pos = False; trades.append(px / entry_px - 1)
        elif TARGET and px >= entry_px * (1 + TARGET):
            eq = units * entry_px * (1 + TARGET) * (1 - COST); in_pos = False; trades.append(TARGET)
        elif TRAIL and px <= peak * (1 - TRAIL):
            eq = units * px * (1 - COST); in_pos = False; trades.append(px / entry_px - 1)
    if in_pos:
        eq = units * px
        pending_out = bool((MAX_DAYS and i - entry_i >= MAX_DAYS) or bool(exit_.iloc[i]))
    elif bool(entry.iloc[i]):
        pending_in = True
    curve.append(eq)

curve = pd.Series(curve, index=df["date"])
print(f"Rendimiento total: {curve.iloc[-1] - 1:.1%}")
print(f"Peor caída: {(curve / curve.cummax() - 1).min():.1%}")
print(f"Operaciones: {len(trades)} · ganadoras: {np.mean([t > 0 for t in trades]) if trades else 0:.0%}")
`;
}
