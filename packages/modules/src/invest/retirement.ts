import { addDays, assertCan, type Ctx, closeAt, RETURN_SCENARIOS, todayAR, yearsToTarget } from "@agencyos/core";
import { capitalNeeded, type IncomeEvent, passiveIncome, retirementMonteCarlo, safeWithdrawalRate } from "@agencyos/core/retirement";
import { simulatorSeed } from "../market/queries";
import { loadFxSeries } from "../market/series";
import { getPlanning } from "./planning";
import { loadInvest } from "./queries";

export type ScenarioKey = (typeof RETURN_SCENARIOS)[number]["key"];

/** Lo que cobraste sin vender (dividendos, intereses y recompensas), en dólares al MEP del día. */
export async function incomeEvents(ctx: Ctx, opts: { since: string }): Promise<IncomeEvent[]> {
  assertCan(ctx, "read", "investment");
  const { assets, byAsset } = await loadInvest(ctx);
  const fx = assets.some((a) => a.currency === "ARS") ? await loadFxSeries("bolsa", addDays(opts.since, -10)) : [];
  const out: IncomeEvent[] = [];
  for (const a of assets)
    for (const t of byAsset.get(a.id) ?? []) {
      if (t.date < opts.since) continue;
      let amount = 0;
      if (t.kind === "dividend" || t.kind === "interest") amount = Number(t.amount ?? 0);
      else if (t.kind === "reward" && t.price) amount = (Number(t.quantity) * Number(t.price)) / a.pricePer;
      if (!(amount > 0)) continue;
      const rate = a.currency === "USD" ? 1 : closeAt(fx, t.date);
      if (rate) out.push({ day: t.date, usd: a.currency === "USD" ? amount : amount / rate, symbol: a.symbol });
    }
  return out;
}

/**
 * Todo lo de «Vivir de rentas»: lo que ya te pagan tus inversiones, cuánto necesitás para vivir de ellas, cuándo llegás
 * con tu ahorro actual y qué tan seguro es retirar con una regla fija o con barandas.
 */
export async function retirementView(ctx: Ctx, opts: { today?: string; scenario?: string } = {}) {
  assertCan(ctx, "read", "investment");
  const today = opts.today ?? todayAR();
  const [planning, seed, events] = await Promise.all([getPlanning(ctx), simulatorSeed(ctx, { today }), incomeEvents(ctx, { since: addDays(today, -400) })]);
  const scenario = RETURN_SCENARIOS.find((s) => s.key === opts.scenario) ?? (RETURN_SCENARIOS[1] as (typeof RETURN_SCENARIOS)[number]);
  const income = passiveIncome(events, today);
  const expense = planning.monthlyExpenseUsd;
  const inflation = planning.usdInflationPct / 100;
  const rate = planning.withdrawalPct / 100;
  const realReturn = (1 + scenario.annualReturn) / (1 + inflation) - 1;
  const target = expense ? capitalNeeded(expense, rate) : null;
  const rates = [0.03, 0.035, 0.04].map((r) => ({ rate: r, capital: expense ? capitalNeeded(expense, r) : null }));
  const base = { years: planning.horizonYears, annualReturn: scenario.annualReturn, annualVol: scenario.annualVol, inflation, runs: 1000 };
  const sims = target
    ? {
        fijo: retirementMonteCarlo({ ...base, capital: target, annualSpend: target * rate, rule: "fijo" }),
        barandas: retirementMonteCarlo({ ...base, capital: target, annualSpend: target * rate, rule: "barandas" }),
      }
    : null;
  const safe = {
    fijo: safeWithdrawalRate({ ...base, rule: "fijo", runs: 500 }),
    barandas: safeWithdrawalRate({ ...base, rule: "barandas", runs: 500 }),
  };
  return {
    today,
    planning,
    scenario,
    scenarios: RETURN_SCENARIOS,
    valueUsd: seed.valueUsd,
    monthlySavingUsd: seed.monthlyUsd,
    empty: seed.empty,
    income,
    /** Qué parte de tus gastos ya cubren los cobros pasivos del último año. */
    coverage: expense ? income.monthlyAvg / expense : null,
    /** Lo que tu cartera de hoy te daría por mes retirando a tu tasa. */
    sustainableMonthlyUsd: (seed.valueUsd * rate) / 12,
    target,
    progress: target ? Math.min(1, seed.valueUsd / target) : null,
    /** Años para llegar con tu ahorro actual (rendimiento real, en plata de hoy). */
    yearsToGoal: target
      ? seed.valueUsd >= target
        ? 0
        : yearsToTarget({ target, initial: seed.valueUsd, monthly: seed.monthlyUsd, annualReturn: realReturn })
      : null,
    realReturn,
    rates,
    sims,
    safe,
  };
}

export type RetirementView = Awaited<ReturnType<typeof retirementView>>;
