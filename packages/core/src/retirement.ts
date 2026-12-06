/**
 * Vivir de rentas: cuánto se puede sacar por año de una cartera sin que se termine, con dos formas de retirar.
 *
 * - **Fijo** (la «regla del 4 %» de Bengen, 1994): el primer año sacás un porcentaje del capital y después lo mismo
 *   ajustado por inflación, pase lo que pase con el mercado.
 * - **Con barandas** (guardrails de Guyton y Klinger, 2006): si la tasa de retiro del año supera en 20 % a la inicial
 *   (porque la cartera cayó), recortás 10 % el retiro; si queda 20 % por debajo (porque subió), lo subís 10 %. Además,
 *   después de un año con pérdida no se ajusta por inflación. Permite empezar con una tasa más alta con el mismo riesgo,
 *   a cambio de aceptar recortes.
 *
 * Funciones puras y deterministas (semilla fija): mismos datos → mismo resultado.
 */

export type WithdrawalRule = "fijo" | "barandas";

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const quantile = (xs: number[], k: number) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.floor(k * (s.length - 1))))] as number;
};

export type RetirementInput = {
  /** Capital al empezar a retirar (US$). */
  capital: number;
  /** Retiro del primer año (US$). */
  annualSpend: number;
  years: number;
  /** Rendimiento nominal anual esperado (fracción, p. ej. 0,07). */
  annualReturn: number;
  /** Volatilidad anual (fracción). */
  annualVol: number;
  /** Inflación anual en dólares (fracción). */
  inflation: number;
  rule: WithdrawalRule;
  runs?: number;
  seed?: number;
};

export type RetirementResult = {
  rule: WithdrawalRule;
  /** Proporción de caminos en los que la plata alcanzó todos los años. */
  success: number;
  /** Capital al final, en plata de hoy: caso malo (10 % peor), del medio y bueno. */
  endReal: { p10: number; p50: number; p90: number };
  /** Por año, el capital en plata de hoy (malo / medio / bueno). */
  rows: { year: number; p10: number; p50: number; p90: number }[];
  /** Retiro más bajo que te tocó en el año, en plata de hoy, en el caso malo (10 %) y del medio. */
  minSpendReal: { p10: number; p50: number };
  /** Proporción de caminos que tuvieron al menos un recorte (solo barandas). */
  cutShare: number;
  /** Año mediano en que se terminó la plata, entre los caminos que fallaron. */
  medianDepletionYear: number | null;
};

/**
 * Simula `runs` caminos de mercado (rendimientos anuales lognormales) y retira al principio de cada año.
 * Todo se informa en plata de hoy (descontando la inflación supuesta).
 */
export function retirementMonteCarlo(p: RetirementInput): RetirementResult {
  const runs = Math.max(100, Math.min(5000, Math.round(p.runs ?? 1000)));
  const years = Math.max(1, Math.min(70, Math.round(p.years)));
  const rnd = rng(p.seed ?? 11);
  const sigma = Math.sqrt(Math.log(1 + p.annualVol ** 2 / (1 + p.annualReturn) ** 2));
  const mu = Math.log(1 + p.annualReturn) - (sigma * sigma) / 2;
  const initialRate = p.capital > 0 ? p.annualSpend / p.capital : Number.POSITIVE_INFINITY;
  const byYear: number[][] = Array.from({ length: years + 1 }, () => []);
  const minSpends: number[] = [];
  const depleted: number[] = [];
  let ok = 0;
  let withCut = 0;
  for (let r = 0; r < runs; r++) {
    let v = p.capital;
    let spend = p.annualSpend;
    let prevReturn = 0;
    let deflator = 1;
    let minSpend = Number.POSITIVE_INFINITY;
    let failedAt: number | null = null;
    let cut = false;
    (byYear[0] as number[]).push(v);
    for (let y = 1; y <= years; y++) {
      if (y > 1) {
        if (p.rule === "fijo") spend *= 1 + p.inflation;
        else {
          // Regla de inflación: no se ajusta después de un año con pérdida.
          if (prevReturn >= 0) spend *= 1 + p.inflation;
          const rate = v > 0 ? spend / v : Number.POSITIVE_INFINITY;
          // Barandas: la de preservación de capital no se aplica en los últimos 15 años.
          if (rate > initialRate * 1.2 && years - y >= 15) {
            spend *= 0.9;
            cut = true;
          } else if (rate < initialRate * 0.8) spend *= 1.1;
        }
      }
      const take = Math.min(spend, Math.max(0, v));
      minSpend = Math.min(minSpend, take / deflator);
      v -= take;
      if (take + 1e-9 < spend && failedAt === null) failedAt = y;
      const u1 = Math.max(rnd(), 1e-12);
      const u2 = rnd();
      const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      const g = Math.exp(mu + sigma * z);
      prevReturn = g - 1;
      v *= g;
      deflator *= 1 + p.inflation;
      (byYear[y] as number[]).push(v / deflator);
    }
    if (failedAt === null) ok++;
    else depleted.push(failedAt);
    if (cut) withCut++;
    minSpends.push(Number.isFinite(minSpend) ? minSpend : 0);
  }
  const rows = byYear.map((xs, year) => ({ year, p10: quantile(xs, 0.1), p50: quantile(xs, 0.5), p90: quantile(xs, 0.9) }));
  const last = byYear[years] as number[];
  return {
    rule: p.rule,
    success: ok / runs,
    endReal: { p10: quantile(last, 0.1), p50: quantile(last, 0.5), p90: quantile(last, 0.9) },
    rows,
    minSpendReal: { p10: quantile(minSpends, 0.1), p50: quantile(minSpends, 0.5) },
    cutShare: p.rule === "barandas" ? withCut / runs : 0,
    medianDepletionYear: depleted.length ? quantile(depleted, 0.5) : null,
  };
}

/**
 * Tasa de retiro inicial más alta (en pasos de 0,1 %) con la que la plata alcanza en al menos `target` de los caminos.
 * Devuelve una fracción (0,038 = 3,8 %).
 */
export function safeWithdrawalRate(p: Omit<RetirementInput, "annualSpend" | "capital">, target = 0.9): number {
  let lo = 0.01;
  let hi = 0.12;
  const okAt = (rate: number) => retirementMonteCarlo({ ...p, capital: 1, annualSpend: rate, runs: p.runs ?? 600 }).success >= target;
  if (!okAt(lo)) return lo;
  if (okAt(hi)) return hi;
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2;
    if (okAt(mid)) lo = mid;
    else hi = mid;
  }
  return Math.floor(lo * 1000) / 1000;
}

/** Capital para vivir de rentas: gasto anual ÷ tasa de retiro. */
export const capitalNeeded = (monthlyExpense: number, withdrawalRate: number) => (withdrawalRate > 0 ? (monthlyExpense * 12) / withdrawalRate : 0);

export type IncomeEvent = { day: string; usd: number; symbol: string };

/**
 * Cobros pasivos de los últimos 12 meses por mes, y un estimado de los próximos 12 repitiendo lo cobrado el año pasado
 * en el mismo mes (como hacen los calendarios de dividendos): honesto y sin inventar, aunque no sabe de cambios de
 * dividendo ni de posiciones nuevas.
 */
export function passiveIncome(events: IncomeEvent[], today: string) {
  const ym = (d: string) => d.slice(0, 7);
  const addMonths = (m: string, k: number) => {
    const y = Number(m.slice(0, 4));
    const mo = Number(m.slice(5, 7)) - 1 + k;
    const yy = y + Math.floor(mo / 12);
    const mm = ((mo % 12) + 12) % 12;
    return `${yy}-${String(mm + 1).padStart(2, "0")}`;
  };
  const thisMonth = ym(today);
  const past = Array.from({ length: 12 }, (_, i) => addMonths(thisMonth, i - 11));
  const pastSet = new Set(past);
  const byMonth = new Map<string, number>(past.map((m) => [m, 0]));
  const bySymbol = new Map<string, number>();
  for (const e of events) {
    const m = ym(e.day);
    if (!pastSet.has(m) || e.day > today) continue;
    byMonth.set(m, (byMonth.get(m) ?? 0) + e.usd);
    bySymbol.set(e.symbol, (bySymbol.get(e.symbol) ?? 0) + e.usd);
  }
  const last12 = past.map((m) => ({ month: m, usd: byMonth.get(m) ?? 0 }));
  const total = last12.reduce((s, x) => s + x.usd, 0);
  // El mes en curso todavía no terminó: para el futuro, el mes que viene repite lo del mismo mes del año pasado.
  const next12 = Array.from({ length: 12 }, (_, i) => {
    const m = addMonths(thisMonth, i + 1);
    return { month: m, usd: byMonth.get(addMonths(m, -12)) ?? 0 };
  });
  return {
    last12,
    total,
    monthlyAvg: total / 12,
    next12,
    nextTotal: next12.reduce((s, x) => s + x.usd, 0),
    bySymbol: [...bySymbol.entries()].map(([symbol, usd]) => ({ symbol, usd })).sort((a, b) => b.usd - a.usd),
    paidMonths: last12.filter((x) => x.usd > 0).length,
  };
}
