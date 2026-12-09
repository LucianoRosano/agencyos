/**
 * Biblioteca de indicadores técnicos (pura, segura para el cliente). Un solo motor para el gráfico, el escáner,
 * el detector de régimen, el backtest, las alertas y los agentes.
 *
 * Convenciones (las mismas que la mayoría de las plataformas; cada fórmula está en `INDICATORS[k].doc`):
 * - Cada función devuelve un arreglo alineado con las velas; `null` mientras no hay suficientes datos.
 * - EMA arranca con la SMA de las primeras `n` velas. RMA (Wilder) también.
 * - Desvío estándar poblacional (divide por n), como Bollinger original.
 * - Ningún valor en la posición i usa datos posteriores a i, salvo lo marcado `plotOnly` (la línea retrasada de
 *   Ichimoku), que solo se dibuja y no se puede usar en estrategias ni alertas.
 */
import { bucketStart, type Candle } from "./candles";

export type Series = (number | null)[];

const nulls = (n: number): Series => new Array(n).fill(null);

export function sma(src: Series, n: number): Series {
  const out = nulls(src.length);
  let sum = 0;
  let count = 0;
  for (let i = 0; i < src.length; i++) {
    const x = src[i];
    if (x === null || x === undefined) {
      sum = 0;
      count = 0;
      continue;
    }
    sum += x;
    count++;
    if (count > n) {
      sum -= src[i - n] as number;
      count = n;
    }
    if (count === n) out[i] = sum / n;
  }
  return out;
}

/** Media con suavizado `alpha`, arrancando con la SMA de las primeras `n` (EMA: 2/(n+1); RMA de Wilder: 1/n). */
function smooth(src: Series, n: number, alpha: number): Series {
  const out = nulls(src.length);
  let prev: number | null = null;
  let seed: number[] = [];
  for (let i = 0; i < src.length; i++) {
    const x = src[i];
    if (x === null || x === undefined) {
      if (prev === null) seed = [];
      continue;
    }
    if (prev === null) {
      seed.push(x);
      if (seed.length === n) {
        prev = seed.reduce((a, b) => a + b, 0) / n;
        out[i] = prev;
      }
      continue;
    }
    prev = alpha * x + (1 - alpha) * prev;
    out[i] = prev;
  }
  return out;
}

export const ema = (src: Series, n: number) => smooth(src, n, 2 / (n + 1));
export const rma = (src: Series, n: number) => smooth(src, n, 1 / n);

export function wma(src: Series, n: number): Series {
  const out = nulls(src.length);
  const denom = (n * (n + 1)) / 2;
  for (let i = n - 1; i < src.length; i++) {
    let s = 0;
    let ok = true;
    for (let j = 0; j < n; j++) {
      const x = src[i - j];
      if (x === null || x === undefined) {
        ok = false;
        break;
      }
      s += x * (n - j);
    }
    if (ok) out[i] = s / denom;
  }
  return out;
}

/** Hull: WMA(2·WMA(n/2) − WMA(n), √n). */
export function hma(src: Series, n: number): Series {
  const half = wma(src, Math.max(1, Math.floor(n / 2)));
  const full = wma(src, n);
  const diff = half.map((h, i) => (h === null || full[i] === null ? null : 2 * h - (full[i] as number)));
  return wma(diff, Math.max(1, Math.round(Math.sqrt(n))));
}

/** VWMA: Σ(precio·volumen)/Σ volumen. Sin volumen, todo `null`. */
export function vwma(src: Series, vol: Series, n: number): Series {
  const pv = src.map((x, i) => (x === null || vol[i] == null ? null : x * (vol[i] as number)));
  const a = sma(pv, n);
  const b = sma(vol, n);
  return a.map((x, i) => (x === null || !b[i] ? null : x / (b[i] as number)));
}

export function stdev(src: Series, n: number): Series {
  const m = sma(src, n);
  const out = nulls(src.length);
  for (let i = n - 1; i < src.length; i++) {
    const mean = m[i];
    if (mean === null || mean === undefined) continue;
    let s = 0;
    for (let j = 0; j < n; j++) s += ((src[i - j] as number) - mean) ** 2;
    out[i] = Math.sqrt(s / n);
  }
  return out;
}

export function highest(src: Series, n: number): Series {
  const out = nulls(src.length);
  for (let i = n - 1; i < src.length; i++) {
    let m = -Infinity;
    for (let j = 0; j < n; j++) m = Math.max(m, src[i - j] ?? -Infinity);
    out[i] = Number.isFinite(m) ? m : null;
  }
  return out;
}

export function lowest(src: Series, n: number): Series {
  const out = nulls(src.length);
  for (let i = n - 1; i < src.length; i++) {
    let m = Infinity;
    for (let j = 0; j < n; j++) m = Math.min(m, src[i - j] ?? Infinity);
    out[i] = Number.isFinite(m) ? m : null;
  }
  return out;
}

const col = (c: Candle[], f: "o" | "h" | "l" | "c"): Series => c.map((x) => x[f]);
const vol = (c: Candle[]): Series => c.map((x) => x.v);
const hlc3 = (c: Candle[]): Series => c.map((x) => (x.h + x.l + x.c) / 3);

// --- Momentum ---

/** RSI de Wilder. */
export function rsi(src: Series, n: number): Series {
  const up: Series = nulls(src.length);
  const dn: Series = nulls(src.length);
  for (let i = 1; i < src.length; i++) {
    const a = src[i];
    const b = src[i - 1];
    if (a == null || b == null) continue;
    up[i] = Math.max(a - b, 0);
    dn[i] = Math.max(b - a, 0);
  }
  const u = rma(up, n);
  const d = rma(dn, n);
  return u.map((x, i) => {
    const y = d[i];
    if (x === null || y === null || y === undefined) return null;
    if (y === 0) return x === 0 ? 50 : 100;
    return 100 - 100 / (1 + x / y);
  });
}

export function macd(src: Series, fast = 12, slow = 26, signal = 9) {
  const f = ema(src, fast);
  const s = ema(src, slow);
  const line = f.map((x, i) => (x === null || s[i] === null ? null : x - (s[i] as number)));
  const sig = ema(line, signal);
  const hist = line.map((x, i) => (x === null || sig[i] === null ? null : x - (sig[i] as number)));
  return { macd: line, signal: sig, hist };
}

/** Estocástico: %K = 100·(C − mín n)/(máx n − mín n) suavizado con SMA; %D = SMA de %K. */
export function stochastic(c: Candle[], k = 14, smoothK = 3, d = 3) {
  const hh = highest(col(c, "h"), k);
  const ll = lowest(col(c, "l"), k);
  const raw = c.map((x, i) => {
    const h = hh[i];
    const l = ll[i];
    if (h === null || l === null || h === undefined || l === undefined) return null;
    return h === l ? 50 : (100 * (x.c - l)) / (h - l);
  });
  const kk = sma(raw, smoothK);
  return { k: kk, d: sma(kk, d) };
}

export function stochRsi(src: Series, rsiN = 14, stochN = 14, smoothK = 3, d = 3) {
  const r = rsi(src, rsiN);
  const hh = highest(r, stochN);
  const ll = lowest(r, stochN);
  const raw = r.map((x, i) => {
    const h = hh[i];
    const l = ll[i];
    if (x === null || h === null || l === null || h === undefined || l === undefined) return null;
    return h === l ? 50 : (100 * (x - l)) / (h - l);
  });
  const kk = sma(raw, smoothK);
  return { k: kk, d: sma(kk, d) };
}

/** CCI: (precio típico − SMA)/(0,015 · desvío medio absoluto). */
export function cci(c: Candle[], n = 20): Series {
  const tp = hlc3(c);
  const m = sma(tp, n);
  return tp.map((x, i) => {
    const mean = m[i];
    if (x === null || mean === null || mean === undefined) return null;
    let md = 0;
    for (let j = 0; j < n; j++) md += Math.abs((tp[i - j] as number) - mean);
    md /= n;
    return md === 0 ? 0 : (x - mean) / (0.015 * md);
  });
}

export function williamsR(c: Candle[], n = 14): Series {
  const hh = highest(col(c, "h"), n);
  const ll = lowest(col(c, "l"), n);
  return c.map((x, i) => {
    const h = hh[i];
    const l = ll[i];
    if (h === null || l === null || h === undefined || l === undefined) return null;
    return h === l ? -50 : (-100 * (h - x.c)) / (h - l);
  });
}

export const roc = (src: Series, n: number): Series =>
  src.map((x, i) => {
    const p = src[i - n];
    return x === null || p == null || p === 0 ? null : (100 * (x - p)) / p;
  });

export const momentum = (src: Series, n: number): Series =>
  src.map((x, i) => {
    const p = src[i - n];
    return x === null || p == null ? null : x - p;
  });

// --- Volatilidad ---

export function trueRange(c: Candle[]): Series {
  return c.map((x, i) => {
    const p = c[i - 1];
    if (!p) return x.h - x.l;
    return Math.max(x.h - x.l, Math.abs(x.h - p.c), Math.abs(x.l - p.c));
  });
}

/** ATR de Wilder. */
export const atr = (c: Candle[], n = 14) => rma(trueRange(c), n);

export function bollinger(src: Series, n = 20, mult = 2) {
  const mid = sma(src, n);
  const sd = stdev(src, n);
  const upper = mid.map((m, i) => (m === null || sd[i] === null ? null : m + mult * (sd[i] as number)));
  const lower = mid.map((m, i) => (m === null || sd[i] === null ? null : m - mult * (sd[i] as number)));
  const width = mid.map((m, i) => (m === null || !m || upper[i] === null ? null : ((upper[i] as number) - (lower[i] as number)) / m));
  return { mid, upper, lower, width };
}

export function keltner(c: Candle[], n = 20, mult = 2, atrN = 10) {
  const mid = ema(col(c, "c"), n);
  const a = atr(c, atrN);
  return {
    mid,
    upper: mid.map((m, i) => (m === null || a[i] === null ? null : m + mult * (a[i] as number))),
    lower: mid.map((m, i) => (m === null || a[i] === null ? null : m - mult * (a[i] as number))),
  };
}

export function donchian(c: Candle[], n = 20) {
  const upper = highest(col(c, "h"), n);
  const lower = lowest(col(c, "l"), n);
  return { upper, lower, mid: upper.map((u, i) => (u === null || lower[i] === null ? null : (u + (lower[i] as number)) / 2)) };
}

/** Volatilidad histórica anualizada (%): desvío de los retornos logarítmicos × √períodos por año. */
export function historicalVol(src: Series, n = 20, periodsPerYear = 252): Series {
  const lr: Series = src.map((x, i) => {
    const p = src[i - 1];
    return x === null || p == null || p <= 0 || x <= 0 ? null : Math.log(x / p);
  });
  // desvío muestral (n − 1), la convención habitual para volatilidad histórica
  const out = nulls(src.length);
  for (let i = n; i < src.length; i++) {
    const win: number[] = [];
    for (let j = 0; j < n; j++) {
      const v = lr[i - j];
      if (v === null || v === undefined) break;
      win.push(v);
    }
    if (win.length < n) continue;
    const m = win.reduce((a, b) => a + b, 0) / n;
    const s = Math.sqrt(win.reduce((a, b) => a + (b - m) ** 2, 0) / (n - 1));
    out[i] = s * Math.sqrt(periodsPerYear) * 100;
  }
  return out;
}

// --- Tendencia ---

/** ADX y DMI de Wilder. */
export function adx(c: Candle[], n = 14) {
  const plus: Series = nulls(c.length);
  const minus: Series = nulls(c.length);
  for (let i = 1; i < c.length; i++) {
    const x = c[i] as Candle;
    const p = c[i - 1] as Candle;
    const up = x.h - p.h;
    const dn = p.l - x.l;
    plus[i] = up > dn && up > 0 ? up : 0;
    minus[i] = dn > up && dn > 0 ? dn : 0;
  }
  const tr = trueRange(c).map((x, i) => (i === 0 ? null : x));
  const trS = rma(tr, n);
  const pS = rma(plus, n);
  const mS = rma(minus, n);
  const diPlus = pS.map((x, i) => (x === null || !trS[i] ? null : (100 * x) / (trS[i] as number)));
  const diMinus = mS.map((x, i) => (x === null || !trS[i] ? null : (100 * x) / (trS[i] as number)));
  const dx = diPlus.map((p, i) => {
    const m = diMinus[i];
    if (p === null || m === null || m === undefined) return null;
    return p + m === 0 ? 0 : (100 * Math.abs(p - m)) / (p + m);
  });
  return { adx: rma(dx, n), diPlus, diMinus };
}

/** Parabolic SAR (Wilder): aceleración inicial `step`, incremento `step`, máximo `max`. */
export function parabolicSar(c: Candle[], step = 0.02, max = 0.2): Series {
  const out = nulls(c.length);
  if (c.length < 2) return out;
  let up = (c[1] as Candle).c >= (c[0] as Candle).c;
  let sar = up ? (c[0] as Candle).l : (c[0] as Candle).h;
  let ep = up ? (c[0] as Candle).h : (c[0] as Candle).l;
  let af = step;
  for (let i = 1; i < c.length; i++) {
    const x = c[i] as Candle;
    const p = c[i - 1] as Candle;
    const pp = c[i - 2] ?? p;
    sar = sar + af * (ep - sar);
    if (up) {
      sar = Math.min(sar, p.l, pp.l);
      if (x.l < sar) {
        up = false;
        sar = ep;
        ep = x.l;
        af = step;
      } else if (x.h > ep) {
        ep = x.h;
        af = Math.min(af + step, max);
      }
    } else {
      sar = Math.max(sar, p.h, pp.h);
      if (x.h > sar) {
        up = true;
        sar = ep;
        ep = x.h;
        af = step;
      } else if (x.l < ep) {
        ep = x.l;
        af = Math.min(af + step, max);
      }
    }
    out[i] = sar;
  }
  return out;
}

/** Supertrend: bandas hl2 ± mult·ATR que solo se mueven a favor; dirección 1 alcista, −1 bajista. */
export function supertrend(c: Candle[], n = 10, mult = 3) {
  const a = atr(c, n);
  const line = nulls(c.length);
  const dir: Series = nulls(c.length);
  let fu = 0;
  let fl = 0;
  let d = 1;
  let started = false;
  for (let i = 0; i < c.length; i++) {
    const x = c[i] as Candle;
    const at = a[i];
    if (at === null || at === undefined) continue;
    const mid = (x.h + x.l) / 2;
    const bu = mid + mult * at;
    const bl = mid - mult * at;
    const pc = (c[i - 1] as Candle | undefined)?.c ?? x.c;
    if (!started) {
      fu = bu;
      fl = bl;
      d = x.c >= mid ? 1 : -1;
      started = true;
    } else {
      fu = bu < fu || pc > fu ? bu : fu;
      fl = bl > fl || pc < fl ? bl : fl;
      if (d === -1 && x.c > fu) d = 1;
      else if (d === 1 && x.c < fl) d = -1;
    }
    line[i] = d === 1 ? fl : fu;
    dir[i] = d;
  }
  return { line, dir };
}

/**
 * Ichimoku. `spanA`/`spanB` se devuelven en la posición donde se **calculan** (i); el gráfico los dibuja `shift` velas
 * adelante. `lagging` es el cierre dibujado `shift` velas atrás: usa el futuro, solo sirve para mirar.
 */
export function ichimoku(c: Candle[], conv = 9, base = 26, spanB = 52) {
  const mid = (n: number) => {
    const h = highest(col(c, "h"), n);
    const l = lowest(col(c, "l"), n);
    return h.map((x, i) => (x === null || l[i] === null ? null : (x + (l[i] as number)) / 2));
  };
  const tenkan = mid(conv);
  const kijun = mid(base);
  const spanA = tenkan.map((t, i) => (t === null || kijun[i] === null ? null : (t + (kijun[i] as number)) / 2));
  return { tenkan, kijun, spanA, spanB: mid(spanB), shift: base - 1 };
}

// --- Volumen ---

export function obv(c: Candle[]): Series {
  if (c.some((x) => x.v === null)) return nulls(c.length);
  let s = 0;
  return c.map((x, i) => {
    const p = c[i - 1];
    if (p) s += x.c > p.c ? (x.v as number) : x.c < p.c ? -(x.v as number) : 0;
    return s;
  });
}

/** Oscilador de volumen: 100·(EMA corta − EMA larga)/EMA larga. */
export function volumeOsc(c: Candle[], short = 5, long = 10): Series {
  const v = vol(c);
  const a = ema(v, short);
  const b = ema(v, long);
  return a.map((x, i) => (x === null || !b[i] ? null : (100 * (x - (b[i] as number))) / (b[i] as number)));
}

/** Money Flow Index. */
export function mfi(c: Candle[], n = 14): Series {
  if (c.some((x) => x.v === null)) return nulls(c.length);
  const tp = c.map((x) => (x.h + x.l + x.c) / 3);
  const out = nulls(c.length);
  for (let i = n; i < c.length; i++) {
    let pos = 0;
    let neg = 0;
    for (let j = i - n + 1; j <= i; j++) {
      const flow = (tp[j] as number) * ((c[j] as Candle).v as number);
      if ((tp[j] as number) > (tp[j - 1] as number)) pos += flow;
      else if ((tp[j] as number) < (tp[j - 1] as number)) neg += flow;
    }
    out[i] = neg === 0 ? 100 : 100 - 100 / (1 + pos / neg);
  }
  return out;
}

export type VwapAnchor = "1D" | "1W" | "1M";

/** VWAP con precio típico, reiniciado al comienzo de cada día/semana/mes UTC. */
export function vwap(c: Candle[], anchor: VwapAnchor = "1D"): Series {
  if (c.some((x) => x.v === null)) return nulls(c.length);
  let pv = 0;
  let vv = 0;
  let cur = -1;
  return c.map((x) => {
    const b = bucketStart(x.t, anchor);
    if (b !== cur) {
      cur = b;
      pv = 0;
      vv = 0;
    }
    pv += ((x.h + x.l + x.c) / 3) * (x.v as number);
    vv += x.v as number;
    return vv === 0 ? null : pv / vv;
  });
}

/** VWAP anclado desde la vela con tiempo `fromT` (antes: `null`). */
export function anchoredVwap(c: Candle[], fromT: number): Series {
  if (c.some((x) => x.v === null)) return nulls(c.length);
  let pv = 0;
  let vv = 0;
  return c.map((x) => {
    if (x.t < fromT) return null;
    pv += ((x.h + x.l + x.c) / 3) * (x.v as number);
    vv += x.v as number;
    return vv === 0 ? null : pv / vv;
  });
}

/**
 * Delta por vela (compras agresoras − ventas agresoras = 2·bv − v) y su acumulado (CVD), reiniciado por día UTC.
 * Solo con fuentes que dan el volumen comprador agresor; si no, todo `null` (no se estima con velas).
 */
export function cvd(c: Candle[], anchor: VwapAnchor | null = "1D") {
  const ok = c.length > 0 && c.every((x) => x.v !== null && x.bv != null);
  if (!ok) return { delta: nulls(c.length), cvd: nulls(c.length) };
  let s = 0;
  let cur = -1;
  const delta = c.map((x) => 2 * (x.bv as number) - (x.v as number));
  const acc = c.map((x, i) => {
    if (anchor) {
      const b = bucketStart(x.t, anchor);
      if (b !== cur) {
        cur = b;
        s = 0;
      }
    }
    s += delta[i] as number;
    return s;
  });
  return { delta, cvd: acc };
}

// --- Otros ---

/** Pivotes clásicos del período anterior (día, semana o mes UTC). */
export function pivotPoints(c: Candle[], period: VwapAnchor = "1D") {
  const keys = ["p", "r1", "s1", "r2", "s2", "r3", "s3"] as const;
  const out: Record<(typeof keys)[number], Series> = Object.fromEntries(keys.map((k) => [k, nulls(c.length)])) as never;
  let cur = -1;
  let ph = -Infinity;
  let pl = Infinity;
  let pc = 0;
  let prev: { h: number; l: number; c: number } | null = null;
  for (let i = 0; i < c.length; i++) {
    const x = c[i] as Candle;
    const b = bucketStart(x.t, period);
    if (b !== cur) {
      if (cur !== -1) prev = { h: ph, l: pl, c: pc };
      cur = b;
      ph = -Infinity;
      pl = Infinity;
    }
    ph = Math.max(ph, x.h);
    pl = Math.min(pl, x.l);
    pc = x.c;
    if (prev) {
      const p = (prev.h + prev.l + prev.c) / 3;
      out.p[i] = p;
      out.r1[i] = 2 * p - prev.l;
      out.s1[i] = 2 * p - prev.h;
      out.r2[i] = p + (prev.h - prev.l);
      out.s2[i] = p - (prev.h - prev.l);
      out.r3[i] = prev.h + 2 * (p - prev.l);
      out.s3[i] = prev.l - 2 * (prev.h - p);
    }
  }
  return out;
}

export function zScore(src: Series, n = 20): Series {
  const m = sma(src, n);
  const sd = stdev(src, n);
  return src.map((x, i) => (x === null || m[i] === null || !sd[i] ? null : (x - (m[i] as number)) / (sd[i] as number)));
}

/** Correlación de Pearson móvil de dos series alineadas (sobre los valores que reciba: pasale retornos). */
export function rollingCorrelation(a: Series, b: Series, n: number): Series {
  const out = nulls(a.length);
  for (let i = n - 1; i < a.length; i++) {
    let sa = 0;
    let sb = 0;
    let ok = true;
    for (let j = 0; j < n; j++) {
      const x = a[i - j];
      const y = b[i - j];
      if (x == null || y == null) {
        ok = false;
        break;
      }
      sa += x;
      sb += y;
    }
    if (!ok) continue;
    const ma = sa / n;
    const mb = sb / n;
    let cov = 0;
    let va = 0;
    let vb = 0;
    for (let j = 0; j < n; j++) {
      const x = (a[i - j] as number) - ma;
      const y = (b[i - j] as number) - mb;
      cov += x * y;
      va += x * x;
      vb += y * y;
    }
    out[i] = va === 0 || vb === 0 ? null : cov / Math.sqrt(va * vb);
  }
  return out;
}

/** Retornos simples. */
export const returns = (src: Series): Series =>
  src.map((x, i) => (x === null || src[i - 1] == null || src[i - 1] === 0 ? null : x / (src[i - 1] as number) - 1));

/** Beta móvil de `a` contra `b` (cov/var de retornos). */
export function rollingBeta(a: Series, b: Series, n: number): Series {
  const ra = returns(a);
  const rb = returns(b);
  const out = nulls(a.length);
  for (let i = n; i < a.length; i++) {
    const xs: number[] = [];
    const ys: number[] = [];
    for (let j = 0; j < n; j++) {
      const x = ra[i - j];
      const y = rb[i - j];
      if (x == null || y == null) break;
      xs.push(x);
      ys.push(y);
    }
    if (xs.length < n) continue;
    const mx = xs.reduce((s, v) => s + v, 0) / n;
    const my = ys.reduce((s, v) => s + v, 0) / n;
    let cov = 0;
    let vy = 0;
    for (let j = 0; j < n; j++) {
      cov += ((xs[j] as number) - mx) * ((ys[j] as number) - my);
      vy += ((ys[j] as number) - my) ** 2;
    }
    out[i] = vy === 0 ? null : cov / vy;
  }
  return out;
}

/** Fuerza relativa: cociente a/b normalizado a 100 en la primera vela con ambos datos. */
export function relativeStrength(a: Series, b: Series): Series {
  let base: number | null = null;
  return a.map((x, i) => {
    const y = b[i];
    if (x === null || y == null || y === 0) return null;
    const r = x / y;
    if (base === null) base = r;
    return (100 * r) / base;
  });
}

// --- Registro (para el gráfico, el constructor de estrategias y los agentes) ---

export type ParamDef = { key: string; label: string; def: number; min: number; max: number; step: number };
export type OutputDef = { key: string; label: string; color: string; style?: "line" | "histogram" | "dots" };
export type IndicatorDef = {
  key: string;
  label: string;
  group: "tendencia" | "momentum" | "volatilidad" | "volumen" | "otros";
  pane: "overlay" | "separate";
  params: ParamDef[];
  outputs: OutputDef[];
  /** Qué datos necesita: si la serie no los tiene, el indicador no se ofrece. */
  needs: "close" | "ohlc" | "volume" | "buyVolume";
  /** Niveles de referencia del panel (por ejemplo 30 y 70 en RSI). */
  levels?: number[];
  /** Salidas que miran el futuro: solo se dibujan. */
  plotOnly?: string[];
  /** Salidas que no se dibujan (sirven para estrategias, por ejemplo la dirección de Supertrend). */
  hidden?: string[];
  /** Desplazamiento hacia adelante al dibujar ciertas salidas (Ichimoku). */
  shift?: (p: Record<string, number>) => Record<string, number>;
  doc: string;
  compute: (c: Candle[], p: Record<string, number>) => Record<string, Series>;
};

const P = (key: string, label: string, def: number, min: number, max: number, step = 1): ParamDef => ({ key, label, def, min, max, step });
const len = (def: number) => P("n", "Períodos", def, 1, 500);
const closes = (c: Candle[]) => col(c, "c");

export const INDICATORS: IndicatorDef[] = [
  {
    key: "sma",
    label: "SMA",
    group: "tendencia",
    pane: "overlay",
    params: [len(20)],
    outputs: [{ key: "v", label: "SMA", color: "#3b82f6" }],
    needs: "close",
    doc: "Promedio simple de los últimos n cierres.",
    compute: (c, p) => ({ v: sma(closes(c), p.n as number) }),
  },
  {
    key: "ema",
    label: "EMA",
    group: "tendencia",
    pane: "overlay",
    params: [len(20)],
    outputs: [{ key: "v", label: "EMA", color: "#f59e0b" }],
    needs: "close",
    doc: "Media exponencial, α = 2/(n+1), arranca con la SMA de n.",
    compute: (c, p) => ({ v: ema(closes(c), p.n as number) }),
  },
  {
    key: "wma",
    label: "WMA",
    group: "tendencia",
    pane: "overlay",
    params: [len(20)],
    outputs: [{ key: "v", label: "WMA", color: "#a855f7" }],
    needs: "close",
    doc: "Media ponderada lineal: el cierre más reciente pesa n, el más viejo 1.",
    compute: (c, p) => ({ v: wma(closes(c), p.n as number) }),
  },
  {
    key: "vwma",
    label: "VWMA",
    group: "tendencia",
    pane: "overlay",
    params: [len(20)],
    outputs: [{ key: "v", label: "VWMA", color: "#14b8a6" }],
    needs: "volume",
    doc: "Σ(cierre·volumen)/Σ volumen de n velas.",
    compute: (c, p) => ({ v: vwma(closes(c), vol(c), p.n as number) }),
  },
  {
    key: "hma",
    label: "Hull (HMA)",
    group: "tendencia",
    pane: "overlay",
    params: [len(21)],
    outputs: [{ key: "v", label: "HMA", color: "#ec4899" }],
    needs: "close",
    doc: "WMA(2·WMA(n/2) − WMA(n), √n).",
    compute: (c, p) => ({ v: hma(closes(c), p.n as number) }),
  },
  {
    key: "ichimoku",
    label: "Ichimoku",
    group: "tendencia",
    pane: "overlay",
    params: [P("conv", "Conversión", 9, 1, 100), P("base", "Base", 26, 1, 200), P("spanB", "Span B", 52, 1, 300)],
    outputs: [
      { key: "tenkan", label: "Tenkan", color: "#3b82f6" },
      { key: "kijun", label: "Kijun", color: "#ef4444" },
      { key: "spanA", label: "Span A", color: "#22c55e" },
      { key: "spanB", label: "Span B", color: "#f97316" },
      { key: "lagging", label: "Chikou", color: "#a3a3a3" },
    ],
    plotOnly: ["lagging"],
    shift: (p) => ({ spanA: (p.base as number) - 1, spanB: (p.base as number) - 1, lagging: -((p.base as number) - 1) }),
    needs: "ohlc",
    doc: "Tenkan y Kijun: punto medio de máximos y mínimos de 9 y 26. Span A = (Tenkan+Kijun)/2 y Span B = punto medio de 52, dibujados 25 velas adelante. Chikou: cierre dibujado 25 velas atrás (usa el futuro: solo para mirar).",
    compute: (c, p) => {
      const r = ichimoku(c, p.conv, p.base, p.spanB);
      return { tenkan: r.tenkan, kijun: r.kijun, spanA: r.spanA, spanB: r.spanB, lagging: closes(c) };
    },
  },
  {
    key: "supertrend",
    label: "Supertrend",
    group: "tendencia",
    pane: "overlay",
    params: [P("n", "ATR", 10, 1, 100), P("mult", "Multiplicador", 3, 0.5, 10, 0.5)],
    outputs: [
      { key: "line", label: "Supertrend", color: "#22c55e" },
      { key: "dir", label: "Dirección", color: "#737373" },
    ],
    hidden: ["dir"],
    needs: "ohlc",
    doc: "Bandas (máx+mín)/2 ± mult·ATR que solo se mueven a favor; cambia de lado cuando el cierre cruza la banda.",
    compute: (c, p) => supertrend(c, p.n, p.mult),
  },
  {
    key: "psar",
    label: "Parabolic SAR",
    group: "tendencia",
    pane: "overlay",
    params: [P("step", "Paso", 0.02, 0.001, 0.2, 0.001), P("max", "Máximo", 0.2, 0.01, 1, 0.01)],
    outputs: [{ key: "v", label: "SAR", color: "#eab308", style: "dots" }],
    needs: "ohlc",
    doc: "SAR de Wilder: acelera de a «paso» hasta «máximo» cada vez que hay un nuevo extremo.",
    compute: (c, p) => ({ v: parabolicSar(c, p.step, p.max) }),
  },
  {
    key: "adx",
    label: "ADX / DMI",
    group: "tendencia",
    pane: "separate",
    params: [len(14)],
    outputs: [
      { key: "adx", label: "ADX", color: "#e5e5e5" },
      { key: "diPlus", label: "+DI", color: "#22c55e" },
      { key: "diMinus", label: "−DI", color: "#ef4444" },
    ],
    levels: [20, 25],
    needs: "ohlc",
    doc: "Movimiento direccional de Wilder suavizado con RMA; ADX = RMA de |+DI − −DI|/(+DI + −DI).",
    compute: (c, p) => adx(c, p.n),
  },
  {
    key: "rsi",
    label: "RSI",
    group: "momentum",
    pane: "separate",
    params: [len(14)],
    outputs: [{ key: "v", label: "RSI", color: "#a855f7" }],
    levels: [30, 50, 70],
    needs: "close",
    doc: "RSI de Wilder: 100 − 100/(1 + RMA(subas)/RMA(bajas)).",
    compute: (c, p) => ({ v: rsi(closes(c), p.n as number) }),
  },
  {
    key: "macd",
    label: "MACD",
    group: "momentum",
    pane: "separate",
    params: [P("fast", "Rápida", 12, 1, 200), P("slow", "Lenta", 26, 1, 400), P("signal", "Señal", 9, 1, 100)],
    outputs: [
      { key: "macd", label: "MACD", color: "#3b82f6" },
      { key: "signal", label: "Señal", color: "#f97316" },
      { key: "hist", label: "Histograma", color: "#737373", style: "histogram" },
    ],
    levels: [0],
    needs: "close",
    doc: "EMA rápida − EMA lenta; señal = EMA de la línea; histograma = línea − señal.",
    compute: (c, p) => macd(closes(c), p.fast, p.slow, p.signal),
  },
  {
    key: "stoch",
    label: "Estocástico",
    group: "momentum",
    pane: "separate",
    params: [P("k", "%K", 14, 1, 200), P("smoothK", "Suavizado %K", 3, 1, 50), P("d", "%D", 3, 1, 50)],
    outputs: [
      { key: "k", label: "%K", color: "#3b82f6" },
      { key: "d", label: "%D", color: "#f97316" },
    ],
    levels: [20, 80],
    needs: "ohlc",
    doc: "%K = 100·(cierre − mínimo n)/(máximo n − mínimo n), suavizado con SMA; %D = SMA de %K.",
    compute: (c, p) => stochastic(c, p.k, p.smoothK, p.d),
  },
  {
    key: "stochrsi",
    label: "Stochastic RSI",
    group: "momentum",
    pane: "separate",
    params: [P("rsiN", "RSI", 14, 1, 200), P("stochN", "Estocástico", 14, 1, 200), P("smoothK", "Suavizado %K", 3, 1, 50), P("d", "%D", 3, 1, 50)],
    outputs: [
      { key: "k", label: "%K", color: "#3b82f6" },
      { key: "d", label: "%D", color: "#f97316" },
    ],
    levels: [20, 80],
    needs: "close",
    doc: "Estocástico aplicado al RSI.",
    compute: (c, p) => stochRsi(closes(c), p.rsiN, p.stochN, p.smoothK, p.d),
  },
  {
    key: "cci",
    label: "CCI",
    group: "momentum",
    pane: "separate",
    params: [len(20)],
    outputs: [{ key: "v", label: "CCI", color: "#06b6d4" }],
    levels: [-100, 0, 100],
    needs: "ohlc",
    doc: "(precio típico − SMA)/(0,015 × desvío medio absoluto).",
    compute: (c, p) => ({ v: cci(c, p.n) }),
  },
  {
    key: "willr",
    label: "Williams %R",
    group: "momentum",
    pane: "separate",
    params: [len(14)],
    outputs: [{ key: "v", label: "%R", color: "#84cc16" }],
    levels: [-80, -20],
    needs: "ohlc",
    doc: "−100·(máximo n − cierre)/(máximo n − mínimo n).",
    compute: (c, p) => ({ v: williamsR(c, p.n) }),
  },
  {
    key: "roc",
    label: "ROC",
    group: "momentum",
    pane: "separate",
    params: [len(10)],
    outputs: [{ key: "v", label: "ROC %", color: "#f43f5e" }],
    levels: [0],
    needs: "close",
    doc: "Variación porcentual contra el cierre de hace n velas.",
    compute: (c, p) => ({ v: roc(closes(c), p.n as number) }),
  },
  {
    key: "mom",
    label: "Momentum",
    group: "momentum",
    pane: "separate",
    params: [len(10)],
    outputs: [{ key: "v", label: "Momentum", color: "#f43f5e" }],
    levels: [0],
    needs: "close",
    doc: "Cierre − cierre de hace n velas.",
    compute: (c, p) => ({ v: momentum(closes(c), p.n as number) }),
  },
  {
    key: "bb",
    label: "Bandas de Bollinger",
    group: "volatilidad",
    pane: "overlay",
    params: [len(20), P("mult", "Desvíos", 2, 0.5, 5, 0.1)],
    outputs: [
      { key: "mid", label: "Media", color: "#f59e0b" },
      { key: "upper", label: "Superior", color: "#3b82f6" },
      { key: "lower", label: "Inferior", color: "#3b82f6" },
    ],
    needs: "close",
    doc: "SMA de n ± mult × desvío estándar poblacional de n.",
    compute: (c, p) => {
      const b = bollinger(closes(c), p.n, p.mult);
      return { mid: b.mid, upper: b.upper, lower: b.lower };
    },
  },
  {
    key: "bbw",
    label: "Ancho de Bollinger",
    group: "volatilidad",
    pane: "separate",
    params: [len(20), P("mult", "Desvíos", 2, 0.5, 5, 0.1)],
    outputs: [{ key: "v", label: "Ancho", color: "#3b82f6" }],
    needs: "close",
    doc: "(banda superior − inferior)/media. Bajo = compresión.",
    compute: (c, p) => ({ v: bollinger(closes(c), p.n, p.mult).width }),
  },
  {
    key: "atr",
    label: "ATR",
    group: "volatilidad",
    pane: "separate",
    params: [len(14)],
    outputs: [{ key: "v", label: "ATR", color: "#e11d48" }],
    needs: "ohlc",
    doc: "RMA de Wilder del rango verdadero: máx(máx−mín, |máx−cierre previo|, |mín−cierre previo|).",
    compute: (c, p) => ({ v: atr(c, p.n) }),
  },
  {
    key: "keltner",
    label: "Canales de Keltner",
    group: "volatilidad",
    pane: "overlay",
    params: [len(20), P("mult", "Multiplicador", 2, 0.5, 5, 0.1), P("atrN", "ATR", 10, 1, 100)],
    outputs: [
      { key: "mid", label: "Media", color: "#f59e0b" },
      { key: "upper", label: "Superior", color: "#14b8a6" },
      { key: "lower", label: "Inferior", color: "#14b8a6" },
    ],
    needs: "ohlc",
    doc: "EMA de n ± mult × ATR.",
    compute: (c, p) => keltner(c, p.n, p.mult, p.atrN),
  },
  {
    key: "donchian",
    label: "Canales de Donchian",
    group: "volatilidad",
    pane: "overlay",
    params: [len(20)],
    outputs: [
      { key: "upper", label: "Máximo", color: "#22c55e" },
      { key: "mid", label: "Medio", color: "#737373" },
      { key: "lower", label: "Mínimo", color: "#ef4444" },
    ],
    needs: "ohlc",
    doc: "Máximo y mínimo de las últimas n velas.",
    compute: (c, p) => donchian(c, p.n),
  },
  {
    key: "hv",
    label: "Volatilidad histórica",
    group: "volatilidad",
    pane: "separate",
    params: [len(20), P("ppy", "Períodos por año", 252, 1, 600000)],
    outputs: [{ key: "v", label: "HV %", color: "#f97316" }],
    needs: "close",
    doc: "Desvío muestral de los retornos logarítmicos × √(períodos por año) × 100. Para cripto diario usá 365.",
    compute: (c, p) => ({ v: historicalVol(closes(c), p.n, p.ppy) }),
  },
  {
    key: "volume",
    label: "Volumen",
    group: "volumen",
    pane: "separate",
    params: [],
    outputs: [{ key: "v", label: "Volumen", color: "#737373", style: "histogram" }],
    needs: "volume",
    doc: "Volumen negociado de cada vela, según la fuente.",
    compute: (c) => ({ v: vol(c) }),
  },
  {
    key: "obv",
    label: "OBV",
    group: "volumen",
    pane: "separate",
    params: [],
    outputs: [{ key: "v", label: "OBV", color: "#0ea5e9" }],
    needs: "volume",
    doc: "Suma el volumen si el cierre sube y lo resta si baja.",
    compute: (c) => ({ v: obv(c) }),
  },
  {
    key: "vosc",
    label: "Oscilador de volumen",
    group: "volumen",
    pane: "separate",
    params: [P("short", "Corta", 5, 1, 100), P("long", "Larga", 10, 2, 200)],
    outputs: [{ key: "v", label: "%", color: "#0ea5e9" }],
    levels: [0],
    needs: "volume",
    doc: "100·(EMA corta − EMA larga)/EMA larga del volumen.",
    compute: (c, p) => ({ v: volumeOsc(c, p.short, p.long) }),
  },
  {
    key: "mfi",
    label: "Money Flow Index",
    group: "volumen",
    pane: "separate",
    params: [len(14)],
    outputs: [{ key: "v", label: "MFI", color: "#10b981" }],
    levels: [20, 80],
    needs: "volume",
    doc: "RSI ponderado por volumen con el precio típico.",
    compute: (c, p) => ({ v: mfi(c, p.n) }),
  },
  {
    key: "vwap",
    label: "VWAP",
    group: "volumen",
    pane: "overlay",
    params: [P("anchor", "Reinicio (1 día, 2 semana, 3 mes)", 1, 1, 3)],
    outputs: [{ key: "v", label: "VWAP", color: "#8b5cf6" }],
    needs: "volume",
    doc: "Σ(precio típico·volumen)/Σ volumen desde el comienzo del día, semana o mes UTC.",
    compute: (c, p) => ({ v: vwap(c, (["1D", "1W", "1M"] as const)[(p.anchor as number) - 1] ?? "1D") }),
  },
  {
    key: "cvd",
    label: "Delta y CVD",
    group: "volumen",
    pane: "separate",
    params: [],
    outputs: [
      { key: "delta", label: "Delta", color: "#737373", style: "histogram" },
      { key: "cvd", label: "CVD", color: "#22d3ee" },
    ],
    needs: "buyVolume",
    doc: "Delta = compras agresoras − ventas agresoras de cada vela (2·volumen comprador − volumen); CVD = acumulado del día. Es por vela, no por tick.",
    compute: (c) => cvd(c),
  },
  {
    key: "pivots",
    label: "Pivotes clásicos",
    group: "otros",
    pane: "overlay",
    params: [P("period", "Período (1 día, 2 semana, 3 mes)", 1, 1, 3)],
    outputs: [
      { key: "p", label: "P", color: "#a3a3a3" },
      { key: "r1", label: "R1", color: "#ef4444" },
      { key: "s1", label: "S1", color: "#22c55e" },
      { key: "r2", label: "R2", color: "#f87171" },
      { key: "s2", label: "S2", color: "#4ade80" },
    ],
    needs: "ohlc",
    doc: "Del período anterior: P = (máx+mín+cierre)/3; R1 = 2P − mín; S1 = 2P − máx; R2 = P + (máx − mín); S2 = P − (máx − mín).",
    compute: (c, p) => pivotPoints(c, (["1D", "1W", "1M"] as const)[(p.period as number) - 1] ?? "1D"),
  },
  {
    key: "zscore",
    label: "Z-Score",
    group: "otros",
    pane: "separate",
    params: [len(20)],
    outputs: [{ key: "v", label: "Z", color: "#eab308" }],
    levels: [-2, 0, 2],
    needs: "close",
    doc: "(cierre − SMA n)/desvío n.",
    compute: (c, p) => ({ v: zScore(closes(c), p.n) }),
  },
];

export const INDICATOR_BY_KEY = new Map(INDICATORS.map((d) => [d.key, d]));

export const GROUP_LABEL: Record<IndicatorDef["group"], string> = {
  tendencia: "Tendencia",
  momentum: "Momentum",
  volatilidad: "Volatilidad",
  volumen: "Volumen",
  otros: "Otros",
};

/** Parámetros completos (los que falten toman el valor por defecto, y se recortan al rango permitido). */
export function resolveParams(def: IndicatorDef, p: Record<string, unknown> = {}): Record<string, number> {
  const out: Record<string, number> = {};
  for (const x of def.params) {
    const v = Number(p[x.key]);
    out[x.key] = Number.isFinite(v) ? Math.min(x.max, Math.max(x.min, v)) : x.def;
  }
  return out;
}

/** ¿La serie tiene lo que pide el indicador? */
export function supports(def: IndicatorDef, data: { ohlc: boolean; volume: boolean; buyVolume: boolean }): boolean {
  if (def.needs === "close") return true;
  if (def.needs === "ohlc") return data.ohlc;
  if (def.needs === "volume") return data.volume;
  return data.buyVolume;
}

/** Calcula un indicador del registro. */
export function computeIndicator(key: string, c: Candle[], params: Record<string, unknown> = {}): Record<string, Series> {
  const def = INDICATOR_BY_KEY.get(key);
  if (!def) throw new Error(`Indicador desconocido: ${key}`);
  return def.compute(c, resolveParams(def, params));
}

/** Velas necesarias antes de que el indicador tenga valor (aprox., para pedir historia suficiente). */
export function warmup(key: string, params: Record<string, unknown> = {}): number {
  const def = INDICATOR_BY_KEY.get(key);
  if (!def) return 0;
  const p = resolveParams(def, params);
  const nums = Object.values(p).filter((x) => Number.isInteger(x) && x <= 500);
  return Math.max(1, ...nums) * 3;
}
