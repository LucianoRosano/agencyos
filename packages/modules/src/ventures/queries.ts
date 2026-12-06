import { assertCan, type Ctx, todayAR } from "@agencyos/core";
import { bestSuppliers, type PriceRow, priceGaps, shiftMonth, ventureSummary, viabilityScore } from "@agencyos/core/ventures";
import { schema } from "@agencyos/db";
import { and, asc, desc, eq, gte, inArray } from "drizzle-orm";
import { ventureTeam } from "../agency/registry";
import { getDb, scoped } from "../shared/db";

const num = (s: string | null | undefined) => (s === null || s === undefined ? 0 : Number(s));

async function monthsOf(ctx: Ctx, ventureIds: string[], since: string) {
  if (!ventureIds.length) return [];
  return getDb()
    .select()
    .from(schema.ventureMonth)
    .where(and(eq(schema.ventureMonth.workspaceId, ctx.workspaceId), inArray(schema.ventureMonth.ventureId, ventureIds), gte(schema.ventureMonth.month, since)))
    .orderBy(asc(schema.ventureMonth.month));
}

async function pricesOf(ctx: Ctx, ventureIds: string[]): Promise<(PriceRow & { ventureId: string; id: string })[]> {
  if (!ventureIds.length) return [];
  const rows = await getDb()
    .select({ p: schema.venturePrice, c: schema.ventureContact })
    .from(schema.venturePrice)
    .innerJoin(schema.ventureContact, eq(schema.ventureContact.id, schema.venturePrice.contactId))
    .where(and(scoped(schema.venturePrice, ctx), scoped(schema.ventureContact, ctx), inArray(schema.venturePrice.ventureId, ventureIds)))
    .orderBy(desc(schema.venturePrice.checkedOn));
  return rows.map((r) => ({
    id: r.p.id,
    ventureId: r.p.ventureId,
    product: r.p.product,
    contactId: r.c.id,
    contactName: r.c.name,
    kind: r.c.kind as "competitor" | "supplier",
    price: num(r.p.price),
    ourPrice: r.p.ourPrice === null ? null : num(r.p.ourPrice),
    checkedOn: r.p.checkedOn,
  }));
}

/** Lista de negocios con el resumen del último mes y los problemas detectados. */
export async function listVentures(ctx: Ctx, today = todayAR()) {
  assertCan(ctx, "read", "agency");
  const ventures = await getDb().select().from(schema.venture).where(scoped(schema.venture, ctx)).orderBy(asc(schema.venture.status), asc(schema.venture.name));
  const months = await monthsOf(
    ctx,
    ventures.map((v) => v.id),
    shiftMonth(today.slice(0, 7), -24),
  );
  const prices = await pricesOf(
    ctx,
    ventures.map((v) => v.id),
  );
  return ventures.map((v) => {
    const rows = months.filter((m) => m.ventureId === v.id).map((m) => ({ ...m, sales: num(m.sales), cogs: num(m.cogs), expenses: num(m.expenses) }));
    const summary = ventureSummary(rows);
    const gaps = priceGaps(prices.filter((p) => p.ventureId === v.id));
    return {
      venture: v,
      summary,
      viability: viabilityScore(v.viability),
      priceAlerts: gaps.filter((g) => g.position === "caro" || g.position === "barato").length,
      lowStock: ((v.wooSnapshot as { lowStock?: unknown[] } | null)?.lowStock ?? []).length,
      team: ventureTeam(v.kind).length,
    };
  });
}

export type VentureListItem = Awaited<ReturnType<typeof listVentures>>[number];

export async function getVenture(ctx: Ctx, id: string, today = todayAR()) {
  assertCan(ctx, "read", "agency");
  const [v] = await getDb()
    .select()
    .from(schema.venture)
    .where(and(eq(schema.venture.id, id), scoped(schema.venture, ctx)));
  if (!v) return null;
  const [months, contacts, prices, shops] = await Promise.all([
    monthsOf(ctx, [id], shiftMonth(today.slice(0, 7), -24)),
    getDb()
      .select()
      .from(schema.ventureContact)
      .where(and(eq(schema.ventureContact.ventureId, id), scoped(schema.ventureContact, ctx)))
      .orderBy(asc(schema.ventureContact.name)),
    pricesOf(ctx, [id]),
    v.shopId ? getDb().select({ id: schema.shop.id, name: schema.shop.name }).from(schema.shop).where(eq(schema.shop.id, v.shopId)) : Promise.resolve([]),
  ]);
  const rows = months.map((m) => ({ ...m, sales: num(m.sales), cogs: num(m.cogs), expenses: num(m.expenses) }));
  const snap = (v.wooSnapshot ?? null) as null | {
    top: { name: string; units: number; revenue: number }[];
    lowStock: { name: string; stock: number | null; out: boolean }[];
    orders: number;
    products: number;
  };
  return {
    venture: v,
    months: months.map((m) => ({ ...m })),
    summary: ventureSummary(rows),
    contacts,
    competitors: contacts.filter((c) => c.kind === "competitor"),
    suppliers: contacts.filter((c) => c.kind === "supplier"),
    prices,
    gaps: priceGaps(prices),
    best: bestSuppliers(prices),
    viability: viabilityScore(v.viability),
    team: ventureTeam(v.kind),
    woo: snap,
    shop: shops[0] ?? null,
  };
}

export type VentureDetail = NonNullable<Awaited<ReturnType<typeof getVenture>>>;

/** Comercios (SaaS) que se pueden vincular como punto de venta de un negocio. */
export async function shopOptions(ctx: Ctx) {
  assertCan(ctx, "read", "agency");
  return getDb()
    .select({ id: schema.shop.id, name: schema.shop.name })
    .from(schema.shop)
    .where(eq(schema.shop.workspaceId, ctx.workspaceId))
    .orderBy(asc(schema.shop.name));
}

/** Precios de todos los negocios (Competitive Intelligence / Pricing). */
export async function competitionOverview(ctx: Ctx) {
  assertCan(ctx, "read", "agency");
  const ventures = await getDb().select({ id: schema.venture.id, name: schema.venture.name }).from(schema.venture).where(scoped(schema.venture, ctx));
  const prices = await pricesOf(
    ctx,
    ventures.map((v) => v.id),
  );
  return ventures.map((v) => ({
    venture: v,
    gaps: priceGaps(prices.filter((p) => p.ventureId === v.id)),
    best: bestSuppliers(prices.filter((p) => p.ventureId === v.id)),
  }));
}
