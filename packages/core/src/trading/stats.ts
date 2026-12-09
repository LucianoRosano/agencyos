/**
 * Estadísticas de mercado (puras): alinear series, correlaciones, fortaleza de monedas, rango diario promedio,
 * percentiles de volatilidad y anomalías. La correlación mide movimiento conjunto: **no es causalidad**.
 */
import type { Candle } from "./candles";
import { atr } from "./indicators";

export type Point = { t: number; v: number };

/** Alinea varias series por tiempo (solo los tiempos presentes en todas). */
export function align(series: Record<string, Point[]>): { t: number[]; values: Record<string, number[]> } {
  const keys = Object.keys(series);
  if (keys.length === 0) return { t: [], values: {} };
  const maps = keys.map((k) => new Map((series[k] ?? []).map((p) => [p.t, p.v])));
  const ts = [...(maps[0] as Map<number, number>).keys()].filter((t) => maps.every((m) => m.has(t))).sort((a, b) => a - b);
  const values: Record<string, number[]> = {};
  keys.forEach((k, i) => {
    values[k] = ts.map((t) => (maps[i] as Map<number, number>).get(t) as number);
  });
  return { t: ts, values };
}

export function logReturns(v: number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < v.length; i++) out.push(Math.log((v[i] as number) / (v[i - 1] as number)));
  return out;
}

export function pearson(a: number[], b: number[]): number | null {
  const n = Math.min(a.length, b.length);
  if (n < 3) return null;
  let sa = 0;
  let sb = 0;
  for (let i = 0; i < n; i++) {
    sa += a[i] as number;
    sb += b[i] as number;
  }
  const ma = sa / n;
  const mb = sb / n;
  let cov = 0;
  let va = 0;
  let vb = 0;
  for (let i = 0; i < n; i++) {
    const x = (a[i] as number) - ma;
    const y = (b[i] as number) - mb;
    cov += x * y;
    va += x * x;
    vb += y * y;
  }
  return va === 0 || vb === 0 ? null : cov / Math.sqrt(va * vb);
}

export type CorrelationMatrix = { keys: string[]; m: (number | null)[][]; n: number; from: number | null; to: number | null };

/** Matriz de correlación de retornos logarítmicos de las últimas `lookback` observaciones comunes. */
export function correlationMatrix(series: Record<string, Point[]>, lookback: number): CorrelationMatrix {
  const { t, values } = align(series);
  const keys = Object.keys(values);
  const start = Math.max(0, t.length - lookback - 1);
  const rets: Record<string, number[]> = {};
  for (const k of keys) rets[k] = logReturns((values[k] as number[]).slice(start));
  const m = keys.map((a) => keys.map((b) => (a === b ? 1 : pearson(rets[a] as number[], rets[b] as number[]))));
  return { keys, m, n: Math.max(0, t.length - start - 1), from: t[start] ?? null, to: t.at(-1) ?? null };
}

/**
 * Cambio de correlación: compara la correlación reciente (`short`) con la de un período más largo (`long`).
 * Devuelve los pares cuyo cambio supera `minDelta`.
 */
export function correlationShifts(series: Record<string, Point[]>, short: number, long: number, minDelta = 0.4) {
  const a = correlationMatrix(series, short);
  const b = correlationMatrix(series, long);
  const out: { a: string; b: string; recent: number; before: number; delta: number }[] = [];
  for (let i = 0; i < a.keys.length; i++)
    for (let j = i + 1; j < a.keys.length; j++) {
      const r = a.m[i]?.[j];
      const p = b.m[i]?.[j];
      if (r == null || p == null) continue;
      if (Math.abs(r - p) >= minDelta) out.push({ a: a.keys[i] as string, b: a.keys[j] as string, recent: r, before: p, delta: r - p });
    }
  return out.sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta));
}

/**
 * Fortaleza relativa de monedas. Entrada: el valor de cada moneda en una misma unidad (por ejemplo, euros por
 * unidad, que sale directo del BCE: EUR = 1, USD = 1/tasa USD…). Fortaleza de X en una ventana = su cambio
 * logarítmico menos el promedio del cambio de las demás, en %. Suma cero entre todas.
 *
 * Limitaciones (se muestran en pantalla): depende de la canasta elegida (8 monedas, pesos iguales); con datos diarios
 * del BCE es un valor por día; no mide flujos ni volumen.
 */
export function currencyStrength(values: Record<string, Point[]>, lookback: number) {
  const { t, values: v } = align(values);
  const keys = Object.keys(v);
  if (t.length <= lookback)
    return { keys, scores: [] as { ccy: string; score: number }[], t: t.at(-1) ?? null, history: [] as { t: number; scores: Record<string, number> }[] };
  const at = (i: number) => {
    const ch: Record<string, number> = {};
    for (const k of keys) ch[k] = Math.log(((v[k] as number[])[i] as number) / ((v[k] as number[])[i - lookback] as number));
    const out: Record<string, number> = {};
    for (const k of keys) {
      const others = keys.filter((x) => x !== k);
      const avg = others.reduce((s, x) => s + (ch[x] as number), 0) / others.length;
      out[k] = 100 * ((ch[k] as number) - avg);
    }
    return out;
  };
  const last = at(t.length - 1);
  const history: { t: number; scores: Record<string, number> }[] = [];
  for (let i = lookback; i < t.length; i++) history.push({ t: t[i] as number, scores: at(i) });
  return {
    keys,
    scores: keys.map((ccy) => ({ ccy, score: last[ccy] as number })).sort((a, b) => b.score - a.score),
    t: t.at(-1) as number,
    history,
  };
}

/** Rango diario promedio (ADR) de las últimas `n` velas diarias, en precio y en % del cierre. */
export function averageDailyRange(daily: Candle[], n = 14) {
  const last = daily.slice(-n);
  if (last.length === 0) return null;
  const avg = last.reduce((s, k) => s + (k.h - k.l), 0) / last.length;
  const pct = last.reduce((s, k) => s + (k.h - k.l) / k.c, 0) / last.length;
  return { avg, pct: pct * 100, n: last.length };
}

/** Percentil (0–100) del último valor dentro de su propia historia (solo valores pasados). */
export function percentileOfLast(values: (number | null)[], lookback = 252): number | null {
  const xs = values.slice(-lookback).filter((x): x is number => x !== null);
  const last = xs.at(-1);
  if (last === undefined || xs.length < 20) return null;
  const below = xs.filter((x) => x < last).length;
  return (100 * below) / (xs.length - 1 || 1);
}

/** ATR como % del cierre, por vela. */
export function atrPct(c: Candle[], n = 14): (number | null)[] {
  const a = atr(c, n);
  return a.map((x, i) => (x === null ? null : (100 * x) / (c[i] as Candle).c));
}

// --- Rendimiento y anomalías (para el mapa de calor) ---

export type Perf = { last: number; change: number; changePct: number; from: number; t: number };

/** Variación entre el cierre de la vela anterior a `since` y el último cierre. */
export function perfSince(c: Candle[], since: number): Perf | null {
  const last = c.at(-1);
  if (!last) return null;
  let ref: Candle | undefined;
  for (const k of c) {
    if (k.t >= since) break;
    ref = k;
  }
  if (!ref) ref = c[0];
  if (!ref || ref === last) return null;
  return { last: last.c, change: last.c - ref.c, changePct: (100 * (last.c - ref.c)) / ref.c, from: ref.t, t: last.t };
}

export type Anomaly = {
  kind: "retorno" | "volumen" | "rango" | "volatilidad";
  magnitude: number;
  /** Cuántos desvíos (z) o veces el promedio. */
  score: number;
  reference: string;
  method: string;
  t: number;
};

export const ANOMALY_LABEL: Record<Anomaly["kind"], string> = {
  retorno: "Movimiento fuera de lo habitual",
  volumen: "Volumen muy superior al promedio",
  rango: "Rango de la vela inusual",
  volatilidad: "Volatilidad en expansión",
};

/**
 * Anomalías de la última vela contra las `lookback` anteriores (sin usar la propia vela en la referencia):
 * retorno con |z| ≥ zMin, volumen ≥ volMult × promedio, rango ≥ volMult × rango promedio, ATR en percentil ≥ 95.
 * Es evidencia estadística, no una señal de compra o venta.
 */
export function detectAnomalies(c: Candle[], opts: { lookback?: number; zMin?: number; volMult?: number } = {}): Anomaly[] {
  const lookback = opts.lookback ?? 50;
  const zMin = opts.zMin ?? 3;
  const volMult = opts.volMult ?? 3;
  if (c.length < lookback + 2) return [];
  const last = c.at(-1) as Candle;
  const prev = c.slice(-lookback - 1, -1);
  const out: Anomaly[] = [];
  const rets = prev.slice(1).map((k, i) => Math.log(k.c / (prev[i] as Candle).c));
  const m = rets.reduce((s, x) => s + x, 0) / rets.length;
  const sd = Math.sqrt(rets.reduce((s, x) => s + (x - m) ** 2, 0) / (rets.length - 1));
  const r = Math.log(last.c / (prev.at(-1) as Candle).c);
  if (sd > 0 && Math.abs((r - m) / sd) >= zMin)
    out.push({
      kind: "retorno",
      magnitude: 100 * (Math.exp(r) - 1),
      score: (r - m) / sd,
      reference: `desvío de ${(100 * sd).toFixed(3)} % por vela en ${rets.length} velas`,
      method: `z-score del retorno logarítmico (umbral ${zMin})`,
      t: last.t,
    });
  const vols = prev.map((k) => k.v).filter((x): x is number => x !== null);
  if (last.v !== null && vols.length >= lookback / 2) {
    const avg = vols.reduce((s, x) => s + x, 0) / vols.length;
    if (avg > 0 && last.v / avg >= volMult)
      out.push({
        kind: "volumen",
        magnitude: last.v,
        score: last.v / avg,
        reference: `promedio ${avg.toPrecision(4)} en ${vols.length} velas`,
        method: `volumen ≥ ${volMult} × promedio`,
        t: last.t,
      });
  }
  const ranges = prev.map((k) => k.h - k.l);
  const avgR = ranges.reduce((s, x) => s + x, 0) / ranges.length;
  if (avgR > 0 && (last.h - last.l) / avgR >= volMult)
    out.push({
      kind: "rango",
      magnitude: last.h - last.l,
      score: (last.h - last.l) / avgR,
      reference: `rango promedio ${avgR.toPrecision(4)}`,
      method: `rango ≥ ${volMult} × promedio`,
      t: last.t,
    });
  const p = percentileOfLast(atrPct(c), Math.min(252, c.length));
  if (p !== null && p >= 95)
    out.push({
      kind: "volatilidad",
      magnitude: p,
      score: p,
      reference: `ATR% en el percentil ${p.toFixed(0)} de su historia`,
      method: "percentil del ATR% (umbral 95)",
      t: last.t,
    });
  return out;
}
