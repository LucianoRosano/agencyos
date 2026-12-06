import { describe, expect, it } from "vitest";
import {
  computePosition,
  formatPct,
  formatPrice,
  formatQty,
  fromDec,
  parseDecimalInput,
  positionFlows,
  quantityAt,
  rebalance,
  toDec,
  xirr,
} from "../../packages/core/src/invest";

describe("decimales exactos", () => {
  it("convierte ida y vuelta sin perder (cripto con 8 decimales)", () => {
    expect(fromDec(toDec("0.00012345"))).toBe("0.00012345");
    expect(fromDec(toDec("52349.12"))).toBe("52349.12");
    expect(fromDec(toDec("-3.5"))).toBe("-3.5");
    expect(fromDec(toDec("10"))).toBe("10");
    expect(fromDec(toDec("1.23456789"), 2)).toBe("1.23");
  });

  it("entiende números escritos en Argentina", () => {
    expect(parseDecimalInput("0,0025")).toBe("0.0025");
    expect(parseDecimalInput("1.234,5")).toBe("1234.5");
    expect(parseDecimalInput("1.250.000")).toBe("1250000");
    expect(parseDecimalInput("1.500")).toBe("1500");
    expect(parseDecimalInput("0.005")).toBe("0.005");
    expect(parseDecimalInput("1.5")).toBe("1.5");
    expect(parseDecimalInput("US$ 52.349,10")).toBe("52349.1");
    expect(parseDecimalInput("$ 21.600")).toBe("21600");
    expect(parseDecimalInput("abc")).toBeNull();
    expect(parseDecimalInput("-1")).toBeNull();
    expect(parseDecimalInput("")).toBeNull();
  });

  it("formatea cantidades, precios y porcentajes en es-AR", () => {
    expect(formatQty("0.0025")).toBe("0,0025");
    expect(formatQty("1500")).toBe("1.500");
    expect(formatPrice("52349", "USD")).toBe("US$ 52.349");
    expect(formatPrice("1.2345", "USD")).toBe("US$ 1,23");
    expect(formatPrice("0.0000123", "USD")).toBe("US$ 0,0000123");
    expect(formatPrice("21600.5", "ARS")).toBe("$ 21.600,50");
    expect(formatPct(12.345)).toBe("12,3 %");
    expect(formatPct(12.345, { sign: true })).toBe("+12,3 %");
    expect(formatPct(-4)).toBe("-4,0 %");
    // Lo que redondea a cero no lleva signo ni «-0».
    expect(formatPct(-0.04)).toBe("0,0 %");
    expect(formatPct(0.04, { sign: true })).toBe("0,0 %");
    expect(formatPct(-0.3, { decimals: 0 })).toBe("0 %");
  });
});

describe("posición por precio promedio ponderado", () => {
  it("compras, venta parcial con ganancia, dividendo y precio actual", () => {
    const p = computePosition(
      [
        { date: "2026-01-10", kind: "buy", quantity: "10", price: "100", fee: "5" },
        { date: "2026-03-10", kind: "buy", quantity: "10", price: "120", fee: "5" },
        { date: "2026-06-01", kind: "sell", quantity: "5", price: "150", fee: "2" },
        { date: "2026-07-01", kind: "dividend", amount: "12.5" },
      ],
      { lastPrice: "140" },
    );
    // costo total 2210 / 20 = 110.5 promedio; venta: 750 − 2 − 552.5 = 195.5
    expect(p.quantity).toBe("15");
    expect(p.avgCost).toBe("110.5");
    expect(p.costBasis).toBe("1657.50");
    expect(p.realized).toBe("195.50");
    expect(p.income).toBe("12.50");
    expect(p.marketValue).toBe("2100.00");
    expect(p.unrealized).toBe("442.50");
    expect(p.unrealizedPct).toBe(26.69);
    expect(p.totalReturn).toBe("650.50");
    expect(p.invested).toBe("2210.00");
    expect(p.fees).toBe("12.00");
    expect(p.realizedByYear).toEqual({ "2026": "195.50" });
    expect(p.oversold).toBeNull();
  });

  it("cripto con decimales, recompensa de staking a costo cero y venta total", () => {
    const p = computePosition([
      { date: "2025-11-01", kind: "buy", quantity: "0.015", price: "60000", fee: "1.5" },
      { date: "2025-12-01", kind: "reward", quantity: "0.0005" },
      { date: "2026-02-01", kind: "sell", quantity: "0.0155", price: "70000" },
    ]);
    expect(p.quantity).toBe("0");
    expect(p.avgCost).toBeNull();
    expect(p.costBasis).toBe("0.00");
    // costo 901.5; venta 1085 → 183.5 (en 2026)
    expect(p.realized).toBe("183.50");
    expect(p.realizedByYear).toEqual({ "2026": "183.50" });
  });

  it("bonos cotizan cada 100 nominales", () => {
    const p = computePosition([{ date: "2026-01-02", kind: "buy", quantity: "1000", price: "65", fee: "0" }], { pricePer: 100, lastPrice: "70" });
    expect(p.costBasis).toBe("650.00");
    expect(p.marketValue).toBe("700.00");
    expect(p.avgCost).toBe("65");
  });

  it("split multiplica la cantidad sin cambiar el costo; comisión suelta resta", () => {
    const p = computePosition(
      [
        { date: "2026-01-02", kind: "buy", quantity: "4", price: "500" },
        { date: "2026-02-02", kind: "split", quantity: "4" },
        { date: "2026-03-02", kind: "fee", amount: "10" },
      ],
      { lastPrice: "130" },
    );
    expect(p.quantity).toBe("16");
    expect(p.avgCost).toBe("125");
    expect(p.realized).toBe("-10.00");
    expect(p.marketValue).toBe("2080.00");
  });

  it("detecta una venta mayor a lo que había", () => {
    const p = computePosition([
      { date: "2026-01-02", kind: "buy", quantity: "2", price: "10" },
      { date: "2026-01-03", kind: "sell", quantity: "3", price: "10" },
    ]);
    expect(p.oversold).toEqual({ date: "2026-01-03", quantity: "2" });
  });

  it("cantidad a una fecha (valuación al 31/12)", () => {
    const txs = [
      { date: "2025-05-02", kind: "buy", quantity: "10", price: "1" },
      { date: "2026-01-03", kind: "sell", quantity: "4", price: "1" },
    ];
    expect(quantityAt(txs, "2025-12-31")).toBe("10");
    expect(quantityAt(txs, "2026-12-31")).toBe("6");
  });
});

describe("TIR y rebalanceo", () => {
  it("TIR anual de una compra que vale 10 % más un año después", () => {
    const r = xirr([
      { date: "2025-01-01", amount: -1000 },
      { date: "2026-01-01", amount: 1100 },
    ]);
    expect(r).not.toBeNull();
    expect(Math.round((r ?? 0) * 1000) / 10).toBe(10);
  });

  it("sin sentido en menos de 30 días o sin aportes", () => {
    expect(
      xirr([
        { date: "2026-01-01", amount: -100 },
        { date: "2026-01-10", amount: 110 },
      ]),
    ).toBeNull();
    expect(xirr([{ date: "2026-01-01", amount: 100 }])).toBeNull();
  });

  it("flujos de una posición incluyen el valor actual como cierre", () => {
    const flows = positionFlows([{ date: "2025-01-01", kind: "buy", quantity: "1", price: "1000", fee: "0" }], { marketValue: "1100.00", today: "2026-01-01" });
    expect(flows).toEqual([
      { date: "2025-01-01", amount: -1000 },
      { date: "2026-01-01", amount: 1100 },
    ]);
  });

  it("rebalanceo: cuánto sumar o restar a cada grupo", () => {
    const r = rebalance({ crypto: 300, etf: 700 }, { crypto: 20, etf: 70, bond: 10 });
    const by = Object.fromEntries(r.map((x) => [x.key, x]));
    expect(by.crypto?.pct).toBe(30);
    expect(by.crypto?.drift).toBe(10);
    expect(by.crypto?.move).toBe(-100);
    expect(by.etf?.move).toBe(0);
    expect(by.bond?.move).toBe(100);
  });
});
