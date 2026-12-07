import { describe, expect, it } from "vitest";
import { autonomyDecision, EXECUTION_LIMITS } from "../../packages/core/src/autonomy";
import { accuracyVsActual, detectAnomalies, forecast, stockCoverage } from "../../packages/core/src/forecast";
import { DEFAULT_QUOTE_WEIGHTS, IMPORT_DEFAULTS, importCost, PURCHASE_ORDER_NEXT, scoreQuotes } from "../../packages/core/src/procurement";
import { mttrHours, riskLevel, riskMatrix, riskScore } from "../../packages/core/src/risk";
import {
  baselineFromMonths,
  DEFAULT_CONTEXT,
  describeAssumptions,
  NO_CHANGES,
  runScenarios,
  sensitivity,
  type TwinBaseline,
} from "../../packages/core/src/twin";

describe("autonomía", () => {
  it("cada nivel habilita lo suyo y lo sensible siempre pasa por una persona", () => {
    expect(autonomyDecision(1, "read").allowed).toBe(true);
    expect(autonomyDecision(1, "plan").allowed).toBe(false);
    expect(autonomyDecision(2, "create_task").allowed).toBe(true);
    const rec = autonomyDecision(2, "create_record");
    expect(rec).toMatchObject({ allowed: false, needsApproval: true });
    expect(autonomyDecision(3, "update_record").allowed).toBe(true);
    expect(autonomyDecision(4, "schedule").allowed).toBe(true);
    for (const a of ["external_send", "financial", "irreversible"] as const) {
      expect(autonomyDecision(5, a)).toMatchObject({ allowed: false, needsApproval: true });
    }
    expect(autonomyDecision(5, "permissions")).toMatchObject({ allowed: false, needsApproval: false });
    expect(EXECUTION_LIMITS.maxIterations).toBeGreaterThan(EXECUTION_LIMITS.stepsPerRun);
  });
});

const base: TwinBaseline = {
  sales: 1_000_000,
  cogsPct: 60,
  fixedCosts: 250_000,
  provenance: { sales: "real", cogsPct: "real", fixedCosts: "supuesto" },
  realMonths: 3,
};

describe("gemelo digital", () => {
  it("sin cambios reproduce la línea base mes a mes", () => {
    const s = runScenarios(base, DEFAULT_CONTEXT, NO_CHANGES);
    expect(s.base.months).toHaveLength(12);
    expect(s.base.months[0]).toMatchObject({ sales: 1_000_000, cogs: 600_000, fixed: 250_000, net: 150_000 });
    expect(s.base.totalNet).toBe(1_800_000);
    expect(s.base.totalNet).toBe(s.sinCambios.totalNet);
    expect(s.base.breakEvenSales).toBe(625_000);
    expect(s.pesimista.totalNet).toBeLessThan(s.base.totalNet);
    expect(s.optimista.totalNet).toBeGreaterThan(s.base.totalNet);
  });

  it("subir el precio con elasticidad −1 vende menos unidades pero mejora el margen", () => {
    const s = runScenarios(base, DEFAULT_CONTEXT, { ...NO_CHANGES, priceChangePct: 10, elasticity: -1 });
    const m1 = s.base.months[0];
    // ventas = 1.000.000 × 1,1 × 1,1^-1 = 1.000.000; costo = 600.000 / 1,1
    expect(m1?.sales).toBe(1_000_000);
    expect(m1?.cogs).toBe(Math.round(600_000 / 1.1));
    expect(s.base.totalNet).toBeGreaterThan(s.sinCambios.totalNet);
  });

  it("la inversión de una sucursal tiene recupero y se informa como supuesto", () => {
    const levers = { ...NO_CHANGES, branchSales: 800_000, branchRampMonths: 4, branchFixedCosts: 200_000, branchInvestment: 1_500_000 };
    const s = runScenarios(base, DEFAULT_CONTEXT, levers);
    expect(s.base.investment).toBe(1_500_000);
    expect(s.base.months[0]?.cumulative).toBeLessThan(0);
    expect(s.base.paybackMonth).not.toBeNull();
    const d = describeAssumptions(base, DEFAULT_CONTEXT, levers);
    expect(d.real.some((t) => t.startsWith("Ventas por mes"))).toBe(true);
    expect(d.supuestos.some((t) => t.startsWith("Gastos fijos por mes"))).toBe(true);
    expect(d.supuestos.some((t) => t.startsWith("Sucursal"))).toBe(true);
  });

  it("la sensibilidad ordena por impacto y solo incluye lo que aplica", () => {
    const sens = sensitivity(base, DEFAULT_CONTEXT, NO_CHANGES);
    // ±10 % de un costo del 60 % (±60.000/mes) pesa más que ±10 % de ventas con margen del 40 % (±40.000/mes)
    expect(sens[0]?.key).toBe("cogsPct");
    expect(sens[0]?.impact).toBe(1_440_000);
    expect(sens.find((x) => x.key === "sales")?.impact).toBe(960_000);
    for (let i = 1; i < sens.length; i++) expect((sens[i - 1]?.impact ?? 0) >= (sens[i]?.impact ?? 0)).toBe(true);
    expect(sens.find((x) => x.key === "fx")).toBeUndefined();
    expect(sens.find((x) => x.key === "elasticity")).toBeUndefined();
  });

  it("la línea base sale de los meses reales y lo escrito a mano queda como supuesto", () => {
    const rows = [
      { sales: 900, cogs: 500, expenses: 200 },
      { sales: 1000, cogs: 600, expenses: 200 },
      { sales: 1100, cogs: 700, expenses: 200 },
    ];
    const b = baselineFromMonths(rows, 3, { fixedCosts: 300 });
    expect(b.sales).toBe(1000);
    expect(b.cogsPct).toBe(60);
    expect(b.fixedCosts).toBe(300);
    expect(b.provenance).toEqual({ sales: "real", cogsPct: "real", fixedCosts: "supuesto" });
    expect(b.realMonths).toBe(3);
    const empty = baselineFromMonths([]);
    expect(empty).toMatchObject({ sales: 0, realMonths: 0, provenance: { sales: "supuesto" } });
  });
});

describe("predicciones", () => {
  it("con pocos datos no inventa", () => {
    const r = forecast([1, 2, 3]);
    expect(r.ok).toBe(false);
  });

  it("una tendencia lineal se sigue con intervalos que se abren con el horizonte", () => {
    const y = Array.from({ length: 24 }, (_, i) => 100 + 10 * i);
    const r = forecast(y, { horizon: 3 });
    if (!r.ok) throw new Error(r.reason);
    expect(["drift", "holt"]).toContain(r.method);
    expect(r.points[0]?.value).toBeCloseTo(340, 0);
    expect(r.points[2]?.value).toBeCloseTo(360, 0);
    const w1 = (r.points[0]?.hi95 ?? 0) - (r.points[0]?.lo95 ?? 0);
    const w3 = (r.points[2]?.hi95 ?? 0) - (r.points[2]?.lo95 ?? 0);
    expect(w3).toBeGreaterThanOrEqual(w1);
  });

  it("una serie estacional elige el mismo mes del año anterior", () => {
    const pattern = [10, 12, 15, 30, 50, 80, 90, 70, 40, 20, 12, 10];
    const y = [...pattern, ...pattern, ...pattern];
    const r = forecast(y, { horizon: 12, season: 12 });
    if (!r.ok) throw new Error(r.reason);
    expect(r.method).toBe("seasonal_naive");
    expect(r.points.map((p) => p.value)).toEqual(pattern);
  });

  it("los intervalos de ventas no bajan de cero", () => {
    const r = forecast([5, 0, 8, 1, 0, 9, 2, 0, 7, 1], { horizon: 2 });
    if (!r.ok) throw new Error(r.reason);
    for (const p of r.points) expect(p.lo95).toBeGreaterThanOrEqual(0);
  });

  it("detecta un valor fuera de lo normal", () => {
    const a = detectAnomalies([100, 102, 98, 101, 99, 100, 400, 101]);
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ index: 6, direction: "alto" });
    expect(detectAnomalies([5, 5, 5, 5, 5, 5])).toEqual([]);
  });

  it("mide la precisión contra lo real", () => {
    const acc = accuracyVsActual([
      { pred: 100, actual: 110, lo80: 90, hi80: 120 },
      { pred: 100, actual: 150, lo80: 90, hi80: 120 },
    ]);
    expect(acc.mae).toBe(30);
    expect(acc.coverage80).toBe(50);
  });

  it("cobertura de stock y reposición", () => {
    const c = stockCoverage({ stock: 20, dailySales: Array(30).fill(2), leadTimeDays: 10, safetyDays: 5, reviewDays: 15 });
    expect(c.daysOfCover).toBe(10);
    expect(c.reorderPoint).toBe(30);
    expect(c.reorderNow).toBe(true);
    expect(c.suggestedQty).toBe(40);
    const none = stockCoverage({ stock: 5, dailySales: Array(30).fill(0), leadTimeDays: 10 });
    expect(none).toMatchObject({ daysOfCover: null, suggestedQty: 0, reorderNow: false });
  });
});

describe("riesgos", () => {
  it("puntaje, nivel y matriz", () => {
    expect(riskScore(5, 5)).toBe(25);
    expect(riskScore(9, 0)).toBe(5);
    expect(riskLevel(4)).toBe("bajo");
    expect(riskLevel(5)).toBe("medio");
    expect(riskLevel(12)).toBe("alto");
    expect(riskLevel(15)).toBe("critico");
    const m = riskMatrix([
      { probability: 1, impact: 5 },
      { probability: 1, impact: 5 },
      { probability: 3, impact: 2 },
    ]);
    expect(m[4]?.[0]).toBe(2);
    expect(m[1]?.[2]).toBe(1);
  });

  it("tiempo medio de resolución", () => {
    const t0 = new Date("2026-12-01T10:00:00Z");
    expect(mttrHours([{ openedAt: t0, resolvedAt: null }])).toBeNull();
    expect(
      mttrHours([
        { openedAt: t0, resolvedAt: new Date("2026-12-01T12:00:00Z") },
        { openedAt: t0, resolvedAt: new Date("2026-12-01T14:00:00Z") },
      ]),
    ).toBe(3);
  });
});

describe("compras", () => {
  it("compara cotizaciones solo dentro de la misma moneda", () => {
    const r = scoreQuotes([
      { id: "a", currency: "USD", unitPrice: 10, leadTimeDays: 30, supplierRating: 4, paymentTermsDays: 0 },
      { id: "b", currency: "USD", unitPrice: 12, leadTimeDays: 10, supplierRating: 5, paymentTermsDays: 30 },
      { id: "c", currency: "ARS", unitPrice: 9000, leadTimeDays: null, supplierRating: null, paymentTermsDays: null },
    ]);
    expect(Object.keys(r.byCurrency).sort()).toEqual(["ARS", "USD"]);
    const usd = r.byCurrency.USD ?? [];
    // a: precio 45 → 45; b: demora 20 + calificación 20 + plazo 15 = 55
    expect(usd[0]).toMatchObject({ id: "b", score: 55 });
    expect(usd[1]).toMatchObject({ id: "a", score: 45 });
    const ars = r.byCurrency.ARS?.[0];
    expect(ars?.score).toBe(100);
    expect(ars?.notes).toHaveLength(3);
    expect(DEFAULT_QUOTE_WEIGHTS.price + DEFAULT_QUOTE_WEIGHTS.leadTime + DEFAULT_QUOTE_WEIGHTS.rating + DEFAULT_QUOTE_WEIGHTS.paymentTerms).toBe(100);
  });

  it("costo de importación separa lo recuperable y declara supuestos", () => {
    const r = importCost({
      fobUsd: 1000,
      freightUsd: 200,
      insuranceUsd: null,
      quantity: 100,
      fxRate: 1000,
      ...IMPORT_DEFAULTS,
      brokerArs: 50_000,
      portArs: 30_000,
      inlandArs: 20_000,
    });
    expect(r.cifUsd).toBeCloseTo(1212, 6);
    const cif = 1_212_000;
    const duty = cif * 0.16;
    const stats = cif * 0.03;
    expect(r.landedArs).toBe(Math.round(cif + duty + stats + 100_000));
    const vatBase = cif + duty + stats;
    expect(r.cashArs).toBe(Math.round(r.landedArs + vatBase * (0.21 + 0.2 + 0.06 + 0.025)));
    expect(r.landedPerUnitArs).toBeCloseTo(r.landedArs / 100, 0);
    expect(r.assumptions.some((a) => a.includes("Seguro supuesto"))).toBe(true);
    expect(r.lines.filter((l) => l.recoverable).map((l) => l.key)).toEqual(["vat", "vat_add", "income", "gross"]);
  });

  it("una orden de compra nunca vuelve atrás desde recibida o cancelada", () => {
    expect(PURCHASE_ORDER_NEXT.recibida).toEqual([]);
    expect(PURCHASE_ORDER_NEXT.cancelada).toEqual([]);
    expect(PURCHASE_ORDER_NEXT.borrador).toContain("aprobada");
  });
});
