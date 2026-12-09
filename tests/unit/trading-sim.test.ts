import { evaluateAlert, shouldFire } from "@agencyos/core/trading/alerts";
import type { Candle } from "@agencyos/core/trading/candles";
import { CATALOG_BY_KEY, sourceTfFor, tfsFor } from "@agencyos/core/trading/catalog";
import { detectTf, parseCandlesCsv, parseTime } from "@agencyos/core/trading/csv";
import { findExit, findFill, orderProblem, pnlOf, riskOf, withCosts } from "@agencyos/core/trading/paper";
import { describe, expect, it } from "vitest";

const M = 60_000;
const bar = (i: number, o: number, h: number, l: number, c: number, v: number | null = 100): Candle => ({ t: i * M, o, h, l, c, v });

describe("catálogo: temporalidades reales", () => {
  it("Binance arma 45 m desde 15 m y 5 s desde 1 s; el BCE solo diario o más", () => {
    const btc = CATALOG_BY_KEY.get("binance:BTCUSDT");
    const eur = CATALOG_BY_KEY.get("frankfurter:EURUSD");
    if (!btc || !eur) throw new Error();
    expect(sourceTfFor(btc, "45m")).toBe("15m");
    expect(sourceTfFor(btc, "5s")).toBe("1s");
    expect(sourceTfFor(btc, "1h")).toBe("1h");
    expect(sourceTfFor(eur, "1h")).toBeNull();
    expect(tfsFor(eur)).toEqual(["1D", "1W", "1M"]);
    expect(eur.priceType).toBe("reference");
    expect(eur.hasRange).toBe(false);
  });
});

describe("CSV de velas", () => {
  it("lee coma, punto y coma con decimal con coma, y fechas en varias formas", () => {
    const a = parseCandlesCsv(
      "time,open,high,low,close,volume\n2026-01-02 10:00,1,2,0.5,1.5,10\n2026-01-02 10:05,1.5,2.5,1,2,12\n2026-01-02 10:10,2,3,1.5,2.5,8",
    );
    expect(a.errors).toEqual([]);
    expect(a.candles).toHaveLength(3);
    expect(a.tf).toBe("5m");
    expect(a.candles[0]?.t).toBe(Date.UTC(2026, 0, 2, 10, 0));
    const b = parseCandlesCsv("Fecha;Apertura;Máximo;Mínimo;Cierre\n02/01/2026;1.234,5;1.300,0;1.200,0;1.250,0");
    expect(b.candles[0]).toMatchObject({ o: 1234.5, h: 1300, l: 1200, c: 1250, v: null });
    expect(parseTime("1767348000")).toBe(1767348000000);
    expect(parseTime("2026-07-01 09:30", "America/New_York")).toBe(Date.UTC(2026, 6, 1, 13, 30));
    expect(parseTime("2026-01-05 09:30", "America/New_York")).toBe(Date.UTC(2026, 0, 5, 14, 30));
  });

  it("no inventa: filas ilegibles se saltean y faltan columnas → error", () => {
    const r = parseCandlesCsv("date,open,high,low,close\n2026-01-01,1,2,0.5,1\nbasura,1,2,3,4\n2026-01-03,1,2,0.5,1");
    expect(r.candles).toHaveLength(2);
    expect(r.skipped).toBe(1);
    expect(parseCandlesCsv("date,close\n2026-01-01,1").errors.length).toBeGreaterThan(0);
    expect(detectTf(r.candles)).toBeNull(); // falta un día: no hay paso dominante claro
  });
});

describe("simulador de órdenes", () => {
  const c = [bar(1, 100, 101, 99, 100), bar(2, 100.5, 102, 98, 101), bar(3, 97, 99, 96, 98), bar(4, 103, 106, 102, 105)];

  it("a mercado se ejecuta en la apertura siguiente; límite y stop al tocar, o en la apertura si hay hueco", () => {
    expect(findFill({ side: "long", type: "market", price: null, createdAt: 1 * M }, c)).toEqual({ t: 2 * M, mid: 100.5 });
    expect(findFill({ side: "long", type: "limit", price: 98.5, createdAt: 1 * M }, c)).toEqual({ t: 2 * M, mid: 98.5 });
    // Límite de compra a 97.5 creado después de la vela 2: la 3 abre en 97 (mejor) → 97.
    expect(findFill({ side: "long", type: "limit", price: 97.5, createdAt: 2 * M }, c)).toEqual({ t: 3 * M, mid: 97 });
    // Stop de compra a 102.5 creado en la 3: la 4 abre en 103 (peor) → 103.
    expect(findFill({ side: "long", type: "stop", price: 102.5, createdAt: 3 * M }, c)).toEqual({ t: 4 * M, mid: 103 });
    expect(findFill({ side: "short", type: "limit", price: 110, createdAt: 1 * M }, c)).toBeNull();
  });

  it("stop y objetivo: si los toca en la misma vela gana el stop; con hueco sale a la apertura", () => {
    const amb = findExit({ side: "long", stop: 98.5, target: 101.5, since: 2 * M }, c);
    expect(amb).toMatchObject({ t: 2 * M, kind: "stop", mid: 98.5, ambiguous: true });
    const gap = findExit({ side: "short", stop: 102, target: null, since: 4 * M }, c);
    expect(gap).toMatchObject({ kind: "stop", mid: 103 });
  });

  it("costos, resultado y riesgo", () => {
    const costs = { spread: 0.2, slippage: 0.1, commissionPerUnit: 0, commissionPct: 0 };
    expect(withCosts(100, "long", "entry", costs)).toBeCloseTo(100.2);
    expect(withCosts(100, "long", "exit", costs)).toBeCloseTo(99.8);
    expect(withCosts(100, "short", "entry", costs)).toBeCloseTo(99.8);
    // EUR/USD 1 lote (100 000) de 1,1000 a 1,1050 = 500 USD.
    expect(pnlOf({ side: "long", entry: 1.1, exit: 1.105, qty: 1, pointValue: 100_000 })).toBeCloseTo(500);
    // ES 2 contratos, 10 puntos en contra = −1000 USD.
    expect(pnlOf({ side: "long", entry: 5000, exit: 4990, qty: 2, pointValue: 50 })).toBeCloseTo(-1000);
    expect(riskOf({ side: "short", entry: 5000, stop: 5004, qty: 1, pointValue: 50 })).toBeCloseTo(200);
    expect(riskOf({ side: "short", entry: 5000, stop: null, qty: 1, pointValue: 50 })).toBeNull();
  });

  it("valida el lado del stop, del objetivo y de las órdenes pendientes", () => {
    expect(orderProblem({ side: "long", type: "market", price: null, stop: 101, target: null, qty: 1 }, 100)).toMatch(/stop va por debajo/);
    expect(orderProblem({ side: "short", type: "market", price: null, stop: 101, target: 105, qty: 1 }, 100)).toMatch(/objetivo va por debajo/);
    expect(orderProblem({ side: "long", type: "limit", price: 101, stop: null, target: null, qty: 1 }, 100)).toMatch(/por debajo del precio/);
    expect(orderProblem({ side: "long", type: "stop", price: 101, stop: 99, target: 110, qty: 1 }, 100)).toBeNull();
    expect(orderProblem({ side: "long", type: "market", price: null, stop: null, target: null, qty: 0 }, 100)).toMatch(/mayor a cero/);
  });
});

describe("alertas", () => {
  const up = Array.from({ length: 80 }, (_, i) => bar(i, 100 + i, 101 + i, 99 + i, 100.5 + i, 100));

  it("nivel de precio y ruptura del máximo previo", () => {
    expect(evaluateAlert("precio_arriba", { level: 150 }, up).state).toBe(true);
    expect(evaluateAlert("precio_abajo", { level: 150 }, up).state).toBe(false);
    expect(evaluateAlert("precio_arriba", {}, up).needs).toBe("nivel");
    expect(evaluateAlert("ruptura_maximo", { n: 20 }, up).state).toBe(true);
    expect(evaluateAlert("ruptura_minimo", { n: 20 }, up).state).toBe(false);
  });

  it("volumen sin datos no se simula", () => {
    const noVol = up.map((k) => ({ ...k, v: null }));
    expect(evaluateAlert("volumen_alto", {}, noVol)).toMatchObject({ state: false, needs: "volumen" });
    const spike = [...up.slice(0, -1), { ...(up[79] as Candle), v: 1000 }];
    expect(evaluateAlert("volumen_alto", { n: 20, mult: 3 }, spike).state).toBe(true);
  });

  it("avisa solo al pasar a verdadera y respeta la espera", () => {
    const on = { state: true, value: 1, message: "" };
    expect(shouldFire(false, on, null, 60, 0)).toBe(true);
    expect(shouldFire(true, on, null, 60, 0)).toBe(false);
    expect(shouldFire(false, on, 0, 60, 30 * M)).toBe(false);
    expect(shouldFire(false, on, 0, 60, 61 * M)).toBe(true);
  });
});
