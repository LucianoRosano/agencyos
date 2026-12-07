import {
  addMoney,
  assertCan,
  type Ctx,
  forbidden,
  mulMoney,
  notFound,
  validation,
  zInt,
  zMoney,
  zOptDate,
  zOptText,
  zOptUuid,
  zRequired,
  zUrl,
} from "@agencyos/core";
import { recordEvent } from "@agencyos/core/events";
import {
  DEFAULT_QUOTE_WEIGHTS,
  IMPORT_DEFAULTS,
  type ImportInput,
  importCost,
  PURCHASE_ORDER_NEXT,
  PURCHASE_ORDER_STATUS_LABEL,
  PURCHASE_ORDER_STATUSES,
  type PurchaseOrderStatus,
  type QuoteWeights,
  scoreQuotes,
} from "@agencyos/core/procurement";
import { schema } from "@agencyos/db";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, scoped } from "../shared/db";
import { arNum } from "../twin/service";

/**
 * Compras y proveedores (docs/21 §2): cotizaciones comparables, órdenes de compra (registro interno: AGENCYOS nunca
 * las envía ni paga) y estimaciones de costo de importación con supuestos a la vista. Alibaba y 1688 se cargan a mano
 * hasta que haya una integración oficial (pendiente de configuración).
 */

export const QUOTE_CURRENCIES = ["ARS", "USD", "CNY", "EUR"] as const;
export const QUOTE_ORIGINS = ["manual", "alibaba", "1688", "otro"] as const;
export const QUOTE_ORIGIN_LABEL: Record<(typeof QUOTE_ORIGINS)[number], string> = {
  manual: "Directo",
  alibaba: "Alibaba",
  "1688": "1688",
  otro: "Otra plataforma",
};

const optInt = (min: number, max: number) => z.preprocess((v) => (v === "" || v === undefined || v === null ? undefined : v), zInt(min, max).optional());

const quoteInput = z.object({
  ventureId: zOptUuid,
  supplierId: zOptUuid,
  supplierName: zRequired(160, "El proveedor"),
  product: zRequired(200, "El producto"),
  currency: z.enum(QUOTE_CURRENCIES, { error: "Elegí la moneda" }),
  unitPrice: zMoney,
  minQty: optInt(1, 100_000_000),
  leadTimeDays: optInt(0, 730),
  paymentTermsDays: optInt(0, 365),
  validUntil: zOptDate,
  origin: z.enum(QUOTE_ORIGINS).default("manual"),
  url: zUrl,
  notes: zOptText(2000),
});

async function assertSupplier(ctx: Ctx, supplierId: string | undefined) {
  if (!supplierId) return null;
  const [s] = await getDb()
    .select()
    .from(schema.ventureContact)
    .where(and(eq(schema.ventureContact.id, supplierId), eq(schema.ventureContact.kind, "supplier"), scoped(schema.ventureContact, ctx)));
  if (!s) throw validation("Ese proveedor no existe.", { supplierId: "Elegí un proveedor de tus negocios" });
  return s;
}

const quoteValues = (v: z.infer<typeof quoteInput>) => ({
  ventureId: v.ventureId ?? null,
  supplierId: v.supplierId ?? null,
  supplierName: v.supplierName,
  product: v.product,
  currency: v.currency,
  unitPrice: v.unitPrice,
  minQty: v.minQty ?? null,
  leadTimeDays: v.leadTimeDays ?? null,
  paymentTermsDays: v.paymentTermsDays ?? null,
  validUntil: v.validUntil ?? null,
  origin: v.origin,
  url: v.url ?? null,
  notes: v.notes ?? null,
});

export async function createQuote(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "create", "agency");
  const v = quoteInput.parse(raw);
  await assertSupplier(ctx, v.supplierId);
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.supplierQuote)
      .values({ ...quoteValues(v), workspaceId: ctx.workspaceId, createdBy: ctx.userId })
      .returning();
    if (!row) throw new Error("No se pudo guardar la cotización");
    await recordEvent(t, ctx, {
      type: "compra.cotizacion",
      entityType: "supplier_quote",
      entityId: row.id,
      summary: `Cargó la cotización de ${row.supplierName} para «${row.product}»`,
    });
    return row;
  });
}

export async function updateQuote(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "agency");
  const v = quoteInput.parse(raw);
  await assertSupplier(ctx, v.supplierId);
  const [row] = await getDb()
    .update(schema.supplierQuote)
    .set(quoteValues(v))
    .where(and(eq(schema.supplierQuote.id, id), scoped(schema.supplierQuote, ctx)))
    .returning();
  if (!row) throw notFound("La cotización");
  return row;
}

/** Normaliza el nombre del producto para agrupar cotizaciones («Cuaderno A4 » = «cuaderno a4»). */
const productKey = (p: string) => p.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();

/** Cotizaciones agrupadas por producto, con puntaje por moneda y la mejor de cada grupo. */
export async function compareQuotes(ctx: Ctx, opts: { ventureId?: string; weights?: QuoteWeights; today?: string } = {}) {
  assertCan(ctx, "read", "agency");
  const Q = schema.supplierQuote;
  const rows = await getDb()
    .select({ q: Q, rating: schema.ventureContact.rating })
    .from(Q)
    .leftJoin(schema.ventureContact, eq(schema.ventureContact.id, Q.supplierId))
    .where(and(scoped(Q, ctx), opts.ventureId ? eq(Q.ventureId, opts.ventureId) : undefined))
    .orderBy(asc(Q.product), asc(Q.unitPrice));
  const groups = new Map<string, { product: string; quotes: typeof rows }>();
  for (const r of rows) {
    const k = productKey(r.q.product);
    const g = groups.get(k) ?? { product: r.q.product, quotes: [] };
    g.quotes.push(r);
    groups.set(k, g);
  }
  const weights = opts.weights ?? DEFAULT_QUOTE_WEIGHTS;
  return [...groups.values()].map((g) => {
    const { byCurrency } = scoreQuotes(
      g.quotes.map((r) => ({
        id: r.q.id,
        currency: r.q.currency,
        unitPrice: Number(r.q.unitPrice),
        leadTimeDays: r.q.leadTimeDays,
        supplierRating: r.rating ?? null,
        paymentTermsDays: r.q.paymentTermsDays,
      })),
      weights,
    );
    const scored = new Map(Object.values(byCurrency).flatMap((list) => list.map((s, i) => [s.id, { ...s, rank: i + 1, of: list.length }] as const)));
    const today = opts.today;
    return {
      product: g.product,
      currencies: Object.keys(byCurrency),
      quotes: g.quotes
        .map((r) => ({ ...r.q, rating: r.rating, expired: Boolean(today && r.q.validUntil && r.q.validUntil < today), score: scored.get(r.q.id) ?? null }))
        .sort((a, b) => a.currency.localeCompare(b.currency) || (a.score?.rank ?? 99) - (b.score?.rank ?? 99)),
    };
  });
}

// ——— Órdenes de compra ———

const itemsInput = z.preprocess(
  (v) => (typeof v === "string" ? JSON.parse(v || "[]") : v),
  z
    .array(
      z.object({
        description: zRequired(300, "La descripción"),
        qty: zInt(1, 100_000_000),
        unitPrice: zMoney,
      }),
    )
    .min(1, "Agregá al menos un ítem")
    .max(100, "Hasta 100 ítems"),
);

const orderInput = z.object({
  ventureId: zOptUuid,
  supplierId: zOptUuid,
  supplierName: zRequired(160, "El proveedor"),
  quoteId: zOptUuid,
  currency: z.enum(QUOTE_CURRENCIES, { error: "Elegí la moneda" }),
  expectedOn: zOptDate,
  notes: zOptText(2000),
  items: itemsInput,
});

export async function createPurchaseOrder(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "create", "agency");
  const v = orderInput.parse(raw);
  await assertSupplier(ctx, v.supplierId);
  const total = addMoney(...v.items.map((i) => mulMoney(i.unitPrice, i.qty)));
  return getDb().transaction(async (t) => {
    await t.execute(sql`select pg_advisory_xact_lock(hashtext(${`po:${ctx.workspaceId}`}))`);
    const [{ next } = { next: 1 }] = await t
      .select({ next: sql<number>`coalesce(max(${schema.purchaseOrder.number}), 0)::int + 1` })
      .from(schema.purchaseOrder)
      .where(eq(schema.purchaseOrder.workspaceId, ctx.workspaceId));
    const [row] = await t
      .insert(schema.purchaseOrder)
      .values({
        workspaceId: ctx.workspaceId,
        createdBy: ctx.userId,
        number: next,
        ventureId: v.ventureId ?? null,
        supplierId: v.supplierId ?? null,
        supplierName: v.supplierName,
        quoteId: v.quoteId ?? null,
        currency: v.currency,
        expectedOn: v.expectedOn ?? null,
        notes: v.notes ?? null,
        total,
      })
      .returning();
    if (!row) throw new Error("No se pudo crear la orden");
    await t
      .insert(schema.purchaseOrderItem)
      .values(
        v.items.map((i, idx) => ({ workspaceId: ctx.workspaceId, orderId: row.id, idx, description: i.description, qty: i.qty, unitPrice: i.unitPrice })),
      );
    await recordEvent(t, ctx, {
      type: "compra.orden",
      entityType: "purchase_order",
      entityId: row.id,
      summary: `Armó la orden de compra N.º ${row.number} a ${row.supplierName} (borrador)`,
    });
    return row;
  });
}

/** Orden en borrador desde una cotización (cantidad = mínimo del proveedor o 1). */
export async function orderFromQuote(ctx: Ctx, quoteId: string, rawQty?: unknown) {
  const [q] = await getDb()
    .select()
    .from(schema.supplierQuote)
    .where(and(eq(schema.supplierQuote.id, quoteId), scoped(schema.supplierQuote, ctx)));
  if (!q) throw notFound("La cotización");
  const qty = rawQty === undefined || rawQty === "" ? (q.minQty ?? 1) : zInt(1, 100_000_000).parse(rawQty);
  return createPurchaseOrder(ctx, {
    ventureId: q.ventureId ?? undefined,
    supplierId: q.supplierId ?? undefined,
    supplierName: q.supplierName,
    quoteId: q.id,
    currency: q.currency,
    items: [{ description: q.product, qty, unitPrice: q.unitPrice }],
  });
}

async function ownOrder(ctx: Ctx, id: string) {
  const [o] = await getDb()
    .select()
    .from(schema.purchaseOrder)
    .where(and(eq(schema.purchaseOrder.id, id), scoped(schema.purchaseOrder, ctx)));
  if (!o) throw notFound("La orden de compra");
  return o;
}

/**
 * Cambiar el estado. Aprobar es una decisión de dinero: solo una persona (nunca un agente ni un proceso). «Enviada» la
 * marcás vos cuando la mandaste por tu cuenta.
 */
export async function setPurchaseOrderStatus(ctx: Ctx, id: string, rawStatus: string) {
  assertCan(ctx, "update", "agency");
  const status = z.enum(PURCHASE_ORDER_STATUSES).parse(rawStatus);
  const o = await ownOrder(ctx, id);
  const from = o.status as PurchaseOrderStatus;
  if (!PURCHASE_ORDER_NEXT[from].includes(status))
    throw validation(`Una orden «${PURCHASE_ORDER_STATUS_LABEL[from]}» no puede pasar a «${PURCHASE_ORDER_STATUS_LABEL[status]}».`);
  if (status === "aprobada" && ctx.actor.type !== "user") throw forbidden("Aprobar una compra lo hace solo una persona.");
  return getDb().transaction(async (t) => {
    const [row] = await t
      .update(schema.purchaseOrder)
      .set({ status, ...(status === "aprobada" ? { approvedAt: new Date(), approvedBy: ctx.userId } : {}) })
      .where(eq(schema.purchaseOrder.id, id))
      .returning();
    await recordEvent(t, ctx, {
      type: `compra.orden.${status}`,
      entityType: "purchase_order",
      entityId: id,
      summary: `Orden N.º ${o.number} a ${o.supplierName}: ${PURCHASE_ORDER_STATUS_LABEL[status]}`,
    });
    return row;
  });
}

const receiveInput = z.object({ itemId: z.string().uuid(), receivedQty: zInt(0, 100_000_000) });

/** Registrar lo recibido de un ítem; la orden pasa sola a «recibida en parte» o «recibida». */
export async function receivePurchaseItem(ctx: Ctx, orderId: string, raw: unknown) {
  assertCan(ctx, "update", "agency");
  const o = await ownOrder(ctx, orderId);
  if (!["enviada", "recibida_parcial"].includes(o.status)) throw validation("Solo se registra lo recibido de una orden enviada.");
  const v = receiveInput.parse(raw);
  return getDb().transaction(async (t) => {
    const [item] = await t
      .select()
      .from(schema.purchaseOrderItem)
      .where(and(eq(schema.purchaseOrderItem.id, v.itemId), eq(schema.purchaseOrderItem.orderId, orderId)));
    if (!item) throw notFound("El ítem");
    if (v.receivedQty > item.qty) throw validation(`Pediste ${item.qty}: no se puede recibir más.`, { receivedQty: `Hasta ${item.qty}` });
    await t.update(schema.purchaseOrderItem).set({ receivedQty: v.receivedQty }).where(eq(schema.purchaseOrderItem.id, item.id));
    const items = await t.select().from(schema.purchaseOrderItem).where(eq(schema.purchaseOrderItem.orderId, orderId));
    const all = items.every((i) => i.receivedQty >= i.qty);
    const any = items.some((i) => i.receivedQty > 0);
    const status = all ? "recibida" : any ? "recibida_parcial" : "enviada";
    const [row] = await t.update(schema.purchaseOrder).set({ status }).where(eq(schema.purchaseOrder.id, orderId)).returning();
    await recordEvent(t, ctx, {
      type: "compra.recepcion",
      entityType: "purchase_order",
      entityId: orderId,
      summary: `Orden N.º ${o.number}: recibió ${v.receivedQty} de ${item.qty} «${item.description}»`,
    });
    return row;
  });
}

export async function listPurchaseOrders(ctx: Ctx, opts: { open?: boolean } = {}) {
  assertCan(ctx, "read", "agency");
  const P = schema.purchaseOrder;
  return getDb()
    .select({ order: P, ventureName: schema.venture.name })
    .from(P)
    .leftJoin(schema.venture, eq(schema.venture.id, P.ventureId))
    .where(and(scoped(P, ctx), opts.open ? sql`${P.status} not in ('recibida', 'cancelada')` : undefined))
    .orderBy(desc(P.number))
    .limit(200);
}

export async function getPurchaseOrder(ctx: Ctx, id: string) {
  assertCan(ctx, "read", "agency");
  const [o] = await getDb()
    .select()
    .from(schema.purchaseOrder)
    .where(and(eq(schema.purchaseOrder.id, id), scoped(schema.purchaseOrder, ctx)));
  if (!o) return null;
  const items = await getDb()
    .select()
    .from(schema.purchaseOrderItem)
    .where(eq(schema.purchaseOrderItem.orderId, id))
    .orderBy(asc(schema.purchaseOrderItem.idx));
  const [v] = o.ventureId ? await getDb().select({ name: schema.venture.name }).from(schema.venture).where(eq(schema.venture.id, o.ventureId)) : [];
  return { order: o, items, ventureName: v?.name ?? null, next: PURCHASE_ORDER_NEXT[o.status as PurchaseOrderStatus] ?? [] };
}

// ——— Costo de importación ———

const n = (min: number, max: number, label: string) =>
  z.preprocess(
    (v) => arNum(v === "" || v === null ? undefined : v),
    z
      .number({ error: `${label}: escribí un número` })
      .min(min, `${label}: mínimo ${min}`)
      .max(max, `${label}: máximo ${max.toLocaleString("es-AR")}`),
  );
const opt = (min: number, max: number, label: string) => z.preprocess((v) => (v === "" || v === null ? undefined : v), n(min, max, label).optional());

export const importInput = z.object({
  name: z.preprocess((v) => (v === "" ? undefined : v), z.string().trim().max(120).optional()),
  ventureId: zOptUuid,
  quoteId: zOptUuid,
  fobUsd: n(0.01, 1e10, "Valor FOB"),
  freightUsd: opt(0, 1e9, "Flete"),
  insuranceUsd: opt(0, 1e9, "Seguro"),
  quantity: opt(1, 1e9, "Cantidad"),
  fxRate: n(0.01, 1e7, "Tipo de cambio"),
  dutyPct: opt(0, 100, "Derecho de importación"),
  statisticsPct: opt(0, 10, "Tasa de estadística"),
  vatPct: opt(0, 30, "IVA"),
  additionalVatPct: opt(0, 30, "IVA adicional"),
  incomeTaxPct: opt(0, 20, "Ganancias"),
  grossIncomePct: opt(0, 10, "Ingresos Brutos"),
  brokerArs: opt(0, 1e12, "Despachante"),
  portArs: opt(0, 1e12, "Puerto y depósito"),
  inlandArs: opt(0, 1e12, "Flete interno"),
});

export function importModel(v: z.infer<typeof importInput>): ImportInput {
  return {
    fobUsd: v.fobUsd,
    freightUsd: v.freightUsd ?? 0,
    insuranceUsd: v.insuranceUsd ?? null,
    quantity: v.quantity ?? 0,
    fxRate: v.fxRate,
    dutyPct: v.dutyPct ?? IMPORT_DEFAULTS.dutyPct,
    statisticsPct: v.statisticsPct ?? IMPORT_DEFAULTS.statisticsPct,
    vatPct: v.vatPct ?? IMPORT_DEFAULTS.vatPct,
    additionalVatPct: v.additionalVatPct ?? IMPORT_DEFAULTS.additionalVatPct,
    incomeTaxPct: v.incomeTaxPct ?? IMPORT_DEFAULTS.incomeTaxPct,
    grossIncomePct: v.grossIncomePct ?? IMPORT_DEFAULTS.grossIncomePct,
    brokerArs: v.brokerArs ?? 0,
    portArs: v.portArs ?? 0,
    inlandArs: v.inlandArs ?? 0,
  };
}

/** Qué alícuotas quedaron con el valor típico (no las escribiste vos). */
export function defaultedRates(v: z.infer<typeof importInput>): string[] {
  const out: string[] = [];
  if (v.dutyPct === undefined) out.push(`Derecho de importación ${IMPORT_DEFAULTS.dutyPct} %`);
  if (v.statisticsPct === undefined) out.push(`Tasa de estadística ${IMPORT_DEFAULTS.statisticsPct} %`);
  if (v.vatPct === undefined) out.push(`IVA ${IMPORT_DEFAULTS.vatPct} %`);
  if (v.additionalVatPct === undefined) out.push(`IVA adicional ${IMPORT_DEFAULTS.additionalVatPct} %`);
  if (v.incomeTaxPct === undefined) out.push(`Ganancias ${IMPORT_DEFAULTS.incomeTaxPct} %`);
  if (v.grossIncomePct === undefined) out.push(`Ingresos Brutos ${IMPORT_DEFAULTS.grossIncomePct} %`);
  return out;
}

export async function previewImport(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "read", "agency");
  const v = importInput.parse(raw);
  const result = importCost(importModel(v));
  const defaults = defaultedRates(v);
  if (defaults.length) result.assumptions.unshift(`Valores típicos sin verificar (cambialos por los de tu posición arancelaria): ${defaults.join(", ")}.`);
  return result;
}

export async function saveImportEstimate(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "create", "agency");
  const v = importInput.extend({ name: zRequired(120, "El nombre") }).parse(raw);
  const input = importModel(v);
  const result = await previewImport(ctx, raw);
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.importEstimate)
      .values({
        workspaceId: ctx.workspaceId,
        createdBy: ctx.userId,
        name: v.name,
        ventureId: v.ventureId ?? null,
        quoteId: v.quoteId ?? null,
        input: input as unknown as Record<string, unknown>,
        result: result as unknown as Record<string, unknown>,
      })
      .returning();
    if (!row) throw new Error("No se pudo guardar");
    await recordEvent(t, ctx, {
      type: "compra.importacion",
      entityType: "import_estimate",
      entityId: row.id,
      summary: `Guardó la estimación de importación «${row.name}»`,
    });
    return row;
  });
}

export async function listImportEstimates(ctx: Ctx) {
  assertCan(ctx, "read", "agency");
  return getDb().select().from(schema.importEstimate).where(scoped(schema.importEstimate, ctx)).orderBy(desc(schema.importEstimate.createdAt)).limit(50);
}

/** Resumen para la Central. */
export async function procurementOverview(ctx: Ctx) {
  assertCan(ctx, "read", "agency");
  const [quotes] = await getDb().select({ n: sql<number>`count(*)::int` }).from(schema.supplierQuote).where(scoped(schema.supplierQuote, ctx));
  const orders = await listPurchaseOrders(ctx, { open: true });
  return {
    quotes: quotes?.n ?? 0,
    openOrders: orders.length,
    toApprove: orders.filter((o) => o.order.status === "borrador").length,
    awaiting: orders.filter((o) => ["enviada", "recibida_parcial"].includes(o.order.status)).length,
  };
}

/** Proveedores cargados en tus negocios (para vincular cotizaciones y órdenes; la calificación suma al puntaje). */
export async function supplierOptions(ctx: Ctx) {
  assertCan(ctx, "read", "agency");
  const C = schema.ventureContact;
  return getDb()
    .select({ id: C.id, name: C.name, rating: C.rating, ventureId: C.ventureId, ventureName: schema.venture.name })
    .from(C)
    .leftJoin(schema.venture, eq(schema.venture.id, C.ventureId))
    .where(and(eq(C.kind, "supplier"), scoped(C, ctx)))
    .orderBy(asc(C.name))
    .limit(500);
}
