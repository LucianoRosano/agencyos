import { addDays, assertCan, type Ctx, todayAR } from "@agencyos/core";
import {
  alignSeries,
  type BacktestStats,
  backtestPortfolio,
  backtestStats,
  covariance,
  minVarianceWeights,
  portfolioVol,
  REBALANCE_OPTIONS,
  type Rebalance,
  riskContributions,
  riskParityWeights,
} from "@agencyos/core/portfolio-backtest";
import { marketSymbolOf } from "../market/series";
import { ensureLongHistory, loadStrategySeries, normalizeSymbol, SYMBOL_RE, symbolTicker } from "../strategy/data";
import { getPortfolio } from "./queries";

export const MAX_PORTFOLIO_ASSETS = 8;

export type TestInput = {
  rows: { symbol: string; pct: number }[];
  rebalance?: Rebalance;
  initial?: number;
  monthly?: number;
  bench?: string;
  /** Últimos N años (null = toda la historia en común). */
  years?: number | null;
  costPct?: number;
  fetchImpl?: typeof fetch;
  today?: string;
};

export type Variant = { key: string; label: string; weights: number[]; stats: BacktestStats; finalValue: number; vol: number };

/** Tu cartera de hoy como reparto para probar (solo lo que tiene historia en el mercado: acciones, CEDEARs, ETFs, BTC y ETH). */
export async function currentMix(ctx: Ctx) {
  assertCan(ctx, "read", "investment");
  const p = await getPortfolio(ctx);
  const m = new Map<string, number>();
  for (const h of p.holdings) {
    const k = marketSymbolOf(h);
    if (!SYMBOL_RE.test(k) || !(h.valueUsd && h.valueUsd > 0)) continue;
    m.set(k, (m.get(k) ?? 0) + h.valueUsd);
  }
  const total = [...m.values()].reduce((a, v) => a + v, 0);
  const rows = [...m.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_PORTFOLIO_ASSETS)
    .map(([k, v]) => ({ symbol: k.startsWith("us:") ? symbolTicker(k) : k.toUpperCase(), pct: Math.round((v / total) * 1000) / 10 }));
  return { rows, coveredPct: p.totals.valueUsd > 0 ? (total / p.totals.valueUsd) * 100 : 0 };
}

/**
 * Prueba un reparto con la historia real (en dólares; las argentinas, al contado con liqui): baja la historia larga
 * si falta, simula con rebalanceo y aportes, y la compara con la referencia y con los repartos de mínima volatilidad
 * y de paridad de riesgo de esos mismos activos.
 */
export async function testPortfolio(ctx: Ctx, input: TestInput) {
  assertCan(ctx, "read", "investment");
  const today = input.today ?? todayAR();
  const merged = new Map<string, number>();
  for (const r of input.rows) {
    if (!r.symbol.trim() || !(r.pct > 0)) continue;
    const k = normalizeSymbol(r.symbol);
    if (!SYMBOL_RE.test(k)) continue;
    merged.set(k, (merged.get(k) ?? 0) + r.pct);
  }
  const keys = [...merged.keys()].slice(0, MAX_PORTFOLIO_ASSETS);
  const bench = normalizeSymbol(input.bench?.trim() || "SPY");
  if (!keys.length) return { ok: false as const, reason: "vacio" as const, missing: [] as string[] };
  await Promise.all([...new Set([...keys, bench])].map((k) => ensureLongHistory(k, { fetchImpl: input.fetchImpl, today }).catch(() => null)));
  const loaded = await Promise.all(keys.map((k) => loadStrategySeries(k, "USD")));
  const benchLoaded = await loadStrategySeries(bench, "USD");
  const missing = loaded.filter((l) => l.bars.length < 60).map((l) => symbolTicker(l.key));
  if (missing.length) return { ok: false as const, reason: "sin_datos" as const, missing };

  const from = input.years ? addDays(today, -Math.round(input.years * 365.25)) : "0000-01-01";
  const series = loaded.map((l) => l.bars.filter((b) => b.day >= from));
  const { days, closes } = alignSeries(series);
  if (days.length < 120) return { ok: false as const, reason: "poca_historia" as const, missing: [] as string[] };

  const weights = keys.map((k) => merged.get(k) as number);
  const sumW = weights.reduce((a, x) => a + x, 0);
  const rebalance = input.rebalance ?? "anual";
  const initial = input.initial ?? 10_000;
  const monthly = input.monthly ?? 0;
  const costPct = input.costPct ?? 0.1;
  const main = backtestPortfolio({ days, closes, weights, rebalance, initial, monthly, costPct });
  const stats = backtestStats(days, main.index);

  // Referencia en el mismo calendario.
  const benchBars = benchLoaded.bars.filter((b) => b.day >= (days[0] as string));
  const benchAligned = benchBars.length >= 60 ? alignSeries([benchBars], days) : null;
  const benchRun = benchAligned?.days.length
    ? backtestPortfolio({ days: benchAligned.days, closes: benchAligned.closes, weights: [1], rebalance: "nunca", initial, monthly })
    : null;
  const benchByDay = new Map(benchRun ? benchRun.days.map((d, i) => [d, benchRun.value[i] as number]) : []);
  const benchStats = benchRun ? backtestStats(benchRun.days, benchRun.index) : null;

  // Repartos alternativos (estimados con los mismos datos: sirven de referencia, no de promesa).
  const cov = covariance(closes);
  const norm = weights.map((w) => w / sumW);
  const variants: Variant[] = [];
  const run = (key: string, label: string, w: number[]) => {
    const r = backtestPortfolio({ days, closes, weights: w, rebalance: rebalance === "nunca" ? "anual" : rebalance, initial, monthly, costPct });
    variants.push({ key, label, weights: w, stats: backtestStats(days, r.index), finalValue: r.value.at(-1) ?? 0, vol: portfolioVol(cov, w) });
  };
  if (keys.length >= 2) {
    run("minvol", "Mínima volatilidad", minVarianceWeights(cov));
    run("paridad", "Paridad de riesgo", riskParityWeights(cov));
    run(
      "iguales",
      "Partes iguales",
      keys.map(() => 1 / keys.length),
    );
  }

  // Para el gráfico: una muestra semanal (no hace falta dibujar miles de puntos).
  const step = Math.max(1, Math.floor(days.length / 260));
  const chart = days
    .map((d, i) => ({ i, d }))
    .filter(({ i }) => i % step === 0 || i === days.length - 1)
    .map(({ i, d }) => ({ day: d, value: main.value[i] as number, contributed: main.contributed[i] as number, bench: benchByDay.get(d) ?? null }));

  return {
    ok: true as const,
    keys,
    labels: keys.map(symbolTicker),
    weights: norm,
    riskShare: riskContributions(cov, norm),
    vols: keys.map((_, i) => Math.sqrt(Math.max(0, (cov[i] as number[])[i] as number))),
    rebalance,
    rebalanceLabel: REBALANCE_OPTIONS.find((o) => o.key === rebalance)?.label ?? rebalance,
    initial,
    monthly,
    from: days[0] as string,
    to: days.at(-1) as string,
    finalValue: main.value.at(-1) ?? 0,
    contributed: main.contributed.at(-1) ?? 0,
    rebalances: main.rebalances,
    stats,
    bench: { key: bench, label: symbolTicker(bench), stats: benchStats, finalValue: benchRun?.value.at(-1) ?? null },
    variants,
    chart,
    vol: portfolioVol(cov, norm),
  };
}

export type PortfolioTest = Extract<Awaited<ReturnType<typeof testPortfolio>>, { ok: true }>;
