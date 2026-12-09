/**
 * Simulador de órdenes (puro). Lo usan la operación simulada con precios actuales y el repaso del pasado.
 * Reglas (las mismas que la prueba de estrategias, docs/TRADING_ENGINE.md):
 * - A mercado: se ejecuta en la apertura de la vela siguiente a la orden, ± medio spread ± deslizamiento.
 * - Límite: se ejecuta cuando el precio toca el nivel (si abre más allá, al precio de apertura, que es mejor).
 * - Stop de entrada: se ejecuta cuando el precio toca el nivel (si abre más allá, al precio de apertura, que es peor).
 * - Stop y objetivo de una posición: si en la misma vela se tocan los dos, se asume el stop (lo conservador).
 * - Nada usa velas posteriores al momento evaluado.
 */
import type { Candle } from "./candles";
import type { Side } from "./sizing";

export type OrderType = "market" | "limit" | "stop";
export const ORDER_TYPE_LABEL: Record<OrderType, string> = { market: "A mercado", limit: "Límite", stop: "Stop de entrada" };

export type SimCosts = {
  /** Spread total en precio (se paga medio al entrar y medio al salir). */
  spread: number;
  /** Deslizamiento por lado en precio. */
  slippage: number;
  /** Comisión fija por unidad y por lado. */
  commissionPerUnit: number;
  /** Comisión porcentual del nominal por lado. */
  commissionPct: number;
};

export const ZERO_COSTS: SimCosts = { spread: 0, slippage: 0, commissionPerUnit: 0, commissionPct: 0 };

export type SimOrder = { side: Side; type: OrderType; price: number | null; createdAt: number };

/** Precio con costos al entrar (compra paga más, venta recibe menos) o al salir (al revés). */
export function withCosts(mid: number, side: Side, leg: "entry" | "exit", c: SimCosts): number {
  const adverse = c.spread / 2 + c.slippage;
  const buying = (side === "long") === (leg === "entry");
  return buying ? mid + adverse : mid - adverse;
}

export const commissionOf = (price: number, qty: number, pointValue: number, c: SimCosts) =>
  Math.abs(qty) * c.commissionPerUnit + (c.commissionPct / 100) * Math.abs(qty) * price * pointValue;

/**
 * Busca la ejecución de una orden en las velas **posteriores** a su creación. Devuelve la vela y el precio (sin costos)
 * o null si todavía no se ejecutó.
 */
export function findFill(o: SimOrder, candles: Candle[]): { t: number; mid: number } | null {
  for (const k of candles) {
    if (k.t <= o.createdAt) continue;
    if (o.type === "market") return { t: k.t, mid: k.o };
    const p = o.price as number;
    const isLimit = o.type === "limit";
    const buy = o.side === "long";
    // Límite de compra y stop de venta se activan cuando el precio baja hasta el nivel; los otros, cuando sube.
    const triggersDown = isLimit === buy;
    if (triggersDown) {
      if (k.o <= p) return { t: k.t, mid: k.o };
      if (k.l <= p) return { t: k.t, mid: p };
    } else {
      if (k.o >= p) return { t: k.t, mid: k.o };
      if (k.h >= p) return { t: k.t, mid: p };
    }
  }
  return null;
}

export type ExitHit = { t: number; mid: number; kind: "stop" | "objetivo"; ambiguous: boolean };

/** Primer toque de stop u objetivo después de `since` (la vela de entrada cuenta: entró en su apertura). */
export function findExit(pos: { side: Side; stop: number | null; target: number | null; since: number }, candles: Candle[]): ExitHit | null {
  for (const k of candles) {
    if (k.t < pos.since) continue;
    const long = pos.side === "long";
    const stopHit = pos.stop != null && (long ? k.l <= pos.stop : k.h >= pos.stop);
    const tgtHit = pos.target != null && (long ? k.h >= pos.target : k.l <= pos.target);
    if (stopHit) {
      const s = pos.stop as number;
      const gapped = long ? k.o < s : k.o > s;
      return { t: k.t, mid: gapped ? k.o : s, kind: "stop", ambiguous: tgtHit };
    }
    if (tgtHit) {
      const g = pos.target as number;
      const gapped = long ? k.o > g : k.o < g;
      return { t: k.t, mid: gapped ? k.o : g, kind: "objetivo", ambiguous: false };
    }
  }
  return null;
}

/** Excursión máxima a favor y en contra (en precio) desde la entrada hasta `until` (inclusive). */
export function excursions(side: Side, entry: number, candles: Candle[], since: number, until: number) {
  let mfe = 0;
  let mae = 0;
  for (const k of candles) {
    if (k.t < since || k.t > until) continue;
    const fav = side === "long" ? k.h - entry : entry - k.l;
    const adv = side === "long" ? entry - k.l : k.h - entry;
    mfe = Math.max(mfe, fav);
    mae = Math.max(mae, adv);
  }
  return { mfe, mae };
}

/** Resultado de una posición en la moneda de la cuenta. `quoteToAccount` convierte la moneda cotizada (1 si es la misma). */
export function pnlOf(p: { side: Side; entry: number; exit: number; qty: number; pointValue: number; quoteToAccount?: number }) {
  const dir = p.side === "long" ? 1 : -1;
  return dir * (p.exit - p.entry) * p.qty * p.pointValue * (p.quoteToAccount ?? 1);
}

/** Riesgo en dinero hasta el stop (sin costos). */
export function riskOf(p: { side: Side; entry: number; stop: number | null; qty: number; pointValue: number; quoteToAccount?: number }) {
  if (p.stop == null) return null;
  return Math.abs(p.entry - p.stop) * p.qty * p.pointValue * (p.quoteToAccount ?? 1);
}

/** Validación de una orden antes de enviarla (stop del lado correcto, precio para límite/stop). */
export function orderProblem(
  o: { side: Side; type: OrderType; price: number | null; stop: number | null; target: number | null; qty: number },
  ref: number,
): string | null {
  if (!(o.qty > 0)) return "La cantidad tiene que ser mayor a cero.";
  if (o.type !== "market" && !(o.price != null && o.price > 0)) return "Poné el precio de la orden.";
  const entry = o.type === "market" ? ref : (o.price as number);
  if (o.type === "limit" && (o.side === "long" ? entry > ref : entry < ref))
    return o.side === "long" ? "Un límite de compra va por debajo del precio actual." : "Un límite de venta va por encima del precio actual.";
  if (o.type === "stop" && (o.side === "long" ? entry < ref : entry > ref))
    return o.side === "long" ? "Un stop de compra va por encima del precio actual." : "Un stop de venta va por debajo del precio actual.";
  if (o.stop != null && (o.side === "long" ? o.stop >= entry : o.stop <= entry))
    return o.side === "long" ? "En una compra el stop va por debajo de la entrada." : "En una venta el stop va por encima de la entrada.";
  if (o.target != null && (o.side === "long" ? o.target <= entry : o.target >= entry))
    return o.side === "long" ? "En una compra el objetivo va por encima de la entrada." : "En una venta el objetivo va por debajo de la entrada.";
  return null;
}
