import { addDays, assertCan, type Ctx, closeAt, LP, label, todayAR } from "@agencyos/core";
import {
  type ClosedTrade,
  closedTrades,
  journalInsights,
  journalStats,
  kellyFraction,
  lossStreakDrawdown,
  portfolioHeat,
  type TradeForStats,
} from "@agencyos/core/journal";
import { schema } from "@agencyos/db";
import { and, isNotNull } from "drizzle-orm";
import { loadFxSeries } from "../market/series";
import { getDb, scoped } from "../shared/db";
import { getPlanning } from "./planning";
import { getPortfolio, loadInvest } from "./queries";

export type JournalTrade = TradeForStats & { assetId: string; currency: string; kind: string };

/** Todas tus operaciones cerradas (cada venta), con el resultado también en dólares (los pesos, al MEP del día de venta). */
export async function journalTrades(ctx: Ctx, opts: { year?: string } = {}): Promise<JournalTrade[]> {
  assertCan(ctx, "read", "investment");
  const { assets, byAsset } = await loadInvest(ctx);
  const first = [...byAsset.values()].flat().reduce((m, t) => (t.date < m ? t.date : m), todayAR());
  const fx = assets.some((a) => a.currency === "ARS") ? await loadFxSeries("bolsa", addDays(first, -10)) : [];
  const out: JournalTrade[] = [];
  for (const a of assets) {
    const txs = byAsset.get(a.id) ?? [];
    if (!txs.some((t) => t.kind === "sell")) continue;
    for (const tr of closedTrades(txs, { pricePer: a.pricePer }) as ClosedTrade[]) {
      if (opts.year && !tr.exitDate.startsWith(opts.year)) continue;
      const rate = a.currency === "USD" ? 1 : closeAt(fx, tr.exitDate);
      out.push({
        ...tr,
        assetId: a.id,
        symbol: a.symbol,
        currency: a.currency,
        kind: a.kind,
        pnlUsd: rate ? (a.currency === "USD" ? tr.pnl : tr.pnl / rate) : 0,
      });
    }
  }
  return out.sort((a, b) => b.exitDate.localeCompare(a.exitDate));
}

/** Setups que ya usaste y los nombres de tus estrategias (para sugerir al cargar una compra). */
export async function journalSetups(ctx: Ctx) {
  assertCan(ctx, "read", "investment");
  const db = getDb();
  const [used, strategies] = await Promise.all([
    db
      .selectDistinct({ setup: schema.investTx.setup })
      .from(schema.investTx)
      .where(and(scoped(schema.investTx, ctx), isNotNull(schema.investTx.setup))),
    db.select({ name: schema.strategy.name }).from(schema.strategy).where(scoped(schema.strategy, ctx)),
  ]);
  return [...new Set([...used.map((u) => u.setup as string), ...strategies.map((s) => s.name)])].sort((a, b) => a.localeCompare(b, "es"));
}

/**
 * El diario completo: estadísticas y lo que dicen tus números, las operaciones cerradas, el riesgo abierto de la
 * cartera (si todo tocara su precio de revisión) y tus reglas de tamaño (con Kelly fraccionado si hay historia).
 */
export async function journalView(ctx: Ctx, opts: { year?: string } = {}) {
  const [all, portfolio, planning] = await Promise.all([journalTrades(ctx), getPortfolio(ctx), getPlanning(ctx)]);
  const trades = opts.year ? all.filter((t) => t.exitDate.startsWith(opts.year as string)) : all;
  const stats = journalStats(trades);
  const insights = journalInsights(stats, trades, {
    emotion: (k) => label(LP.journalEmotion, k),
    mistake: (k) => label(LP.journalMistake, k),
  });
  const heat = portfolioHeat(
    portfolio.holdings
      .filter((h) => h.valueUsd !== null && h.lastPrice !== null && Number(h.position.quantity) > 0)
      .map((h) => ({ symbol: h.symbol, valueUsd: h.valueUsd as number, price: Number(h.lastPrice), stop: h.stopPrice ? Number(h.stopPrice) : null })),
    portfolio.totals.valueUsd,
  );
  const kelly = stats.n >= 20 ? kellyFraction(stats.winRate, stats.payoff) : null;
  const years = [...new Set(all.map((t) => t.exitDate.slice(0, 4)))].sort().reverse();
  return {
    trades,
    stats,
    insights,
    heat,
    kelly,
    planning,
    capitalUsd: portfolio.totals.valueUsd,
    fxRate: portfolio.fx?.rate ?? null,
    streak10: lossStreakDrawdown(planning.riskPct, 10),
    years,
  };
}

export type JournalView = Awaited<ReturnType<typeof journalView>>;
