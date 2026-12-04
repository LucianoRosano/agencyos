/**
 * «¿Conviene?»: cuentas para decidir una venta, una compra, cuotas o contado, o un negocio nuevo.
 * Puro y seguro para el cliente (la pantalla recalcula en vivo con estas mismas funciones).
 *
 * Son estimaciones para pensar, no dinero registrado: se calculan con números de punto flotante y se muestran
 * redondeados. Cada resultado trae un veredicto («Conviene», «Con dudas», «No conviene») y los motivos en palabras.
 */
import { type Currency, formatMoney } from "./money";

export const DECISION_KINDS = ["sale", "purchase", "installments", "business"] as const;
export type DecisionKind = (typeof DECISION_KINDS)[number];

export type VerdictLevel = "good" | "doubt" | "bad";
export type Verdict = { level: VerdictLevel; title: string; reasons: string[] };
export type Metric = { key: string; label: string; value: string; hint?: string; tone?: "good" | "bad" | "neutral" };
export type DecisionResult = { verdict: Verdict; metrics: Metric[]; table?: { head: string[]; rows: string[][] } };

/** Número desde un campo escrito a la argentina («1.500,50», «12,5», «0.5»). Vacío o inválido → 0. */
export function num(v: unknown): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  if (typeof v !== "string") return 0;
  let s = v.trim().replace(/US\$|\s|\$|%/g, "");
  if (!s) return 0;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

const money = (n: number, c: string) => {
  if (!Number.isFinite(n)) return "—";
  const abs = Math.abs(n);
  const s = formatMoney(abs.toFixed(2), c as Currency, { decimals: abs < 1000 });
  return n < 0 ? `−${s}` : s;
};
const pct = (n: number, d = 1) => (Number.isFinite(n) ? `${n.toLocaleString("es-AR", { minimumFractionDigits: d, maximumFractionDigits: d })} %` : "—");
const int = (n: number) => (Number.isFinite(n) ? Math.round(n).toLocaleString("es-AR") : "—");
const months = (n: number) => {
  if (!Number.isFinite(n)) return "nunca";
  const m = Math.ceil(n * 10) / 10;
  if (m < 1) return "menos de 1 mes";
  const whole = Math.ceil(m);
  return whole >= 24 ? `${(whole / 12).toLocaleString("es-AR", { maximumFractionDigits: 1 })} años` : `${whole} ${whole === 1 ? "mes" : "meses"}`;
};

/** Tasa anual nominal (%) → tasa mensual efectiva. */
export const monthlyRate = (annualPct: number) => Math.max(annualPct, 0) / 100 / 12;

/** Valor actual neto de flujos mensuales (t = 0 es hoy). */
export function npv(rateMonthly: number, flows: number[]): number {
  return flows.reduce((s, f, t) => s + f / (1 + rateMonthly) ** t, 0);
}

/** Tasa interna de retorno mensual por bisección (null si no hay cambio de signo). */
export function irrMonthly(flows: number[]): number | null {
  if (!flows.some((f) => f < 0) || !flows.some((f) => f > 0)) return null;
  let lo = -0.99;
  let hi = 10;
  const f = (r: number) => npv(r, flows);
  let flo = f(lo);
  if (Math.sign(flo) === Math.sign(f(hi))) return null;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    const fm = f(mid);
    if (Math.abs(fm) < 1e-7) return mid;
    if (Math.sign(fm) === Math.sign(flo)) {
      lo = mid;
      flo = fm;
    } else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Mes (1…) en que lo acumulado vuelve a cero o más, o null si no se recupera. */
export function paybackMonth(flows: number[]): number | null {
  let acc = 0;
  for (let t = 0; t < flows.length; t++) {
    acc += flows[t] ?? 0;
    if (t > 0 && acc >= 0) return t;
  }
  return null;
}

// --- Pros y contras (para pensar más allá de los números) ---

export type ProCon = { text: string; kind: "pro" | "con"; weight: number };

export function proConScore(items: ProCon[]) {
  const pro = items.filter((i) => i.kind === "pro").reduce((s, i) => s + i.weight, 0);
  const con = items.filter((i) => i.kind === "con").reduce((s, i) => s + i.weight, 0);
  return { pro, con, balance: pro - con };
}

// --- 1. Vender un producto o servicio: ¿el precio deja ganancia? ---

export type SaleInput = {
  price: string;
  unitCost: string;
  shipping: string;
  platformPct: string;
  taxPct: string;
  hoursPerUnit: string;
  hourValue: string;
  fixedMonthly: string;
  unitsPerMonth: string;
  targetMarginPct: string;
};

export function evaluateSale(i: Partial<SaleInput>, currency: string): DecisionResult {
  const price = num(i.price);
  const feesPct = num(i.platformPct) + num(i.taxPct);
  const fees = (price * feesPct) / 100;
  const labor = num(i.hoursPerUnit) * num(i.hourValue);
  const variable = num(i.unitCost) + num(i.shipping) + labor;
  const contribution = price - fees - variable;
  const margin = price > 0 ? (contribution / price) * 100 : 0;
  const units = num(i.unitsPerMonth);
  const fixed = num(i.fixedMonthly);
  const monthly = contribution * units - fixed;
  const breakEven = contribution > 0 ? Math.ceil(fixed / contribution) : Number.POSITIVE_INFINITY;
  const target = i.targetMarginPct === undefined || i.targetMarginPct === "" ? 30 : num(i.targetMarginPct);
  const denom = 1 - feesPct / 100 - target / 100;
  const minPrice = denom > 0 ? variable / denom : Number.POSITIVE_INFINITY;

  const reasons: string[] = [];
  let level: VerdictLevel;
  if (price <= 0) {
    level = "doubt";
    reasons.push("Cargá el precio de venta para ver si conviene.");
  } else if (contribution <= 0) {
    level = "bad";
    reasons.push(`Cada venta te deja ${money(contribution, currency)}: el precio no cubre los costos, comisiones e impuestos.`);
  } else {
    reasons.push(`Cada venta te deja ${money(contribution, currency)} limpios (${pct(margin)} del precio).`);
    if (margin >= target && monthly >= 0) level = "good";
    else level = "doubt";
    if (margin < target)
      reasons.push(`El margen está por debajo del ${pct(target, 0)} que buscás: para llegar, el precio tendría que ser ${money(minPrice, currency)}.`);
  }
  if (price > 0 && contribution > 0 && fixed > 0) {
    reasons.push(`Necesitás vender ${int(breakEven)} por mes para cubrir los ${money(fixed, currency)} de costos fijos.`);
    if (units > 0 && units < breakEven) {
      level = level === "good" ? "doubt" : level;
      reasons.push(`Con ${int(units)} por mes no llegás: perdés ${money(-monthly, currency)} por mes.`);
    }
  }
  if (labor > 0) reasons.push(`Tu tiempo cuenta como costo: ${money(labor, currency)} por unidad.`);
  return {
    verdict: { level, title: TITLE[level], reasons },
    metrics: [
      { key: "contribution", label: "Ganancia por venta", value: money(contribution, currency), tone: contribution > 0 ? "good" : "bad" },
      { key: "margin", label: "Margen", value: pct(margin), tone: margin >= target ? "good" : "bad", hint: `Objetivo ${pct(target, 0)}` },
      {
        key: "monthly",
        label: "Resultado del mes",
        value: units > 0 || fixed > 0 ? money(monthly, currency) : "—",
        tone: monthly >= 0 ? "good" : "bad",
        hint: units > 0 ? `${int(units)} ventas − costos fijos` : "Cargá cuántas vendés por mes",
      },
      { key: "breakEven", label: "Punto de equilibrio", value: Number.isFinite(breakEven) ? `${int(breakEven)} por mes` : "—" },
      { key: "minPrice", label: `Precio para ${pct(target, 0)} de margen`, value: Number.isFinite(minPrice) ? money(minPrice, currency) : "—" },
      { key: "fees", label: "Comisiones e impuestos", value: money(fees, currency), hint: pct(feesPct) },
    ],
  };
}

// --- 2. Comprar algo para el negocio (equipo, software, curso): ¿se paga solo? ---

export type PurchaseInput = {
  price: string;
  lifeMonths: string;
  monthlyBenefit: string;
  monthlyCost: string;
  residualValue: string;
  oppRatePct: string;
};

export function evaluatePurchase(i: Partial<PurchaseInput>, currency: string): DecisionResult {
  const price = num(i.price);
  const life = Math.max(1, Math.round(num(i.lifeMonths) || 12));
  const net = num(i.monthlyBenefit) - num(i.monthlyCost);
  const residual = num(i.residualValue);
  const r = monthlyRate(num(i.oppRatePct));
  const flows = [-price, ...Array.from({ length: life }, (_, t) => net + (t === life - 1 ? residual : 0))];
  const value = npv(r, flows);
  const payback = net > 0 ? price / net : Number.POSITIVE_INFINITY;
  const total = net * life + residual - price;
  const roi = price > 0 ? (total / price) * 100 : 0;
  const reasons: string[] = [];
  let level: VerdictLevel;
  if (price <= 0) {
    level = "doubt";
    reasons.push("Cargá el precio para ver si conviene.");
  } else if (net <= 0) {
    level = "bad";
    reasons.push("No te devuelve plata: lo que ahorrás o ganás por mes no supera lo que cuesta mantenerlo.");
  } else if (payback > life) {
    level = "bad";
    reasons.push(`Se paga en ${months(payback)}, pero dura ${months(life)}: no llega a recuperarse.`);
  } else {
    reasons.push(`Se paga solo en ${months(payback)} y dura ${months(life)}.`);
    if (value > 0) {
      level = "good";
      reasons.push(`Rinde más que dejar la plata al ${pct(num(i.oppRatePct), 0)} anual: gana ${money(value, currency)} de hoy.`);
    } else {
      level = "doubt";
      reasons.push(`Se recupera, pero rinde menos que dejar la plata al ${pct(num(i.oppRatePct), 0)} anual (${money(value, currency)} de hoy).`);
    }
  }
  return {
    verdict: { level, title: TITLE[level], reasons },
    metrics: [
      { key: "payback", label: "Se paga en", value: months(payback), tone: payback <= life ? "good" : "bad" },
      { key: "net", label: "Te deja por mes", value: money(net, currency), tone: net > 0 ? "good" : "bad" },
      { key: "total", label: `Resultado en ${months(life)}`, value: money(total, currency), tone: total >= 0 ? "good" : "bad", hint: `ROI ${pct(roi, 0)}` },
      {
        key: "npv",
        label: "Valor de hoy (VAN)",
        value: money(value, currency),
        tone: value >= 0 ? "good" : "bad",
        hint: `Contra ${pct(num(i.oppRatePct), 0)} anual`,
      },
    ],
  };
}

// --- 3. ¿Cuotas o contado? ---

export type InstallmentsInput = {
  cashPrice: string;
  count: string;
  installment: string;
  ratePct: string;
  firstNow: string;
};

export function evaluateInstallments(i: Partial<InstallmentsInput>, currency: string): DecisionResult {
  const cash = num(i.cashPrice);
  const n = Math.max(1, Math.round(num(i.count) || 1));
  const q = num(i.installment);
  const rm = Math.max(num(i.ratePct), 0) / 100;
  const firstNow = i.firstNow === "on" || i.firstNow === "true";
  const nominal = q * n;
  const flows = Array.from({ length: n }, (_, k) => k + (firstNow ? 0 : 1));
  const pv = flows.reduce((s, t) => s + q / (1 + rm) ** t, 0);
  const diff = cash - pv;
  // Tasa implícita (TEM) de financiación: la que iguala las cuotas al contado.
  const implied = cash > 0 && q > 0 ? irrMonthly([-(cash - (firstNow ? q : 0)), ...Array.from({ length: firstNow ? n - 1 : n }, () => q)]) : null;
  const reasons: string[] = [];
  let level: VerdictLevel;
  if (cash <= 0 || q <= 0) {
    level = "doubt";
    reasons.push("Cargá el precio de contado y el valor de la cuota.");
  } else {
    reasons.push(
      `En cuotas pagás ${money(nominal, currency)} en total (${n} de ${money(q, currency)}), ${pct(((nominal - cash) / cash) * 100)} más que de contado.`,
    );
    reasons.push(`Con ${pct(rm * 100)} mensual (inflación o lo que rinde tu plata), esas cuotas valen hoy ${money(pv, currency)}.`);
    if (Math.abs(diff) < cash * 0.01) {
      level = "doubt";
      reasons.push("Da prácticamente lo mismo: elegí por comodidad.");
    } else if (diff > 0) {
      level = "good";
      reasons.push(`Conviene en cuotas: ahorrás ${money(diff, currency)} de hoy.`);
    } else {
      level = "bad";
      reasons.push(`Conviene de contado: las cuotas te cuestan ${money(-diff, currency)} de hoy de más.`);
    }
  }
  const title = level === "good" ? "Conviene en cuotas" : level === "bad" ? "Conviene de contado" : cash > 0 && q > 0 ? "Da lo mismo" : "Faltan datos";
  return {
    verdict: { level, title, reasons },
    metrics: [
      { key: "nominal", label: "Total en cuotas", value: money(nominal, currency) },
      { key: "pv", label: "Cuotas a valor de hoy", value: money(pv, currency), tone: pv <= cash ? "good" : "bad" },
      { key: "diff", label: "Diferencia de hoy", value: money(diff, currency), tone: diff >= 0 ? "good" : "bad", hint: "Positivo: ganás con cuotas" },
      {
        key: "tem",
        label: "Interés de las cuotas",
        value:
          implied === null ? "—" : Math.abs(implied) < 0.00005 ? "Sin interés" : implied < 0 ? "Más barato que contado" : `${pct(implied * 100, 2)} mensual`,
        hint: "Comparalo con la inflación",
      },
    ],
  };
}

// --- 4. Un negocio o proyecto nuevo: inversión, ingresos y costos mensuales ---

export type BusinessInput = {
  investment: string;
  monthlyRevenue: string;
  monthlyCosts: string;
  growthPct: string;
  horizon: string;
  ratePct: string;
  hoursPerMonth: string;
  hourValue: string;
};

function businessFlows(i: Partial<BusinessInput>, revenueFactor: number) {
  const horizon = Math.min(120, Math.max(1, Math.round(num(i.horizon) || 12)));
  const rev = num(i.monthlyRevenue) * revenueFactor;
  const g = num(i.growthPct) / 100;
  const cost = num(i.monthlyCosts) + num(i.hoursPerMonth) * num(i.hourValue);
  return [-num(i.investment), ...Array.from({ length: horizon }, (_, t) => rev * (1 + g) ** t - cost)];
}

export function evaluateBusiness(i: Partial<BusinessInput>, currency: string): DecisionResult {
  const r = monthlyRate(num(i.ratePct));
  const base = businessFlows(i, 1);
  const low = businessFlows(i, 0.7);
  const high = businessFlows(i, 1.2);
  const horizon = base.length - 1;
  const vBase = npv(r, base);
  const vLow = npv(r, low);
  const vHigh = npv(r, high);
  const irr = irrMonthly(base);
  const irrAnnual = irr === null ? null : ((1 + irr) ** 12 - 1) * 100;
  const pay = paybackMonth(base);
  const profit = base.slice(1).reduce((s, f) => s + f, 0) + (base[0] ?? 0);
  const first = base[1] ?? 0;
  const labor = num(i.hoursPerMonth) * num(i.hourValue);
  const reasons: string[] = [];
  let level: VerdictLevel;
  if (num(i.monthlyRevenue) <= 0) {
    level = "doubt";
    reasons.push("Cargá cuánto esperás facturar por mes.");
  } else {
    reasons.push(
      first >= 0
        ? `El primer mes deja ${money(first, currency)}.`
        : `El primer mes pierde ${money(-first, currency)}: hace falta que crezca para cubrir los costos.`,
    );
    reasons.push(pay === null ? `En ${months(horizon)} no recuperás la inversión.` : `Recuperás la inversión en ${months(pay)}.`);
    if (vBase > 0 && vLow >= 0) {
      level = "good";
      reasons.push(`Aguanta el escenario malo (30 % menos de ventas): sigue ganando ${money(vLow, currency)} de hoy.`);
    } else if (vBase > 0) {
      level = "doubt";
      reasons.push(`Es riesgoso: si vendés 30 % menos, perdés ${money(-vLow, currency)} de hoy.`);
    } else {
      level = "bad";
      reasons.push(`Rinde menos que dejar la plata al ${pct(num(i.ratePct), 0)} anual (${money(vBase, currency)} de hoy).`);
    }
    if (labor > 0) reasons.push(`Incluye tu tiempo: ${money(labor, currency)} por mes.`);
  }
  // Tabla del primer año por trimestre (o del horizonte si es más corto).
  const rows: string[][] = [];
  let acc = base[0] ?? 0;
  for (let t = 1; t <= horizon; t++) {
    acc += base[t] ?? 0;
    if (t % 3 === 0 || t === horizon) rows.push([`Mes ${t}`, money(base[t] ?? 0, currency), money(acc, currency)]);
    if (rows.length >= 8) break;
  }
  return {
    verdict: { level, title: TITLE[level], reasons },
    metrics: [
      { key: "npv", label: "Valor de hoy (VAN)", value: money(vBase, currency), tone: vBase >= 0 ? "good" : "bad", hint: `A ${months(horizon)}` },
      { key: "irr", label: "Rendimiento anual (TIR)", value: irrAnnual === null ? "—" : pct(irrAnnual, 0), tone: vBase >= 0 ? "good" : "bad" },
      { key: "payback", label: "Recuperás la inversión", value: pay === null ? "No llega" : months(pay), tone: pay === null ? "bad" : "good" },
      { key: "profit", label: `Ganancia en ${months(horizon)}`, value: money(profit, currency), tone: profit >= 0 ? "good" : "bad" },
      { key: "low", label: "Escenario malo (−30 %)", value: money(vLow, currency), tone: vLow >= 0 ? "good" : "bad" },
      { key: "high", label: "Escenario bueno (+20 %)", value: money(vHigh, currency), tone: vHigh >= 0 ? "good" : "bad" },
    ],
    table: { head: ["Período", "Resultado del mes", "Acumulado"], rows },
  };
}

const TITLE: Record<VerdictLevel, string> = { good: "Conviene", doubt: "Con dudas", bad: "No conviene" };

/** Calcula según el tipo. */
export function evaluateDecision(kind: DecisionKind, raw: Record<string, string>, currency: string): DecisionResult {
  const inputs = withDefaults(kind, raw);
  switch (kind) {
    case "sale":
      return evaluateSale(inputs, currency);
    case "purchase":
      return evaluatePurchase(inputs, currency);
    case "installments":
      return evaluateInstallments(inputs, currency);
    case "business":
      return evaluateBusiness(inputs, currency);
  }
}

/** Campos de cada tipo (orden, etiqueta, ayuda y valor por defecto). La pantalla y el PDF los usan igual. */
export type DecisionField = {
  key: string;
  label: string;
  hint?: string;
  suffix?: "money" | "%" | "meses" | "horas" | "unidades";
  def?: string;
  check?: boolean;
};

export const DECISION_FIELDS: Record<DecisionKind, DecisionField[]> = {
  sale: [
    { key: "price", label: "Precio de venta", suffix: "money" },
    { key: "unitCost", label: "Costo del producto o materiales", suffix: "money", hint: "Lo que te cuesta cada unidad" },
    { key: "shipping", label: "Envío o entrega", suffix: "money" },
    { key: "platformPct", label: "Comisión de la plataforma o del cobro", suffix: "%", hint: "Mercado Pago, Mercado Libre, tarjeta…" },
    { key: "taxPct", label: "Impuestos sobre la venta", suffix: "%", hint: "Ingresos brutos, monotributo proporcional…" },
    { key: "hoursPerUnit", label: "Horas tuyas por unidad", suffix: "horas" },
    { key: "hourValue", label: "Cuánto vale tu hora", suffix: "money" },
    { key: "fixedMonthly", label: "Costos fijos del mes", suffix: "money", hint: "Hosting, publicidad, alquiler…" },
    { key: "unitsPerMonth", label: "Ventas que esperás por mes", suffix: "unidades" },
    { key: "targetMarginPct", label: "Margen que buscás", suffix: "%", def: "30" },
  ],
  purchase: [
    { key: "price", label: "Precio", suffix: "money" },
    { key: "lifeMonths", label: "Cuánto te dura", suffix: "meses", def: "24" },
    { key: "monthlyBenefit", label: "Lo que ganás o ahorrás por mes", suffix: "money", hint: "Horas ahorradas × tu hora, ventas extra…" },
    { key: "monthlyCost", label: "Lo que cuesta mantenerlo por mes", suffix: "money", hint: "Suscripción, mantenimiento…" },
    { key: "residualValue", label: "Lo que valdría al final (reventa)", suffix: "money" },
    { key: "oppRatePct", label: "Lo que rinde tu plata si no la usás", suffix: "%", hint: "Tasa anual: plazo fijo, caución…", def: "30" },
  ],
  installments: [
    { key: "cashPrice", label: "Precio de contado", suffix: "money" },
    { key: "count", label: "Cantidad de cuotas", suffix: "unidades", def: "6" },
    { key: "installment", label: "Valor de cada cuota", suffix: "money" },
    {
      key: "ratePct",
      label: "Inflación o rendimiento mensual esperado",
      suffix: "%",
      hint: "Mensual. Si tu plata rinde o los precios suben, las cuotas pesan menos",
      def: "2",
    },
    { key: "firstNow", label: "La primera cuota se paga hoy", check: true },
  ],
  business: [
    { key: "investment", label: "Inversión inicial", suffix: "money" },
    { key: "monthlyRevenue", label: "Lo que esperás facturar por mes", suffix: "money" },
    { key: "monthlyCosts", label: "Costos del mes", suffix: "money", hint: "Fijos y variables" },
    { key: "growthPct", label: "Crecimiento mensual de las ventas", suffix: "%", def: "0" },
    { key: "horizon", label: "Plazo para evaluarlo", suffix: "meses", def: "12" },
    { key: "ratePct", label: "Lo que rinde tu plata si no la usás", suffix: "%", hint: "Tasa anual", def: "30" },
    { key: "hoursPerMonth", label: "Horas tuyas por mes", suffix: "horas" },
    { key: "hourValue", label: "Cuánto vale tu hora", suffix: "money" },
  ],
};

/** Lo que se deja vacío toma el valor de ejemplo (el gris del campo): la pantalla, el guardado y el PDF calculan igual. */
export function withDefaults(kind: DecisionKind, raw: Record<string, string> | null | undefined): Record<string, string> {
  const out: Record<string, string> = { ...(raw ?? {}) };
  for (const f of DECISION_FIELDS[kind] ?? []) if (!f.check && f.def !== undefined && !(out[f.key] ?? "").trim()) out[f.key] = f.def;
  return out;
}
