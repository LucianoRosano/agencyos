import { assertCan, type Ctx } from "@agencyos/core";
import {
  backtest,
  describeRules,
  equityChart,
  metricsOf,
  type Rules,
  rulesProblem,
  todaySignal,
  toPine,
  toPython,
  yearlyReturns,
} from "@agencyos/core/strategy";
import { robustness, TEST_SEED } from "@agencyos/core/strategy-lab";
import { schema } from "@agencyos/db";
import { and, asc, desc, eq, gte } from "drizzle-orm";
import { getDb, scoped } from "../shared/db";
import { loadStrategySeries, peersOf, symbolLabel } from "./data";
import { MIN_BARS, type SearchResult, type SignalSnapshot, type StrategySnapshot, trialsFor } from "./service";

/** Inicio del laboratorio: tus estrategias (con qué dicen hoy) y las últimas búsquedas. */
export async function strategyHome(ctx: Ctx) {
  assertCan(ctx, "read", "investment");
  const db = getDb();
  const [list, searches] = await Promise.all([
    db.select().from(schema.strategy).where(scoped(schema.strategy, ctx)).orderBy(desc(schema.strategy.following), desc(schema.strategy.updatedAt)),
    db
      .select({
        id: schema.strategySearch.id,
        symbol: schema.strategySearch.symbol,
        unit: schema.strategySearch.unit,
        options: schema.strategySearch.options,
        results: schema.strategySearch.results,
        evaluated: schema.strategySearch.evaluated,
        createdAt: schema.strategySearch.createdAt,
      })
      .from(schema.strategySearch)
      .where(scoped(schema.strategySearch, ctx))
      .orderBy(desc(schema.strategySearch.createdAt))
      .limit(5),
  ]);
  return {
    strategies: list.map((s) => ({
      id: s.id,
      name: s.name,
      symbol: s.symbol,
      symbolLabel: symbolLabel(s.symbol),
      unit: s.unit,
      following: s.following,
      origin: s.origin,
      snapshot: s.snapshot as unknown as StrategySnapshot | null,
      signal: s.lastSignal as unknown as SignalSnapshot | null,
      testedAt: s.testedAt,
    })),
    searches: searches.map((s) => {
      const res = s.results as unknown as SearchResult[];
      return {
        id: s.id,
        symbol: s.symbol,
        symbolLabel: symbolLabel(s.symbol),
        options: s.options as { style: string; risk: string },
        count: res.length,
        best: res[0] ? { name: res[0].name, score: res[0].snapshot.score, verdict: res[0].snapshot.verdict } : null,
        evaluated: s.evaluated,
        createdAt: s.createdAt,
      };
    }),
  };
}

/** Una búsqueda con sus candidatas (null si no es tuya o no existe). */
export async function searchDetail(ctx: Ctx, id: string) {
  assertCan(ctx, "read", "investment");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [s] = await getDb()
    .select()
    .from(schema.strategySearch)
    .where(and(scoped(schema.strategySearch, ctx), eq(schema.strategySearch.id, id)));
  if (!s) return null;
  return {
    id: s.id,
    symbol: s.symbol,
    symbolLabel: symbolLabel(s.symbol),
    unit: s.unit,
    options: s.options as { style: string; risk: string; maxConds: number; costPct: number },
    results: s.results as unknown as SearchResult[],
    evaluated: s.evaluated,
    durationMs: s.durationMs,
    fromDay: s.fromDay,
    toDay: s.toDay,
    splitDay: s.splitDay,
    createdAt: s.createdAt,
  };
}

/**
 * Todo lo de una prueba para mostrar: métricas, nota con cada prueba, curva contra comprar y quedarse, años,
 * operaciones, qué dice hoy y el código para TradingView y Python. Se calcula con los datos de hoy.
 */
export async function analyzeRules(ctx: Ctx, input: { symbol: string; unit: "USD" | "ARS"; rules: Rules; costPct: number; name: string; origin?: string }) {
  assertCan(ctx, "read", "investment");
  if (rulesProblem(input.rules)) return { ok: false as const, reason: rulesProblem(input.rules) as string };
  const l = await loadStrategySeries(input.symbol, input.unit);
  if (l.s.c.length < MIN_BARS) return { ok: false as const, reason: `Hay pocos datos de este activo (${l.s.c.length} ruedas): hacen falta al menos 2 años.` };
  const cost = input.costPct / 100;
  const bt = backtest(l.s, input.rules, { cost });
  const others = await peersOf(input.symbol, l.unit);
  const rob = robustness(l.s, input.rules, { cost, seed: TEST_SEED, others, trials: trialsFor(input.origin ?? "manual") });
  return {
    ok: true as const,
    unit: l.unit,
    words: describeRules(input.rules),
    metrics: metricsOf(l.s, bt),
    robustness: rob,
    chart: equityChart(l.s, bt),
    yearly: yearlyReturns(l.s, bt),
    trades: [...bt.trades].reverse(),
    today: todaySignal(l.s, input.rules, cost),
    code: { pine: toPine(input.rules, input.name, input.costPct), python: toPython(input.rules, input.name, cost) },
  };
}

/** Ficha de una estrategia guardada: lo de `analyzeRules` más sus señales reales desde que la seguís. */
export async function strategyDetail(ctx: Ctx, id: string) {
  assertCan(ctx, "read", "investment");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [s] = await getDb()
    .select()
    .from(schema.strategy)
    .where(and(scoped(schema.strategy, ctx), eq(schema.strategy.id, id)));
  if (!s) return null;
  const rules = s.rules as unknown as Rules;
  const unit = s.unit === "ARS" ? "ARS" : "USD";
  const [analysis, signals] = await Promise.all([
    analyzeRules(ctx, { symbol: s.symbol, unit, rules, costPct: Number(s.costPct), name: s.name, origin: s.origin }),
    getDb()
      .select()
      .from(schema.strategySignal)
      .where(and(eq(schema.strategySignal.workspaceId, ctx.workspaceId), eq(schema.strategySignal.strategyId, s.id)))
      .orderBy(desc(schema.strategySignal.day))
      .limit(60),
  ]);
  // Desde que la seguís: cómo le fue de verdad (operando con sus señales) contra comprar y quedarse.
  let live: { since: string; strategy: number; buyHold: number } | null = null;
  if (s.followSince && analysis.ok) {
    const l = await loadStrategySeries(s.symbol, unit);
    const from = l.s.days.findIndex((d) => d >= (s.followSince as string));
    if (from > 0 && from < l.s.c.length - 1) {
      const bt = backtest(l.s, rules, { cost: Number(s.costPct) / 100, from });
      const m = metricsOf(l.s, bt);
      live = { since: s.followSince, strategy: m.totalReturn, buyHold: m.buyHold.totalReturn };
    }
  }
  return {
    id: s.id,
    name: s.name,
    symbol: s.symbol,
    symbolLabel: symbolLabel(s.symbol),
    unit,
    costPct: Number(s.costPct),
    origin: s.origin,
    notesMd: s.notesMd,
    following: s.following,
    followSince: s.followSince,
    rules,
    testedAt: s.testedAt,
    analysis,
    signals: signals.map((x) => ({ day: x.day, action: x.action as "comprar" | "vender", price: Number(x.price) })),
    live,
  };
}

/** Las que seguís (para el worker y para Hoy). */
export async function followedStrategies(workspaceId?: string) {
  const where = workspaceId ? and(eq(schema.strategy.following, true), eq(schema.strategy.workspaceId, workspaceId)) : eq(schema.strategy.following, true);
  return getDb().select().from(schema.strategy).where(where).orderBy(asc(schema.strategy.createdAt));
}

/** Señales de los últimos días de todas tus estrategias seguidas. */
export async function recentSignals(ctx: Ctx, since: string) {
  assertCan(ctx, "read", "investment");
  return getDb()
    .select({
      id: schema.strategySignal.id,
      day: schema.strategySignal.day,
      action: schema.strategySignal.action,
      price: schema.strategySignal.price,
      strategyId: schema.strategy.id,
      name: schema.strategy.name,
      symbol: schema.strategy.symbol,
    })
    .from(schema.strategySignal)
    .innerJoin(schema.strategy, eq(schema.strategy.id, schema.strategySignal.strategyId))
    .where(and(scoped(schema.strategy, ctx), gte(schema.strategySignal.day, since)))
    .orderBy(desc(schema.strategySignal.day))
    .limit(20);
}
