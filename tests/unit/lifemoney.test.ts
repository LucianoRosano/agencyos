import { affordability, coolingDays, reachMonth, savingsPace, simulateSavings, unusualExpenses } from "@agencyos/core/lifemoney";
import { describe, expect, it } from "vitest";

const today = "2026-06-15";

describe("objetivos de ahorro", () => {
  it("ritmo: por mes hasta la fecha y si vas atrasado", () => {
    const p = savingsPace({ target: 1200, saved: 100, startDate: "2026-01-15", dueDate: "2026-12-15" }, today);
    expect(p.status).toBe("behind");
    expect(p.left).toBe(1100);
    expect(p.monthsLeft).toBe(6);
    expect(p.perMonth).toBeCloseTo(183.33, 1);
    expect(savingsPace({ target: 1200, saved: 600, startDate: "2026-01-15", dueDate: "2026-12-15" }, today).status).toBe("ontrack");
    expect(savingsPace({ target: 100, saved: 120, startDate: "2026-01-01", dueDate: null }, today)).toMatchObject({ status: "done", pct: 100, left: 0 });
    expect(savingsPace({ target: 100, saved: 10, startDate: "2026-01-01", dueDate: "2026-06-01" }, today).status).toBe("late");
    expect(savingsPace({ target: 100, saved: 10, startDate: "2026-01-01", dueDate: null }, today).status).toBe("nodate");
  });
});

describe("simulador de ahorro", () => {
  it("aporte fijo con rendimiento y en pesos de hoy", () => {
    const s = simulateSavings({ start: 1000, monthly: 100, months: 2, returnPct: 10, inflationPct: 10 });
    expect(s).toHaveLength(3);
    expect(s[1]).toMatchObject({ nominal: 1200, contributed: 1100 });
    expect(s[2]?.nominal).toBe(1420);
    expect(s[2]?.real).toBeCloseTo(1173.55, 1);
    expect(reachMonth(s, 1300)).toBe(2);
    expect(reachMonth(s, 5000)).toBeNull();
  });
});

describe("¿me lo puedo permitir?", () => {
  const base = { avgIncome: 1000, avgExpense: 700, monthsOfData: 3, liquid: 3000, upcoming: 200, savingsMonthly: 100 };
  it("contado: sí con margen, ajustado si come el colchón, no si no alcanza", () => {
    expect(affordability({ ...base, price: 300, installments: 1 }).verdict).toBe("yes");
    const tight = affordability({ ...base, price: 1000, installments: 1 });
    expect(tight.verdict).toBe("tight");
    expect(tight.cushionAfter).toBeCloseTo(2.57, 1);
    expect(affordability({ ...base, price: 3000, installments: 1 })).toMatchObject({ verdict: "no", liquidAfter: -200 });
  });
  it("cuotas: compara la cuota con lo que te sobra por mes", () => {
    expect(affordability({ ...base, price: 600, installments: 12 }).verdict).toBe("yes");
    expect(affordability({ ...base, price: 1800, installments: 12 }).verdict).toBe("tight");
    expect(affordability({ ...base, price: 3000, installments: 6 }).verdict).toBe("no");
  });
  it("sin datos no inventa", () => {
    expect(affordability({ ...base, monthsOfData: 0, price: 100, installments: 1 }).verdict).toBe("unknown");
  });
  it("tiempo de espera según el peso de la compra", () => {
    expect(coolingDays(10, 200)).toBe(0);
    expect(coolingDays(150, 200)).toBe(7);
    expect(coolingDays(1000, 200)).toBe(30);
    expect(coolingDays(10, null)).toBe(7);
  });
});

describe("gastos inusuales", () => {
  it("un gasto 3 veces lo habitual y una categoría 1,5 veces su promedio", () => {
    const old = (m: string, amount: number, i: number) => ({
      id: `o${m}${i}`,
      date: `2026-${m}-10`,
      amount,
      categoryId: "super",
      category: "Súper",
      description: null,
    });
    const hist = ["03", "04", "05"].flatMap((m) => [old(m, 100, 1), old(m, 110, 2)]);
    const r = unusualExpenses(
      [
        ...hist,
        { id: "big", date: "2026-06-10", amount: 400, categoryId: "super", category: "Súper", description: "Compra grande" },
        { id: "nohist", date: "2026-06-11", amount: 9000, categoryId: "auto", category: "Auto", description: null },
      ],
      today,
    );
    expect(r.single.map((x) => x.id)).toEqual(["big"]);
    expect(r.single[0]?.reason).toBe("4 veces lo habitual en Súper");
    expect(r.categories).toEqual([{ categoryId: "super", category: "Súper", thisMonth: 400, avg: 210, ratio: 1.9 }]);
  });
});
