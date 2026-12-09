import { assertCan, type Ctx, notFound, todayAR, validation } from "@agencyos/core";
import { recordEvent } from "@agencyos/core/events";
import type { Candle, TfKey } from "@agencyos/core/trading/candles";
import { FUTURE_BY_ROOT, FX_BY_SYMBOL } from "@agencyos/core/trading/instruments";
import { TRADE_EMOTIONS, TRADE_MISTAKES } from "@agencyos/core/trading/journal";
import { commissionOf, excursions, findExit, findFill, orderProblem, pnlOf, riskOf, type SimCosts, withCosts } from "@agencyos/core/trading/paper";
import { checkOrder, type RiskState } from "@agencyos/core/trading/risk";
import { schema } from "@agencyos/db";
import { and, asc, desc, eq, gt, inArray, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { assertOwned, getDb, scoped } from "../shared/db";
import { closedCandles, type InstrumentMeta, instrumentMeta, loadCandles, readBars } from "./data";
import { quoteToUsd } from "./lab";
import { fetchBinanceTickers, providersDisabled } from "./providers";
import { getSettings, instrumentField, optNum, tfField } from "./service";

const money = (n: number) => (Math.round(n * 100) / 100).toFixed(2);

// --- Qué es una unidad de cada activo ---

export type Unit = { pointValue: number; unit: "lotes" | "contratos" | "unidades"; quote: string; qtyStep: number; tick: number | null };

/** Valor del punto, moneda cotizada y paso de cantidad. Las series de FRED no se operan (son cierres publicados). */
export function unitOf(meta: InstrumentMeta): Unit | null {
  if (meta.provider === "fred") return null;
  if (meta.kind === "crypto") return { pointValue: 1, unit: "unidades", quote: "USD", qtyStep: 0.00001, tick: null };
  if (meta.kind === "forex") {
    const fx = FX_BY_SYMBOL.get(meta.key.split(":")[1] ?? meta.label.replace("/", ""));
    return { pointValue: 100_000, unit: "lotes", quote: fx?.quote ?? "USD", qtyStep: 0.01, tick: fx ? fx.pip / 10 : null };
  }
  const root = (meta.contract ?? "").toUpperCase().replace(/[FGHJKMNQUVXZ]\d{1,4}$/, "");
  const fut = FUTURE_BY_ROOT.get(root);
  if (fut) return { pointValue: fut.pointValue, unit: "contratos", quote: "USD", qtyStep: 1, tick: fut.tick };
  return { pointValue: 1, unit: "unidades", quote: "USD", qtyStep: 0.01, tick: null };
}

/** Velas que usa el simulador para revisar órdenes y stops: la resolución más fina razonable del activo. */
const simTf = (meta: InstrumentMeta): TfKey => (meta.provider === "binance" ? "1m" : (meta.tfs[0] as TfKey));

// --- Cuentas ---

export const accountInput = z.object({
  name: z.string().trim().min(1, "Poné un nombre").max(60),
  initialCapital: z.preprocess(
    (v) => (typeof v === "string" ? v.replace(/\./g, "").replace(",", ".") : v),
    z.coerce.number().positive("Tiene que ser positivo").max(1e9),
  ),
  spread: optNum,
  slippage: optNum,
  commissionPerUnit: optNum,
  commissionPct: optNum,
});

export async function createAccount(ctx: Ctx, raw: unknown, kind: "paper" | "replay" = "paper") {
  assertCan(ctx, "create", "trading");
  const v = accountInput.parse(raw);
  const costs: Record<string, number> = {};
  for (const k of ["spread", "slippage", "commissionPerUnit", "commissionPct"] as const) if (v[k] != null && (v[k] as number) >= 0) costs[k] = v[k] as number;
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.tradingAccount)
      .values({ workspaceId: ctx.workspaceId, createdBy: ctx.userId, name: v.name, kind, currency: "USD", initialCapital: money(v.initialCapital), costs })
      .returning();
    if (!row) throw new Error("No se pudo crear la cuenta");
    await recordEvent(t, ctx, {
      type: "trading.cuenta_simulada",
      entityType: "trading_account",
      entityId: row.id,
      summary: `Creó la cuenta simulada «${v.name}»`,
    });
    return row;
  });
}

async function getAccount(ctx: Ctx, id: string) {
  const [a] = await getDb()
    .select()
    .from(schema.tradingAccount)
    .where(and(eq(schema.tradingAccount.id, id), scoped(schema.tradingAccount, ctx)));
  if (!a) throw notFound("La cuenta simulada");
  return a;
}

/** Costos de la cuenta; lo que no se configuró sale de una estimación por activo. */
function costsFor(account: typeof schema.tradingAccount.$inferSelect, meta: InstrumentMeta, price: number, u: Unit): SimCosts {
  const c = account.costs as Partial<SimCosts>;
  const fx = meta.kind === "forex";
  const pip = fx ? (u.tick ?? 0.00001) * 10 : null;
  return {
    spread: c.spread ?? (fx ? (pip as number) : u.tick ? u.tick : price * 0.0002),
    slippage: c.slippage ?? (fx ? (pip as number) * 0.5 : u.tick ? u.tick : price * 0.0001),
    commissionPerUnit: c.commissionPerUnit ?? (u.unit === "contratos" ? 2.5 : fx ? 3.5 : 0),
    commissionPct: c.commissionPct ?? (meta.kind === "crypto" ? 0.1 : 0),
  };
}

/** Estado de la cuenta para las reglas de riesgo. `at` es el momento simulado (ahora o el del repaso). */
export async function accountState(accountId: string, initial: number, at: number): Promise<RiskState & { realized: number }> {
  const trades = await getDb()
    .select()
    .from(schema.tradingTrade)
    .where(eq(schema.tradingTrade.accountId, accountId))
    .orderBy(asc(schema.tradingTrade.closedAt));
  const day = todayAR(new Date(at));
  const weekAgo = at - 7 * 86_400_000;
  let bal = initial;
  let peak = initial;
  let pnlToday = 0;
  let pnlWeek = 0;
  let tradesToday = 0;
  let open = 0;
  for (const t of trades) {
    if (todayAR(t.openedAt) === day) tradesToday++;
    if (t.status === "abierta") {
      open++;
      continue;
    }
    const p = Number(t.pnl ?? 0) - Number(t.fees ?? 0);
    bal += p;
    peak = Math.max(peak, bal);
    const closed = t.closedAt?.getTime() ?? 0;
    if (t.closedAt && todayAR(t.closedAt) === day) pnlToday += p;
    if (closed >= weekAgo && closed <= at) pnlWeek += p;
  }
  return { balance: bal, peakBalance: peak, pnlToday, pnlWeek, tradesToday, openPositions: open, realized: bal - initial };
}

/** Precio actual para operar en papel: compra/venta en vivo de Binance o el último cierre guardado (con su aviso). */
async function livePrice(meta: InstrumentMeta, ctx: Ctx): Promise<{ bid: number | null; ask: number | null; last: number; at: number; source: string }> {
  if (meta.provider === "binance" && !providersDisabled()) {
    try {
      const [q] = await fetchBinanceTickers([meta.key.split(":")[1] as string]);
      if (q) return { bid: q.bid, ask: q.ask, last: q.last, at: Date.now(), source: "Binance en vivo (compra/venta)" };
    } catch {
      // se usa el último cierre
    }
  }
  const d = await loadCandles(meta.key, meta.tfs[0] as TfKey, { workspaceId: ctx.workspaceId, limit: 2 });
  const last = d.candles[d.candles.length - 1];
  if (!last) throw validation("No hay precio de este activo.");
  return {
    bid: null,
    ask: null,
    last: last.c,
    at: last.t,
    source: `Último cierre guardado (${new Date(last.t).toISOString().slice(0, 16).replace("T", " ")} UTC)`,
  };
}

// --- Órdenes ---

export const orderInput = z.object({
  accountId: z.string().uuid("Elegí una cuenta"),
  clientOrderId: z.string().trim().min(8).max(64),
  instrument: instrumentField,
  side: z.enum(["long", "short"], { message: "Elegí compra o venta" }),
  type: z.enum(["market", "limit", "stop"]).default("market"),
  qty: z.preprocess((v) => (typeof v === "string" ? v.replace(",", ".") : v), z.coerce.number().positive("La cantidad tiene que ser mayor a cero")),
  price: optNum,
  stop: optNum,
  target: optNum,
  tf: z.preprocess((v) => (v === "" ? undefined : v), tfField.optional()),
  strategyId: z.preprocess((v) => (v === "" ? undefined : v), z.string().uuid().optional()),
  entryReason: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .transform((v) => v || null),
  emotion: z.preprocess((v) => (v === "" ? undefined : v), z.enum(TRADE_EMOTIONS).optional()),
  confidence: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.coerce.number().int().min(1).max(5).optional()),
  planFollowed: z.preprocess((v) => (v === "on" || v === "true" ? true : v === "false" ? false : v === "" ? undefined : v), z.boolean().optional()),
});

type OrderResult = {
  status: "ejecutada" | "pendiente" | "rechazada" | "duplicada";
  orderId: string | null;
  tradeId: string | null;
  reasons: string[];
  warnings: string[];
  priceSource?: string;
};

/**
 * Coloca una orden simulada. Pasa siempre por las reglas de riesgo (si alguna se viola, se rechaza y queda registrada).
 * `clientOrderId` evita duplicados: si la misma orden llega dos veces, la segunda no hace nada.
 */
export async function placeOrder(ctx: Ctx, raw: unknown, opts: { replay?: { id: string; cursor: number } } = {}): Promise<OrderResult> {
  assertCan(ctx, "create", "trading");
  const v = orderInput.parse(raw);
  const settings = await getSettings(ctx);
  if (settings.mode === "analysis" && !opts.replay) throw validation("Estás en modo análisis: pasá a modo simulación para operar en papel.");
  const account = await getAccount(ctx, v.accountId);
  if ((account.kind === "replay") !== Boolean(opts.replay)) throw validation("Esa cuenta no corresponde a este tipo de operación.");
  const [dup] = await getDb()
    .select()
    .from(schema.tradingOrder)
    .where(and(eq(schema.tradingOrder.workspaceId, ctx.workspaceId), eq(schema.tradingOrder.clientOrderId, v.clientOrderId)));
  if (dup) return { status: "duplicada", orderId: dup.id, tradeId: dup.tradeId, reasons: ["Esta orden ya se había enviado."], warnings: [] };
  const meta = await instrumentMeta(v.instrument, ctx.workspaceId);
  if (!meta) throw validation("Ese activo no existe.");
  const u = unitOf(meta);
  if (!u) throw validation(`${meta.label} es un cierre publicado (FRED): no se puede operar, ni siquiera en simulación.`);
  if (Math.abs(v.qty / u.qtyStep - Math.round(v.qty / u.qtyStep)) > 1e-6) throw validation(`La cantidad va en pasos de ${u.qtyStep} ${u.unit}.`);

  // Precio de referencia: en el repaso, el cierre de la vela del cursor; en papel, el precio actual.
  let ref: { bid: number | null; ask: number | null; last: number; at: number; source: string };
  if (opts.replay) {
    const [k] = await getDb()
      .select({ c: schema.tradingBar.c, ts: schema.tradingBar.ts })
      .from(schema.tradingBar)
      .innerJoin(schema.tradingReplay, eq(schema.tradingReplay.seriesId, schema.tradingBar.seriesId))
      .where(and(eq(schema.tradingReplay.id, opts.replay.id), lte(schema.tradingBar.ts, new Date(opts.replay.cursor))))
      .orderBy(desc(schema.tradingBar.ts))
      .limit(1);
    if (!k) throw validation("No hay precio en el punto del repaso.");
    ref = { bid: null, ask: null, last: k.c, at: opts.replay.cursor, source: "Cierre de la vela actual del repaso" };
  } else ref = await livePrice(meta, ctx);

  const problem = orderProblem({ side: v.side, type: v.type, price: v.price, stop: v.stop, target: v.target, qty: v.qty }, ref.last);
  if (problem) throw validation(problem);
  const conv = (await quoteToUsd(u.quote)) ?? 1;
  const costs = costsFor(account, meta, ref.last, u);
  const entryRef = v.type === "market" ? ref.last : (v.price as number);
  const riskMoney = riskOf({ side: v.side, entry: entryRef, stop: v.stop, qty: v.qty, pointValue: u.pointValue, quoteToAccount: conv });
  const state = await accountState(account.id, Number(account.initialCapital), ref.at);
  const check = checkOrder(settings.rules, state, { qty: v.qty, unit: u.unit, riskMoney, at: opts.replay ? opts.replay.cursor : Date.now() });

  const base = {
    workspaceId: ctx.workspaceId,
    accountId: account.id,
    clientOrderId: v.clientOrderId,
    instrument: v.instrument,
    side: v.side,
    type: v.type,
    qty: v.qty,
    price: v.price,
    stop: v.stop,
    target: v.target,
    replayId: opts.replay?.id ?? null,
    createdAt: new Date(opts.replay ? opts.replay.cursor : Date.now()),
  };
  if (!check.allowed) {
    const reasons = check.violations.map((x) => x.text);
    const [o] = await getDb()
      .insert(schema.tradingOrder)
      .values({ ...base, status: "rechazada", rejectReason: reasons.join(" ") })
      .onConflictDoNothing()
      .returning();
    await getDb().transaction((t) =>
      recordEvent(t, ctx, {
        type: "trading.orden_rechazada",
        entityType: "trading_order",
        entityId: o?.id ?? null,
        summary: `Orden simulada rechazada por riesgo: ${reasons[0]}`,
      }),
    );
    return { status: "rechazada", orderId: o?.id ?? null, tradeId: null, reasons, warnings: check.warnings };
  }

  const journal = {
    tf: v.tf ?? null,
    strategyId: v.strategyId ?? null,
    entryReason: v.entryReason,
    emotion: v.emotion ?? null,
    confidence: v.confidence ?? null,
    planFollowed: v.planFollowed ?? null,
  };
  // En papel, la orden a mercado se ejecuta ya: compra a la punta vendedora y vende a la compradora (o cierre ± costos).
  if (v.type === "market" && !opts.replay) {
    const fillMid = v.side === "long" ? (ref.ask ?? ref.last) : (ref.bid ?? ref.last);
    const fill =
      ref.ask != null && ref.bid != null ? fillMid + (v.side === "long" ? costs.slippage : -costs.slippage) : withCosts(ref.last, v.side, "entry", costs);
    return getDb().transaction(async (t) => {
      const [o] = await t
        .insert(schema.tradingOrder)
        .values({ ...base, status: "ejecutada", filledPrice: fill, filledAt: new Date() })
        .onConflictDoNothing()
        .returning();
      if (!o) return { status: "duplicada" as const, orderId: null, tradeId: null, reasons: ["Esta orden ya se había enviado."], warnings: [] };
      const fee = commissionOf(fill, v.qty, u.pointValue * conv, costs);
      const [tr] = await t
        .insert(schema.tradingTrade)
        .values({
          workspaceId: ctx.workspaceId,
          createdBy: ctx.userId,
          accountId: account.id,
          source: "paper",
          instrument: v.instrument,
          market: meta.kind,
          side: v.side,
          openedAt: new Date(),
          entry: fill,
          stop: v.stop,
          target: v.target,
          qty: v.qty,
          pointValue: u.pointValue * conv,
          riskAmount: riskMoney == null ? null : money(riskMoney),
          fees: money(fee),
          ...journal,
        })
        .returning();
      await t
        .update(schema.tradingOrder)
        .set({ tradeId: tr?.id ?? null })
        .where(eq(schema.tradingOrder.id, o.id));
      await recordEvent(t, ctx, {
        type: "trading.orden_simulada",
        entityType: "trading_order",
        entityId: o.id,
        summary: `Operación simulada: ${v.side === "long" ? "compra" : "venta"} de ${v.qty} ${u.unit} de ${meta.label}`,
      });
      return { status: "ejecutada" as const, orderId: o.id, tradeId: tr?.id ?? null, reasons: [], warnings: check.warnings, priceSource: ref.source };
    });
  }
  // El diario de entrada queda en la orden y pasa a la operación cuando se ejecute.
  const [o] = await getDb()
    .insert(schema.tradingOrder)
    .values({ ...base, status: "pendiente", journal })
    .onConflictDoNothing()
    .returning();
  await getDb().transaction((t) =>
    recordEvent(t, ctx, {
      type: "trading.orden_simulada",
      entityType: "trading_order",
      entityId: o?.id ?? null,
      summary: `Orden simulada pendiente en ${meta.label}`,
    }),
  );
  return { status: "pendiente", orderId: o?.id ?? null, tradeId: null, reasons: [], warnings: check.warnings, priceSource: ref.source };
}

export async function cancelOrder(ctx: Ctx, orderId: string) {
  assertCan(ctx, "update", "trading");
  const [o] = await getDb()
    .update(schema.tradingOrder)
    .set({ status: "cancelada" })
    .where(and(eq(schema.tradingOrder.id, orderId), eq(schema.tradingOrder.workspaceId, ctx.workspaceId), eq(schema.tradingOrder.status, "pendiente")))
    .returning();
  if (!o) throw notFound("La orden pendiente");
  return o;
}

/** Cambiar stop u objetivo de una posición abierta (queda registrado). */
export async function updateBrackets(ctx: Ctx, tradeId: string, raw: unknown) {
  assertCan(ctx, "update", "trading");
  const v = z.object({ stop: optNum, target: optNum }).parse(raw);
  const [tr] = await getDb()
    .select()
    .from(schema.tradingTrade)
    .where(and(eq(schema.tradingTrade.id, tradeId), scoped(schema.tradingTrade, ctx), eq(schema.tradingTrade.status, "abierta")));
  if (!tr || tr.source === "manual") throw notFound("La posición abierta");
  const p = orderProblem({ side: tr.side as "long" | "short", type: "market", price: null, stop: v.stop, target: v.target, qty: tr.qty }, tr.entry);
  if (p) throw validation(p);
  const movedAway = tr.stop != null && v.stop != null && (tr.side === "long" ? v.stop < tr.stop : v.stop > tr.stop);
  return getDb().transaction(async (t) => {
    const mistakes = movedAway && !tr.mistakes.includes("Moví el stop") ? [...tr.mistakes, "Moví el stop"] : tr.mistakes;
    const [row] = await t.update(schema.tradingTrade).set({ stop: v.stop, target: v.target, mistakes }).where(eq(schema.tradingTrade.id, tradeId)).returning();
    await recordEvent(t, ctx, {
      type: "trading.stop_cambiado",
      entityType: "trading_trade",
      entityId: tradeId,
      summary: movedAway ? "Alejó el stop de una posición simulada" : "Cambió stop u objetivo de una posición simulada",
      payload: { antes: { stop: tr.stop, target: tr.target }, despues: v },
    });
    return row;
  });
}

async function closeTrade(tradeId: string, exit: { t: number; price: number; kind: string }, meta: InstrumentMeta, costs: SimCosts, candles: Candle[]) {
  const [tr] = await getDb().select().from(schema.tradingTrade).where(eq(schema.tradingTrade.id, tradeId));
  if (tr?.status !== "abierta") return null;
  const side = tr.side as "long" | "short";
  const gross = pnlOf({ side, entry: tr.entry, exit: exit.price, qty: tr.qty, pointValue: tr.pointValue });
  const fee = Number(tr.fees) + commissionOf(exit.price, tr.qty, tr.pointValue, costs);
  const risk = tr.riskAmount == null ? null : Number(tr.riskAmount);
  const ex = excursions(side, tr.entry, candles, tr.openedAt.getTime(), exit.t);
  const [row] = await getDb()
    .update(schema.tradingTrade)
    .set({
      status: "cerrada",
      closedAt: new Date(exit.t),
      exit: exit.price,
      exitKind: exit.kind,
      pnl: money(gross),
      fees: money(fee),
      r: risk && risk > 0 ? (gross - fee) / risk : null,
      mae: ex.mae,
      mfe: ex.mfe,
    })
    .where(and(eq(schema.tradingTrade.id, tradeId), eq(schema.tradingTrade.status, "abierta")))
    .returning();
  void meta;
  return row ?? null;
}

/** Cerrar una posición en papel al precio actual (o, en el repaso, en la apertura de la vela siguiente). */
export async function closePosition(ctx: Ctx, tradeId: string) {
  assertCan(ctx, "update", "trading");
  const [tr] = await getDb()
    .select()
    .from(schema.tradingTrade)
    .where(and(eq(schema.tradingTrade.id, tradeId), scoped(schema.tradingTrade, ctx), eq(schema.tradingTrade.status, "abierta")));
  if (tr?.source !== "paper" || !tr.accountId) throw notFound("La posición abierta");
  const account = await getAccount(ctx, tr.accountId);
  const meta = await instrumentMeta(tr.instrument, ctx.workspaceId);
  if (!meta) throw notFound("El activo");
  const u = unitOf(meta) as Unit;
  const ref = await livePrice(meta, ctx);
  const costs = costsFor(account, meta, ref.last, u);
  const side = tr.side as "long" | "short";
  const px =
    ref.bid != null && ref.ask != null ? (side === "long" ? ref.bid - costs.slippage : ref.ask + costs.slippage) : withCosts(ref.last, side, "exit", costs);
  const row = await closeTrade(tr.id, { t: Date.now(), price: px, kind: "manual" }, meta, costs, []);
  await getDb().transaction((t) =>
    recordEvent(t, ctx, {
      type: "trading.posicion_cerrada",
      entityType: "trading_trade",
      entityId: tr.id,
      summary: `Cerró una posición simulada en ${meta.label}`,
    }),
  );
  return row;
}

/**
 * Revisa órdenes pendientes y posiciones abiertas de una cuenta en papel con las velas nuevas: ejecuta límites y stops
 * de entrada, y cierra por stop u objetivo (si una vela toca los dos, gana el stop).
 */
export async function processAccount(ctx: Ctx, accountId: string, opts: { until?: number } = {}) {
  const account = await getAccount(ctx, accountId);
  const pending = await getDb()
    .select()
    .from(schema.tradingOrder)
    .where(and(eq(schema.tradingOrder.accountId, accountId), eq(schema.tradingOrder.status, "pendiente")));
  const open = await getDb()
    .select()
    .from(schema.tradingTrade)
    .where(and(eq(schema.tradingTrade.accountId, accountId), eq(schema.tradingTrade.status, "abierta")));
  const instruments = [...new Set([...pending.map((o) => o.instrument), ...open.map((t) => t.instrument)])];
  let filled = 0;
  let closed = 0;
  for (const inst of instruments) {
    const meta = await instrumentMeta(inst, ctx.workspaceId);
    if (!meta) continue;
    const u = unitOf(meta);
    if (!u) continue;
    const since = Math.min(
      ...pending.filter((o) => o.instrument === inst).map((o) => o.createdAt.getTime()),
      ...open.filter((t) => t.instrument === inst).map((t) => t.openedAt.getTime()),
    );
    let candles: Candle[];
    if (account.kind === "replay") {
      const [rp] = await getDb().select().from(schema.tradingReplay).where(eq(schema.tradingReplay.accountId, accountId));
      if (!rp) continue;
      candles = await readBars(rp.seriesId, { from: since, until: opts.until ?? rp.cursorTs.getTime() });
    } else {
      const tf = simTf(meta);
      const d = await loadCandles(inst, tf, { workspaceId: ctx.workspaceId, limit: 5000 });
      candles = closedCandles(d).filter((k) => k.t > since - (d.tf === "1m" ? 60_000 : 0));
    }
    if (!candles.length) continue;
    const conv = (await quoteToUsd(u.quote)) ?? 1;
    const lastC = (candles[candles.length - 1] as Candle).c;
    const costs = costsFor(account, meta, lastC, u);
    for (const o of pending.filter((x) => x.instrument === inst)) {
      const f = findFill(
        { side: o.side as "long" | "short", type: o.type as "market" | "limit" | "stop", price: o.price, createdAt: o.createdAt.getTime() },
        candles,
      );
      if (!f) continue;
      const settings = await getSettings(ctx);
      if (settings.killSwitch) {
        await getDb().update(schema.tradingOrder).set({ status: "cancelada", rejectReason: "Freno de emergencia" }).where(eq(schema.tradingOrder.id, o.id));
        continue;
      }
      const fill = withCosts(f.mid, o.side as "long" | "short", "entry", costs);
      const riskMoney = riskOf({ side: o.side as "long" | "short", entry: fill, stop: o.stop, qty: o.qty, pointValue: u.pointValue, quoteToAccount: conv });
      const j = o.journal ?? {};
      await getDb().transaction(async (t) => {
        const [tr] = await t
          .insert(schema.tradingTrade)
          .values({
            workspaceId: ctx.workspaceId,
            createdBy: ctx.userId,
            accountId,
            replayId: o.replayId,
            source: account.kind === "replay" ? "replay" : "paper",
            instrument: inst,
            market: meta.kind,
            side: o.side,
            openedAt: new Date(f.t),
            entry: fill,
            stop: o.stop,
            target: o.target,
            qty: o.qty,
            pointValue: u.pointValue * conv,
            riskAmount: riskMoney == null ? null : money(riskMoney),
            fees: money(commissionOf(fill, o.qty, u.pointValue * conv, costs)),
            ...(j as object),
          })
          .returning();
        await t
          .update(schema.tradingOrder)
          .set({ status: "ejecutada", filledPrice: fill, filledAt: new Date(f.t), tradeId: tr?.id ?? null })
          .where(eq(schema.tradingOrder.id, o.id));
        if (tr) open.push(tr);
      });
      filled++;
    }
    for (const tr of open.filter((x) => x.instrument === inst && x.status === "abierta")) {
      // En papel se revisa desde la vela siguiente a la entrada (la de la entrada pudo moverse antes de entrar).
      const sinceT = account.kind === "replay" ? tr.openedAt.getTime() : tr.openedAt.getTime() + 1;
      const ex = findExit({ side: tr.side as "long" | "short", stop: tr.stop, target: tr.target, since: sinceT }, candles);
      if (!ex) continue;
      const px = withCosts(ex.mid, tr.side as "long" | "short", "exit", costs);
      const row = await closeTrade(tr.id, { t: ex.t, price: px, kind: ex.kind }, meta, costs, candles);
      if (row) {
        tr.status = "cerrada";
        closed++;
      }
    }
  }
  return { filled, closed };
}

// --- Diario ---

const MISTAKE_KEYS = TRADE_MISTAKES;

/** Fecha y hora cargada a mano: si no trae zona horaria, es hora de Argentina (UTC−3, sin horario de verano). */
export function arInstant(s: string): Date {
  const x = s.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(x)) return new Date(`${x}T00:00:00-03:00`);
  if (/(Z|[+-]\d{2}:?\d{2})$/.test(x)) return new Date(x);
  return new Date(`${x.length === 16 ? `${x}:00` : x}-03:00`);
}

export const journalInput = z.object({
  entryReason: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .transform((v) => v || null),
  exitReason: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .transform((v) => v || null),
  emotion: z.preprocess((v) => (v === "" ? null : v), z.enum(TRADE_EMOTIONS).nullable().optional()),
  confidence: z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.number().int().min(1).max(5).nullable().optional()),
  planFollowed: z.preprocess((v) => (v === "on" || v === "true" ? true : v === "false" ? false : v === "" ? null : v), z.boolean().nullable().optional()),
  mistakes: z.preprocess((v) => (typeof v === "string" ? v.split("|").filter(Boolean) : v), z.array(z.enum(MISTAKE_KEYS)).max(10).optional()),
  notes: z
    .string()
    .trim()
    .max(4000)
    .optional()
    .transform((v) => v || null),
  tf: z.preprocess((v) => (v === "" ? null : v), tfField.nullable().optional()),
});

/** Completar el diario de una operación (los precios y resultados no se tocan). */
export async function updateJournal(ctx: Ctx, tradeId: string, raw: unknown) {
  assertCan(ctx, "update", "trading");
  const v = journalInput.parse(raw);
  const patch = Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined));
  const [row] = await getDb()
    .update(schema.tradingTrade)
    .set(patch)
    .where(and(eq(schema.tradingTrade.id, tradeId), scoped(schema.tradingTrade, ctx)))
    .returning();
  if (!row) throw notFound("La operación");
  return row;
}

/** Registrar a mano una operación REAL hecha en otra plataforma (el sistema no ejecuta nada). */
export const manualTradeInput = z.object({
  instrument: instrumentField,
  side: z.enum(["long", "short"]),
  openedAt: z.string().min(10, "Poné la fecha de entrada"),
  closedAt: z.string().optional(),
  entry: z.preprocess((v) => (typeof v === "string" ? v.replace(",", ".") : v), z.coerce.number().positive("Poné el precio de entrada")),
  exit: optNum,
  stop: optNum,
  target: optNum,
  qty: z.preprocess((v) => (typeof v === "string" ? v.replace(",", ".") : v), z.coerce.number().positive("Poné la cantidad")),
  pointValue: z.preprocess((v) => (v === "" || v == null ? 1 : v), z.coerce.number().positive().max(1e7)),
  fees: z.preprocess((v) => (v === "" || v == null ? 0 : typeof v === "string" ? v.replace(",", ".") : v), z.coerce.number().min(0)),
});

export async function createManualTrade(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "create", "trading");
  const v = manualTradeInput.merge(journalInput).parse(raw);
  const meta = await instrumentMeta(v.instrument, ctx.workspaceId);
  if (!meta) throw validation("Ese activo no existe.");
  const opened = arInstant(v.openedAt);
  const closedAt = v.closedAt ? arInstant(v.closedAt) : null;
  if (Number.isNaN(opened.getTime())) throw validation("La fecha de entrada no es válida.");
  if (closedAt && (Number.isNaN(closedAt.getTime()) || closedAt < opened)) throw validation("La salida no puede ser antes de la entrada.");
  if (v.exit != null && !closedAt) throw validation("Si pusiste precio de salida, poné también la fecha de salida.");
  const side = v.side;
  const gross = v.exit != null ? pnlOf({ side, entry: v.entry, exit: v.exit, qty: v.qty, pointValue: v.pointValue }) : null;
  const risk = riskOf({ side, entry: v.entry, stop: v.stop, qty: v.qty, pointValue: v.pointValue });
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.tradingTrade)
      .values({
        workspaceId: ctx.workspaceId,
        createdBy: ctx.userId,
        source: "manual",
        instrument: v.instrument,
        market: meta.kind,
        side,
        tf: v.tf ?? null,
        openedAt: opened,
        closedAt,
        entry: v.entry,
        exit: v.exit,
        stop: v.stop,
        target: v.target,
        qty: v.qty,
        pointValue: v.pointValue,
        riskAmount: risk == null ? null : money(risk),
        pnl: gross == null ? null : money(gross),
        fees: money(v.fees),
        r: gross != null && risk ? (gross - v.fees) / risk : null,
        status: v.exit != null ? "cerrada" : "abierta",
        exitKind: v.exit != null ? "manual" : null,
        entryReason: v.entryReason,
        exitReason: v.exitReason,
        emotion: v.emotion ?? null,
        confidence: v.confidence ?? null,
        planFollowed: v.planFollowed ?? null,
        mistakes: v.mistakes ?? [],
        notes: v.notes,
      })
      .returning();
    if (!row) throw new Error("No se pudo registrar");
    await recordEvent(t, ctx, {
      type: "trading.operacion_real_registrada",
      entityType: "trading_trade",
      entityId: row.id,
      summary: `Registró una operación real en ${meta.label}`,
    });
    return row;
  });
}

/** Cerrar en el diario una operación real cargada a mano (precio y fecha que puso el dueño). */
export async function closeManualTrade(ctx: Ctx, tradeId: string, raw: unknown) {
  assertCan(ctx, "update", "trading");
  const v = z.object({ exit: z.coerce.number().positive("Poné el precio de salida"), closedAt: z.string().min(10), fees: optNum }).parse(raw);
  const [tr] = await getDb()
    .select()
    .from(schema.tradingTrade)
    .where(
      and(
        eq(schema.tradingTrade.id, tradeId),
        scoped(schema.tradingTrade, ctx),
        eq(schema.tradingTrade.source, "manual"),
        eq(schema.tradingTrade.status, "abierta"),
      ),
    );
  if (!tr) throw notFound("La operación abierta");
  const closedAt = arInstant(v.closedAt);
  if (Number.isNaN(closedAt.getTime()) || closedAt < tr.openedAt) throw validation("La fecha de salida no es válida.");
  const gross = pnlOf({ side: tr.side as "long" | "short", entry: tr.entry, exit: v.exit, qty: tr.qty, pointValue: tr.pointValue });
  const fees = Number(tr.fees) + (v.fees ?? 0);
  const risk = tr.riskAmount == null ? null : Number(tr.riskAmount);
  const [row] = await getDb()
    .update(schema.tradingTrade)
    .set({ status: "cerrada", exit: v.exit, closedAt, exitKind: "manual", pnl: money(gross), fees: money(fees), r: risk ? (gross - fees) / risk : null })
    .where(eq(schema.tradingTrade.id, tradeId))
    .returning();
  return row;
}

// --- Repaso del pasado ---

export const replayInput = z.object({
  instrument: instrumentField,
  tf: tfField,
  start: z.string().min(10, "Elegí desde cuándo"),
  capital: z.preprocess((v) => (v === "" || v == null ? 10_000 : v), z.coerce.number().positive().max(1e9)),
  challenge: z.preprocess((v) => (v === "" ? undefined : v), z.string().max(40).optional()),
  allowBack: z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean()).default(false),
});

export async function startReplay(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "create", "trading");
  const v = replayInput.parse(raw);
  const meta = await instrumentMeta(v.instrument, ctx.workspaceId);
  if (!meta) throw validation("Ese activo no existe.");
  if (!unitOf(meta)) throw validation(`${meta.label} no se puede operar (es un cierre publicado).`);
  if (!meta.tfs.includes(v.tf)) throw validation(`${meta.label} no tiene datos de esa temporalidad.`);
  // El repaso usa la serie en la temporalidad pedida (debe ser nativa: así el cursor avanza vela por vela sin armar nada).
  const data = await loadCandles(v.instrument, v.tf, { workspaceId: ctx.workspaceId, limit: 10 });
  if (data.sourceTf !== v.tf) throw validation(`Para repasar en ${v.tf} hace falta la serie nativa: probá con ${data.sourceTf}.`);
  const startMs = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(v.start) ? `${v.start}T00:00:00Z` : v.start);
  if (!Number.isFinite(startMs)) throw validation("La fecha no es válida.");
  const series = await seriesOf(ctx, v.instrument, v.tf);
  const before = await readBars(series.id, { until: startMs, limit: 200 });
  const [after] = await getDb()
    .select({ ts: schema.tradingBar.ts })
    .from(schema.tradingBar)
    .where(and(eq(schema.tradingBar.seriesId, series.id), gt(schema.tradingBar.ts, new Date(startMs))))
    .orderBy(desc(schema.tradingBar.ts))
    .limit(1);
  if (before.length < 50)
    throw validation("No hay al menos 50 velas antes de esa fecha para tener contexto. Elegí una fecha posterior o importá más historia.");
  if (!after) throw validation("No hay velas después de esa fecha para repasar.");
  const cursor = (before[before.length - 1] as Candle).t;
  const account = await createAccount(ctx, { name: `Repaso ${meta.label} ${v.tf}`, initialCapital: v.capital }, "replay");
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.tradingReplay)
      .values({
        workspaceId: ctx.workspaceId,
        createdBy: ctx.userId,
        seriesId: series.id,
        instrument: v.instrument,
        tf: v.tf,
        startTs: new Date(cursor),
        cursorTs: new Date(cursor),
        endTs: after.ts,
        accountId: account.id,
        challenge: v.challenge ?? null,
        allowBack: v.allowBack,
      })
      .returning();
    if (!row) throw new Error("No se pudo crear el repaso");
    await recordEvent(t, ctx, { type: "trading.repaso", entityType: "trading_replay", entityId: row.id, summary: `Empezó un repaso de ${meta.label} ${v.tf}` });
    return row;
  });
}

async function seriesOf(ctx: Ctx, instrument: string, tf: TfKey) {
  if (instrument.startsWith("csv:")) {
    const [s] = await getDb()
      .select()
      .from(schema.tradingSeries)
      .where(and(eq(schema.tradingSeries.id, instrument.slice(4)), eq(schema.tradingSeries.workspaceId, ctx.workspaceId)));
    if (!s) throw notFound("La serie");
    return s;
  }
  const [provider, symbol] = instrument.split(":");
  const [s] = await getDb()
    .select()
    .from(schema.tradingSeries)
    .where(eq(schema.tradingSeries.key, `pub|${provider}|${symbol}|${tf}`));
  if (!s) throw notFound("La serie");
  return s;
}

async function getReplay(ctx: Ctx, id: string) {
  const [r] = await getDb()
    .select()
    .from(schema.tradingReplay)
    .where(and(eq(schema.tradingReplay.id, id), scoped(schema.tradingReplay, ctx)));
  if (!r) throw notFound("El repaso");
  return r;
}

/** Lo que se ve del repaso: velas hasta el cursor y nada más. */
export async function replayView(ctx: Ctx, id: string) {
  assertCan(ctx, "read", "trading");
  const r = await getReplay(ctx, id);
  const candles = await readBars(r.seriesId, { until: r.cursorTs.getTime(), limit: 600 });
  const [a] = await getDb().select().from(schema.tradingAccount).where(eq(schema.tradingAccount.id, r.accountId));
  const trades = await getDb()
    .select()
    .from(schema.tradingTrade)
    .where(eq(schema.tradingTrade.accountId, r.accountId))
    .orderBy(asc(schema.tradingTrade.openedAt));
  const orders = await getDb()
    .select()
    .from(schema.tradingOrder)
    .where(and(eq(schema.tradingOrder.accountId, r.accountId), eq(schema.tradingOrder.status, "pendiente")));
  const state = a ? await accountState(a.id, Number(a.initialCapital), r.cursorTs.getTime()) : null;
  const [{ left } = { left: 0 }] = await getDb()
    .select({ left: sql<number>`count(*)::int` })
    .from(schema.tradingBar)
    .where(and(eq(schema.tradingBar.seriesId, r.seriesId), gt(schema.tradingBar.ts, r.cursorTs)));
  return { replay: r, candles, account: a, trades, orders, state, left };
}

/** Avanza n velas (o retrocede, si el repaso lo permite y no hay operaciones después del nuevo punto). */
export async function stepReplay(ctx: Ctx, id: string, n: number) {
  assertCan(ctx, "update", "trading");
  const r = await getReplay(ctx, id);
  if (r.status !== "en_curso") throw validation("El repaso ya terminó.");
  const steps = Math.max(-50, Math.min(200, Math.trunc(n)));
  if (steps === 0) return r;
  let cursor = r.cursorTs.getTime();
  if (steps > 0) {
    const next = await getDb()
      .select({ ts: schema.tradingBar.ts })
      .from(schema.tradingBar)
      .where(and(eq(schema.tradingBar.seriesId, r.seriesId), gt(schema.tradingBar.ts, r.cursorTs)))
      .orderBy(asc(schema.tradingBar.ts))
      .limit(steps);
    if (!next.length) throw validation("No hay más velas: terminá el repaso para ver el resultado.");
    cursor = (next[next.length - 1] as { ts: Date }).ts.getTime();
  } else {
    if (!r.allowBack) throw validation("Este repaso no permite volver atrás (se eligió así para no hacer trampa).");
    const prev = await readBars(r.seriesId, { until: cursor - 1, limit: -steps });
    const target = prev[0]?.t;
    if (target == null || target < r.startTs.getTime()) throw validation("No se puede volver antes del inicio del repaso.");
    const [after] = await getDb()
      .select({ id: schema.tradingTrade.id })
      .from(schema.tradingTrade)
      .where(and(eq(schema.tradingTrade.accountId, r.accountId), gt(schema.tradingTrade.openedAt, new Date(target))))
      .limit(1);
    if (after) throw validation("No se puede volver antes de una operación ya hecha.");
    cursor = target;
  }
  const [row] = await getDb()
    .update(schema.tradingReplay)
    .set({ cursorTs: new Date(cursor) })
    .where(eq(schema.tradingReplay.id, id))
    .returning();
  if (steps > 0) await processAccount(ctx, r.accountId, { until: cursor });
  return row;
}

export async function placeReplayOrder(ctx: Ctx, id: string, raw: unknown) {
  const r = await getReplay(ctx, id);
  if (r.status !== "en_curso") throw validation("El repaso ya terminó.");
  const input = { ...(raw as Record<string, unknown>), accountId: r.accountId, instrument: r.instrument, tf: r.tf };
  return placeOrder(ctx, input, { replay: { id: r.id, cursor: r.cursorTs.getTime() } });
}

/** Cerrar una posición del repaso: sale a la apertura de la vela siguiente (como cualquier orden a mercado). */
export async function closeReplayPosition(ctx: Ctx, id: string, tradeId: string) {
  const r = await getReplay(ctx, id);
  const [tr] = await getDb()
    .select()
    .from(schema.tradingTrade)
    .where(and(eq(schema.tradingTrade.id, tradeId), eq(schema.tradingTrade.accountId, r.accountId), eq(schema.tradingTrade.status, "abierta")));
  if (!tr) throw notFound("La posición abierta");
  const [next] = await getDb()
    .select()
    .from(schema.tradingBar)
    .where(and(eq(schema.tradingBar.seriesId, r.seriesId), gt(schema.tradingBar.ts, r.cursorTs)))
    .orderBy(asc(schema.tradingBar.ts))
    .limit(1);
  if (!next) throw validation("No hay más velas.");
  const meta = await instrumentMeta(r.instrument, ctx.workspaceId);
  const [a] = await getDb().select().from(schema.tradingAccount).where(eq(schema.tradingAccount.id, r.accountId));
  if (!meta || !a) throw notFound("El repaso");
  const u = unitOf(meta) as Unit;
  const costs = costsFor(a, meta, next.o, u);
  const candles = await readBars(r.seriesId, { from: tr.openedAt.getTime(), until: next.ts.getTime() });
  const px = withCosts(next.o, tr.side as "long" | "short", "exit", costs);
  const row = await closeTrade(tr.id, { t: next.ts.getTime(), price: px, kind: "manual" }, meta, costs, candles);
  await getDb().update(schema.tradingReplay).set({ cursorTs: next.ts }).where(eq(schema.tradingReplay.id, id));
  await processAccount(ctx, r.accountId, { until: next.ts.getTime() });
  return row;
}

async function finishReplay(ctx: Ctx, id: string, evaluate: (trades: (typeof schema.tradingTrade.$inferSelect)[], capital: number) => Record<string, unknown>) {
  assertCan(ctx, "update", "trading");
  const r = await getReplay(ctx, id);
  if (r.status === "terminada") return r;
  // Lo abierto se cierra al último cierre visto.
  const open = await getDb()
    .select()
    .from(schema.tradingTrade)
    .where(and(eq(schema.tradingTrade.accountId, r.accountId), eq(schema.tradingTrade.status, "abierta")));
  const meta = await instrumentMeta(r.instrument, ctx.workspaceId);
  const [a] = await getDb().select().from(schema.tradingAccount).where(eq(schema.tradingAccount.id, r.accountId));
  if (!meta || !a) throw notFound("El repaso");
  const [lastBar] = await readBars(r.seriesId, { until: r.cursorTs.getTime(), limit: 1 });
  if (lastBar) {
    const u = unitOf(meta) as Unit;
    const costs = costsFor(a, meta, lastBar.c, u);
    for (const tr of open) {
      const candles = await readBars(r.seriesId, { from: tr.openedAt.getTime(), until: lastBar.t });
      await closeTrade(tr.id, { t: lastBar.t, price: withCosts(lastBar.c, tr.side as "long" | "short", "exit", costs), kind: "fin" }, meta, costs, candles);
    }
  }
  await getDb()
    .update(schema.tradingOrder)
    .set({ status: "cancelada", rejectReason: "Fin del repaso" })
    .where(and(eq(schema.tradingOrder.accountId, r.accountId), eq(schema.tradingOrder.status, "pendiente")));
  const trades = await getDb()
    .select()
    .from(schema.tradingTrade)
    .where(eq(schema.tradingTrade.accountId, r.accountId))
    .orderBy(asc(schema.tradingTrade.openedAt));
  const result = evaluate(trades, Number(a.initialCapital));
  return getDb().transaction(async (t) => {
    const [row] = await t.update(schema.tradingReplay).set({ status: "terminada", result }).where(eq(schema.tradingReplay.id, id)).returning();
    await recordEvent(t, ctx, {
      type: "trading.repaso_terminado",
      entityType: "trading_replay",
      entityId: id,
      summary: `Terminó un repaso de ${meta.label} con ${trades.length} operaciones`,
    });
    return row;
  });
}

/** Procesa todas las cuentas en papel del workspace (al abrir pantallas y desde el worker). */
export async function processAllPaper(ctx: Ctx) {
  const accounts = await getDb()
    .select({ id: schema.tradingAccount.id })
    .from(schema.tradingAccount)
    .where(and(scoped(schema.tradingAccount, ctx), eq(schema.tradingAccount.kind, "paper")));
  if (!accounts.length) return { filled: 0, closed: 0 };
  const ids = accounts.map((a) => a.id);
  const [{ n } = { n: 0 }] = await getDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.tradingOrder)
    .where(and(inArray(schema.tradingOrder.accountId, ids), eq(schema.tradingOrder.status, "pendiente")));
  const [{ m } = { m: 0 }] = await getDb()
    .select({ m: sql<number>`count(*)::int` })
    .from(schema.tradingTrade)
    .where(and(inArray(schema.tradingTrade.accountId, ids), eq(schema.tradingTrade.status, "abierta")));
  if (!n && !m) return { filled: 0, closed: 0 };
  let filled = 0;
  let closed = 0;
  for (const id of ids) {
    const r = await processAccount(ctx, id);
    filled += r.filled;
    closed += r.closed;
  }
  return { filled, closed };
}

export { assertOwned };

/** Termina un repaso evaluando el desafío elegido (si hay) y el resumen de práctica. */
export async function finishReplayEvaluated(ctx: Ctx, id: string) {
  const { CHALLENGE_BY_KEY, practiceSummary } = await import("@agencyos/core/trading/academy");
  const r = await getReplay(ctx, id);
  return finishReplay(ctx, id, (trades, capital) => {
    const ct = trades.map((x) => ({
      side: x.side as "long" | "short",
      openedAt: x.openedAt.getTime(),
      closedAt: x.closedAt?.getTime() ?? null,
      pnl: x.pnl == null ? null : Number(x.pnl),
      fees: Number(x.fees),
      riskAmount: x.riskAmount == null ? null : Number(x.riskAmount),
      r: x.r,
      stop: x.stop,
      planFollowed: x.planFollowed,
      mistakes: x.mistakes,
      entryReason: x.entryReason,
    }));
    const ch = r.challenge ? CHALLENGE_BY_KEY.get(r.challenge) : undefined;
    return { summary: practiceSummary(ct, capital), challenge: ch ? { key: ch.key, name: ch.name, ...ch.evaluate(ct, capital) } : null };
  });
}
