/**
 * Probar carteras con el pasado (como Portfolio Visualizer, pero simple): repartís la plata entre varios activos, elegís
 * cada cuánto rebalancear y si aportás por mes, y ves cómo le habría ido contra una referencia. También calcula dos
 * repartos que no dependen de adivinar rendimientos: el de mínima volatilidad y el de paridad de riesgo.
 *
 * Funciones puras: reciben cierres diarios (en dólares) y devuelven curvas y números.
 */

export type BtBar = { day: string; close: number };
export type Rebalance = "nunca" | "mensual" | "trimestral" | "anual";
export const REBALANCE_OPTIONS: { key: Rebalance; label: string }[] = [
  { key: "nunca", label: "Nunca (comprar y mantener)" },
  { key: "mensual", label: "Cada mes" },
  { key: "trimestral", label: "Cada 3 meses" },
  { key: "anual", label: "Una vez por año" },
];

/** Carteras conocidas para arrancar (tickers de EE. UU.). */
export const PORTFOLIO_PRESETS: { key: string; label: string; text: string; weights: { symbol: string; pct: number }[] }[] = [
  { key: "sp500", label: "100 % S&P 500", text: "Todo en las 500 empresas más grandes de EE. UU.", weights: [{ symbol: "SPY", pct: 100 }] },
  {
    key: "6040",
    label: "60/40 clásica",
    text: "60 % acciones y 40 % bonos del Tesoro a 7-10 años.",
    weights: [
      { symbol: "SPY", pct: 60 },
      { symbol: "IEF", pct: 40 },
    ],
  },
  {
    key: "permanente",
    label: "Permanente (Harry Browne)",
    text: "Un cuarto en acciones, bonos largos, oro y bonos cortos: aguanta casi cualquier clima.",
    weights: [
      { symbol: "SPY", pct: 25 },
      { symbol: "TLT", pct: 25 },
      { symbol: "GLD", pct: 25 },
      { symbol: "SHY", pct: 25 },
    ],
  },
  {
    key: "tresfondos",
    label: "Tres fondos (Bogleheads)",
    text: "Acciones de EE. UU., acciones del resto del mundo y bonos.",
    weights: [
      { symbol: "VTI", pct: 50 },
      { symbol: "VXUS", pct: 30 },
      { symbol: "BND", pct: 20 },
    ],
  },
  {
    key: "todoclima",
    label: "Todo clima (simplificada)",
    text: "30 % acciones, 55 % bonos (largos y medianos), 15 % oro.",
    weights: [
      { symbol: "SPY", pct: 30 },
      { symbol: "TLT", pct: 40 },
      { symbol: "IEF", pct: 15 },
      { symbol: "GLD", pct: 15 },
    ],
  },
];

/**
 * Pone todas las series en el mismo calendario (desde el primer día en que todas tienen precio), arrastrando el último
 * cierre cuando un activo no cotizó ese día. Si hay activos que cotizan solo días hábiles, se usa ese calendario (así
 * los fines de semana de las cripto no cuentan como días sin movimiento de las acciones).
 */
export function alignSeries(series: BtBar[][], calendar?: string[]): { days: string[]; closes: number[][] } {
  if (!series.length || series.some((s) => !s.length)) return { days: [], closes: [] };
  const start = series.reduce((m, s) => ((s[0] as BtBar).day > m ? (s[0] as BtBar).day : m), "");
  const end = series.reduce((m, s) => ((s.at(-1) as BtBar).day < m ? (s.at(-1) as BtBar).day : m), "9999-12-31");
  const isWeekday = (d: string) => {
    const w = new Date(`${d}T12:00:00Z`).getUTCDay();
    return w !== 0 && w !== 6;
  };
  const daySet = new Set<string>();
  if (calendar) for (const d of calendar) daySet.add(d);
  else for (const s of series) for (const b of s) daySet.add(b.day);
  let days = [...daySet].filter((d) => d >= start && d <= end).sort();
  // Con al menos una serie que no opera fines de semana, se usan solo días hábiles.
  const tradesWeekends = series.map((s) => s.some((b) => !isWeekday(b.day)));
  if (tradesWeekends.some((x) => !x)) days = days.filter(isWeekday);
  const closes = series.map((s) => {
    const out: number[] = [];
    let j = 0;
    let last = (s[0] as BtBar).close;
    for (const d of days) {
      while (j < s.length && (s[j] as BtBar).day <= d) {
        last = (s[j] as BtBar).close;
        j++;
      }
      out.push(last);
    }
    return out;
  });
  return { days, closes };
}

const period = (d: string, r: Rebalance) => {
  if (r === "mensual") return d.slice(0, 7);
  if (r === "trimestral") return `${d.slice(0, 4)}-${Math.floor((Number(d.slice(5, 7)) - 1) / 3)}`;
  if (r === "anual") return d.slice(0, 4);
  return "";
};

export type BacktestResult = {
  days: string[];
  /** Valor de la cartera cada día. */
  value: number[];
  /** Plata puesta acumulada. */
  contributed: number[];
  /** Índice de rendimiento (base 100) sin el efecto de los aportes. */
  index: number[];
  rebalances: number;
  /** Rotación promedio por rebalanceo (cuánto de la cartera se compra y vende). */
  turnover: number;
};

/**
 * Simula la cartera día por día: arranca con `initial` repartido según `weights`, suma `monthly` el primer día hábil de
 * cada mes (repartido según los pesos objetivo) y vuelve a los pesos objetivo según `rebalance`. `costPct`: costo por
 * cada dólar operado al rebalancear.
 */
export function backtestPortfolio(p: {
  days: string[];
  closes: number[][];
  weights: number[];
  rebalance: Rebalance;
  initial: number;
  monthly?: number;
  costPct?: number;
}): BacktestResult {
  const sumW = p.weights.reduce((a, w) => a + Math.max(0, w), 0) || 1;
  const w = p.weights.map((x) => Math.max(0, x) / sumW);
  const cost = (p.costPct ?? 0) / 100;
  const value: number[] = [];
  const contributed: number[] = [];
  const index: number[] = [];
  if (!p.days.length) return { days: [], value, contributed, index, rebalances: 0, turnover: 0 };
  const px = (i: number, t: number) => (p.closes[i] as number[])[t] as number;
  let units = w.map((wi, i) => (p.initial * wi) / px(i, 0));
  let put = p.initial;
  let idx = 100;
  let prevValue = p.initial;
  let rebalances = 0;
  let turnoverSum = 0;
  let lastPeriod = period(p.days[0] as string, p.rebalance);
  let lastMonth = (p.days[0] as string).slice(0, 7);
  for (let t = 0; t < p.days.length; t++) {
    const d = p.days[t] as string;
    let v = units.reduce((a, u, i) => a + u * px(i, t), 0);
    if (t > 0) {
      idx *= prevValue > 0 ? v / prevValue : 1;
      // Aporte del mes (el primer día de cada mes nuevo).
      const m = d.slice(0, 7);
      if (m !== lastMonth) {
        lastMonth = m;
        if (p.monthly && p.monthly > 0) {
          units = units.map((u, i) => u + ((p.monthly as number) * (w[i] as number)) / px(i, t));
          put += p.monthly;
          v += p.monthly;
        }
      }
      const per = period(d, p.rebalance);
      if (p.rebalance !== "nunca" && per !== lastPeriod) {
        lastPeriod = per;
        const traded = units.reduce((a, u, i) => a + Math.abs(u * px(i, t) - v * (w[i] as number)), 0);
        const fee = traded * cost;
        const after = v - fee;
        units = w.map((wi, i) => (after * wi) / px(i, t));
        if (v > 0) turnoverSum += traded / 2 / v;
        rebalances++;
        v = after;
      }
    }
    value.push(v);
    contributed.push(put);
    index.push(idx);
    prevValue = v;
  }
  return { days: p.days, value, contributed, index, rebalances, turnover: rebalances ? turnoverSum / rebalances : 0 };
}

export type BacktestStats = {
  years: number;
  /** Rendimiento anual compuesto (sin efecto de aportes). */
  cagr: number | null;
  vol: number | null;
  sharpe: number | null;
  sortino: number | null;
  maxDrawdown: number;
  /** Días hábiles más largos sin superar el máximo anterior. */
  longestUnderwaterDays: number;
  bestYear: { year: string; pct: number } | null;
  worstYear: { year: string; pct: number } | null;
  byYear: { year: string; pct: number }[];
  /** Peor rendimiento en 12 meses seguidos. */
  worst12m: number | null;
};

/** Números de un índice de rendimiento diario (días hábiles). `rf`: tasa libre de riesgo anual. */
export function backtestStats(days: string[], index: number[], rf = 0.03): BacktestStats {
  const nDays = index.length;
  const years = nDays > 1 ? (Date.parse(days.at(-1) as string) - Date.parse(days[0] as string)) / (365.25 * 86_400_000) : 0;
  const r: number[] = [];
  for (let i = 1; i < nDays; i++) r.push((index[i] as number) / (index[i - 1] as number) - 1);
  const mean = r.length ? r.reduce((a, x) => a + x, 0) / r.length : 0;
  const sd = r.length > 1 ? Math.sqrt(r.reduce((a, x) => a + (x - mean) ** 2, 0) / (r.length - 1)) : 0;
  const downside = r.length > 1 ? Math.sqrt(r.reduce((a, x) => a + Math.min(0, x) ** 2, 0) / (r.length - 1)) : 0;
  const cagr = years >= 0.5 ? ((index.at(-1) as number) / (index[0] as number)) ** (1 / years) - 1 : null;
  const vol = r.length >= 20 ? sd * Math.sqrt(252) : null;
  let peak = index[0] ?? 0;
  let mdd = 0;
  let under = 0;
  let longest = 0;
  for (const v of index) {
    if (v >= peak) {
      peak = v;
      under = 0;
    } else {
      under++;
      longest = Math.max(longest, under);
      mdd = Math.min(mdd, v / peak - 1);
    }
  }
  const yearEnd = new Map<string, number>();
  for (let i = 0; i < nDays; i++) yearEnd.set((days[i] as string).slice(0, 4), index[i] as number);
  const byYear: { year: string; pct: number }[] = [];
  let prev = index[0] as number;
  for (const [y, v] of yearEnd) {
    byYear.push({ year: y, pct: v / prev - 1 });
    prev = v;
  }
  const full = byYear.filter((_, i) => i > 0 || (days[0] as string).slice(5) <= "01-10");
  const sorted = [...full].sort((a, b) => a.pct - b.pct);
  let worst12m: number | null = null;
  for (let i = 252; i < nDays; i++) {
    const x = (index[i] as number) / (index[i - 252] as number) - 1;
    if (worst12m === null || x < worst12m) worst12m = x;
  }
  return {
    years,
    cagr,
    vol,
    sharpe: cagr !== null && vol ? (cagr - rf) / vol : null,
    sortino: cagr !== null && downside > 0 ? (cagr - rf) / (downside * Math.sqrt(252)) : null,
    maxDrawdown: mdd,
    longestUnderwaterDays: longest,
    bestYear: sorted.at(-1) ?? null,
    worstYear: sorted[0] ?? null,
    byYear,
    worst12m,
  };
}

/** Matriz de covarianza anual de los rendimientos diarios. */
export function covariance(closes: number[][]): number[][] {
  const rets = closes.map((c) => {
    const out: number[] = [];
    for (let i = 1; i < c.length; i++) out.push((c[i] as number) / (c[i - 1] as number) - 1);
    return out;
  });
  const means = rets.map((r) => (r.length ? r.reduce((a, x) => a + x, 0) / r.length : 0));
  const n = rets[0]?.length ?? 0;
  return rets.map((ri, i) =>
    rets.map((rj, j) => {
      let s = 0;
      for (let k = 0; k < n; k++) s += ((ri[k] as number) - (means[i] as number)) * ((rj[k] as number) - (means[j] as number));
      return n > 1 ? (s / (n - 1)) * 252 : 0;
    }),
  );
}

const mulVec = (m: number[][], v: number[]) => m.map((row) => row.reduce((a, x, j) => a + x * (v[j] as number), 0));

/** Proyecta un vector sobre {w ≥ 0, Σw = 1}. */
function projectSimplex(v: number[]): number[] {
  const u = [...v].sort((a, b) => b - a);
  let css = 0;
  let theta = 0;
  for (let i = 0; i < u.length; i++) {
    css += u[i] as number;
    const t = (css - 1) / (i + 1);
    if ((u[i] as number) - t > 0) theta = t;
  }
  return v.map((x) => Math.max(0, x - theta));
}

/** Reparto de mínima volatilidad (sin ventas en corto): el que menos se mueve con estos activos. */
export function minVarianceWeights(cov: number[][]): number[] {
  const n = cov.length;
  if (!n) return [];
  const diag = cov.map((r, i) => Math.max(1e-12, r[i] as number));
  let w = projectSimplex(diag.map((d) => 1 / d).map((x, _, a) => x / a.reduce((s, y) => s + y, 0)));
  const L = Math.max(...cov.map((r) => r.reduce((a, x) => a + Math.abs(x), 0))) * 2 || 1;
  for (let k = 0; k < 2000; k++) {
    const g = mulVec(cov, w).map((x) => 2 * x);
    w = projectSimplex(w.map((x, i) => x - (g[i] as number) / L));
  }
  return w;
}

/** Paridad de riesgo: cada activo aporta el mismo riesgo a la cartera (los volátiles pesan menos). */
export function riskParityWeights(cov: number[][]): number[] {
  const n = cov.length;
  if (!n) return [];
  let w = cov.map((r, i) => 1 / Math.sqrt(Math.max(1e-12, r[i] as number)));
  let s = w.reduce((a, x) => a + x, 0);
  w = w.map((x) => x / s);
  for (let k = 0; k < 500; k++) {
    const mw = mulVec(cov, w);
    const total = w.reduce((a, x, i) => a + x * (mw[i] as number), 0);
    if (total <= 0) break;
    const target = total / n;
    const next = w.map((x, i) => x * Math.sqrt(target / Math.max(1e-15, x * (mw[i] as number))));
    s = next.reduce((a, x) => a + x, 0);
    w = next.map((x) => x / s);
  }
  return w;
}

/** Volatilidad anual de una cartera con esos pesos. */
export const portfolioVol = (cov: number[][], w: number[]) =>
  Math.sqrt(
    Math.max(
      0,
      w.reduce((a, x, i) => a + x * (mulVec(cov, w)[i] as number), 0),
    ),
  );

/** Cuánto riesgo aporta cada activo (fracciones que suman 1). */
export function riskContributions(cov: number[][], w: number[]): number[] {
  const mw = mulVec(cov, w);
  const total = w.reduce((a, x, i) => a + x * (mw[i] as number), 0);
  return w.map((x, i) => (total > 0 ? (x * (mw[i] as number)) / total : 0));
}
