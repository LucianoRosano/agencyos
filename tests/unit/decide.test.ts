import { describe, expect, it } from "vitest";
import {
  evaluateBusiness,
  evaluateDecision,
  evaluateInstallments,
  evaluatePurchase,
  evaluateSale,
  irrMonthly,
  npv,
  num,
  paybackMonth,
  proConScore,
} from "../../packages/core/src/decide";
import { renderReportHtml } from "../../packages/pdf/src/report";

const metric = (r: ReturnType<typeof evaluateSale>, key: string) => r.metrics.find((m) => m.key === key)?.value;

describe("números escritos a la argentina", () => {
  it("entiende miles con punto, decimales con coma y símbolos", () => {
    expect(num("1.500")).toBe(1500);
    expect(num("1.500.000")).toBe(1500000);
    expect(num("1.500,50")).toBe(1500.5);
    expect(num("$ 12,5")).toBe(12.5);
    expect(num("US$ 0.5")).toBe(0.5);
    expect(num("30 %")).toBe(30);
    expect(num("")).toBe(0);
    expect(num("abc")).toBe(0);
    expect(num(undefined)).toBe(0);
  });
});

describe("matemática financiera", () => {
  it("VAN, TIR y recupero", () => {
    expect(npv(0, [-100, 50, 50])).toBe(0);
    expect(npv(0.1, [0, 110])).toBeCloseTo(100, 6);
    const irr = irrMonthly([-100, 0, 121]);
    expect(irr).toBeCloseTo(0.1, 5);
    expect(irrMonthly([100, 50])).toBeNull();
    expect(paybackMonth([-100, 30, 30, 40, 10])).toBe(3);
    expect(paybackMonth([-100, 10, 10])).toBeNull();
  });

  it("pros y contras con peso", () => {
    expect(
      proConScore([
        { text: "a", kind: "pro", weight: 3 },
        { text: "b", kind: "con", weight: 1 },
        { text: "c", kind: "pro", weight: 2 },
      ]),
    ).toEqual({ pro: 5, con: 1, balance: 4 });
  });
});

describe("vender", () => {
  it("con buen margen y ventas sobre el equilibrio: conviene", () => {
    const r = evaluateSale({ price: "10.000", unitCost: "3.000", platformPct: "10", fixedMonthly: "50.000", unitsPerMonth: "20" }, "ARS");
    // 10.000 − 1.000 de comisión − 3.000 = 6.000 por venta (60 %)
    expect(r.verdict.level).toBe("good");
    expect(metric(r, "contribution")).toBe("$ 6.000");
    expect(metric(r, "breakEven")).toBe("9 por mes");
    expect(metric(r, "monthly")).toBe("$ 70.000");
  });

  it("si el precio no cubre los costos: no conviene", () => {
    const r = evaluateSale({ price: "1000", unitCost: "900", platformPct: "15" }, "ARS");
    expect(r.verdict.level).toBe("bad");
    expect(r.verdict.reasons[0]).toContain("no cubre");
  });

  it("margen bajo el objetivo: con dudas y sugiere el precio mínimo", () => {
    const r = evaluateSale({ price: "1000", unitCost: "800", targetMarginPct: "30" }, "ARS");
    expect(r.verdict.level).toBe("doubt");
    // 800 / (1 − 0,30) = 1.142,86 → sin centavos desde los mil
    expect(metric(r, "minPrice")).toBe("$ 1.143");
  });

  it("vender menos que el equilibrio baja el veredicto", () => {
    const r = evaluateSale({ price: "10000", unitCost: "1000", fixedMonthly: "100000", unitsPerMonth: "5" }, "ARS");
    expect(r.verdict.level).toBe("doubt");
    expect(r.verdict.reasons.join(" ")).toContain("no llegás");
  });

  it("sin precio pide datos", () => {
    expect(evaluateSale({}, "ARS").verdict).toMatchObject({ level: "doubt", title: "Con dudas" });
  });
});

describe("comprar", () => {
  it("se paga sola y rinde más que la tasa: conviene", () => {
    const r = evaluatePurchase({ price: "1000", lifeMonths: "24", monthlyBenefit: "200", oppRatePct: "30" }, "USD");
    expect(r.verdict.level).toBe("good");
    expect(r.metrics.find((m) => m.key === "payback")?.value).toBe("5 meses");
  });

  it("si no llega a recuperarse en su vida útil: no conviene", () => {
    const r = evaluatePurchase({ price: "1000", lifeMonths: "6", monthlyBenefit: "100" }, "USD");
    expect(r.verdict.level).toBe("bad");
  });

  it("si cuesta más mantenerla que lo que deja: no conviene", () => {
    expect(evaluatePurchase({ price: "1000", monthlyBenefit: "50", monthlyCost: "80" }, "ARS").verdict.level).toBe("bad");
  });
});

describe("cuotas o contado", () => {
  it("cuotas sin interés con inflación: conviene en cuotas", () => {
    const r = evaluateInstallments({ cashPrice: "120000", count: "6", installment: "20000", ratePct: "3" }, "ARS");
    expect(r.verdict.title).toBe("Conviene en cuotas");
    expect(r.metrics.find((m) => m.key === "tem")?.value).toBe("Sin interés");
  });

  it("cuotas con mucho recargo y poca inflación: conviene de contado", () => {
    const r = evaluateInstallments({ cashPrice: "100000", count: "12", installment: "12000", ratePct: "1" }, "ARS");
    expect(r.verdict.title).toBe("Conviene de contado");
    expect(r.metrics.find((m) => m.key === "tem")?.value).toMatch(/mensual$/);
  });

  it("primera cuota hoy cambia el valor actual", () => {
    const a = evaluateInstallments({ cashPrice: "100", count: "3", installment: "34", ratePct: "5" }, "ARS");
    const b = evaluateInstallments({ cashPrice: "100", count: "3", installment: "34", ratePct: "5", firstNow: "on" }, "ARS");
    expect(a.metrics[1]?.value).not.toBe(b.metrics[1]?.value);
  });

  it("sin datos: faltan datos", () => {
    expect(evaluateInstallments({}, "ARS").verdict.title).toBe("Faltan datos");
  });
});

describe("negocio nuevo", () => {
  it("rentable incluso en el escenario malo: conviene, con tabla trimestral", () => {
    const r = evaluateBusiness({ investment: "1000000", monthlyRevenue: "800000", monthlyCosts: "300000", horizon: "12", ratePct: "30" }, "ARS");
    expect(r.verdict.level).toBe("good");
    expect(r.metrics.find((m) => m.key === "payback")?.value).toBe("2 meses");
    expect(r.table?.rows).toHaveLength(4);
    expect(r.table?.rows[0]?.[0]).toBe("Mes 3");
  });

  it("rentable pero frágil: con dudas", () => {
    const r = evaluateBusiness({ investment: "1000000", monthlyRevenue: "400000", monthlyCosts: "280000", horizon: "12", ratePct: "30" }, "ARS");
    expect(r.verdict.level).toBe("doubt");
  });

  it("pierde plata: no conviene", () => {
    const r = evaluateBusiness({ investment: "1000000", monthlyRevenue: "100000", monthlyCosts: "150000" }, "ARS");
    expect(r.verdict.level).toBe("bad");
    expect(r.metrics.find((m) => m.key === "payback")?.value).toBe("No llega");
  });

  it("el tiempo propio cuenta como costo", () => {
    const sin = evaluateBusiness({ investment: "0", monthlyRevenue: "100", monthlyCosts: "0" }, "USD");
    const con = evaluateBusiness({ investment: "0", monthlyRevenue: "100", monthlyCosts: "0", hoursPerMonth: "10", hourValue: "20" }, "USD");
    expect(sin.verdict.level).toBe("good");
    expect(con.verdict.level).toBe("bad");
  });

  it("evaluateDecision despacha por tipo", () => {
    expect(evaluateDecision("installments", {}, "ARS").verdict.title).toBe("Faltan datos");
  });
});

describe("informe imprimible genérico", () => {
  it("dibuja datos clave, tablas, listas, casillas y escapa el HTML", () => {
    const html = renderReportHtml({
      brand: { name: "Luciano Rosano", initials: "LR", email: null, phone: null, website: null },
      eyebrow: "Informe de prueba",
      title: "Ventas <script>",
      generatedOn: "2026-12-04",
      facts: [{ k: "Total", v: "$ 1.000", hl: true }],
      sections: [
        { title: "Tabla", blocks: [{ type: "table", columns: [{ label: "A" }, { label: "B", align: "r" }], rows: [["x", "1"]], total: ["Total", "1"] }] },
        { title: "Vacía", blocks: [{ type: "table", columns: [{ label: "A" }], rows: [], empty: "Nada por acá" }] },
        {
          title: "Lista",
          blocks: [
            { type: "checklist", items: [{ title: "Hecho", done: true }, { title: "Falta" }] },
            { type: "lines", count: 3 },
          ],
        },
        {
          title: "Texto",
          blocks: [
            { type: "text", md: "**negrita**" },
            { type: "bars", rows: [{ label: "a", value: 2, display: "2" }] },
          ],
        },
      ],
    });
    expect(html).toContain("Ventas &lt;script&gt;");
    expect(html).not.toContain("<script>");
    expect(html).toContain('<tr class="total">');
    expect(html).toContain("Nada por acá");
    expect(html).toContain("✓");
    expect(html).toContain("<strong>negrita</strong>");
    expect(html).toContain('<span class="idx">04</span>');
    expect(html).toContain("04/12/2026");
  });
});

describe("valores de ejemplo", () => {
  it("lo vacío toma el valor gris del campo, igual en pantalla y al guardar", () => {
    // 6 cuotas por defecto y 2 % mensual
    const r = evaluateDecision("installments", { cashPrice: "600", installment: "100" }, "ARS");
    expect(r.metrics.find((m) => m.key === "nominal")?.value).toBe("$ 600,00");
    expect(r.verdict.title).toBe("Conviene en cuotas");
  });
});
