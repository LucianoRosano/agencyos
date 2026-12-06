import { describe, expect, it } from "vitest";
import {
  closedTrades,
  journalInsights,
  journalStats,
  kellyFraction,
  lossStreakDrawdown,
  portfolioHeat,
  positionSize,
  type TradeForStats,
} from "../../packages/core/src/journal";
import {
  alignSeries,
  backtestPortfolio,
  backtestStats,
  covariance,
  minVarianceWeights,
  portfolioVol,
  riskContributions,
  riskParityWeights,
} from "../../packages/core/src/portfolio-backtest";
import { capitalNeeded, passiveIncome, retirementMonteCarlo, safeWithdrawalRate } from "../../packages/core/src/retirement";
import { copiesToDelete, isoWeek } from "../../packages/modules/src/backups/retention";

describe("Diario: operaciones cerradas", () => {
  it("costo promedio para la plata, lotes FIFO para fechas y stop; R solo con stop en todas las compras", () => {
    const trades = closedTrades([
      { id: "b1", date: "2026-01-02", kind: "buy", quantity: "10", price: "100", fee: "0", plannedStop: "90", setup: "Tendencia", emotion: "tranquilo" },
      { id: "b2", date: "2026-01-10", kind: "buy", quantity: "10", price: "120", fee: "0", plannedStop: "110" },
      { id: "s1", date: "2026-02-01", kind: "sell", quantity: "10", price: "130", fee: "0", mistakes: ["sali_antes"] },
    ]);
    expect(trades).toHaveLength(1);
    const t = trades[0] as (typeof trades)[number];
    // Promedio 110 → (130 − 110) × 10 = 200.
    expect(t.pnl).toBeCloseTo(200);
    expect(t.entryDate).toBe("2026-01-02");
    expect(t.days).toBe(30);
    // Riesgo del lote FIFO (10 × (100 − 90) = 100) → 2 R.
    expect(t.r).toBeCloseTo(2);
    expect(t.setup).toBe("Tendencia");
    expect(t.mistakes).toEqual(["sali_antes"]);
  });

  it("sin stop no hay R; las recompensas no son operaciones", () => {
    const trades = closedTrades([
      { date: "2026-01-02", kind: "buy", quantity: "1", price: "100" },
      { date: "2026-01-03", kind: "reward", quantity: "1", price: "100" },
      { date: "2026-03-01", kind: "sell", quantity: "1", price: "80" },
    ]);
    expect(trades).toHaveLength(1);
    expect(trades[0]?.r).toBeNull();
    // La recompensa entra a costo cero (como en la cartera): promedio 50 → (80 − 50) = 30.
    expect(trades[0]?.pnl).toBeCloseTo(30);
  });

  it("estadísticas: aciertos, payoff, profit factor, expectativa, rachas, caída, errores e insights", () => {
    const base = (pnlUsd: number, i: number, extra: Partial<TradeForStats> = {}): TradeForStats => ({
      id: String(i),
      entryDate: "2026-01-01",
      exitDate: `2026-0${1 + Math.floor(i / 4)}-${String(10 + (i % 4)).padStart(2, "0")}`,
      quantity: 1,
      entryPrice: 100,
      exitPrice: 100 + pnlUsd,
      pnl: pnlUsd,
      returnPct: pnlUsd / 100,
      cost: 100,
      days: pnlUsd > 0 ? 40 : 5,
      risk: 10,
      r: pnlUsd / 10,
      setup: i % 2 ? "Ruptura" : "Tendencia",
      emotion: pnlUsd < 0 ? "revancha" : "tranquilo",
      exitEmotion: null,
      mistakes: pnlUsd < 0 ? ["sin_plan"] : [],
      discipline: pnlUsd < 0 ? 1 : 5,
      lesson: null,
      hadStop: true,
      symbol: "X",
      pnlUsd,
      ...extra,
    });
    const ts = [30, -10, 20, -10, -10, 40, 10, -10].map((p, i) => base(p, i));
    const s = journalStats(ts);
    expect(s.n).toBe(8);
    expect(s.winRate).toBeCloseTo(0.5);
    expect(s.payoff).toBeCloseTo(25 / 10);
    expect(s.profitFactor).toBeCloseTo(100 / 40);
    expect(s.expectancyUsd).toBeCloseTo(60 / 8);
    expect(s.expectancyR).toBeCloseTo(0.75);
    expect(s.maxLossStreak).toBe(2);
    expect(s.byMistake[0]).toMatchObject({ key: "sin_plan", n: 4, pnlUsd: -40 });
    const ins = journalInsights(s, ts, { emotion: (k) => k, mistake: (k) => k });
    expect(ins.length).toBeGreaterThan(0);
    expect(ins.some((x) => x.title.includes("sin_plan"))).toBe(true);
  });
});

describe("Tamaño de posición y riesgo", () => {
  it("riesgo fijo del 1 %: con stop a 10 % se compra el 10 % del capital", () => {
    const r = positionSize({ capital: 10_000, riskPct: 1, entry: 100, stop: 90 });
    expect(r?.units).toBeCloseTo(10);
    expect(r?.riskMoney).toBeCloseTo(100);
    expect(r?.limitedBy).toBe("riesgo");
  });

  it("el tope por posición limita cuando el stop está muy cerca", () => {
    const r = positionSize({ capital: 10_000, riskPct: 1, entry: 100, stop: 99.5, maxPositionPct: 20 });
    expect(r?.value).toBeCloseTo(2000);
    expect(r?.limitedBy).toBe("tope");
    expect(r?.riskPct).toBeLessThan(1);
  });

  it("stop arriba del precio o datos vacíos → null", () => {
    expect(positionSize({ capital: 10_000, riskPct: 1, entry: 100, stop: 110 })).toBeNull();
    expect(positionSize({ capital: 0, riskPct: 1, entry: 100, stop: 90 })).toBeNull();
  });

  it("Kelly fraccionado y racha de pérdidas", () => {
    expect(kellyFraction(0.5, 2)?.full).toBeCloseTo(0.25);
    expect(kellyFraction(0.5, 2)?.suggested).toBeCloseTo(0.0625);
    expect(kellyFraction(0.3, 1)?.suggested).toBe(0);
    expect(lossStreakDrawdown(1, 10)).toBeCloseTo(1 - 0.99 ** 10);
  });

  it("calor de la cartera: lo que perderías si todo toca su stop", () => {
    const h = portfolioHeat(
      [
        { symbol: "A", valueUsd: 1000, price: 100, stop: 90 },
        { symbol: "B", valueUsd: 500, price: 50, stop: null },
      ],
      2000,
    );
    expect(h.riskUsd).toBeCloseTo(100);
    expect(h.riskPct).toBeCloseTo(5);
    expect(h.withoutStop).toEqual(["B"]);
  });
});

describe("Retención de copias", () => {
  it("semana ISO", () => {
    expect(isoWeek("2026-12-06")).toBe("2026-W49");
    expect(isoWeek("2027-01-01")).toBe("2026-W53");
  });

  it("guarda 7 diarias, 4 semanales, 12 mensuales y 5 manuales", () => {
    const copies = Array.from({ length: 400 }, (_, i) => {
      const d = new Date(Date.UTC(2026, 11, 6) - i * 86_400_000);
      return { id: `a${i}`, kind: "auto" as const, day: d.toISOString().slice(0, 10), createdAt: d };
    });
    const manual = Array.from({ length: 8 }, (_, i) => ({
      id: `m${i}`,
      kind: "manual" as const,
      day: "2026-12-01",
      createdAt: new Date(Date.UTC(2026, 11, 1, i)),
    }));
    const del = new Set(copiesToDelete([...copies, ...manual]));
    const kept = [...copies, ...manual].filter((c) => !del.has(c.id));
    expect(
      kept
        .filter((c) => c.kind === "manual")
        .map((c) => c.id)
        .sort(),
    ).toEqual(["m3", "m4", "m5", "m6", "m7"]);
    // Las 7 más nuevas siempre quedan.
    for (let i = 0; i < 7; i++) expect(del.has(`a${i}`)).toBe(false);
    // Nunca más de 7 + 4 + 12 automáticas.
    expect(kept.filter((c) => c.kind === "auto").length).toBeLessThanOrEqual(23);
    // Una de hace más de un año se borra.
    expect(del.has("a399")).toBe(true);
  });
});

describe("Vivir de rentas", () => {
  const base = { capital: 1_000_000, years: 30, annualReturn: 0.07, annualVol: 0.11, inflation: 0.025 };

  it("retirar más baja la probabilidad de que alcance; es determinista", () => {
    const a = retirementMonteCarlo({ ...base, annualSpend: 35_000, rule: "fijo" });
    const b = retirementMonteCarlo({ ...base, annualSpend: 50_000, rule: "fijo" });
    expect(a.success).toBeGreaterThan(b.success);
    expect(retirementMonteCarlo({ ...base, annualSpend: 35_000, rule: "fijo" }).success).toBe(a.success);
    expect(a.rows).toHaveLength(31);
  });

  it("con barandas alcanza más seguido, a cambio de recortes", () => {
    const fijo = retirementMonteCarlo({ ...base, annualSpend: 50_000, rule: "fijo" });
    const gk = retirementMonteCarlo({ ...base, annualSpend: 50_000, rule: "barandas" });
    expect(gk.success).toBeGreaterThan(fijo.success);
    expect(gk.cutShare).toBeGreaterThan(0);
    expect(gk.minSpendReal.p10).toBeLessThan(50_000);
    expect(fijo.cutShare).toBe(0);
  });

  it("sin volatilidad y rindiendo igual que la inflación, sacar 1/30 por año dura justo 30 años", () => {
    const r = retirementMonteCarlo({ capital: 300, annualSpend: 10, years: 30, annualReturn: 0.02, annualVol: 0, inflation: 0.02, rule: "fijo", runs: 100 });
    expect(r.success).toBe(1);
    expect(r.endReal.p50).toBeCloseTo(0, 3);
  });

  it("tasa segura y número de libertad", () => {
    const sw = safeWithdrawalRate({ years: 30, annualReturn: 0.07, annualVol: 0.11, inflation: 0.025, rule: "fijo" });
    expect(sw).toBeGreaterThan(0.025);
    expect(sw).toBeLessThan(0.06);
    expect(capitalNeeded(1500, 0.04)).toBe(450_000);
  });

  it("cobros: últimos 12 meses por mes y el estimado repite el mismo mes del año pasado", () => {
    const p = passiveIncome(
      [
        { day: "2026-03-15", usd: 10, symbol: "KO" },
        { day: "2026-06-15", usd: 12, symbol: "KO" },
        { day: "2026-11-30", usd: 5, symbol: "T" },
        { day: "2025-11-30", usd: 99, symbol: "VIEJO" },
      ],
      "2026-12-06",
    );
    expect(p.total).toBe(27);
    expect(p.paidMonths).toBe(3);
    expect(p.next12.find((m) => m.month === "2027-03")?.usd).toBe(10);
    expect(p.next12.find((m) => m.month === "2027-11")?.usd).toBe(5);
    expect(p.nextTotal).toBe(27);
    expect(p.bySymbol[0]).toEqual({ symbol: "KO", usd: 22 });
  });
});

describe("Probar carteras", () => {
  const days = (n: number, from = "2020-01-01") => {
    const out: string[] = [];
    let t = Date.parse(`${from}T12:00:00Z`);
    while (out.length < n) {
      const d = new Date(t);
      if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) out.push(d.toISOString().slice(0, 10));
      t += 86_400_000;
    }
    return out;
  };

  it("alinea series con calendarios distintos y arrastra el último cierre", () => {
    const a = [
      { day: "2026-01-05", close: 10 },
      { day: "2026-01-06", close: 11 },
      { day: "2026-01-08", close: 12 },
    ];
    const b = [
      { day: "2026-01-03", close: 1 },
      { day: "2026-01-04", close: 1 },
      { day: "2026-01-05", close: 2 },
      { day: "2026-01-06", close: 3 },
      { day: "2026-01-07", close: 4 },
      { day: "2026-01-08", close: 5 },
    ];
    const al = alignSeries([a, b]);
    // Desde el 5 (primer día con las dos) y solo hábiles (hay una que no opera fines de semana).
    expect(al.days).toEqual(["2026-01-05", "2026-01-06", "2026-01-07", "2026-01-08"]);
    expect(al.closes[0]).toEqual([10, 11, 11, 12]);
  });

  it("rebalancear vuelve a los pesos; sin rebalanceo, el que sube pesa más", () => {
    const ds = days(600);
    const up = ds.map((_, i) => 100 * 1.002 ** i);
    const flat = ds.map(() => 100);
    const never = backtestPortfolio({ days: ds, closes: [up, flat], weights: [50, 50], rebalance: "nunca", initial: 1000 });
    const yearly = backtestPortfolio({ days: ds, closes: [up, flat], weights: [50, 50], rebalance: "anual", initial: 1000 });
    expect(never.rebalances).toBe(0);
    expect(yearly.rebalances).toBeGreaterThanOrEqual(2);
    // Sin rebalancear, el activo que sube se lleva todo: termina con más.
    expect(never.value.at(-1)).toBeGreaterThan(yearly.value.at(-1) as number);
  });

  it("los aportes suman a lo puesto pero no al índice de rendimiento", () => {
    const ds = days(300);
    const flat = ds.map(() => 50);
    const r = backtestPortfolio({ days: ds, closes: [flat], weights: [1], rebalance: "nunca", initial: 1000, monthly: 100 });
    const months = new Set(ds.map((d) => d.slice(0, 7))).size;
    expect(r.contributed.at(-1)).toBe(1000 + (months - 1) * 100);
    expect(r.value.at(-1)).toBeCloseTo(r.contributed.at(-1) as number);
    expect(r.index.at(-1)).toBeCloseTo(100);
  });

  it("estadísticas: rendimiento anual, peor caída y tiempo bajo el agua", () => {
    const ds = days(504);
    const idx = ds.map((_, i) => (i < 100 ? 100 + i : i < 200 ? 200 - (i - 100) * 0.5 : 150 + (i - 200) * 0.5));
    const s = backtestStats(ds, idx);
    expect(s.maxDrawdown).toBeCloseTo(150 / 199 - 1, 2);
    expect(s.longestUnderwaterDays).toBeGreaterThan(90);
    expect(s.cagr).not.toBeNull();
    expect(s.byYear.length).toBeGreaterThanOrEqual(2);
  });

  it("mínima volatilidad y paridad de riesgo: el volátil pesa menos y la paridad reparte el riesgo por igual", () => {
    let seed = 7;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647 - 0.5;
    };
    const ds = days(500);
    let a = 100;
    let b = 100;
    const ca: number[] = [];
    const cb: number[] = [];
    for (let i = 0; i < ds.length; i++) {
      a *= 1 + rnd() * 0.06;
      b *= 1 + rnd() * 0.01;
      ca.push(a);
      cb.push(b);
    }
    const cov = covariance([ca, cb]);
    const mv = minVarianceWeights(cov);
    const rp = riskParityWeights(cov);
    expect(mv[0] as number).toBeLessThan(mv[1] as number);
    expect((mv[0] as number) + (mv[1] as number)).toBeCloseTo(1);
    expect(portfolioVol(cov, mv)).toBeLessThanOrEqual(portfolioVol(cov, [0.5, 0.5]) + 1e-9);
    const rc = riskContributions(cov, rp);
    expect(rc[0]).toBeCloseTo(0.5, 2);
    expect(rc[1]).toBeCloseTo(0.5, 2);
  });
});
