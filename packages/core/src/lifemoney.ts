import { addDays, diffDays } from "./dates";

/**
 * Plata personal (docs/22 fase 5): objetivos de ahorro, simulador, «¿me lo puedo permitir?» y gastos inusuales.
 * Son proyecciones: trabajan con números (no con centavos) y siempre dicen de qué datos salen.
 */

const round = (n: number) => Math.round(n * 100) / 100;

// ---------------------------------------------------------------- objetivos de ahorro

export type SavingsGoalLite = { target: number; saved: number; startDate: string; dueDate: string | null };
export type SavingsPace = {
  pct: number;
  left: number;
  monthsLeft: number | null;
  perMonth: number | null;
  expectedPct: number | null;
  status: "done" | "ontrack" | "behind" | "late" | "nodate";
};

const monthsBetween = (from: string, to: string) => Math.max(0, diffDays(to, from) / 30.4375);

/** Ritmo de un objetivo: cuánto falta, cuánto por mes hasta la fecha y si vas atrasado (10 puntos de tolerancia). */
export function savingsPace(g: SavingsGoalLite, today: string): SavingsPace {
  const pct = g.target > 0 ? Math.min(100, Math.round((g.saved / g.target) * 100)) : 0;
  const left = Math.max(0, round(g.target - g.saved));
  if (left === 0) return { pct: 100, left: 0, monthsLeft: null, perMonth: null, expectedPct: null, status: "done" };
  if (!g.dueDate) return { pct, left, monthsLeft: null, perMonth: null, expectedPct: null, status: "nodate" };
  if (g.dueDate < today) return { pct, left, monthsLeft: 0, perMonth: left, expectedPct: 100, status: "late" };
  const monthsLeft = Math.round(monthsBetween(today, g.dueDate) * 10) / 10;
  const perMonth = round(left / Math.max(1, monthsLeft));
  const total = monthsBetween(g.startDate, g.dueDate);
  const expectedPct = total > 0 ? Math.min(100, Math.round((monthsBetween(g.startDate, today) / total) * 100)) : 100;
  return { pct, left, monthsLeft, perMonth, expectedPct, status: pct + 10 >= expectedPct ? "ontrack" : "behind" };
}

// ---------------------------------------------------------------- simulador

export type SimInput = { start: number; monthly: number; months?: number; returnPct?: number; inflationPct?: number };
export type SimPoint = { month: number; nominal: number; real: number; contributed: number };

/**
 * Ahorro mes a mes: saldo inicial + aporte fijo, con rendimiento mensual (por ej. un plazo fijo) y, para comparar, el
 * mismo saldo en pesos de hoy (descontando la inflación mensual que pongas). No promete nada: son tus supuestos.
 */
export function simulateSavings(i: SimInput): SimPoint[] {
  const months = Math.min(120, Math.max(1, Math.round(i.months ?? 24)));
  const r = (i.returnPct ?? 0) / 100;
  const inf = (i.inflationPct ?? 0) / 100;
  let bal = i.start;
  let contributed = i.start;
  let deflator = 1;
  const out: SimPoint[] = [{ month: 0, nominal: round(bal), real: round(bal), contributed: round(contributed) }];
  for (let m = 1; m <= months; m++) {
    bal = bal * (1 + r) + i.monthly;
    contributed += i.monthly;
    deflator *= 1 + inf;
    out.push({ month: m, nominal: round(bal), real: round(bal / deflator), contributed: round(contributed) });
  }
  return out;
}

/** Primer mes en que la simulación llega a `target` (nominal), o null si no llega en el horizonte. */
export const reachMonth = (series: SimPoint[], target: number) => series.find((p) => p.nominal >= target)?.month ?? null;

// ---------------------------------------------------------------- ¿me lo puedo permitir?

export type AffordInput = {
  price: number;
  /** 1 = contado; más = cuotas iguales. */
  installments: number;
  /** Promedios mensuales de los últimos meses completos (misma moneda que el precio). */
  avgIncome: number;
  avgExpense: number;
  /** Meses que entraron en el promedio (0 = no hay datos). */
  monthsOfData: number;
  /** Plata disponible hoy en tus cuentas personales. */
  liquid: number;
  /** Lo que tenés que pagar en los próximos 30 días (cuentas a pagar y suscripciones). */
  upcoming: number;
  /** Lo que querés apartar por mes para tus objetivos de ahorro. */
  savingsMonthly: number;
  /** Meses de gastos que querés tener de colchón. */
  cushionMonths?: number;
};
export type AffordVerdict = "yes" | "tight" | "no" | "unknown";
export type AffordResult = {
  verdict: AffordVerdict;
  headline: string;
  reasons: string[];
  monthly: number;
  freeMonthly: number | null;
  liquidAfter: number;
  cushionAfter: number | null;
};

const AR = (n: number) => `$ ${Math.round(n).toLocaleString("es-AR")}`;

/**
 * Regla simple y explicable: con lo que entra y sale por mes, lo que ya tenés comprometido y el colchón que querés
 * mantener. Sí = queda margen; ajustado = se puede pero te come el margen o el colchón; no = no alcanza.
 */
export function affordability(i: AffordInput): AffordResult {
  const n = Math.max(1, Math.round(i.installments));
  const monthly = round(i.price / n);
  const cushion = i.cushionMonths ?? 3;
  if (i.monthsOfData === 0) {
    const liquidAfter = round(i.liquid - i.upcoming - (n === 1 ? i.price : monthly));
    return {
      verdict: "unknown",
      headline: "No tengo tus ingresos y gastos para responder bien",
      reasons: [
        "Cargá tus movimientos del libro Personal en Finanzas (con 1 mes completo alcanza para empezar).",
        liquidAfter >= 0 ? `Con lo que tenés hoy (${AR(i.liquid)}) te alcanzaría para pagarlo.` : `Hoy tenés ${AR(i.liquid)}: no alcanza.`,
      ],
      monthly,
      freeMonthly: null,
      liquidAfter,
      cushionAfter: null,
    };
  }
  const free = round(i.avgIncome - i.avgExpense - i.savingsMonthly);
  const reasons: string[] = [];
  const pay = n === 1 ? i.price : monthly;
  const liquidAfter = round(i.liquid - i.upcoming - pay);
  const cushionAfter = i.avgExpense > 0 ? round(liquidAfter / i.avgExpense) : null;
  reasons.push(
    `En promedio (${i.monthsOfData} ${i.monthsOfData === 1 ? "mes" : "meses"}) entran ${AR(i.avgIncome)} y salen ${AR(i.avgExpense)} por mes${i.savingsMonthly ? `; apartás ${AR(i.savingsMonthly)} para tus objetivos` : ""}: te quedan ${AR(free)} libres.`,
  );
  if (i.upcoming) reasons.push(`En los próximos 30 días tenés ${AR(i.upcoming)} para pagar.`);
  let verdict: AffordVerdict;
  if (n === 1) {
    if (liquidAfter < 0) verdict = "no";
    else if (cushionAfter !== null && cushionAfter < cushion) verdict = "tight";
    else verdict = "yes";
    reasons.push(
      liquidAfter < 0
        ? `Pagándolo hoy te faltarían ${AR(-liquidAfter)}.`
        : `Después de pagarlo te quedarían ${AR(liquidAfter)}${cushionAfter !== null ? ` (${cushionAfter.toLocaleString("es-AR", { maximumFractionDigits: 1 })} meses de gastos; tu colchón ideal es ${cushion})` : ""}.`,
    );
    if (verdict !== "no" && free > 0) {
      const monthsToSave = Math.ceil(i.price / free);
      if (monthsToSave > 1) reasons.push(`Si lo juntás con lo que te sobra, son unos ${monthsToSave} meses.`);
    }
  } else {
    const share = free > 0 ? monthly / free : Number.POSITIVE_INFINITY;
    if (monthly > free || liquidAfter < 0) verdict = "no";
    else if (share > 0.5) verdict = "tight";
    else verdict = "yes";
    reasons.push(
      monthly > free
        ? `La cuota (${AR(monthly)}) es más de lo que te sobra por mes.`
        : `La cuota (${AR(monthly)} × ${n}) se lleva el ${Math.round(share * 100)} % de lo que te sobra por mes.`,
    );
    reasons.push("Para comparar cuotas contra contado con la inflación, usá ¿Conviene?.");
  }
  const headline = verdict === "yes" ? "Sí, con margen" : verdict === "tight" ? "Se puede, pero queda ajustado" : "Hoy no conviene";
  return { verdict, headline, reasons, monthly, freeMonthly: free, liquidAfter, cushionAfter };
}

// ---------------------------------------------------------------- gastos inusuales

export type ExpenseLite = { id: string; date: string; amount: number; categoryId: string | null; category: string; description: string | null };
export type UnusualExpense = ExpenseLite & { reason: string; typical: number };

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2;
};

/**
 * Gastos de los últimos `recentDays` que se salen de lo tuyo: un gasto 3 veces mayor que la mediana de su categoría
 * (con 5 gastos o más de historia), o una categoría que este mes ya pasó 1,5 veces su promedio de los 3 meses previos.
 */
export function unusualExpenses(all: ExpenseLite[], today: string, recentDays = 30) {
  const since = addDays(today, -recentDays);
  const recent = all.filter((e) => e.date > since && e.date <= today);
  const history = all.filter((e) => e.date <= since);
  const byCat = new Map<string, number[]>();
  for (const e of history) {
    const k = e.categoryId ?? "-";
    byCat.set(k, [...(byCat.get(k) ?? []), e.amount]);
  }
  const single: UnusualExpense[] = [];
  for (const e of recent) {
    const h = byCat.get(e.categoryId ?? "-") ?? [];
    if (h.length < 5) continue;
    const m = median(h);
    if (m > 0 && e.amount >= m * 3) single.push({ ...e, typical: round(m), reason: `${Math.round(e.amount / m)} veces lo habitual en ${e.category}` });
  }
  const month = today.slice(0, 7);
  const monthKey = (d: string) => d.slice(0, 7);
  const prevMonths = [1, 2, 3].map((k) => {
    const [y, m] = month.split("-").map(Number) as [number, number];
    const d = new Date(Date.UTC(y, m - 1 - k, 1));
    return d.toISOString().slice(0, 7);
  });
  const sums = new Map<string, Map<string, number>>();
  const names = new Map<string, string>();
  for (const e of all) {
    const k = e.categoryId ?? "-";
    names.set(k, e.category);
    const mk = monthKey(e.date);
    const inner = sums.get(k) ?? new Map<string, number>();
    inner.set(mk, (inner.get(mk) ?? 0) + e.amount);
    sums.set(k, inner);
  }
  const categories: { categoryId: string; category: string; thisMonth: number; avg: number; ratio: number }[] = [];
  for (const [k, inner] of sums) {
    const prev = prevMonths.map((p) => inner.get(p) ?? 0);
    if (prev.filter((v) => v > 0).length < 3) continue;
    const avg = prev.reduce((a, b) => a + b, 0) / 3;
    const now = inner.get(month) ?? 0;
    if (avg > 0 && now >= avg * 1.5)
      categories.push({ categoryId: k, category: names.get(k) ?? "", thisMonth: round(now), avg: round(avg), ratio: round(now / avg) });
  }
  return { single: single.sort((a, b) => b.amount / b.typical - a.amount / a.typical).slice(0, 8), categories: categories.sort((a, b) => b.ratio - a.ratio) };
}

// ---------------------------------------------------------------- patrimonio y compras

export const ASSET_KINDS = ["property", "vehicle", "valuable", "loan_given", "debt", "other"] as const;
export type AssetKind = (typeof ASSET_KINDS)[number];
export const ASSET_KIND_LABEL: Record<AssetKind, string> = {
  property: "Inmueble",
  vehicle: "Vehículo",
  valuable: "Objeto de valor",
  loan_given: "Plata que te deben",
  debt: "Deuda (préstamo, tarjeta)",
  other: "Otro",
};
export const isLiability = (k: string) => k === "debt";

export const PURCHASE_STATUS_LABEL = { thinking: "Pensándolo", bought: "Comprada", dropped: "Descartada" } as const;
/** Días de espera sugeridos antes de comprar algo no urgente (cuanto más caro respecto de lo que te sobra, más). */
export function coolingDays(price: number, freeMonthly: number | null) {
  if (!freeMonthly || freeMonthly <= 0) return 7;
  const r = price / freeMonthly;
  return r < 0.1 ? 0 : r < 0.5 ? 2 : r < 1 ? 7 : 30;
}
