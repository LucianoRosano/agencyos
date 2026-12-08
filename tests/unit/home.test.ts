import { diyBudget, dueStatus, parseComponentLines, shoppingList, warrantyStatus } from "@agencyos/core/home";
import { describe, expect, it } from "vitest";

const today = "2026-06-15";
let i = 0;
const id = () => `c${++i}`;

describe("hogar", () => {
  it("garantía vigente, por vencer y vencida", () => {
    expect(warrantyStatus(null, today).status).toBe("none");
    expect(warrantyStatus("2027-01-01", today).status).toBe("active");
    expect(warrantyStatus("2026-07-15", today)).toMatchObject({ status: "expiring", days: 30 });
    expect(warrantyStatus("2026-06-14", today).text).toBe("Garantía vencida hace 1 día");
  });

  it("mantenimiento atrasado, cerca y al día", () => {
    expect(dueStatus("2026-06-10", today).status).toBe("overdue");
    expect(dueStatus("2026-06-15", today).text).toBe("Toca hoy");
    expect(dueStatus("2026-06-29", today).status).toBe("soon");
    expect(dueStatus("2026-08-01", today).status).toBe("ok");
  });

  it("componentes desde líneas, presupuesto y lista de compras", () => {
    const cs = parseComponentLines("2 × Resistencia 220Ω — 50\nArduino Nano - 12.000\nLED rojo\n\n10x Cable dupont — 1.000,50", id);
    expect(cs).toHaveLength(4);
    expect(cs[0]).toMatchObject({ name: "Resistencia 220Ω", qty: 2, price: "50" });
    expect(cs[1]).toMatchObject({ name: "Arduino Nano", qty: 1, price: "12000" });
    expect(cs[2]).toMatchObject({ name: "LED rojo", price: null });
    expect(cs[3]).toMatchObject({ qty: 10, price: "1000.5" });
    const withHave = cs.map((c, k) => (k === 1 ? { ...c, have: true } : c));
    const b = diyBudget(withHave, 20000);
    expect(b).toMatchObject({ total: 22105, missingCost: 10105, missingCount: 3, unpriced: 1, over: 2105 });
    const list = shoppingList(withHave, [{ id: "t", name: "Soldador", have: false }]);
    expect(list).toContain("- 2 × Resistencia 220Ω ($ 50 c/u)");
    expect(list).not.toContain("Arduino");
    expect(list).toContain("- Soldador (herramienta)");
  });
});
