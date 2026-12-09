/**
 * Detector de régimen de mercado (puro). Combina varias familias de evidencia y nunca usa datos posteriores a cada
 * vela (los percentiles se calculan con la historia anterior). Dos ejes independientes: tendencia y volatilidad.
 *
 * El «acuerdo» que se muestra es cuántas señales coinciden (por ejemplo 3 de 4): **no es una probabilidad**.
 * Para saber cuánto vale una clasificación hay que mirar la validación histórica (rendimiento siguiente por régimen).
 */
import type { Candle } from "./candles";
import { adx, bollinger, ema, rsi } from "./indicators";
import { atrPct } from "./stats";

export type TrendRegime = "alcista" | "bajista" | "lateral" | "transicion" | "sin_datos";
export type VolRegime = "alta" | "normal" | "baja" | "sin_datos";
export type RangeState = "compresion" | "expansion" | "normal" | "sin_datos";

export const TREND_LABEL: Record<TrendRegime, string> = {
  alcista: "Tendencia alcista",
  bajista: "Tendencia bajista",
  lateral: "Lateral",
  transicion: "Transición",
  sin_datos: "Sin datos suficientes",
};
export const VOL_LABEL: Record<VolRegime, string> = {
  alta: "Volatilidad alta",
  normal: "Volatilidad normal",
  baja: "Volatilidad baja",
  sin_datos: "Sin datos",
};
export const RANGE_LABEL: Record<RangeState, string> = { compresion: "Compresión", expansion: "Expansión", normal: "Rango normal", sin_datos: "Sin datos" };

export type RegimeParams = {
  fast: number;
  slow: number;
  adxN: number;
  adxTrend: number;
  adxFlat: number;
  volLookback: number;
  volHigh: number;
  volLow: number;
};
export const DEFAULT_REGIME: RegimeParams = { fast: 20, slow: 50, adxN: 14, adxTrend: 25, adxFlat: 18, volLookback: 200, volHigh: 80, volLow: 20 };

export type Evidence = { label: string; favors: TrendRegime | VolRegime | RangeState; value: string };

export type RegimeAt = {
  i: number;
  t: number;
  trend: TrendRegime;
  vol: VolRegime;
  range: RangeState;
  agree: number;
  total: number;
  evidence: Evidence[];
};

/** Percentil de `x` dentro de `hist` (0–100). */
function pct(hist: number[], x: number): number {
  if (hist.length === 0) return 50;
  return (100 * hist.filter((h) => h < x).length) / hist.length;
}

/** Régimen vela por vela. */
export function regimeSeries(c: Candle[], p: RegimeParams = DEFAULT_REGIME): RegimeAt[] {
  const close = c.map((k) => k.c);
  const f = ema(close, p.fast);
  const s = ema(close, p.slow);
  const a = adx(c, p.adxN);
  const r = rsi(close, 14);
  const ap = atrPct(c, 14);
  const bw = bollinger(close, 20, 2).width;
  const out: RegimeAt[] = [];
  for (let i = 0; i < c.length; i++) {
    const x = c[i] as Candle;
    const fi = f[i];
    const si = s[i];
    const ai = a.adx[i];
    const slope = i >= 5 && fi != null && f[i - 5] != null ? (fi - (f[i - 5] as number)) / (f[i - 5] as number) : null;
    if (fi == null || si == null || ai == null || slope === null) {
      out.push({ i, t: x.t, trend: "sin_datos", vol: "sin_datos", range: "sin_datos", agree: 0, total: 0, evidence: [] });
      continue;
    }
    const ev: Evidence[] = [];
    const up = [x.c > si, fi > si, slope > 0, (r[i] ?? 50) > 50];
    const dn = [x.c < si, fi < si, slope < 0, (r[i] ?? 50) < 50];
    ev.push({ label: `Precio contra EMA ${p.slow}`, favors: x.c > si ? "alcista" : "bajista", value: `${x.c.toPrecision(6)} vs ${si.toPrecision(6)}` });
    ev.push({ label: `EMA ${p.fast} contra EMA ${p.slow}`, favors: fi > si ? "alcista" : "bajista", value: `${fi.toPrecision(6)} vs ${si.toPrecision(6)}` });
    ev.push({ label: `Pendiente de la EMA ${p.fast} (5 velas)`, favors: slope > 0 ? "alcista" : "bajista", value: `${(100 * slope).toFixed(3)} %` });
    ev.push({ label: "RSI 14", favors: (r[i] ?? 50) > 50 ? "alcista" : "bajista", value: (r[i] ?? 50).toFixed(1) });
    ev.push({
      label: `ADX ${p.adxN}`,
      favors: ai >= p.adxTrend ? (x.c > si ? "alcista" : "bajista") : ai <= p.adxFlat ? "lateral" : "transicion",
      value: ai.toFixed(1),
    });
    const nUp = up.filter(Boolean).length;
    const nDn = dn.filter(Boolean).length;
    let trend: TrendRegime;
    let agree: number;
    if (ai <= p.adxFlat) {
      trend = "lateral";
      agree = 1 + Math.round((4 - Math.abs(nUp - nDn)) / 2);
    } else if (ai >= p.adxTrend && nUp >= 3) {
      trend = "alcista";
      agree = nUp + 1;
    } else if (ai >= p.adxTrend && nDn >= 3) {
      trend = "bajista";
      agree = nDn + 1;
    } else {
      trend = "transicion";
      agree = Math.max(nUp, nDn);
    }
    // Volatilidad: percentil del ATR% respecto de la historia anterior.
    const histA = ap.slice(Math.max(0, i - p.volLookback), i).filter((v): v is number => v !== null);
    let vol: VolRegime = "sin_datos";
    if (ap[i] != null && histA.length >= 30) {
      const q = pct(histA, ap[i] as number);
      vol = q >= p.volHigh ? "alta" : q <= p.volLow ? "baja" : "normal";
      ev.push({ label: "ATR % (percentil histórico)", favors: vol, value: `${q.toFixed(0)}` });
    }
    const histB = bw.slice(Math.max(0, i - p.volLookback), i).filter((v): v is number => v !== null);
    let range: RangeState = "sin_datos";
    if (bw[i] != null && histB.length >= 30) {
      const q = pct(histB, bw[i] as number);
      range = q <= 10 ? "compresion" : q >= 90 ? "expansion" : "normal";
      ev.push({ label: "Ancho de Bollinger (percentil)", favors: range, value: `${q.toFixed(0)}` });
    }
    out.push({ i, t: x.t, trend, vol, range, agree: Math.max(0, Math.min(5, agree)), total: 5, evidence: ev });
  }
  return out;
}

export type RegimeSegment = { from: number; to: number; trend: TrendRegime; vol: VolRegime; bars: number; changePct: number };

/** Junta velas consecutivas con el mismo régimen (tendencia + volatilidad). */
export function regimeSegments(c: Candle[], reg: RegimeAt[]): RegimeSegment[] {
  const out: RegimeSegment[] = [];
  let start = 0;
  for (let i = 1; i <= reg.length; i++) {
    const a = reg[start] as RegimeAt;
    const b = reg[i];
    if (!b || b.trend !== a.trend || b.vol !== a.vol) {
      const first = c[start] as Candle;
      const last = c[i - 1] as Candle;
      out.push({ from: first.t, to: last.t, trend: a.trend, vol: a.vol, bars: i - start, changePct: (100 * (last.c - first.o)) / first.o });
      start = i;
    }
  }
  return out;
}

/** Validación histórica: retorno medio de las `h` velas siguientes según el régimen en que estaba cada vela. */
export function regimeForwardStats(c: Candle[], reg: RegimeAt[], h = 10) {
  const acc = new Map<TrendRegime, { n: number; sum: number; pos: number }>();
  for (let i = 0; i + h < c.length; i++) {
    const r = (reg[i] as RegimeAt).trend;
    if (r === "sin_datos") continue;
    const ret = (100 * ((c[i + h] as Candle).c - (c[i] as Candle).c)) / (c[i] as Candle).c;
    const a = acc.get(r) ?? { n: 0, sum: 0, pos: 0 };
    a.n++;
    a.sum += ret;
    if (ret > 0) a.pos++;
    acc.set(r, a);
  }
  return [...acc.entries()].map(([trend, a]) => ({ trend, n: a.n, avgFwd: a.sum / a.n, upShare: (100 * a.pos) / a.n }));
}

export type MtfRow = { tf: string; trend: TrendRegime; vol: VolRegime; range: RangeState; agree: number };

/** Resumen multi-timeframe: confluencias y contradicciones (en texto). */
export function mtfSummary(rows: MtfRow[]): { aligned: boolean; text: string; conflicts: string[] } {
  const known = rows.filter((r) => r.trend !== "sin_datos");
  if (known.length === 0) return { aligned: false, text: "Sin datos suficientes en ningún timeframe.", conflicts: [] };
  const ups = known.filter((r) => r.trend === "alcista").map((r) => r.tf);
  const dns = known.filter((r) => r.trend === "bajista").map((r) => r.tf);
  const flat = known.filter((r) => r.trend === "lateral" || r.trend === "transicion").map((r) => r.tf);
  const conflicts: string[] = [];
  if (ups.length && dns.length) conflicts.push(`Alcista en ${ups.join(", ")} y bajista en ${dns.join(", ")}.`);
  if (flat.length && (ups.length || dns.length)) conflicts.push(`Sin tendencia clara en ${flat.join(", ")}.`);
  const aligned = conflicts.length === 0 && (ups.length === known.length || dns.length === known.length);
  const text = aligned
    ? `Todos los timeframes con datos muestran tendencia ${ups.length ? "alcista" : "bajista"}.`
    : ups.length > dns.length
      ? `Predomina la tendencia alcista (${ups.length} de ${known.length}).`
      : dns.length > ups.length
        ? `Predomina la tendencia bajista (${dns.length} de ${known.length}).`
        : "Los timeframes no coinciden: contexto mixto.";
  return { aligned, text, conflicts };
}
