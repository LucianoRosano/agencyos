import {
  addDays,
  assertCan,
  type Ctx,
  can,
  notFound,
  startOfMonth,
  todayAR,
  validation,
  zDate,
  zMoney,
  zOptDate,
  zOptText,
  zOptUuid,
  zRequired,
} from "@agencyos/core";
import { recordEvent } from "@agencyos/core/events";
import { ASSET_KINDS, affordability, coolingDays, type ExpenseLite, isLiability, savingsPace, unusualExpenses } from "@agencyos/core/lifemoney";
import { schema, type Tx } from "@agencyos/db";
import type { PurchaseAlternative } from "@agencyos/db/schema";
import { and, asc, desc, eq, gte, ilike, inArray, isNull, lt, lte, or, sql } from "drizzle-orm";
import { z } from "zod";
import { getPortfolio } from "../invest/queries";
import { getDb, scoped } from "../shared/db";

/**
 * Vida → Plata personal (docs/22 · Fase 5). Usa los libros, cuentas, movimientos, cuentas a pagar y suscripciones de
 * Finanzas (libro Personal) y suma lo que faltaba: objetivos de ahorro, bienes y deudas para el patrimonio, compras
 * planificadas con alternativas, «¿me lo puedo permitir?», simulador y gastos inusuales. Solo el dueño (recurso `life`).
 */

const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const newId = () => crypto.randomUUID().slice(0, 8);
const zCur = z.enum(["ARS", "USD"], { error: "Moneda inválida" }).default("ARS");
const zPositive = zMoney.refine((v) => Number(v) > 0, "Tiene que ser mayor a cero");
const n = (v: string | number | null | undefined) => (v === null || v === undefined ? 0 : Number(v));
type Cur = "ARS" | "USD";

/** Libros personales: los del espacio «personal»; si no hay, los que se llaman «Personal». */
export async function personalLedgerIds(ctx: Ctx, db: Tx | ReturnType<typeof getDb> = getDb()) {
  const rows = await db
    .select({ id: schema.ledger.id, kind: schema.space.kind, name: schema.ledger.name })
    .from(schema.ledger)
    .leftJoin(schema.space, eq(schema.space.id, schema.ledger.spaceId))
    .where(and(scoped(schema.ledger, ctx), or(eq(schema.space.kind, "personal"), ilike(schema.ledger.name, "%personal%"))));
  const bySpace = rows.filter((r) => r.kind === "personal").map((r) => r.id);
  return bySpace.length ? bySpace : rows.map((r) => r.id);
}

// ---------------------------------------------------------------- objetivos de ahorro

export const savingsInput = z.object({
  title: zRequired(160, "El objetivo"),
  target: zPositive,
  currency: zCur,
  monthly: z.preprocess(blank, zMoney.optional()),
  dueDate: zOptDate,
  accountId: zOptUuid,
  goalId: zOptUuid,
});

async function checkRefs(t: Tx, ctx: Ctx, v: { accountId?: string; goalId?: string; currency: string }) {
  if (v.accountId) {
    const [a] = await t
      .select({ id: schema.moneyAccount.id, currency: schema.moneyAccount.currency })
      .from(schema.moneyAccount)
      .where(and(eq(schema.moneyAccount.id, v.accountId), scoped(schema.moneyAccount, ctx)));
    if (!a) throw validation("Esa cuenta no existe", { accountId: "Elegí otra cuenta" });
    if (a.currency !== v.currency) throw validation("La cuenta es de otra moneda", { accountId: `Elegí una cuenta en ${v.currency}` });
  }
  if (v.goalId) {
    const [g] = await t
      .select({ id: schema.lifeGoal.id })
      .from(schema.lifeGoal)
      .where(and(eq(schema.lifeGoal.id, v.goalId), scoped(schema.lifeGoal, ctx)));
    if (!g) throw validation("Esa meta no existe", { goalId: "Elegí otra meta" });
  }
}

export async function createSavingsGoal(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = savingsInput.parse(raw);
  const today = todayAR();
  if (v.dueDate && v.dueDate <= today) throw validation("La fecha tiene que ser futura", { dueDate: "Elegí una fecha futura" });
  return getDb().transaction(async (t) => {
    await checkRefs(t, ctx, v);
    const [row] = await t
      .insert(schema.savingsGoal)
      .values({
        workspaceId: ctx.workspaceId,
        createdBy: ctx.userId,
        title: v.title,
        target: v.target,
        currency: v.currency,
        monthly: v.monthly ?? null,
        startDate: today,
        dueDate: v.dueDate ?? null,
        accountId: v.accountId ?? null,
        goalId: v.goalId ?? null,
      })
      .returning();
    await recordEvent(t, ctx, { type: "vida.ahorro.creado", entityType: "savings_goal", entityId: row?.id ?? "", summary: "Creó un objetivo de ahorro" });
    return row;
  });
}

async function savingsRow(t: Tx | ReturnType<typeof getDb>, ctx: Ctx, id: string) {
  const [r] = await t
    .select()
    .from(schema.savingsGoal)
    .where(and(eq(schema.savingsGoal.id, id), scoped(schema.savingsGoal, ctx)));
  if (!r) throw notFound("El objetivo");
  return r;
}

export async function updateSavingsGoal(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = savingsInput.parse(raw);
  return getDb().transaction(async (t) => {
    await savingsRow(t, ctx, id);
    await checkRefs(t, ctx, v);
    const [row] = await t
      .update(schema.savingsGoal)
      .set({
        title: v.title,
        target: v.target,
        currency: v.currency,
        monthly: v.monthly ?? null,
        dueDate: v.dueDate ?? null,
        accountId: v.accountId ?? null,
        goalId: v.goalId ?? null,
        updatedAt: new Date(),
      })
      .where(eq(schema.savingsGoal.id, id))
      .returning();
    return row;
  });
}

export async function setSavingsStatus(ctx: Ctx, id: string, status: "active" | "done" | "dropped") {
  assertCan(ctx, "update", "life");
  if (!["active", "done", "dropped"].includes(status)) throw validation("Estado inválido");
  return getDb().transaction(async (t) => {
    await savingsRow(t, ctx, id);
    const [row] = await t.update(schema.savingsGoal).set({ status, updatedAt: new Date() }).where(eq(schema.savingsGoal.id, id)).returning();
    await recordEvent(t, ctx, {
      type: "vida.ahorro.estado",
      entityType: "savings_goal",
      entityId: id,
      summary: status === "done" ? "Llegó a un objetivo de ahorro" : status === "dropped" ? "Soltó un objetivo de ahorro" : "Retomó un objetivo de ahorro",
    });
    return row;
  });
}

export const moveInput = z.object({
  amount: z.preprocess(
    (v) => (typeof v === "string" ? v.trim() : v),
    z
      .string()
      .regex(/^-?[\d.,$\s]+$/, "Monto inválido")
      .transform((s) => ({ neg: s.startsWith("-"), rest: s.replace(/^-/, "") })),
  ),
  day: z.preprocess(blank, zDate.optional()),
  note: zOptText(300),
});

/** Aporte (positivo) o retiro (negativo) en un objetivo que no está atado a una cuenta. */
export async function addSavingsMove(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = moveInput.parse(raw);
  const amt = zPositive.safeParse(v.amount.rest);
  if (!amt.success) throw validation("Monto inválido", { amount: "Escribí un monto (con - si sacaste plata)" });
  const value = `${v.amount.neg ? "-" : ""}${amt.data}`;
  const today = todayAR();
  if (v.day && v.day > today) throw validation("La fecha no puede ser futura", { day: "Elegí hoy o antes" });
  return getDb().transaction(async (t) => {
    const g = await savingsRow(t, ctx, id);
    if (g.accountId) throw validation("Este objetivo sigue el saldo de una cuenta: cargá el movimiento en Finanzas");
    const [row] = await t
      .insert(schema.savingsMove)
      .values({ workspaceId: ctx.workspaceId, goalId: id, day: v.day ?? today, amount: value, note: v.note ?? null })
      .returning();
    await recordEvent(t, ctx, {
      type: "vida.ahorro.aporte",
      entityType: "savings_goal",
      entityId: id,
      summary: v.amount.neg ? "Sacó de un objetivo de ahorro" : "Sumó a un objetivo de ahorro",
    });
    return row;
  });
}

export async function removeSavingsMove(ctx: Ctx, moveId: string) {
  assertCan(ctx, "update", "life");
  const [row] = await getDb()
    .delete(schema.savingsMove)
    .where(and(eq(schema.savingsMove.id, moveId), eq(schema.savingsMove.workspaceId, ctx.workspaceId)))
    .returning();
  if (!row) throw notFound("El aporte");
  return row;
}

// ---------------------------------------------------------------- bienes y deudas

export const assetInput = z.object({
  name: zRequired(160, "El nombre"),
  kind: z.enum(ASSET_KINDS, { error: "Tipo inválido" }).default("other"),
  value: zMoney,
  currency: zCur,
  valuedOn: z.preprocess(blank, zDate.optional()),
  note: zOptText(1000),
});

export async function createAsset(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = assetInput.parse(raw);
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.lifeAsset)
      .values({ workspaceId: ctx.workspaceId, createdBy: ctx.userId, ...v, note: v.note ?? null, valuedOn: v.valuedOn ?? todayAR() })
      .returning();
    await recordEvent(t, ctx, {
      type: "vida.patrimonio.cargado",
      entityType: "life_asset",
      entityId: row?.id ?? "",
      summary: isLiability(v.kind) ? "Anotó una deuda" : "Anotó un bien",
    });
    return row;
  });
}

export async function updateAsset(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = assetInput.parse(raw);
  const [row] = await getDb()
    .update(schema.lifeAsset)
    .set({ ...v, note: v.note ?? null, valuedOn: v.valuedOn ?? todayAR(), updatedAt: new Date() })
    .where(and(eq(schema.lifeAsset.id, id), scoped(schema.lifeAsset, ctx)))
    .returning();
  if (!row) throw notFound("El bien");
  return row;
}

// ---------------------------------------------------------------- compras planificadas

const altLine = (s: string): PurchaseAlternative => {
  const m = /^(.*?)(?:\s+[—–-]\s+\$?\s*([\d.,]+))?$/.exec(s.trim());
  const price = m?.[2] ? zMoney.safeParse(m[2]) : null;
  return { id: newId(), title: (m?.[1] ?? s).trim().slice(0, 200), price: price?.success ? price.data : null, note: "" };
};

export const purchaseInput = z.object({
  title: zRequired(200, "Qué querés comprar"),
  price: zPositive,
  currency: zCur,
  priority: z.preprocess(blank, z.coerce.number().int().min(1).max(3).default(2)),
  wantBy: zOptDate,
  note: zOptText(1000),
  alternatives: zOptText(3000),
});

export async function createPurchase(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = purchaseInput.parse(raw);
  const today = todayAR();
  const stats = await monthlyStats(ctx, v.currency, today);
  const free = stats.monthsOfData ? stats.avgIncome - stats.avgExpense : null;
  const wait = v.priority === 1 ? 0 : coolingDays(Number(v.price), free);
  const alternatives = (v.alternatives ?? "")
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 6)
    .map(altLine);
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.plannedPurchase)
      .values({
        workspaceId: ctx.workspaceId,
        createdBy: ctx.userId,
        title: v.title,
        price: v.price,
        currency: v.currency,
        priority: v.priority,
        wantBy: v.wantBy ?? null,
        note: v.note ?? null,
        waitUntil: wait ? addDays(today, wait) : null,
        alternatives,
      })
      .returning();
    await recordEvent(t, ctx, {
      type: "vida.compra.anotada",
      entityType: "planned_purchase",
      entityId: row?.id ?? "",
      summary: "Anotó una compra para pensar",
    });
    return row;
  });
}

async function purchaseRow(t: Tx | ReturnType<typeof getDb>, ctx: Ctx, id: string) {
  const [r] = await t
    .select()
    .from(schema.plannedPurchase)
    .where(and(eq(schema.plannedPurchase.id, id), scoped(schema.plannedPurchase, ctx)));
  if (!r) throw notFound("La compra");
  return r;
}

export async function updatePurchase(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = purchaseInput.omit({ alternatives: true }).parse(raw);
  await purchaseRow(getDb(), ctx, id);
  const [row] = await getDb()
    .update(schema.plannedPurchase)
    .set({ title: v.title, price: v.price, currency: v.currency, priority: v.priority, wantBy: v.wantBy ?? null, note: v.note ?? null, updatedAt: new Date() })
    .where(eq(schema.plannedPurchase.id, id))
    .returning();
  return row;
}

export const alternativeInput = z.object({ title: zRequired(200, "La alternativa"), price: z.preprocess(blank, zMoney.optional()), note: zOptText(500) });
export async function addAlternative(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = alternativeInput.parse(raw);
  const p = await purchaseRow(getDb(), ctx, id);
  if (p.alternatives.length >= 6) throw validation("Máximo 6 alternativas", { title: "Máximo 6 alternativas" });
  const [row] = await getDb()
    .update(schema.plannedPurchase)
    .set({ alternatives: [...p.alternatives, { id: newId(), title: v.title, price: v.price ?? null, note: v.note ?? "" }], updatedAt: new Date() })
    .where(eq(schema.plannedPurchase.id, id))
    .returning();
  return row;
}
export async function removeAlternative(ctx: Ctx, id: string, altId: string) {
  assertCan(ctx, "update", "life");
  const p = await purchaseRow(getDb(), ctx, id);
  const [row] = await getDb()
    .update(schema.plannedPurchase)
    .set({ alternatives: p.alternatives.filter((a) => a.id !== altId), updatedAt: new Date() })
    .where(eq(schema.plannedPurchase.id, id))
    .returning();
  return row;
}

/** Marcar como comprada o descartada no registra ningún gasto: eso lo cargás vos en Finanzas cuando pagás. */
export async function setPurchaseStatus(ctx: Ctx, id: string, status: "thinking" | "bought" | "dropped") {
  assertCan(ctx, "update", "life");
  if (!["thinking", "bought", "dropped"].includes(status)) throw validation("Estado inválido");
  return getDb().transaction(async (t) => {
    const p = await purchaseRow(t, ctx, id);
    const [row] = await t
      .update(schema.plannedPurchase)
      .set({ status, decidedAt: status === "thinking" ? null : new Date(), updatedAt: new Date() })
      .where(eq(schema.plannedPurchase.id, id))
      .returning();
    if (status !== p.status)
      await recordEvent(t, ctx, {
        type: "vida.compra.decidida",
        entityType: "planned_purchase",
        entityId: id,
        summary: status === "bought" ? "Decidió hacer una compra" : status === "dropped" ? "Descartó una compra" : "Volvió a pensar una compra",
      });
    return { row, previous: p.status };
  });
}

// ---------------------------------------------------------------- lecturas

/** Promedio mensual de ingresos y gastos del libro Personal en los últimos 3 meses completos (sin transferencias). */
export async function monthlyStats(ctx: Ctx, currency: Cur, today = todayAR()) {
  const ledgers = await personalLedgerIds(ctx);
  if (!ledgers.length) return { avgIncome: 0, avgExpense: 0, monthsOfData: 0, ledgers };
  const thisMonth = startOfMonth(today);
  const [y, m] = thisMonth.split("-").map(Number) as [number, number];
  const from = new Date(Date.UTC(y, m - 4, 1)).toISOString().slice(0, 10);
  const rows = await getDb()
    .select({
      month: sql<string>`to_char(${schema.transaction.date}, 'YYYY-MM')`,
      kind: schema.transaction.kind,
      total: sql<string>`sum(${schema.transaction.amount})`,
    })
    .from(schema.transaction)
    .where(
      and(
        scoped(schema.transaction, ctx),
        inArray(schema.transaction.ledgerId, ledgers),
        eq(schema.transaction.currency, currency),
        inArray(schema.transaction.kind, ["income", "expense"]),
        gte(schema.transaction.date, from),
        lt(schema.transaction.date, thisMonth),
      ),
    )
    .groupBy(sql`1`, schema.transaction.kind);
  const months = new Set(rows.map((r) => r.month)).size;
  const sum = (k: string) => rows.filter((r) => r.kind === k).reduce((s, r) => s + n(r.total), 0);
  return { avgIncome: months ? sum("income") / months : 0, avgExpense: months ? sum("expense") / months : 0, monthsOfData: months, ledgers };
}

async function balances(ctx: Ctx, ledgers: string[]) {
  if (!ledgers.length) return [];
  const T = schema.transaction;
  return getDb()
    .select({
      id: schema.moneyAccount.id,
      name: schema.moneyAccount.name,
      currency: schema.moneyAccount.currency,
      balance: sql<string>`(${schema.moneyAccount.openingBalance} + coalesce(sum(case when ${T.kind} in ('income','transfer_in') then ${T.amount} else -${T.amount} end), 0))::numeric(14,2)::text`,
    })
    .from(schema.moneyAccount)
    .leftJoin(T, and(eq(T.accountId, schema.moneyAccount.id), isNull(T.deletedAt), eq(T.workspaceId, schema.moneyAccount.workspaceId)))
    .where(and(scoped(schema.moneyAccount, ctx), inArray(schema.moneyAccount.ledgerId, ledgers)))
    .groupBy(schema.moneyAccount.id)
    .orderBy(asc(schema.moneyAccount.currency), asc(schema.moneyAccount.name));
}

/** Lo que vence en los próximos 30 días en el libro Personal: cuentas a pagar y suscripciones activas. */
async function upcoming30(ctx: Ctx, ledgers: string[], today: string) {
  if (!ledgers.length) return [];
  const until = addDays(today, 30);
  const db = getDb();
  const [pays, subs] = await Promise.all([
    db
      .select({
        concept: schema.payable.concept,
        amount: schema.payable.amount,
        paid: schema.payable.paidAmount,
        currency: schema.payable.currency,
        due: schema.payable.dueDate,
      })
      .from(schema.payable)
      .where(
        and(
          scoped(schema.payable, ctx),
          inArray(schema.payable.ledgerId, ledgers),
          inArray(schema.payable.status, ["pending", "partial", "overdue"]),
          or(isNull(schema.payable.dueDate), lte(schema.payable.dueDate, until)),
        ),
      ),
    db
      .select({
        concept: schema.subscription.vendor,
        amount: schema.subscription.amount,
        currency: schema.subscription.currency,
        due: schema.subscription.nextDue,
      })
      .from(schema.subscription)
      .where(
        and(
          scoped(schema.subscription, ctx),
          inArray(schema.subscription.ledgerId, ledgers),
          eq(schema.subscription.status, "active"),
          lte(schema.subscription.nextDue, until),
        ),
      ),
  ]);
  return [
    ...pays.map((p) => ({ concept: p.concept, amount: n(p.amount) - n(p.paid), currency: p.currency, due: p.due })),
    ...subs.map((s) => ({ concept: s.concept, amount: n(s.amount), currency: s.currency, due: s.due as string | null })),
  ].filter((x) => x.amount > 0);
}

export const affordInput = z.object({
  price: zPositive,
  currency: zCur,
  installments: z.preprocess(blank, z.coerce.number().int().min(1, "Mínimo 1").max(48, "Máximo 48 cuotas").default(1)),
});

/** ¿Me lo puedo permitir? Lee tus números (no escribe nada). */
export async function canIAfford(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "read", "life");
  const v = affordInput.parse(raw);
  const today = todayAR();
  const stats = await monthlyStats(ctx, v.currency, today);
  const [accs, up, goals] = await Promise.all([
    balances(ctx, stats.ledgers),
    upcoming30(ctx, stats.ledgers, today),
    getDb()
      .select({ monthly: schema.savingsGoal.monthly })
      .from(schema.savingsGoal)
      .where(and(scoped(schema.savingsGoal, ctx), eq(schema.savingsGoal.status, "active"), eq(schema.savingsGoal.currency, v.currency))),
  ]);
  const liquid = accs.filter((a) => a.currency === v.currency).reduce((s, a) => s + n(a.balance), 0);
  const upcoming = up.filter((u) => u.currency === v.currency).reduce((s, u) => s + u.amount, 0);
  const savingsMonthly = goals.reduce((s, g) => s + n(g.monthly), 0);
  return {
    input: { price: Number(v.price), currency: v.currency, installments: v.installments },
    result: affordability({
      price: Number(v.price),
      installments: v.installments,
      avgIncome: stats.avgIncome,
      avgExpense: stats.avgExpense,
      monthsOfData: stats.monthsOfData,
      liquid,
      upcoming,
      savingsMonthly,
    }),
    hasLedger: stats.ledgers.length > 0,
  };
}

/** Todo lo de Plata personal. */
export async function moneyOverview(ctx: Ctx, today = todayAR()) {
  assertCan(ctx, "read", "life");
  const db = getDb();
  const ledgers = await personalLedgerIds(ctx);
  const [accs, up, goals, moves, assets, purchases, ars, usd, expenses] = await Promise.all([
    balances(ctx, ledgers),
    upcoming30(ctx, ledgers, today),
    db.select().from(schema.savingsGoal).where(scoped(schema.savingsGoal, ctx)).orderBy(asc(schema.savingsGoal.status), asc(schema.savingsGoal.dueDate)),
    db
      .select({ goalId: schema.savingsMove.goalId, total: sql<string>`sum(${schema.savingsMove.amount})`, last: sql<string>`max(${schema.savingsMove.day})` })
      .from(schema.savingsMove)
      .where(eq(schema.savingsMove.workspaceId, ctx.workspaceId))
      .groupBy(schema.savingsMove.goalId),
    db.select().from(schema.lifeAsset).where(scoped(schema.lifeAsset, ctx)).orderBy(desc(schema.lifeAsset.value)),
    db
      .select()
      .from(schema.plannedPurchase)
      .where(scoped(schema.plannedPurchase, ctx))
      .orderBy(asc(schema.plannedPurchase.status), asc(schema.plannedPurchase.priority), asc(schema.plannedPurchase.createdAt)),
    monthlyStats(ctx, "ARS", today),
    monthlyStats(ctx, "USD", today),
    ledgers.length
      ? db
          .select({
            id: schema.transaction.id,
            date: schema.transaction.date,
            amount: schema.transaction.amount,
            categoryId: schema.transaction.categoryId,
            category: schema.category.name,
            description: schema.transaction.description,
          })
          .from(schema.transaction)
          .leftJoin(schema.category, eq(schema.category.id, schema.transaction.categoryId))
          .where(
            and(
              scoped(schema.transaction, ctx),
              inArray(schema.transaction.ledgerId, ledgers),
              eq(schema.transaction.kind, "expense"),
              eq(schema.transaction.currency, "ARS"),
              gte(schema.transaction.date, addDays(today, -200)),
            ),
          )
      : Promise.resolve([]),
  ]);
  const portfolio = can(ctx, "read", "investment") ? await getPortfolio(ctx, { today }).catch(() => null) : null;
  const investUsd = portfolio ? portfolio.holdings.reduce((s, h) => s + (h.valueUsd ?? 0), 0) : 0;
  const accountBal = new Map(accs.map((a) => [a.id, n(a.balance)]));
  const moveBy = new Map(moves.map((m) => [m.goalId, m]));
  const savings = goals.map((g) => {
    const saved = g.accountId ? (accountBal.get(g.accountId) ?? 0) : n(moveBy.get(g.id)?.total);
    return {
      ...g,
      saved,
      lastMove: moveBy.get(g.id)?.last ?? null,
      pace: savingsPace({ target: n(g.target), saved, startDate: g.startDate, dueDate: g.dueDate }, today),
    };
  });
  const sumBy = (cur: Cur) => {
    const cash = accs.filter((a) => a.currency === cur).reduce((s, a) => s + n(a.balance), 0);
    const owned = assets.filter((a) => a.currency === cur && !isLiability(a.kind)).reduce((s, a) => s + n(a.value), 0);
    const owed = assets.filter((a) => a.currency === cur && isLiability(a.kind)).reduce((s, a) => s + n(a.value), 0);
    const inv = cur === "USD" ? investUsd : 0;
    return { cash, owned, owed, invest: inv, total: cash + owned + inv - owed };
  };
  return {
    today,
    hasLedger: ledgers.length > 0,
    accounts: accs,
    upcoming: up.sort((a, b) => (a.due ?? "").localeCompare(b.due ?? "")),
    savings,
    assets,
    purchases,
    worth: { ARS: sumBy("ARS"), USD: sumBy("USD"), investCount: portfolio?.holdings.length ?? 0 },
    stats: { ARS: ars, USD: usd },
    unusual: unusualExpenses(
      expenses.map(
        (e): ExpenseLite => ({
          id: e.id,
          date: e.date,
          amount: n(e.amount),
          categoryId: e.categoryId,
          category: e.category ?? "Sin categoría",
          description: e.description,
        }),
      ),
      today,
    ),
  };
}
export type MoneyOverview = Awaited<ReturnType<typeof moneyOverview>>;

export async function savingsMoves(ctx: Ctx, goalId: string) {
  assertCan(ctx, "read", "life");
  await savingsRow(getDb(), ctx, goalId);
  return getDb()
    .select()
    .from(schema.savingsMove)
    .where(and(eq(schema.savingsMove.goalId, goalId), eq(schema.savingsMove.workspaceId, ctx.workspaceId)))
    .orderBy(desc(schema.savingsMove.day), desc(schema.savingsMove.createdAt))
    .limit(50);
}
