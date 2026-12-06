import {
  assertCan,
  type Ctx,
  computePosition,
  formatPrice,
  formatQty,
  INVEST_KINDS,
  INVEST_TX_KINDS,
  type InvestKind,
  LP,
  label,
  notFound,
  parseDecimalInput,
  TX_WITH_QTY,
  todayAR,
  validation,
  zBool,
  zCurrency,
  zDate,
  zOptDate,
  zOptText,
} from "@agencyos/core";
import { recordEvent } from "@agencyos/core/events";
import { JOURNAL_EMOTIONS, JOURNAL_MISTAKES } from "@agencyos/core/journal";
import { schema } from "@agencyos/db";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, scoped, type Tx } from "../shared/db";
import { checkPriceAlerts } from "./alerts";
import { defaultPriceSource, resolveCoinId } from "./prices";

const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

/** Número decimal escrito a la argentina («0,0025», «1.500», «52.349,10»), hasta 10 decimales. */
const zDecimal = (what: string) =>
  z.preprocess(
    (v) => (typeof v === "string" || typeof v === "number" ? (parseDecimalInput(v) ?? `invalid:${v}`) : v),
    z.string().refine((s) => !s.startsWith("invalid:"), `${what}: escribí un número (usá coma para los decimales: 0,0025)`),
  );
const zOptDecimal = (what: string) => z.preprocess(blank, zDecimal(what).optional());

export const PRICE_SOURCES = ["manual", "coingecko", "byma", "usa"] as const;
export type PriceSource = (typeof PRICE_SOURCES)[number];
export const STRATEGIES = ["long_term", "dca", "income", "trading", "reserve"] as const;
export const PLAN_FREQUENCIES = ["weekly", "biweekly", "monthly"] as const;

export const assetInput = z.object({
  kind: z.enum(INVEST_KINDS, { error: "Elegí el tipo" }),
  symbol: z
    .string({ error: "Escribí el símbolo" })
    .trim()
    .min(1, "Escribí el símbolo (BTC, SPY, GGAL, AL30…)")
    .max(24, "Máximo 24 caracteres")
    .regex(/^[A-Za-z0-9.\-_/ ]+$/, "Solo letras, números, punto o guion")
    .transform((s) => s.toUpperCase()),
  name: zOptText(120),
  currency: zCurrency,
  broker: zOptText(60),
  /** Precio automático (si el tipo lo permite). */
  autoPrice: zBool.default(false),
  /** Identificador en la fuente (avanzado: id de CoinGecko o símbolo de mercado). */
  priceKey: zOptText(80),
  watch: zBool.default(false),
  strategy: z.preprocess(blank, z.enum(STRATEGIES).optional()),
  thesisMd: zOptText(5000),
  targetPrice: zOptDecimal("Precio objetivo"),
  stopPrice: zOptDecimal("Precio de revisión"),
  buyBelow: zOptDecimal("Precio de compra"),
  reviewDate: zOptDate,
  targetWeight: z.preprocess(blank, z.coerce.number({ error: "Escribí un porcentaje" }).min(0, "Entre 0 y 100").max(100, "Entre 0 y 100").optional()),
});

/** Bonos y obligaciones negociables cotizan cada 100 nominales. */
export const pricePerFor = (kind: InvestKind) => (kind === "bond" ? 100 : 1);

async function getAsset(t: Tx | ReturnType<typeof getDb>, ctx: Ctx, id: string) {
  const [row] = await t
    .select()
    .from(schema.investAsset)
    .where(and(eq(schema.investAsset.id, id), scoped(schema.investAsset, ctx)));
  if (!row) throw notFound("El activo");
  return row;
}

async function sourceFor(input: z.infer<typeof assetInput>): Promise<{ priceSource: PriceSource; priceKey: string | null }> {
  if (!input.autoPrice) return { priceSource: "manual", priceKey: null };
  const src = defaultPriceSource(input.kind, input.currency);
  if (src === "manual") return { priceSource: "manual", priceKey: null };
  if (src === "coingecko") return { priceSource: src, priceKey: input.priceKey?.toLowerCase() ?? (await resolveCoinId(input.symbol)) };
  return { priceSource: src, priceKey: (input.priceKey ?? input.symbol).toUpperCase() };
}

const planFields = (input: z.infer<typeof assetInput>) => ({
  strategy: input.strategy ?? null,
  thesisMd: input.thesisMd ?? null,
  targetPrice: input.targetPrice ?? null,
  stopPrice: input.stopPrice ?? null,
  buyBelow: input.buyBelow ?? null,
  reviewDate: input.reviewDate ?? null,
  targetWeight: input.targetWeight === undefined ? null : input.targetWeight.toFixed(2),
});

export async function createAsset(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "create", "investment");
  const input = assetInput.parse(raw);
  const src = await sourceFor(input);
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.investAsset)
      .values({
        workspaceId: ctx.workspaceId,
        createdBy: ctx.userId,
        kind: input.kind,
        symbol: input.symbol,
        name: input.name ?? null,
        currency: input.currency,
        broker: input.broker ?? null,
        pricePer: pricePerFor(input.kind),
        watch: input.watch,
        ...src,
        ...planFields(input),
      })
      .returning();
    if (!row) throw new Error("No se pudo crear el activo");
    await recordEvent(t, ctx, {
      type: "inversion.activo_creado",
      entityType: "invest_asset",
      entityId: row.id,
      summary: `${row.watch ? "Empezó a seguir" : "Agregó"} ${row.symbol} (${label(LP.investKind, row.kind)})`,
    });
    return row;
  });
}

export async function updateAsset(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "investment");
  const input = assetInput.parse(raw);
  const src = await sourceFor(input);
  return getDb().transaction(async (t) => {
    const prev = await getAsset(t, ctx, id);
    const plan = planFields(input);
    const same = (a: string | null, b: string | null) => (a === null || b === null ? a === b : Number(a) === Number(b));
    const [row] = await t
      .update(schema.investAsset)
      .set({
        kind: input.kind,
        symbol: input.symbol,
        name: input.name ?? null,
        currency: input.currency,
        broker: input.broker ?? null,
        pricePer: pricePerFor(input.kind),
        watch: input.watch,
        ...src,
        ...plan,
        // Si cambia un precio de alerta, vuelve a avisar cuando se alcance.
        targetAlertAt: same(prev.targetPrice, plan.targetPrice) ? prev.targetAlertAt : null,
        stopAlertAt: same(prev.stopPrice, plan.stopPrice) ? prev.stopAlertAt : null,
        buyAlertAt: same(prev.buyBelow, plan.buyBelow) ? prev.buyAlertAt : null,
        // Cambió la fuente: el último precio puede no corresponder.
        ...(prev.priceSource !== src.priceSource || prev.priceKey !== src.priceKey || prev.currency !== input.currency
          ? { lastPrice: src.priceSource === "manual" && prev.currency === input.currency ? prev.lastPrice : null, changePct: null }
          : {}),
      })
      .where(eq(schema.investAsset.id, id))
      .returning();
    if (!row) throw notFound("El activo");
    await recordEvent(t, ctx, {
      type: "inversion.plan_editado",
      entityType: "invest_asset",
      entityId: id,
      summary: `Editó ${row.symbol}`,
    });
    return row;
  });
}

// --- Operaciones ---

export const txInput = z
  .object({
    assetId: z.string().uuid("Elegí el activo"),
    kind: z.enum(INVEST_TX_KINDS, { error: "Elegí el tipo de operación" }),
    date: zDate,
    quantity: zOptDecimal("Cantidad"),
    price: zOptDecimal("Precio"),
    fee: zOptDecimal("Comisión"),
    amount: zOptDecimal("Monto"),
    note: zOptText(500),
    // Diario (opcional)
    setup: zOptText(60),
    plannedStop: zOptDecimal("Stop"),
    plannedTarget: zOptDecimal("Objetivo"),
    emotion: z.preprocess(blank, z.enum(JOURNAL_EMOTIONS, { error: "Elegí cómo te sentías" }).optional()),
    mistakes: z.preprocess(
      (v) => (v === undefined || v === null || v === "" ? [] : Array.isArray(v) ? v : [v]),
      z.array(z.enum(JOURNAL_MISTAKES, { error: "Error desconocido" })).max(JOURNAL_MISTAKES.length),
    ),
    discipline: z.preprocess(blank, z.coerce.number().int().min(1, "De 1 a 5").max(5, "De 1 a 5").optional()),
    lesson: zOptText(500),
  })
  .superRefine((v, c) => {
    if (v.kind === "buy" && v.price !== undefined && v.plannedStop !== undefined && Number(v.plannedStop) >= Number(v.price))
      c.addIssue({ code: "custom", path: ["plannedStop"], message: "El stop va por debajo del precio de compra" });
    if (v.kind === "buy" && v.price !== undefined && v.plannedTarget !== undefined && Number(v.plannedTarget) <= Number(v.price))
      c.addIssue({ code: "custom", path: ["plannedTarget"], message: "El objetivo va por arriba del precio de compra" });
    const pos = (s: string | undefined) => s !== undefined && Number(s) > 0;
    if (TX_WITH_QTY.includes(v.kind) && !pos(v.quantity))
      c.addIssue({
        code: "custom",
        path: ["quantity"],
        message: v.kind === "split" ? "Escribí la proporción (2 = cada una pasa a ser 2)" : "Escribí la cantidad",
      });
    if ((v.kind === "buy" || v.kind === "sell") && v.price === undefined) c.addIssue({ code: "custom", path: ["price"], message: "Escribí el precio" });
    if ((v.kind === "dividend" || v.kind === "interest" || v.kind === "fee") && !pos(v.amount))
      c.addIssue({ code: "custom", path: ["amount"], message: "Escribí el monto" });
    if (v.date > todayAR()) c.addIssue({ code: "custom", path: ["date"], message: "La fecha no puede ser futura" });
    if (v.fee !== undefined && Number(v.fee) > 0 && /\.\d{3,}/.test(v.fee))
      c.addIssue({ code: "custom", path: ["fee"], message: "La comisión va con hasta 2 decimales" });
    if (v.amount !== undefined && /\.\d{3,}/.test(v.amount)) c.addIssue({ code: "custom", path: ["amount"], message: "El monto va con hasta 2 decimales" });
  });

async function txsOf(t: Tx | ReturnType<typeof getDb>, ctx: Ctx, assetId: string) {
  return t
    .select()
    .from(schema.investTx)
    .where(and(eq(schema.investTx.assetId, assetId), scoped(schema.investTx, ctx)));
}

/** Una venta no puede dejar la cantidad en negativo (a esa fecha ni después). */
function assertNotOversold(asset: { symbol: string; pricePer: number }, txs: Parameters<typeof computePosition>[0]) {
  const p = computePosition(txs, { pricePer: asset.pricePer });
  if (p.oversold)
    throw validation(
      `Al ${p.oversold.date.split("-").reverse().join("/")} tenías ${formatQty(p.oversold.quantity)} ${asset.symbol}: no podés vender más que eso.`,
      {
        quantity: `Tenías ${formatQty(p.oversold.quantity)}`,
      },
    );
}

const txValues = (input: z.infer<typeof txInput>) => {
  const withQty = TX_WITH_QTY.includes(input.kind);
  return {
    kind: input.kind,
    date: input.date,
    quantity: withQty ? (input.quantity ?? null) : null,
    price: input.kind === "buy" || input.kind === "sell" ? (input.price ?? null) : input.kind === "reward" ? (input.price ?? null) : null,
    fee: input.fee ?? null,
    amount: withQty ? null : (input.amount ?? null),
    note: input.note ?? null,
    // El plan (stop, objetivo y setup) es de la compra; cómo te sentías, errores, disciplina y lección, de cualquiera.
    setup: input.kind === "buy" || input.kind === "sell" ? (input.setup ?? null) : null,
    plannedStop: input.kind === "buy" ? (input.plannedStop ?? null) : null,
    plannedTarget: input.kind === "buy" ? (input.plannedTarget ?? null) : null,
    emotion: input.emotion ?? null,
    mistakes: input.mistakes,
    discipline: input.discipline ?? null,
    lesson: input.lesson ?? null,
  };
};

function txSummary(asset: { symbol: string; currency: string }, v: ReturnType<typeof txValues>) {
  const k = label(LP.investTxKind, v.kind);
  if (v.kind === "buy" || v.kind === "sell") return `${k} de ${formatQty(v.quantity)} ${asset.symbol} a ${formatPrice(v.price, asset.currency)}`;
  if (v.kind === "reward") return `${k}: ${formatQty(v.quantity)} ${asset.symbol}`;
  if (v.kind === "split") return `Split ${formatQty(v.quantity)}:1 de ${asset.symbol}`;
  return `${k} de ${asset.symbol}: ${formatPrice(v.amount, asset.currency)}`;
}

export async function addTx(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "create", "investment");
  const input = txInput.parse(raw);
  return getDb().transaction(async (t) => {
    const asset = await getAsset(t, ctx, input.assetId);
    const v = txValues(input);
    const prev = await txsOf(t, ctx, asset.id);
    if (v.kind === "sell") assertNotOversold(asset, [...prev, v]);
    const [row] = await t
      .insert(schema.investTx)
      .values({ workspaceId: ctx.workspaceId, createdBy: ctx.userId, assetId: asset.id, ...v })
      .returning();
    if (!row) throw new Error("No se pudo registrar la operación");
    // Si estaba en seguimiento y lo compraste, pasa a la cartera.
    if (asset.watch && (v.kind === "buy" || v.kind === "reward"))
      await t.update(schema.investAsset).set({ watch: false }).where(eq(schema.investAsset.id, asset.id));
    // Una compra o venta a un precio más nuevo que el guardado actualiza el precio de los activos manuales.
    if (asset.priceSource === "manual" && (v.kind === "buy" || v.kind === "sell") && v.price && Number(v.price) > 0) {
      const lastDay = asset.lastPriceAt ? todayAR(asset.lastPriceAt) : null;
      if (!lastDay || v.date >= lastDay) await savePrice(t, ctx.workspaceId, asset.id, v.date, v.price, "operation", v.date >= todayAR() ? new Date() : null);
    }
    await recordEvent(t, ctx, {
      type: "inversion.operacion",
      entityType: "invest_asset",
      entityId: asset.id,
      summary: txSummary(asset, v),
      payload: { txId: row.id, kind: v.kind },
    });
    return row;
  });
}

export async function updateTx(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "investment");
  const input = txInput.parse(raw);
  return getDb().transaction(async (t) => {
    const [prev] = await t
      .select()
      .from(schema.investTx)
      .where(and(eq(schema.investTx.id, id), scoped(schema.investTx, ctx)));
    if (!prev) throw notFound("La operación");
    if (prev.assetId !== input.assetId) throw validation("No se puede mover una operación a otro activo: borrala y cargala de nuevo.");
    const asset = await getAsset(t, ctx, prev.assetId);
    const v = txValues(input);
    const others = (await txsOf(t, ctx, asset.id)).filter((x) => x.id !== id);
    assertNotOversold(asset, [...others, v]);
    const [row] = await t.update(schema.investTx).set(v).where(eq(schema.investTx.id, id)).returning();
    if (!row) throw notFound("La operación");
    await recordEvent(t, ctx, {
      type: "inversion.operacion_editada",
      entityType: "invest_asset",
      entityId: asset.id,
      summary: `Editó: ${txSummary(asset, v)}`,
      payload: { txId: id },
    });
    return row;
  });
}

// --- Precios ---

/** Guarda el precio del día y, si es el más nuevo, lo deja como último precio del activo. */
export async function savePrice(
  t: Tx | ReturnType<typeof getDb>,
  workspaceId: string,
  assetId: string,
  day: string,
  price: string,
  source: string,
  at: Date | null = null,
) {
  await t
    .insert(schema.investPrice)
    .values({ workspaceId, assetId, day, price, source })
    .onConflictDoUpdate({ target: [schema.investPrice.assetId, schema.investPrice.day], set: { price, source } });
  const [latest] = await t
    .select({ day: sql<string>`max(${schema.investPrice.day})::text` })
    .from(schema.investPrice)
    .where(eq(schema.investPrice.assetId, assetId));
  if (latest?.day && day >= latest.day)
    await t
      .update(schema.investAsset)
      .set({ lastPrice: price, lastPriceAt: at ?? new Date(`${day}T20:00:00-03:00`) })
      .where(eq(schema.investAsset.id, assetId));
}

export const priceInput = z.object({
  price: zDecimal("Precio"),
  day: z.preprocess(blank, zDate.optional()),
});

/** Precio cargado a mano (FCI, plazo fijo, o cuando la fuente automática no lo tiene). */
export async function setManualPrice(ctx: Ctx, assetId: string, raw: unknown) {
  assertCan(ctx, "update", "investment");
  const input = priceInput.parse(raw);
  if (!(Number(input.price) > 0)) throw validation("El precio tiene que ser mayor a cero", { price: "Mayor a cero" });
  const day = input.day ?? todayAR();
  if (day > todayAR()) throw validation("La fecha no puede ser futura", { day: "No puede ser futura" });
  const asset = await getDb().transaction(async (t) => {
    const a = await getAsset(t, ctx, assetId);
    await savePrice(t, ctx.workspaceId, a.id, day, input.price, "manual", day === todayAR() ? new Date() : null);
    await recordEvent(t, ctx, {
      type: "inversion.precio",
      entityType: "invest_asset",
      entityId: a.id,
      summary: `Actualizó el precio de ${a.symbol}: ${formatPrice(input.price, a.currency)}`,
    });
    return getAsset(t, ctx, a.id);
  });
  await checkPriceAlerts(asset);
  return asset;
}

// --- Distribución objetivo ---

export const targetsInput = z.record(z.string(), z.unknown()).transform((raw, c) => {
  const out: Partial<Record<InvestKind, number>> = {};
  for (const k of INVEST_KINDS) {
    const v = raw[`t_${k}`];
    if (v === undefined || v === null || String(v).trim() === "") continue;
    const n = Number(String(v).replace(",", "."));
    if (!Number.isFinite(n) || n < 0 || n > 100) {
      c.addIssue({ code: "custom", path: [`t_${k}`], message: "Entre 0 y 100" });
      continue;
    }
    if (n > 0) out[k] = Math.round(n * 10) / 10;
  }
  const sum = Object.values(out).reduce((a, b) => a + b, 0);
  if (sum > 100.05)
    c.addIssue({ code: "custom", path: ["t_crypto"], message: `Los objetivos suman ${sum.toLocaleString("es-AR")} %: tienen que sumar 100 % o menos.` });
  return out;
});

type InvestSettings = { investTargets?: Partial<Record<InvestKind, number>> };

export async function getTargets(ctx: Ctx): Promise<Partial<Record<InvestKind, number>>> {
  assertCan(ctx, "read", "investment");
  const [ws] = await getDb().select({ settings: schema.workspace.settings }).from(schema.workspace).where(eq(schema.workspace.id, ctx.workspaceId));
  return (ws?.settings as InvestSettings | undefined)?.investTargets ?? {};
}

export async function setTargets(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "investment");
  const targets = targetsInput.parse(raw);
  return getDb().transaction(async (t) => {
    const [w] = await t.select().from(schema.workspace).where(eq(schema.workspace.id, ctx.workspaceId)).for("update");
    if (!w) throw notFound("El espacio de trabajo");
    await t
      .update(schema.workspace)
      .set({ settings: { ...w.settings, investTargets: targets } as typeof w.settings })
      .where(eq(schema.workspace.id, ctx.workspaceId));
    const parts = Object.entries(targets).map(([k, v]) => `${label(LP.investKind, k)} ${v} %`);
    await recordEvent(t, ctx, {
      type: "inversion.objetivos",
      entityType: "workspace",
      entityId: ctx.workspaceId,
      summary: parts.length ? `Definió la distribución objetivo: ${parts.join(", ")}` : "Borró la distribución objetivo",
    });
    return targets;
  });
}

// --- Aportes periódicos (DCA) ---

export const planInput = z.object({
  amount: zDecimal("Monto").refine((s) => Number(s) > 0 && !/\.\d{3,}/.test(s), "Escribí un monto mayor a cero (hasta 2 decimales)"),
  frequency: z.enum(PLAN_FREQUENCIES, { error: "Elegí cada cuánto" }),
  nextDate: zDate,
  active: zBool.default(true),
});

/** Crea o actualiza el aporte periódico del activo (uno por activo). */
export async function savePlan(ctx: Ctx, assetId: string, raw: unknown) {
  assertCan(ctx, "update", "investment");
  const input = planInput.parse(raw);
  return getDb().transaction(async (t) => {
    const asset = await getAsset(t, ctx, assetId);
    const [existing] = await t
      .select()
      .from(schema.investPlan)
      .where(and(eq(schema.investPlan.assetId, assetId), scoped(schema.investPlan, ctx)));
    const values = { amount: input.amount, frequency: input.frequency, nextDate: input.nextDate, active: input.active };
    const [row] = existing
      ? await t.update(schema.investPlan).set(values).where(eq(schema.investPlan.id, existing.id)).returning()
      : await t
          .insert(schema.investPlan)
          .values({ workspaceId: ctx.workspaceId, createdBy: ctx.userId, assetId, ...values })
          .returning();
    if (!row) throw new Error("No se pudo guardar el aporte");
    await recordEvent(t, ctx, {
      type: "inversion.aporte",
      entityType: "invest_asset",
      entityId: assetId,
      summary: `${input.active ? "Programó" : "Pausó"} el aporte ${label(LP.planFrequency, input.frequency).toLowerCase()} de ${formatPrice(input.amount, asset.currency)} en ${asset.symbol}`,
    });
    return row;
  });
}
