/**
 * Predicciones (docs/21 §2): pronósticos de series mensuales o diarias con métodos simples, explicables y probados.
 * Nunca se presentan como certezas: cada punto trae intervalos (80 % y 95 %), el método se elige por cómo le fue
 * prediciendo el pasado (backtest) y la precisión se vuelve a medir cuando llega el dato real.
 *
 * Métodos: promedio, ingenuo con tendencia (drift), estacional ingenuo y suavizado exponencial doble (Holt).
 */

export type ForecastMethod = "mean" | "drift" | "seasonal_naive" | "holt";

export const FORECAST_METHOD_LABEL: Record<ForecastMethod, string> = {
  mean: "Promedio histórico",
  drift: "Última cifra con tendencia",
  seasonal_naive: "Mismo mes del año anterior",
  holt: "Suavizado con tendencia (Holt)",
};

export type ForecastPoint = { h: number; value: number; lo80: number; hi80: number; lo95: number; hi95: number };
export type BacktestScore = { method: ForecastMethod; mae: number; mape: number | null; smape: number; n: number };
export type ForecastResult =
  | {
      ok: true;
      method: ForecastMethod;
      points: ForecastPoint[];
      backtest: BacktestScore[];
      /** Error típico de un paso, en las unidades de la serie. */
      sigma: number;
      /** Cuántos datos reales se usaron. */
      n: number;
      warnings: string[];
    }
  | { ok: false; reason: string; n: number };

export const MIN_POINTS = 4;

type Fitter = (y: number[]) => ((h: number) => number) | null;

const mean = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);

const fitMean: Fitter = (y) => {
  if (!y.length) return null;
  const m = mean(y);
  return () => m;
};

const fitDrift: Fitter = (y) => {
  if (y.length < 2) return null;
  const last = y[y.length - 1] as number;
  const slope = (last - (y[0] as number)) / (y.length - 1);
  return (h) => last + slope * h;
};

const seasonalNaive =
  (m: number): Fitter =>
  (y) => {
    if (y.length < m) return null;
    return (h) => y[y.length - m + ((h - 1) % m)] as number;
  };

/** Holt lineal; α y β se eligen por grilla minimizando el error de un paso dentro de la muestra. */
function holtParams(y: number[]): { level: number; trend: number; sse: number } | null {
  if (y.length < 3) return null;
  let best: { level: number; trend: number; sse: number } | null = null;
  for (let a = 0.1; a <= 0.91; a += 0.1) {
    for (let b = 0.05; b <= 0.51; b += 0.05) {
      let level = y[0] as number;
      let trend = (y[1] as number) - (y[0] as number);
      let sse = 0;
      for (let t = 1; t < y.length; t++) {
        const pred = level + trend;
        const e = (y[t] as number) - pred;
        sse += e * e;
        const prevLevel = level;
        level = a * (y[t] as number) + (1 - a) * (level + trend);
        trend = b * (level - prevLevel) + (1 - b) * trend;
      }
      if (!best || sse < best.sse) best = { level, trend, sse };
    }
  }
  return best;
}

const fitHolt: Fitter = (y) => {
  const p = holtParams(y);
  if (!p) return null;
  return (h) => p.level + p.trend * h;
};

function fitterFor(method: ForecastMethod, season: number): Fitter {
  if (method === "mean") return fitMean;
  if (method === "drift") return fitDrift;
  if (method === "seasonal_naive") return seasonalNaive(season);
  return fitHolt;
}

/** Errores de un paso con origen móvil sobre las últimas `k` observaciones. */
function rollingErrors(y: number[], method: ForecastMethod, season: number, k: number): { e: number; actual: number; pred: number }[] {
  const out: { e: number; actual: number; pred: number }[] = [];
  for (let i = y.length - k; i < y.length; i++) {
    const f = fitterFor(method, season)(y.slice(0, i));
    if (!f) continue;
    const pred = f(1);
    const actual = y[i] as number;
    out.push({ e: actual - pred, actual, pred });
  }
  return out;
}

export function errorStats(rows: { actual: number; pred: number }[]): { mae: number; mape: number | null; smape: number; n: number } {
  const n = rows.length;
  if (!n) return { mae: 0, mape: null, smape: 0, n: 0 };
  const mae = mean(rows.map((r) => Math.abs(r.actual - r.pred)));
  const nz = rows.filter((r) => r.actual !== 0);
  const mape = nz.length ? mean(nz.map((r) => Math.abs((r.actual - r.pred) / r.actual))) * 100 : null;
  const smape =
    mean(rows.map((r) => (Math.abs(r.actual) + Math.abs(r.pred) === 0 ? 0 : (2 * Math.abs(r.actual - r.pred)) / (Math.abs(r.actual) + Math.abs(r.pred))))) *
    100;
  return { mae, mape, smape, n };
}

export type ForecastOptions = {
  horizon?: number;
  /** Largo de la estacionalidad (12 para meses). 0 = sin estacionalidad. */
  season?: number;
  /** Las ventas no pueden ser negativas: corta los intervalos en 0. */
  nonNegative?: boolean;
};

/**
 * Pronóstico con elección automática de método. Con pocos datos devuelve `ok: false` y el motivo, nunca un número
 * inventado.
 */
export function forecast(series: number[], opts: ForecastOptions = {}): ForecastResult {
  const y = series.filter((v) => Number.isFinite(v));
  const n = y.length;
  if (n < MIN_POINTS) return { ok: false, reason: `Hacen falta al menos ${MIN_POINTS} datos reales; hay ${n}.`, n };
  const H = Math.max(1, Math.min(24, Math.round(opts.horizon ?? 3)));
  const season = opts.season ?? 0;
  const nonNegative = opts.nonNegative ?? true;
  const warnings: string[] = [];
  const k = Math.max(2, Math.min(12, Math.floor(n / 3)));
  const candidates: ForecastMethod[] = ["mean", "drift", "holt"];
  if (season > 1 && n >= season + k) candidates.push("seasonal_naive");
  else if (season > 1) warnings.push(`Con menos de ${season + k} datos no se puede medir la estacionalidad.`);

  const backtest: (BacktestScore & { errors: number[] })[] = [];
  for (const m of candidates) {
    const rows = rollingErrors(y, m, season, k);
    if (!rows.length) continue;
    backtest.push({ method: m, ...errorStats(rows), errors: rows.map((r) => r.e) });
  }
  backtest.sort((a, b) => a.mae - b.mae || candidates.indexOf(a.method) - candidates.indexOf(b.method));
  const best = backtest[0];
  if (!best) return { ok: false, reason: "No se pudo evaluar ningún método con estos datos.", n };
  const f = fitterFor(best.method, season)(y);
  if (!f) return { ok: false, reason: "No se pudo ajustar el método elegido.", n };
  const sigma = Math.sqrt(mean(best.errors.map((e) => e * e)));
  if (n < 12) warnings.push("Con menos de 12 datos el pronóstico es muy incierto: mirá los rangos, no el número.");
  const points: ForecastPoint[] = [];
  for (let h = 1; h <= H; h++) {
    const value = f(h);
    const spread = sigma * Math.sqrt(h);
    const clamp = (x: number) => (nonNegative ? Math.max(0, x) : x);
    points.push({
      h,
      value: clamp(value),
      lo80: clamp(value - 1.2816 * spread),
      hi80: clamp(value + 1.2816 * spread),
      lo95: clamp(value - 1.96 * spread),
      hi95: clamp(value + 1.96 * spread),
    });
  }
  return { ok: true, method: best.method, points, backtest: backtest.map(({ errors: _e, ...b }) => b), sigma, n, warnings };
}

const median = (a: number[]) => {
  const s = [...a].sort((x, z) => x - z);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2;
};

/**
 * Valores atípicos con la puntuación robusta (desvío absoluto mediano). `threshold` 3,5 es el corte habitual.
 * Devuelve los índices y cuánto se apartan.
 */
export function detectAnomalies(values: number[], threshold = 3.5): { index: number; value: number; score: number; direction: "alto" | "bajo" }[] {
  if (values.length < 5) return [];
  const med = median(values);
  const mad = median(values.map((v) => Math.abs(v - med)));
  const scale = mad > 0 ? mad / 0.6745 : mean(values.map((v) => Math.abs(v - med))) * 1.2533;
  if (!(scale > 0)) return [];
  return values
    .map((value, index) => ({ index, value, score: (value - med) / scale }))
    .filter((x) => Math.abs(x.score) > threshold)
    .map((x) => ({ ...x, score: Math.abs(x.score), direction: x.value > med ? ("alto" as const) : ("bajo" as const) }));
}

/** Precisión de pronósticos ya vencidos contra lo que pasó de verdad (incluye cuántas veces cayó dentro del rango). */
export function accuracyVsActual(rows: { pred: number; actual: number; lo80: number; hi80: number }[]): {
  mae: number;
  mape: number | null;
  smape: number;
  n: number;
  coverage80: number | null;
} {
  const s = errorStats(rows);
  const coverage80 = rows.length ? (rows.filter((r) => r.actual >= r.lo80 && r.actual <= r.hi80).length / rows.length) * 100 : null;
  return { ...s, coverage80 };
}

/**
 * Cobertura de stock: con la venta diaria real de los últimos días, cuántos días alcanza, cuándo reponer y cuánto.
 * Si no hubo ventas no inventa demanda.
 */
export function stockCoverage(input: {
  stock: number;
  /** Unidades vendidas por día (los últimos N días, incluidos los días sin ventas como 0). */
  dailySales: number[];
  leadTimeDays: number;
  safetyDays?: number;
  /** Cada cuántos días revisás y pedís. */
  reviewDays?: number;
}): { avgDaily: number; daysOfCover: number | null; reorderPoint: number; suggestedQty: number; reorderNow: boolean } {
  const avgDaily = mean(input.dailySales);
  const safety = input.safetyDays ?? 7;
  const review = input.reviewDays ?? 14;
  const reorderPoint = Math.ceil(avgDaily * (input.leadTimeDays + safety));
  const target = avgDaily * (input.leadTimeDays + safety + review);
  const suggestedQty = Math.max(0, Math.ceil(target - input.stock));
  return {
    avgDaily,
    daysOfCover: avgDaily > 0 ? input.stock / avgDaily : null,
    reorderPoint,
    suggestedQty: avgDaily > 0 ? suggestedQty : 0,
    reorderNow: avgDaily > 0 && input.stock <= reorderPoint,
  };
}
