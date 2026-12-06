import { assertCan, type Ctx, notFound, systemCtx, todayAR, validation, zDate, zInt, zMoney, zOptMoney, zOptText, zRequired, zUrl } from "@agencyos/core";
import { recordEvent } from "@agencyos/core/events";
import { VIABILITY_FIELDS } from "@agencyos/core/ventures";
import { schema } from "@agencyos/db";
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { z } from "zod";
import { decryptSecret, encryptSecret } from "../shared/crypto";
import { getDb, scoped } from "../shared/db";
import { normalizeWooUrl, wooPing, wooPull } from "./woo";

/** Mis negocios (docs/20 §4): negocios propios e ideas, sus resultados, competencia, proveedores y WooCommerce. */

export const VENTURE_KINDS = ["libreria", "editorial", "mayorista", "tienda", "servicios", "otro"] as const;
export const VENTURE_STATUSES = ["activo", "idea", "pausado", "cerrado"] as const;

const ventureInput = z.object({
  name: zRequired(120, "El nombre"),
  kind: z.enum(VENTURE_KINDS, { error: "Elegí el rubro" }),
  status: z.enum(VENTURE_STATUSES).default("activo"),
  description: zOptText(2000),
  website: zUrl,
  currency: z.enum(["ARS", "USD"]).default("ARS"),
  shopId: z.preprocess((v) => (v === "" ? undefined : v), z.string().uuid().optional()),
});

async function own(ctx: Ctx, id: string) {
  const [v] = await getDb()
    .select()
    .from(schema.venture)
    .where(and(eq(schema.venture.id, id), scoped(schema.venture, ctx)));
  if (!v) throw notFound("El negocio");
  return v;
}

export async function createVenture(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "create", "agency");
  const v = ventureInput.parse(raw);
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.venture)
      .values({ ...v, website: v.website ?? null, shopId: v.shopId ?? null, workspaceId: ctx.workspaceId, createdBy: ctx.userId })
      .returning();
    if (!row) throw new Error("No se pudo crear");
    await recordEvent(t, ctx, { type: "negocio.creado", entityType: "venture", entityId: row.id, summary: `Agregó el negocio «${row.name}»` });
    return row;
  });
}

export async function updateVenture(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "agency");
  await own(ctx, id);
  const v = ventureInput.parse(raw);
  return getDb().transaction(async (t) => {
    const [row] = await t
      .update(schema.venture)
      .set({ ...v, website: v.website ?? null, shopId: v.shopId ?? null })
      .where(and(eq(schema.venture.id, id), scoped(schema.venture, ctx)))
      .returning();
    await recordEvent(t, ctx, { type: "negocio.editado", entityType: "venture", entityId: id, summary: `Editó «${v.name}»` });
    return row;
  });
}

const monthInput = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Elegí el mes"),
  sales: zMoney,
  cogs: zOptMoney,
  expenses: zOptMoney,
  orders: z.preprocess((v) => (v === "" || v === undefined ? undefined : v), zInt(0, 10_000_000).optional()),
  newCustomers: z.preprocess((v) => (v === "" || v === undefined ? undefined : v), zInt(0, 10_000_000).optional()),
  notes: zOptText(500),
});

/** Carga o corrige el resultado de un mes (si ya había uno, lo reemplaza; el de WooCommerce pasa a ser manual). */
export async function saveVentureMonth(ctx: Ctx, ventureId: string, raw: unknown) {
  assertCan(ctx, "update", "agency");
  const venture = await own(ctx, ventureId);
  const v = monthInput.parse(raw);
  if (v.month > todayAR().slice(0, 7)) throw validation("No se cargan meses que todavía no pasaron.", { month: "Elegí un mes pasado o el actual" });
  const values = {
    sales: v.sales,
    cogs: v.cogs ?? "0",
    expenses: v.expenses ?? "0",
    orders: v.orders ?? null,
    newCustomers: v.newCustomers ?? null,
    notes: v.notes ?? null,
    source: "manual" as const,
  };
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.ventureMonth)
      .values({ ...values, workspaceId: ctx.workspaceId, ventureId, month: v.month })
      .onConflictDoUpdate({ target: [schema.ventureMonth.ventureId, schema.ventureMonth.month], set: values })
      .returning();
    await recordEvent(t, ctx, {
      type: "negocio.mes",
      entityType: "venture",
      entityId: ventureId,
      summary: `Cargó el resultado de ${v.month} de «${venture.name}»`,
    });
    return row;
  });
}

const contactInput = z.object({
  kind: z.enum(["competitor", "supplier"]),
  name: zRequired(120, "El nombre"),
  url: zUrl,
  notes: zOptText(1000),
  rating: z.preprocess((v) => (v === "" || v === undefined ? undefined : v), zInt(1, 5).optional()),
  leadDays: z.preprocess((v) => (v === "" || v === undefined ? undefined : v), zInt(0, 365).optional()),
  minOrder: zOptText(120),
});

export async function addVentureContact(ctx: Ctx, ventureId: string, raw: unknown) {
  assertCan(ctx, "update", "agency");
  const venture = await own(ctx, ventureId);
  const v = contactInput.parse(raw);
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.ventureContact)
      .values({
        ...v,
        url: v.url ?? null,
        rating: v.rating ?? null,
        leadDays: v.leadDays ?? null,
        workspaceId: ctx.workspaceId,
        ventureId,
        createdBy: ctx.userId,
      })
      .returning();
    if (!row) throw new Error("No se pudo crear");
    await recordEvent(t, ctx, {
      type: "negocio.contacto",
      entityType: "venture_contact",
      entityId: row.id,
      summary: `Sumó ${v.kind === "competitor" ? "el competidor" : "el proveedor"} «${v.name}» a «${venture.name}»`,
    });
    return row;
  });
}

const priceInput = z.object({
  contactId: z.string().uuid("Elegí a quién"),
  product: zRequired(160, "El producto"),
  price: zMoney,
  ourPrice: zOptMoney,
  checkedOn: zDate,
  notes: zOptText(500),
});

export async function addVenturePrice(ctx: Ctx, ventureId: string, raw: unknown) {
  assertCan(ctx, "update", "agency");
  await own(ctx, ventureId);
  const v = priceInput.parse({ checkedOn: todayAR(), ...(raw as object) });
  const [contact] = await getDb()
    .select()
    .from(schema.ventureContact)
    .where(and(eq(schema.ventureContact.id, v.contactId), eq(schema.ventureContact.ventureId, ventureId), scoped(schema.ventureContact, ctx)));
  if (!contact) throw validation("Elegí un competidor o proveedor de este negocio.", { contactId: "Elegí a quién" });
  if (v.checkedOn > todayAR()) throw validation("La fecha del relevamiento no puede ser futura.", { checkedOn: "Fecha futura" });
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.venturePrice)
      .values({
        ...v,
        ourPrice: contact.kind === "competitor" ? (v.ourPrice ?? null) : null,
        workspaceId: ctx.workspaceId,
        ventureId,
        createdBy: ctx.userId,
      })
      .returning();
    if (!row) throw new Error("No se pudo crear");
    await recordEvent(t, ctx, {
      type: "negocio.precio",
      entityType: "venture_price",
      entityId: row.id,
      summary: `Relevó «${v.product}» en ${contact.name}`,
    });
    return row;
  });
}

export async function saveViability(ctx: Ctx, ventureId: string, raw: Record<string, unknown>) {
  assertCan(ctx, "update", "agency");
  await own(ctx, ventureId);
  const out: Record<string, string> = {};
  for (const f of VIABILITY_FIELDS) {
    const s = String(raw[f.key] ?? "").trim();
    if (s && !/^[1-5]$/.test(s)) throw validation("Cada punto va de 1 a 5.", { [f.key]: "De 1 a 5" });
    if (s) out[f.key] = s;
    const note = String(raw[`${f.key}_nota`] ?? "").trim();
    if (note) out[`${f.key}_nota`] = note.slice(0, 600);
  }
  return getDb().transaction(async (t) => {
    const [row] = await t
      .update(schema.venture)
      .set({ viability: out })
      .where(and(eq(schema.venture.id, ventureId), scoped(schema.venture, ctx)))
      .returning();
    await recordEvent(t, ctx, { type: "negocio.viabilidad", entityType: "venture", entityId: ventureId, summary: "Actualizó el estudio de viabilidad" });
    return row;
  });
}

// ---------- WooCommerce ----------

const wooInput = z.object({
  url: zRequired(300, "La dirección de la tienda"),
  key: z
    .string()
    .trim()
    .regex(/^ck_[a-f0-9]{20,64}$/i, "La clave de consumidor empieza con ck_"),
  secret: z
    .string()
    .trim()
    .regex(/^cs_[a-f0-9]{20,64}$/i, "El secreto empieza con cs_"),
});

/** Prueba la conexión y guarda la clave cifrada (nunca vuelve al navegador). Después trae los datos. */
export async function connectWoo(ctx: Ctx, ventureId: string, raw: unknown) {
  assertCan(ctx, "update", "agency");
  const venture = await own(ctx, ventureId);
  const v = wooInput.parse(raw);
  const base = normalizeWooUrl(v.url);
  await wooPing(base, v.key, v.secret);
  const secretEnc = encryptSecret(`${v.key}:${v.secret}`);
  await getDb().transaction(async (t) => {
    let integrationId = venture.wooIntegrationId;
    if (integrationId) {
      await t
        .update(schema.integration)
        .set({ secretEnc, config: { ventureId, url: base, keyLast4: v.key.slice(-4) }, status: "active", lastError: null, deletedAt: null })
        .where(and(eq(schema.integration.id, integrationId), eq(schema.integration.workspaceId, ctx.workspaceId)));
    } else {
      const [integ] = await t
        .insert(schema.integration)
        .values({
          workspaceId: ctx.workspaceId,
          provider: "woocommerce",
          name: venture.name,
          config: { ventureId, url: base, keyLast4: v.key.slice(-4) },
          secretEnc,
          createdBy: ctx.userId,
        })
        .returning();
      integrationId = integ?.id ?? null;
    }
    await t
      .update(schema.venture)
      .set({ wooUrl: base, wooIntegrationId: integrationId, wooError: null })
      .where(and(eq(schema.venture.id, ventureId), scoped(schema.venture, ctx)));
    await recordEvent(t, ctx, {
      type: "negocio.woo_conectado",
      entityType: "venture",
      entityId: ventureId,
      summary: `Conectó WooCommerce de «${venture.name}»`,
    });
  });
  return syncWoo(ctx, ventureId);
}

export async function disconnectWoo(ctx: Ctx, ventureId: string) {
  assertCan(ctx, "update", "agency");
  const venture = await own(ctx, ventureId);
  await getDb().transaction(async (t) => {
    if (venture.wooIntegrationId)
      await t
        .update(schema.integration)
        .set({ deletedAt: new Date(), secretEnc: null })
        .where(and(eq(schema.integration.id, venture.wooIntegrationId), eq(schema.integration.workspaceId, ctx.workspaceId)));
    await t
      .update(schema.venture)
      .set({ wooIntegrationId: null, wooSnapshot: null, wooError: null })
      .where(and(eq(schema.venture.id, ventureId), scoped(schema.venture, ctx)));
    await recordEvent(t, ctx, {
      type: "negocio.woo_desconectado",
      entityType: "venture",
      entityId: ventureId,
      summary: `Desconectó WooCommerce de «${venture.name}»`,
    });
  });
}

/** Trae pedidos y productos; los meses que cargaste a mano no se pisan. */
export async function syncWoo(ctx: Ctx, ventureId: string) {
  assertCan(ctx, "update", "agency");
  const venture = await own(ctx, ventureId);
  if (!venture.wooIntegrationId || !venture.wooUrl) throw validation("Este negocio no tiene WooCommerce conectado.");
  const [integ] = await getDb()
    .select()
    .from(schema.integration)
    .where(and(eq(schema.integration.id, venture.wooIntegrationId), eq(schema.integration.workspaceId, ctx.workspaceId), isNull(schema.integration.deletedAt)));
  if (!integ?.secretEnc) throw validation("Falta la clave de WooCommerce: volvé a conectarla.");
  const [key, secret] = decryptSecret(integ.secretEnc).split(":") as [string, string];
  try {
    const data = await wooPull(venture.wooUrl, key, secret);
    await getDb().transaction(async (t) => {
      for (const m of data.monthly) {
        await t
          .insert(schema.ventureMonth)
          .values({ workspaceId: ctx.workspaceId, ventureId, month: m.month, sales: m.sales.toFixed(2), orders: m.orders, source: "woo" })
          .onConflictDoUpdate({
            target: [schema.ventureMonth.ventureId, schema.ventureMonth.month],
            set: { sales: m.sales.toFixed(2), orders: m.orders },
            setWhere: eq(schema.ventureMonth.source, "woo"),
          });
      }
      await t
        .update(schema.venture)
        .set({ wooSyncedAt: new Date(), wooError: null, wooSnapshot: { top: data.top, lowStock: data.lowStock, orders: data.orders, products: data.products } })
        .where(eq(schema.venture.id, ventureId));
      await t.update(schema.integration).set({ lastOkAt: new Date(), lastError: null }).where(eq(schema.integration.id, integ.id));
    });
    return { months: data.monthly.length, top: data.top.length, lowStock: data.lowStock.length };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await getDb()
      .update(schema.venture)
      .set({ wooError: msg.slice(0, 300) })
      .where(eq(schema.venture.id, ventureId));
    await getDb()
      .update(schema.integration)
      .set({ lastError: msg.slice(0, 300) })
      .where(eq(schema.integration.id, integ.id));
    throw e;
  }
}

/** Job diario: sincroniza las tiendas conectadas. */
export async function syncAllWoo() {
  const rows = await getDb()
    .select({ id: schema.venture.id, workspaceId: schema.venture.workspaceId })
    .from(schema.venture)
    .where(and(isNull(schema.venture.deletedAt), isNotNull(schema.venture.wooIntegrationId)));
  let ok = 0;
  let failed = 0;
  for (const r of rows) {
    try {
      await syncWoo(systemCtx(r.workspaceId), r.id);
      ok++;
    } catch {
      failed++;
    }
  }
  return { ok, failed };
}
