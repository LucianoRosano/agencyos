/**
 * Tamaño de posición (puro). Forex con lotes y pips, futuros con tick y multiplicador reales, cripto por unidades.
 * Siempre se redondea **hacia abajo** (nunca se arriesga más de lo pedido) y se informa el riesgo real que queda.
 */
import { FUTURE_BY_ROOT, type FutureSpec, FX_BY_SYMBOL, FX_LOT } from "./instruments";

export type Side = "long" | "short";
export const SIDE_LABEL: Record<Side, string> = { long: "Compra (largo)", short: "Venta (corto)" };

export type SizingResult = {
  ok: boolean;
  problem: string | null;
  side: Side;
  riskBudget: number;
  /** Cantidad a operar en la unidad del mercado (lotes, contratos o unidades). */
  qty: number;
  unit: "lotes" | "contratos" | "unidades";
  /** Riesgo real con esa cantidad, incluidos costos estimados. */
  risk: number;
  riskPct: number;
  stopDistance: number;
  /** Distancia del stop en pips o ticks (según mercado). */
  stopSteps: number;
  stepLabel: "pips" | "ticks" | "precio";
  /** Valor de un pip o tick por unidad (lote o contrato), en la moneda de la cuenta. */
  stepValue: number | null;
  reward: number | null;
  rr: number | null;
  notes: string[];
};

function sideOf(entry: number, stop: number): Side | null {
  if (stop < entry) return "long";
  if (stop > entry) return "short";
  return null;
}

const floorTo = (x: number, step: number) => Math.floor(x / step + 1e-9) * step;

function base(entry: number, stop: number, balance: number, riskPct: number): { side: Side; budget: number } | string {
  if (!(entry > 0) || !(stop > 0)) return "Cargá precio de entrada y stop.";
  if (!(balance > 0)) return "Cargá el capital de la cuenta.";
  if (!(riskPct > 0) || riskPct > 100) return "El riesgo tiene que estar entre 0 y 100 %.";
  const side = sideOf(entry, stop);
  if (!side) return "El stop no puede ser igual a la entrada.";
  return { side, budget: (balance * riskPct) / 100 };
}

/**
 * Forex. `quoteToAccount`: cuántas unidades de la moneda de la cuenta vale 1 unidad de la moneda cotizada. Si la
 * cuenta es la cotizada, 1; si es la base, 1/precio (se calcula solo). En otro caso hay que pasarlo.
 */
export function sizeForex(p: {
  pair: string;
  balance: number;
  riskPct: number;
  entry: number;
  stop: number;
  target?: number | null;
  account: string;
  quoteToAccount?: number | null;
  /** Comisión por lote, ida y vuelta, en la moneda de la cuenta. */
  commissionPerLot?: number;
  lotStep?: number;
}): SizingResult {
  const fx = FX_BY_SYMBOL.get(p.pair.toUpperCase());
  const empty = (problem: string): SizingResult => ({
    ok: false,
    problem,
    side: "long",
    riskBudget: 0,
    qty: 0,
    unit: "lotes",
    risk: 0,
    riskPct: 0,
    stopDistance: 0,
    stopSteps: 0,
    stepLabel: "pips",
    stepValue: null,
    reward: null,
    rr: null,
    notes: [],
  });
  if (!fx) return empty("Par desconocido.");
  const b = base(p.entry, p.stop, p.balance, p.riskPct);
  if (typeof b === "string") return empty(b);
  let conv = p.quoteToAccount ?? null;
  if (p.account === fx.quote) conv = 1;
  else if (p.account === fx.base) conv = 1 / p.entry;
  if (!(conv && conv > 0)) return empty(`Para una cuenta en ${p.account} hace falta la cotización ${fx.quote}→${p.account}.`);
  const dist = Math.abs(p.entry - p.stop);
  const pips = dist / fx.pip;
  const pipValueLot = fx.pip * FX_LOT * conv;
  const commission = p.commissionPerLot ?? 0;
  const perLot = pips * pipValueLot + commission;
  const step = p.lotStep ?? 0.01;
  const lots = floorTo(b.budget / perLot, step);
  const notes: string[] = [`1 pip = ${fx.pip}; 1 lote = ${FX_LOT.toLocaleString("es-AR")} ${fx.base}.`];
  if (p.account !== fx.quote && p.account !== fx.base) notes.push(`Conversión ${fx.quote}→${p.account} cargada a mano: ${conv}.`);
  if (p.account === fx.base) notes.push("El valor del pip se convirtió al precio de entrada; cambia si el precio se mueve.");
  const risk = lots * perLot;
  const reward = p.target ? Math.abs(p.target - p.entry) * FX_LOT * conv * lots - lots * commission : null;
  const wrong = p.target != null && (b.side === "long" ? p.target <= p.entry : p.target >= p.entry);
  return {
    ok: lots > 0 && !wrong,
    problem: wrong ? "El objetivo está del lado equivocado de la entrada." : lots > 0 ? null : `Con ese stop ni ${step} lote entra en tu riesgo.`,
    side: b.side,
    riskBudget: b.budget,
    qty: Number(lots.toFixed(2)),
    unit: "lotes",
    risk,
    riskPct: (100 * risk) / p.balance,
    stopDistance: dist,
    stopSteps: pips,
    stepLabel: "pips",
    stepValue: pipValueLot,
    reward,
    rr: reward !== null && risk > 0 ? reward / risk : null,
    notes,
  };
}

/** Futuros: contratos enteros con el valor real del tick; costos por contrato (comisión ida y vuelta + deslizamiento en ticks). */
export function sizeFuture(p: {
  root: string;
  balance: number;
  riskPct: number;
  entry: number;
  stop: number;
  target?: number | null;
  commissionPerContract?: number;
  slippageTicks?: number;
  maxContracts?: number | null;
}): SizingResult {
  const spec: FutureSpec | undefined = FUTURE_BY_ROOT.get(p.root.toUpperCase());
  const empty = (problem: string): SizingResult => ({
    ok: false,
    problem,
    side: "long",
    riskBudget: 0,
    qty: 0,
    unit: "contratos",
    risk: 0,
    riskPct: 0,
    stopDistance: 0,
    stopSteps: 0,
    stepLabel: "ticks",
    stepValue: null,
    reward: null,
    rr: null,
    notes: [],
  });
  if (!spec) return empty("Contrato desconocido.");
  const b = base(p.entry, p.stop, p.balance, p.riskPct);
  if (typeof b === "string") return empty(b);
  const dist = Math.abs(p.entry - p.stop);
  const ticks = dist / spec.tick;
  const slip = (p.slippageTicks ?? 0) * spec.tickValue;
  const perContract = ticks * spec.tickValue + (p.commissionPerContract ?? 0) + slip;
  let n = Math.floor(b.budget / perContract + 1e-9);
  const notes = [`1 tick = ${spec.tick} = USD ${spec.tickValue}; 1 punto = USD ${spec.pointValue}.`];
  if (Math.abs(ticks - Math.round(ticks)) > 1e-6) notes.push("El stop no cae justo en un tick: la orden real se redondea al tick.");
  if (p.maxContracts && n > p.maxContracts) {
    n = p.maxContracts;
    notes.push(`Limitado por tu máximo de ${p.maxContracts} contratos.`);
  }
  if (n === 0 && spec.sibling) notes.push(`Probá con ${spec.sibling} (${FUTURE_BY_ROOT.get(spec.sibling)?.name}).`);
  const risk = n * perContract;
  const reward = p.target ? (Math.abs(p.target - p.entry) / spec.tick) * spec.tickValue * n - n * ((p.commissionPerContract ?? 0) + slip) : null;
  const wrong = p.target != null && (b.side === "long" ? p.target <= p.entry : p.target >= p.entry);
  return {
    ok: n > 0 && !wrong,
    problem: wrong ? "El objetivo está del lado equivocado de la entrada." : n > 0 ? null : "Con ese stop ni un contrato entra en tu riesgo.",
    side: b.side,
    riskBudget: b.budget,
    qty: n,
    unit: "contratos",
    risk,
    riskPct: (100 * risk) / p.balance,
    stopDistance: dist,
    stopSteps: ticks,
    stepLabel: "ticks",
    stepValue: spec.tickValue,
    reward,
    rr: reward !== null && risk > 0 ? reward / risk : null,
    notes,
  };
}

/** Cripto spot: unidades del activo con un paso mínimo; comisión en % del nocional por lado. */
export function sizeCrypto(p: {
  balance: number;
  riskPct: number;
  entry: number;
  stop: number;
  target?: number | null;
  feePct?: number;
  step?: number;
}): SizingResult {
  const empty = (problem: string): SizingResult => ({
    ok: false,
    problem,
    side: "long",
    riskBudget: 0,
    qty: 0,
    unit: "unidades",
    risk: 0,
    riskPct: 0,
    stopDistance: 0,
    stopSteps: 0,
    stepLabel: "precio",
    stepValue: null,
    reward: null,
    rr: null,
    notes: [],
  });
  const b = base(p.entry, p.stop, p.balance, p.riskPct);
  if (typeof b === "string") return empty(b);
  const fee = (p.feePct ?? 0.1) / 100;
  const dist = Math.abs(p.entry - p.stop);
  const perUnit = dist + fee * (p.entry + p.stop);
  const qty = floorTo(b.budget / perUnit, p.step ?? 0.00001);
  const risk = qty * perUnit;
  const reward = p.target ? qty * (Math.abs(p.target - p.entry) - fee * (p.entry + p.target)) : null;
  const notes = [`Comisión ${(fee * 100).toFixed(2)} % por lado incluida.`];
  if (b.side === "short") notes.push("En spot no se puede vender en corto sin préstamo: es solo un cálculo.");
  return {
    ok: qty > 0,
    problem: qty > 0 ? null : "El riesgo no alcanza para el paso mínimo.",
    side: b.side,
    riskBudget: b.budget,
    qty,
    unit: "unidades",
    risk,
    riskPct: (100 * risk) / p.balance,
    stopDistance: dist,
    stopSteps: dist,
    stepLabel: "precio",
    stepValue: null,
    reward,
    rr: reward !== null && risk > 0 ? reward / risk : null,
    notes,
  };
}

/**
 * Valor de un punto de precio por unidad de cantidad, en USD (para P&L): futuros = punto del contrato; Forex =
 * unidades del lote × conversión de la cotizada; cripto = 1.
 */
export function pointValueOf(symbol: string, price: number): { pointValue: number; unit: SizingResult["unit"]; minQty: number; qtyStep: number } {
  const s = symbol.toUpperCase();
  const fx = FX_BY_SYMBOL.get(s);
  if (fx) {
    const conv = fx.quote === "USD" ? 1 : fx.base === "USD" ? 1 / price : null;
    return { pointValue: FX_LOT * (conv ?? 1), unit: "lotes", minQty: 0.01, qtyStep: 0.01 };
  }
  const root = s.replace(/[FGHJKMNQUVXZ]\d{1,4}$/, "");
  const spec = FUTURE_BY_ROOT.get(s) ?? FUTURE_BY_ROOT.get(root);
  if (spec) return { pointValue: spec.pointValue, unit: "contratos", minQty: 1, qtyStep: 1 };
  return { pointValue: 1, unit: "unidades", minQty: 0.00001, qtyStep: 0.00001 };
}
