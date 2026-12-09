/**
 * Validación estadística y arena de estrategias (puro, con azar repetible).
 * - Dentro y fuera de muestra (los indicadores usan la historia previa, las entradas se limitan al tramo).
 * - Walk-forward: optimiza en cada ventana con una grilla chica y prueba en el tramo siguiente que no vio.
 * - Monte Carlo: reordena y remuestrea las operaciones (con semilla) para ver la dispersión del drawdown.
 * - Sensibilidad: mueve un parámetro por vez; una estrategia robusta no se cae con cambios chicos.
 * - Régimen: resultados según el régimen de mercado al entrar.
 * - Arena: varias estrategias con **los mismos datos, período, costos y supuestos**; el puntaje no premia solo ganancia.
 */
import { rng } from "../strategy-lab";
import { breakdowns, type ExecConfig, type Metrics, metricsOf, runBacktest, type StrategySpec, type Trade } from "./backtest";
import type { Candle } from "./candles";
import { type RegimeAt, TREND_LABEL } from "./regime";

export type ParamPath = { path: string; label: string; values: number[] };

/** Lee y escribe un número dentro de la especificación con una ruta «stop.mult» o «longEntry.0.a.params.n». */
export function getPath(spec: StrategySpec, path: string): number | undefined {
  let cur: unknown = spec;
  for (const k of path.split(".")) {
    if (cur === null || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[k];
  }
  return typeof cur === "number" ? cur : undefined;
}

export function setPath(spec: StrategySpec, path: string, value: number): StrategySpec {
  const copy = structuredClone(spec);
  const keys = path.split(".");
  let cur: Record<string, unknown> = copy as unknown as Record<string, unknown>;
  for (const k of keys.slice(0, -1)) {
    const next = cur[k];
    if (next === null || typeof next !== "object") return copy;
    cur = next as Record<string, unknown>;
  }
  const last = keys.at(-1) as string;
  if (typeof cur[last] === "number") cur[last] = value;
  return copy;
}

/** Parámetros numéricos que se pueden variar (para sensibilidad y walk-forward), con valores vecinos. */
export function tunableParams(spec: StrategySpec): ParamPath[] {
  const out: ParamPath[] = [];
  const around = (v: number, ints: boolean) => {
    const f = [0.6, 0.8, 1, 1.2, 1.4].map((m) => (ints ? Math.max(1, Math.round(v * m)) : Number((v * m).toPrecision(3))));
    return [...new Set(f)];
  };
  const visit = (prefix: string, conds: StrategySpec["longEntry"]) =>
    conds.forEach((c, i) => {
      for (const side of ["a", "b"] as const) {
        const o = c[side];
        if (o.k === "ind")
          for (const [k, v] of Object.entries(o.params ?? {}))
            out.push({ path: `${prefix}.${i}.${side}.params.${k}`, label: `${o.ind.toUpperCase()} ${k}`, values: around(v, Number.isInteger(v)) });
        if (o.k === "value" && o.v !== 0) out.push({ path: `${prefix}.${i}.${side}.v`, label: `Nivel ${o.v}`, values: around(o.v, Number.isInteger(o.v)) });
      }
    });
  visit("longEntry", spec.longEntry);
  visit("shortEntry", spec.shortEntry);
  if (spec.stop && "mult" in spec.stop) out.push({ path: "stop.mult", label: "Stop (× ATR)", values: around(spec.stop.mult, false) });
  if (spec.stop && "v" in spec.stop) out.push({ path: "stop.v", label: "Stop", values: around(spec.stop.v, false) });
  if (spec.target && "v" in spec.target) out.push({ path: "target.v", label: "Objetivo", values: around(spec.target.v, false) });
  if (spec.target && "mult" in spec.target) out.push({ path: "target.mult", label: "Objetivo (× ATR)", values: around(spec.target.mult, false) });
  // Si dos condiciones usan el mismo parámetro (por ejemplo EMA 20 en la entrada larga y corta), se ven dos veces: está bien.
  return out;
}

export function splitIndex(c: Candle[], isShare: number) {
  return Math.max(2, Math.min(c.length - 2, Math.floor(c.length * isShare)));
}

export type SplitResult = { isMetrics: Metrics; oosMetrics: Metrics; splitT: number; isTrades: Trade[]; oosTrades: Trade[] };

export function inOutSample(c: Candle[], s: StrategySpec, x: ExecConfig, isShare = 0.7): SplitResult {
  const k = splitIndex(c, isShare);
  const a = runBacktest(c, s, x, { from: 1, to: k });
  const b = runBacktest(c, s, x, { from: k, to: c.length });
  // Para que el capital y el drawdown del tramo fuera de muestra no arrastren el anterior, se mide solo su curva.
  const bEq = b.equity.filter((p) => p.t >= (c[k] as Candle).t);
  return {
    isMetrics: metricsOf({ ...a, equity: a.equity.filter((p) => p.t < (c[k] as Candle).t) }, x),
    oosMetrics: metricsOf({ ...b, equity: bEq }, x),
    splitT: (c[k] as Candle).t,
    isTrades: a.trades,
    oosTrades: b.trades,
  };
}

export type Objective = "expectancyR" | "profitFactor" | "sharpe" | "netProfit";
const objectiveValue = (m: Metrics, o: Objective, minTrades: number) => {
  if (m.trades < minTrades) return -Infinity;
  const v = m[o];
  return v === null || v === undefined ? -Infinity : v;
};

function combos(grid: ParamPath[], max: number): Record<string, number>[] {
  let out: Record<string, number>[] = [{}];
  for (const g of grid) {
    const next: Record<string, number>[] = [];
    for (const base of out) for (const v of g.values) next.push({ ...base, [g.path]: v });
    out = next;
    if (out.length > max) {
      // grilla demasiado grande: se toma una muestra regular (determinística)
      const step = out.length / max;
      out = Array.from({ length: max }, (_, i) => out[Math.floor(i * step)] as Record<string, number>);
    }
  }
  return out;
}

const applyCombo = (s: StrategySpec, combo: Record<string, number>) => Object.entries(combo).reduce((acc, [p, v]) => setPath(acc, p, v), s);

export type WalkForwardWindow = {
  isFrom: number;
  isTo: number;
  oosFrom: number;
  oosTo: number;
  chosen: Record<string, number>;
  isValue: number | null;
  oos: Metrics;
};

/**
 * Walk-forward anclado por ventanas: `windows` tramos de prueba consecutivos; cada uno se optimiza con los datos
 * anteriores de su ventana (IS) y se prueba en el tramo siguiente (OOS). Se suman las operaciones OOS.
 */
export function walkForward(
  c: Candle[],
  s: StrategySpec,
  x: ExecConfig,
  opts: { grid: ParamPath[]; windows?: number; isShare?: number; objective?: Objective; minTrades?: number; maxCombos?: number },
) {
  const windows = opts.windows ?? 4;
  const isShare = opts.isShare ?? 0.7;
  const objective = opts.objective ?? "expectancyR";
  const minTrades = opts.minTrades ?? 10;
  const cands = combos(opts.grid, opts.maxCombos ?? 36);
  const n = c.length;
  const oosLen = Math.floor((n * (1 - isShare)) / windows);
  const out: WalkForwardWindow[] = [];
  const oosTrades: Trade[] = [];
  if (oosLen < 20) return { windows: out, oos: null as Metrics | null, efficiency: null as number | null, trades: oosTrades, combos: cands.length };
  let isSum = 0;
  let isN = 0;
  for (let w = 0; w < windows; w++) {
    const oosFrom = Math.floor(n * isShare) + w * oosLen;
    const oosTo = w === windows - 1 ? n : oosFrom + oosLen;
    const isFrom = Math.max(1, oosFrom - Math.floor(n * isShare));
    let best: Record<string, number> = {};
    let bestV = -Infinity;
    for (const combo of cands) {
      const spec = applyCombo(s, combo);
      try {
        const r = runBacktest(c, spec, x, { from: isFrom, to: oosFrom });
        const v = objectiveValue(metricsOf(r, x), objective, minTrades);
        if (v > bestV) {
          bestV = v;
          best = combo;
        }
      } catch {
        // combinación inválida: se ignora
      }
    }
    const chosen = applyCombo(s, best);
    const r = runBacktest(c, chosen, x, { from: oosFrom, to: oosTo });
    const m = metricsOf({ ...r, equity: r.equity.filter((p) => p.t >= (c[oosFrom] as Candle).t) }, x);
    oosTrades.push(...r.trades);
    if (Number.isFinite(bestV)) {
      isSum += bestV;
      isN++;
    }
    out.push({
      isFrom: (c[isFrom] as Candle).t,
      isTo: (c[oosFrom - 1] as Candle).t,
      oosFrom: (c[oosFrom] as Candle).t,
      oosTo: (c[oosTo - 1] as Candle).t,
      chosen: best,
      isValue: Number.isFinite(bestV) ? bestV : null,
      oos: m,
    });
  }
  const oosM = oosTrades.length ? summarizeTrades(oosTrades, x) : null;
  const isAvg = isN ? isSum / isN : null;
  const oosV = oosM ? (oosM[objective] as number | null) : null;
  return { windows: out, oos: oosM, efficiency: isAvg && oosV !== null && isAvg > 0 ? oosV / isAvg : null, trades: oosTrades, combos: cands.length };
}

/** Métricas a partir de una lista de operaciones (capital que solo cambia al cerrar). */
export function summarizeTrades(trades: Trade[], x: ExecConfig): Metrics {
  let v = x.capital;
  const equity = trades.map((z) => {
    v += z.pnl;
    return { t: z.exitT, v };
  });
  const bars = trades.reduce((s, z) => s + z.bars, 0);
  return metricsOf(
    {
      trades,
      equity,
      skippedNoSize: 0,
      ambiguousBars: trades.filter((z) => z.ambiguous).length,
      barsInMarket: bars,
      bars: Math.max(bars, 1),
      from: trades[0]?.entryT ?? null,
      to: trades.at(-1)?.exitT ?? null,
    },
    x,
  );
}

export type MonteCarlo = {
  runs: number;
  finalP5: number;
  finalP50: number;
  finalP95: number;
  ddP50: number;
  ddP95: number;
  /** Proporción de corridas que tocaron una caída ≥ `ruinPct` desde un máximo. */
  ruinShare: number;
  ruinPct: number;
  lossShare: number;
};

const quantile = (xs: number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b);
  if (s.length === 0) return 0;
  const i = (s.length - 1) * q;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return (s[lo] as number) + ((s[hi] as number) - (s[lo] as number)) * (i - lo);
};

/**
 * Monte Carlo sobre las operaciones: `bootstrap` (con reposición) o `shuffle` (mismo conjunto, otro orden), con un
 * costo extra opcional por operación (para estresar el deslizamiento). Semilla fija = resultado repetible.
 */
export function monteCarlo(
  trades: Trade[],
  capital: number,
  opts: { runs?: number; seed?: number; mode?: "bootstrap" | "shuffle"; extraCost?: number; ruinPct?: number } = {},
): MonteCarlo | null {
  if (trades.length < 5) return null;
  const runs = opts.runs ?? 1000;
  const r = rng(opts.seed ?? 7);
  const ruinPct = opts.ruinPct ?? 30;
  const pnl = trades.map((z) => z.pnl - (opts.extraCost ?? 0));
  const finals: number[] = [];
  const dds: number[] = [];
  let ruin = 0;
  let loss = 0;
  for (let k = 0; k < runs; k++) {
    let seq: number[];
    if ((opts.mode ?? "bootstrap") === "bootstrap") seq = pnl.map(() => pnl[Math.floor(r() * pnl.length)] as number);
    else {
      seq = [...pnl];
      for (let i = seq.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [seq[i], seq[j]] = [seq[j] as number, seq[i] as number];
      }
    }
    let v = capital;
    let peak = capital;
    let mdd = 0;
    for (const p of seq) {
      v += p;
      peak = Math.max(peak, v);
      mdd = Math.max(mdd, peak > 0 ? (100 * (peak - v)) / peak : 100);
    }
    finals.push(v);
    dds.push(mdd);
    if (mdd >= ruinPct) ruin++;
    if (v < capital) loss++;
  }
  return {
    runs,
    finalP5: quantile(finals, 0.05),
    finalP50: quantile(finals, 0.5),
    finalP95: quantile(finals, 0.95),
    ddP50: quantile(dds, 0.5),
    ddP95: quantile(dds, 0.95),
    ruinShare: ruin / runs,
    ruinPct,
    lossShare: loss / runs,
  };
}

export type SensitivityRow = {
  path: string;
  label: string;
  value: number;
  base: boolean;
  trades: number;
  expectancyR: number | null;
  profitFactor: number | null;
  netProfit: number;
};

/** Mueve un parámetro por vez. `stability` = proporción de variantes con expectativa > 0 y factor de beneficio > 1. */
export function sensitivity(c: Candle[], s: StrategySpec, x: ExecConfig, params: ParamPath[], maxRuns = 40) {
  const rows: SensitivityRow[] = [];
  let runs = 0;
  for (const p of params) {
    const baseV = getPath(s, p.path);
    for (const v of p.values) {
      if (runs++ >= maxRuns) break;
      try {
        const m = metricsOf(runBacktest(c, setPath(s, p.path, v), x), x);
        rows.push({
          path: p.path,
          label: p.label,
          value: v,
          base: v === baseV,
          trades: m.trades,
          expectancyR: m.expectancyR,
          profitFactor: m.profitFactor,
          netProfit: m.netProfit,
        });
      } catch {
        // variante inválida
      }
    }
  }
  const good = rows.filter((r) => (r.expectancyR ?? -1) > 0 && (r.profitFactor ?? 0) > 1).length;
  return { rows, stability: rows.length ? good / rows.length : null };
}

/** Resultados según el régimen de tendencia en la vela de la señal (la anterior a la entrada). */
export function byRegime(trades: Trade[], reg: RegimeAt[]) {
  const groups = new Map<string, Trade[]>();
  for (const z of trades) {
    const r = reg[Math.max(0, z.entryI - 1)];
    const key = r ? TREND_LABEL[r.trend] : TREND_LABEL.sin_datos;
    groups.set(key, [...(groups.get(key) ?? []), z]);
  }
  return [...groups.entries()].map(([regime, list]) => {
    const rs = list.map((z) => z.r).filter((v): v is number => v !== null);
    return {
      regime,
      n: list.length,
      winRate: (100 * list.filter((z) => z.pnl > 0).length) / list.length,
      pnl: list.reduce((s, z) => s + z.pnl, 0),
      expectancyR: rs.length ? rs.reduce((s, v) => s + v, 0) / rs.length : null,
      reliable: list.length >= 30,
    };
  });
}

// --- Arena ---

export type ScoreWeights = { rendimiento: number; riesgo: number; ajustado: number; consistencia: number; robustez: number; muestra: number };
export const DEFAULT_WEIGHTS: ScoreWeights = { rendimiento: 1, riesgo: 1.5, ajustado: 1, consistencia: 1, robustez: 2, muestra: 1 };
export const WEIGHT_LABEL: Record<keyof ScoreWeights, string> = {
  rendimiento: "Rendimiento (expectativa en R)",
  riesgo: "Riesgo (drawdown máximo, menos es mejor)",
  ajustado: "Ajustado por riesgo (Sortino)",
  consistencia: "Consistencia (meses positivos)",
  robustez: "Robustez (expectativa fuera de muestra)",
  muestra: "Tamaño de la muestra",
};

export type ArenaEntry = { key: string; name: string; full: Metrics; is: Metrics; oos: Metrics; monthlyPositive: number | null; error: string | null };
export type ArenaRow = ArenaEntry & { score: number | null; parts: Record<keyof ScoreWeights, number | null>; flags: string[] };

/** Corre cada estrategia con los mismos datos y costos. */
export function runArena(c: Candle[], entries: { key: string; name: string; spec: StrategySpec }[], x: ExecConfig, isShare = 0.7): ArenaEntry[] {
  return entries.map((e) => {
    try {
      const full = runBacktest(c, e.spec, x);
      const fm = metricsOf(full, x);
      const sp = inOutSample(c, e.spec, x, isShare);
      const months = breakdowns(full.trades).month;
      return {
        key: e.key,
        name: e.name,
        full: fm,
        is: sp.isMetrics,
        oos: sp.oosMetrics,
        monthlyPositive: months.length ? months.filter((m) => m.pnl > 0).length / months.length : null,
        error: null,
      };
    } catch (err) {
      const empty = metricsOf({ trades: [], equity: [], skippedNoSize: 0, ambiguousBars: 0, barsInMarket: 0, bars: 1, from: null, to: null }, x);
      return { key: e.key, name: e.name, full: empty, is: empty, oos: empty, monthlyPositive: null, error: err instanceof Error ? err.message : "Error" };
    }
  });
}

/**
 * Puntaje 0–100 por rangos (percentiles entre las competidoras) ponderados. Las estrategias con menos de 30
 * operaciones o con expectativa fuera de muestra negativa quedan marcadas; el puntaje no oculta las métricas.
 */
export function leaderboard(entries: ArenaEntry[], w: ScoreWeights = DEFAULT_WEIGHTS): ArenaRow[] {
  const ok = entries.filter((e) => !e.error && e.full.trades > 0);
  const rank = (vals: (number | null)[], higherBetter: boolean) => {
    const known = vals.filter((v): v is number => v !== null && Number.isFinite(v));
    return vals.map((v) => {
      if (v === null || !Number.isFinite(v) || known.length < 2) return v === null ? null : 0.5;
      const better = known.filter((k) => (higherBetter ? k < v : k > v)).length;
      return better / (known.length - 1);
    });
  };
  const parts = {
    rendimiento: rank(
      ok.map((e) => e.full.expectancyR),
      true,
    ),
    riesgo: rank(
      ok.map((e) => e.full.maxDrawdownPct),
      false,
    ),
    ajustado: rank(
      ok.map((e) => e.full.sortino),
      true,
    ),
    consistencia: rank(
      ok.map((e) => e.monthlyPositive),
      true,
    ),
    robustez: rank(
      ok.map((e) => e.oos.expectancyR),
      true,
    ),
    muestra: ok.map((e) => Math.min(1, e.full.trades / 100)),
  };
  const keys = Object.keys(w) as (keyof ScoreWeights)[];
  const rows: ArenaRow[] = ok.map((e, i) => {
    const p = Object.fromEntries(keys.map((k) => [k, parts[k][i] ?? null])) as Record<keyof ScoreWeights, number | null>;
    let sum = 0;
    let wsum = 0;
    for (const k of keys) {
      const v = p[k];
      if (v === null) continue;
      sum += v * w[k];
      wsum += w[k];
    }
    const flags: string[] = [];
    if (e.full.trades < 30) flags.push("Muestra chica (< 30 operaciones)");
    if ((e.oos.expectancyR ?? 0) <= 0) flags.push("Fuera de muestra no gana");
    if ((e.full.expectancyR ?? 0) > 0 && (e.oos.expectancyR ?? 0) < (e.is.expectancyR ?? 0) * 0.3)
      flags.push("Cae mucho fuera de muestra: posible sobreoptimización");
    return { ...e, parts: p, score: wsum ? Math.round((100 * sum) / wsum) : null, flags };
  });
  const failed: ArenaRow[] = entries
    .filter((e) => e.error || e.full.trades === 0)
    .map((e) => ({
      ...e,
      score: null,
      parts: { rendimiento: null, riesgo: null, ajustado: null, consistencia: null, robustez: null, muestra: null },
      flags: [e.error ?? "No operó en el período"],
    }));
  return [...rows.sort((a, b) => (b.score ?? -1) - (a.score ?? -1)), ...failed];
}
