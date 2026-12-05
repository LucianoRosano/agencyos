import {
  assertCan,
  type Ctx,
  computePosition,
  fromDec,
  INVEST_KINDS,
  type InvestKind,
  type InvestTx,
  type Position,
  positionFlows,
  quantityAt,
  rebalance,
  toDec,
  todayAR,
  xirr,
} from "@agencyos/core";
import { schema } from "@agencyos/db";
import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { getDb, scoped } from "../shared/db";
import { getTargets } from "./service";

type Asset = typeof schema.investAsset.$inferSelect;
type TxRow = typeof schema.investTx.$inferSelect;

export type Fx = { rate: number; source: "bolsa" | "blue" | "oficial"; label: string; day: string } | null;

const FX_LABEL = { bolsa: "MEP", blue: "blue", oficial: "oficial" } as const;

/** Cotización para pasar pesos a dólares: MEP (la de las inversiones), si falta blue y si falta oficial. */
export async function investFx(day?: string): Promise<Fx> {
  const rows = await getDb()
    .selectDistinctOn([schema.fxRate.source])
    .from(schema.fxRate)
    .where(and(inArray(schema.fxRate.source, ["bolsa", "blue", "oficial"]), day ? lte(schema.fxRate.day, day) : undefined))
    .orderBy(schema.fxRate.source, desc(schema.fxRate.day));
  for (const s of ["bolsa", "blue", "oficial"] as const) {
    const r = rows.find((x) => x.source === s);
    const v = Number(r?.sell ?? r?.buy ?? 0);
    if (r && v > 0) return { rate: v, source: s, label: FX_LABEL[s], day: r.day };
  }
  return null;
}

/** Monto en la moneda del activo → dólares (null si es en pesos y no hay cotización). */
export const toUsd = (amount: number, currency: string, fx: Fx) => (currency === "USD" ? amount : fx ? amount / fx.rate : null);

export type AssetView = Asset & {
  position: Position;
  /** Valor y resultado en dólares (para sumar activos de distintas monedas). */
  valueUsd: number | null;
  costUsd: number | null;
  /** Variación de hoy en la moneda del activo (cantidad × precio × variación). */
  dayChange: number | null;
  /** Peso en la cartera (sobre el total en dólares). */
  weight: number | null;
  /** Rendimiento anual equivalente (TIR) en la moneda del activo. */
  annual: number | null;
  txCount: number;
  plan: typeof schema.investPlan.$inferSelect | null;
};

export const asTx = (t: TxRow): InvestTx => ({ id: t.id, date: t.date, kind: t.kind, quantity: t.quantity, price: t.price, fee: t.fee, amount: t.amount });

function viewOf(a: Asset, txs: TxRow[], fx: Fx, today: string, plan: AssetView["plan"]): AssetView {
  const position = computePosition(txs.map(asTx), { pricePer: a.pricePer, lastPrice: a.lastPrice });
  const mv = position.marketValue === null ? null : Number(position.marketValue);
  const ch = a.changePct === null ? null : Number(a.changePct);
  const dayChange = mv !== null && ch !== null && ch > -100 ? mv - mv / (1 + ch / 100) : null;
  const annual = position.firstDate ? xirr(positionFlows(txs.map(asTx), { pricePer: a.pricePer, marketValue: position.marketValue, today })) : null;
  return {
    ...a,
    position,
    valueUsd: mv === null ? null : toUsd(mv, a.currency, fx),
    costUsd: toUsd(Number(position.costBasis), a.currency, fx),
    dayChange,
    weight: null,
    annual,
    txCount: txs.length,
    plan,
  };
}

export async function loadInvest(ctx: Ctx, assetIds?: string[]) {
  const db = getDb();
  const assets = await db
    .select()
    .from(schema.investAsset)
    .where(and(scoped(schema.investAsset, ctx), assetIds ? inArray(schema.investAsset.id, assetIds) : undefined))
    .orderBy(asc(schema.investAsset.symbol));
  const ids = assets.map((a) => a.id);
  const [txs, plans] = ids.length
    ? await Promise.all([
        db
          .select()
          .from(schema.investTx)
          .where(and(scoped(schema.investTx, ctx), inArray(schema.investTx.assetId, ids))),
        db
          .select()
          .from(schema.investPlan)
          .where(and(scoped(schema.investPlan, ctx), inArray(schema.investPlan.assetId, ids))),
      ])
    : [[], []];
  const byAsset = new Map<string, TxRow[]>();
  for (const t of txs) byAsset.set(t.assetId, [...(byAsset.get(t.assetId) ?? []), t]);
  return { assets, byAsset, plans: new Map(plans.map((p) => [p.assetId, p])) };
}

export type PortfolioAlert = { assetId: string; symbol: string; kind: "target" | "stop" | "buy" | "review" | "plan" | "stale" | "oversold"; text: string };

/**
 * La cartera completa: posiciones con valor y resultado, totales en dólares y en pesos (con la cotización MEP),
 * distribución por tipo frente al objetivo, por broker, lo que pide atención y la lista de seguimiento.
 */
export async function getPortfolio(ctx: Ctx, opts: { today?: string } = {}) {
  assertCan(ctx, "read", "investment");
  const today = opts.today ?? todayAR();
  const [{ assets, byAsset, plans }, fx, targets] = await Promise.all([loadInvest(ctx), investFx(), getTargets(ctx)]);
  const views = assets.map((a) => viewOf(a, byAsset.get(a.id) ?? [], fx, today, plans.get(a.id) ?? null));
  const holdings = views.filter((v) => !v.watch && (Number(v.position.quantity) > 0 || v.txCount === 0));
  const closed = views.filter((v) => !v.watch && Number(v.position.quantity) === 0 && v.txCount > 0);
  const watch = views.filter((v) => v.watch);

  const totalUsd = holdings.reduce((s, v) => s + (v.valueUsd ?? 0), 0);
  for (const v of holdings) v.weight = v.valueUsd !== null && totalUsd > 0 ? (v.valueUsd / totalUsd) * 100 : null;
  holdings.sort((a, b) => (b.valueUsd ?? -1) - (a.valueUsd ?? -1));

  const sum = (f: (v: AssetView) => number | null) => holdings.reduce((s, v) => s + (f(v) ?? 0), 0);
  const year = today.slice(0, 4);
  const all = views.filter((v) => !v.watch);
  const usd = (v: AssetView, amount: string | undefined) => toUsd(Number(amount ?? 0), v.currency, fx) ?? 0;
  const totals = {
    valueUsd: totalUsd,
    costUsd: sum((v) => (v.position.marketValue === null ? null : v.costUsd)),
    dayChangeUsd: sum((v) => (v.dayChange === null ? null : toUsd(v.dayChange, v.currency, fx))),
    realizedYearUsd: all.reduce((s, v) => s + usd(v, v.position.realizedByYear[year]), 0),
    incomeYearUsd: all.reduce((s, v) => s + usd(v, v.position.incomeByYear[year]), 0),
    /** Activos sin precio (no suman al total). */
    unpriced: holdings.filter((v) => v.position.marketValue === null && Number(v.position.quantity) > 0).map((v) => v.symbol),
    /** Activos en pesos que no se pudieron pasar a dólares (sin cotización). */
    unconverted: holdings.filter((v) => v.valueUsd === null && v.position.marketValue !== null).map((v) => v.symbol),
  };
  const unrealizedUsd = totals.valueUsd - totals.costUsd;

  const byKind: Record<string, number> = {};
  const byBroker: Record<string, number> = {};
  for (const v of holdings) {
    if (v.valueUsd === null) continue;
    byKind[v.kind] = (byKind[v.kind] ?? 0) + v.valueUsd;
    const b = v.broker?.trim() || "Sin broker";
    byBroker[b] = (byBroker[b] ?? 0) + v.valueUsd;
  }
  const allocation = rebalance(byKind, targets as Record<string, number>).filter((r) => r.value > 0 || r.target);
  const brokers = Object.entries(byBroker)
    .map(([name, value]) => ({ name, value, pct: totalUsd > 0 ? (value / totalUsd) * 100 : 0 }))
    .sort((a, b) => b.value - a.value);

  const alerts: PortfolioAlert[] = [];
  const staleDays = (v: AssetView) => (v.lastPriceAt ? Math.floor((Date.now() - v.lastPriceAt.getTime()) / 86_400_000) : null);
  for (const v of [...holdings, ...watch]) {
    const price = v.lastPrice === null ? null : Number(v.lastPrice);
    if (v.position.oversold)
      alerts.push({ assetId: v.id, symbol: v.symbol, kind: "oversold", text: "Hay una venta mayor a lo que tenías: revisá las operaciones" });
    if (price !== null && !v.watch && v.targetPrice && price >= Number(v.targetPrice))
      alerts.push({ assetId: v.id, symbol: v.symbol, kind: "target", text: "Llegó a tu precio objetivo" });
    if (price !== null && !v.watch && v.stopPrice && price <= Number(v.stopPrice))
      alerts.push({ assetId: v.id, symbol: v.symbol, kind: "stop", text: "Está por debajo de tu precio de revisión" });
    if (price !== null && v.watch && v.buyBelow && price <= Number(v.buyBelow))
      alerts.push({ assetId: v.id, symbol: v.symbol, kind: "buy", text: "Bajó al precio al que querías comprar" });
    if (v.reviewDate && v.reviewDate <= today) alerts.push({ assetId: v.id, symbol: v.symbol, kind: "review", text: "Toca revisar el plan" });
    if (v.plan?.active && v.plan.nextDate <= today) alerts.push({ assetId: v.id, symbol: v.symbol, kind: "plan", text: "Toca el aporte periódico" });
    const sd = staleDays(v);
    if (!v.watch && Number(v.position.quantity) > 0 && v.priceSource === "manual" && (sd === null || sd > 30))
      alerts.push({
        assetId: v.id,
        symbol: v.symbol,
        kind: "stale",
        text: sd === null ? "Sin precio: cargalo para ver cuánto vale" : `Precio de hace ${sd} días`,
      });
  }

  return {
    today,
    fx,
    targets,
    holdings,
    closed,
    watch,
    totals: { ...totals, unrealizedUsd, unrealizedPct: totals.costUsd > 0 ? (unrealizedUsd / totals.costUsd) * 100 : null },
    allocation,
    brokers,
    alerts,
    /** Monedas presentes (para mostrar totales por moneda si falta la cotización). */
    hasArs: holdings.some((v) => v.currency === "ARS"),
    empty: views.length === 0,
  };
}

export type Portfolio = Awaited<ReturnType<typeof getPortfolio>>;

/** Ficha de un activo: posición, operaciones, historial de precios y su plan. */
export async function getAssetDetail(ctx: Ctx, id: string, opts: { today?: string } = {}) {
  assertCan(ctx, "read", "investment");
  const today = opts.today ?? todayAR();
  const [{ assets, byAsset, plans }, fx] = await Promise.all([loadInvest(ctx, [id]), investFx()]);
  const a = assets[0];
  if (!a) return null;
  const txs = (byAsset.get(id) ?? []).sort((x, y) => y.date.localeCompare(x.date) || y.createdAt.getTime() - x.createdAt.getTime());
  const view = viewOf(a, txs, fx, today, plans.get(id) ?? null);
  const prices = await getDb()
    .select({ day: schema.investPrice.day, price: schema.investPrice.price, source: schema.investPrice.source })
    .from(schema.investPrice)
    .where(
      and(eq(schema.investPrice.assetId, id), eq(schema.investPrice.workspaceId, ctx.workspaceId), gte(schema.investPrice.day, sql`(${today}::date - 400)`)),
    )
    .orderBy(asc(schema.investPrice.day));
  const brokers = await getDb()
    .selectDistinct({ broker: schema.investAsset.broker })
    .from(schema.investAsset)
    .where(and(scoped(schema.investAsset, ctx), sql`${schema.investAsset.broker} is not null`));
  return { asset: view, txs, prices, fx, brokers: brokers.map((b) => b.broker as string).sort() };
}

/** Brokers ya usados (para sugerir al cargar uno nuevo). */
export async function listBrokers(ctx: Ctx) {
  assertCan(ctx, "read", "investment");
  const rows = await getDb()
    .selectDistinct({ broker: schema.investAsset.broker })
    .from(schema.investAsset)
    .where(and(scoped(schema.investAsset, ctx), sql`${schema.investAsset.broker} is not null`));
  return rows.map((r) => r.broker as string).sort();
}

/** Todas las operaciones (más nuevas primero), con filtros por año y activo. */
export async function listInvestTxs(ctx: Ctx, opts: { year?: string; assetId?: string } = {}) {
  assertCan(ctx, "read", "investment");
  return getDb()
    .select({
      tx: schema.investTx,
      symbol: schema.investAsset.symbol,
      currency: schema.investAsset.currency,
      kindAsset: schema.investAsset.kind,
      broker: schema.investAsset.broker,
    })
    .from(schema.investTx)
    .innerJoin(schema.investAsset, eq(schema.investAsset.id, schema.investTx.assetId))
    .where(
      and(
        scoped(schema.investTx, ctx),
        scoped(schema.investAsset, ctx),
        opts.year ? sql`extract(year from ${schema.investTx.date}) = ${Number(opts.year)}` : undefined,
        opts.assetId ? eq(schema.investTx.assetId, opts.assetId) : undefined,
      ),
    )
    .orderBy(desc(schema.investTx.date), desc(schema.investTx.createdAt));
}

/** Años con operaciones (para el selector del informe). */
export async function investYears(ctx: Ctx) {
  assertCan(ctx, "read", "investment");
  const rows = await getDb()
    .select({ y: sql<number>`distinct extract(year from ${schema.investTx.date})::int` })
    .from(schema.investTx)
    .where(scoped(schema.investTx, ctx));
  return rows.map((r) => String(r.y)).sort((a, b) => b.localeCompare(a));
}

/**
 * Informe del año (para tu contador, Ganancias y Bienes Personales): resultado realizado en ventas, dividendos y rentas
 * cobrados, y la tenencia al 31/12 valuada con el último precio guardado hasta esa fecha. No es asesoramiento impositivo.
 */
export async function getYearReport(ctx: Ctx, year: string) {
  assertCan(ctx, "read", "investment");
  const end = `${year}-12-31`;
  const { assets, byAsset } = await loadInvest(ctx);
  const ids = assets.map((a) => a.id);
  const lastPrices = ids.length
    ? await getDb()
        .selectDistinctOn([schema.investPrice.assetId], {
          assetId: schema.investPrice.assetId,
          day: schema.investPrice.day,
          price: schema.investPrice.price,
        })
        .from(schema.investPrice)
        .where(and(eq(schema.investPrice.workspaceId, ctx.workspaceId), inArray(schema.investPrice.assetId, ids), lte(schema.investPrice.day, end)))
        .orderBy(schema.investPrice.assetId, desc(schema.investPrice.day))
    : [];
  const priceAt = new Map(lastPrices.map((p) => [p.assetId, p]));
  const fxEnd = await getDb()
    .select({ day: schema.fxRate.day, buy: schema.fxRate.buy })
    .from(schema.fxRate)
    .where(and(eq(schema.fxRate.source, "oficial"), lte(schema.fxRate.day, end)))
    .orderBy(desc(schema.fxRate.day))
    .limit(1);

  const rows = assets
    .filter((a) => !a.watch)
    .map((a) => {
      const txs = (byAsset.get(a.id) ?? []).map(asTx);
      const pos = computePosition(txs, { pricePer: a.pricePer });
      const qtyEnd = quantityAt(txs, end);
      const p = priceAt.get(a.id) ?? null;
      const valueEnd =
        p && Number(qtyEnd) > 0
          ? computePosition(
              txs.filter((t) => t.date <= end),
              { pricePer: a.pricePer, lastPrice: p.price },
            ).marketValue
          : null;
      return {
        id: a.id,
        symbol: a.symbol,
        name: a.name,
        kind: a.kind as InvestKind,
        currency: a.currency,
        broker: a.broker,
        realized: pos.realizedByYear[year] ?? "0.00",
        income: pos.incomeByYear[year] ?? "0.00",
        quantityEnd: qtyEnd,
        priceEnd: p ? fromDec(toDec(p.price)) : null,
        priceDay: p?.day ?? null,
        valueEnd,
        ops: txs.filter((t) => t.date.startsWith(year)).length,
      };
    })
    .filter((r) => r.ops > 0 || Number(r.quantityEnd) > 0);

  const totals = (["ARS", "USD"] as const).map((cur) => {
    const rs = rows.filter((r) => r.currency === cur);
    const add = (f: (r: (typeof rows)[number]) => string | null) => rs.reduce((s, r) => s + Number(f(r) ?? 0), 0);
    return { currency: cur, realized: add((r) => r.realized), income: add((r) => r.income), valueEnd: add((r) => r.valueEnd), count: rs.length };
  });
  return {
    year,
    rows,
    totals: totals.filter((t) => t.count > 0),
    missingPrices: rows.filter((r) => Number(r.quantityEnd) > 0 && !r.priceEnd).map((r) => r.symbol),
    fxOficialBuy: fxEnd[0]?.buy ? { day: fxEnd[0].day, rate: fxEnd[0].buy } : null,
  };
}

/** Resumen corto para Hoy, Negocio y MCP. */
export async function investSnapshot(ctx: Ctx) {
  const p = await getPortfolio(ctx);
  return {
    valueUsd: p.totals.valueUsd,
    dayChangeUsd: p.totals.dayChangeUsd,
    unrealizedUsd: p.totals.unrealizedUsd,
    unrealizedPct: p.totals.unrealizedPct,
    alerts: p.alerts,
    positions: p.holdings.length,
    empty: p.empty,
    fx: p.fx,
  };
}

export const INVEST_KIND_ORDER: InvestKind[] = [...INVEST_KINDS];
