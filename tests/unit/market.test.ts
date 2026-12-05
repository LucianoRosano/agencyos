import {
  addDays,
  type Bar,
  changeBetween,
  closeAt,
  concentration,
  correlationMatrix,
  dividendProfile,
  equalWeightIndex,
  freedomNumber,
  levelOfScore,
  marketThermometer,
  monteCarlo,
  monthlyNeeded,
  portfolioHealth,
  portfolioHistory,
  projectSavings,
  riskStats,
  sectorOf,
  shareBy,
  stockSignal,
  twrIndex,
  yearsToTarget,
} from "@agencyos/core";
import { describe, expect, it } from "vitest";

/** Serie de días hábiles con un precio dado por una función del índice. */
function series(days: number, f: (i: number) => number, end = "2026-12-04"): Bar[] {
  const out: Bar[] = [];
  let d = end;
  const raw: string[] = [];
  while (raw.length < days) {
    const wd = new Date(`${d}T12:00:00Z`).getUTCDay();
    if (wd !== 0 && wd !== 6) raw.unshift(d);
    d = addDays(d, -1);
  }
  raw.forEach((day, i) => {
    out.push({ day, close: f(i) });
  });
  return out;
}

describe("indicador de acciones", () => {
  it("una acción que sube firme da alcista y una que cae firme da bajista", () => {
    const up = series(300, (i) => 100 * 1.003 ** i + Math.sin(i) * 0.5);
    const down = series(300, (i) => 100 * 0.997 ** i + Math.sin(i) * 0.5);
    const bench = series(300, (i) => 100 * 1.001 ** i);
    const a = stockSignal(up, bench);
    const b = stockSignal(down, bench);
    expect(a.score).toBeGreaterThanOrEqual(60);
    expect(["alcista", "muy_alcista"]).toContain(a.level);
    expect(b.score).toBeLessThan(40);
    expect(["bajista", "muy_bajista"]).toContain(b.level);
    expect(a.relative3m).toBeGreaterThan(0);
    expect(b.relative3m).toBeLessThan(0);
    expect(a.parts.map((p) => p.key)).toEqual(expect.arrayContaining(["tendencia", "impulso", "relativa", "rsi", "maximo", "volatilidad"]));
    expect(a.summary).toMatch(/alcista/i);
  });

  it("con poca historia no inventa: sin datos", () => {
    const s = stockSignal(series(30, (i) => 100 + i));
    expect(s.score).toBeNull();
    expect(s.level).toBe("sin_datos");
    expect(s.summary).toMatch(/historia/);
  });

  it("detecta el cruce dorado", () => {
    // Cae 220 ruedas y después sube fuerte: la media de 50 cruza hacia arriba a la de 200 al final.
    let cross: string | null = null;
    for (let k = 60; k <= 140 && !cross; k += 2) {
      const s = series(220 + k, (i) => (i < 220 ? 200 - i * 0.4 : 112 + (i - 220) * 1.2));
      cross = stockSignal(s).cross;
    }
    expect(cross).toBe("dorado");
  });

  it("niveles por puntaje", () => {
    expect(levelOfScore(80)).toBe("muy_alcista");
    expect(levelOfScore(60)).toBe("alcista");
    expect(levelOfScore(50)).toBe("neutral");
    expect(levelOfScore(30)).toBe("bajista");
    expect(levelOfScore(10)).toBe("muy_bajista");
    expect(levelOfScore(null)).toBe("sin_datos");
  });

  it("sector de cada símbolo, también en su especie en dólares", () => {
    expect(sectorOf("GGAL")).toBe("finance");
    expect(sectorOf("GGALD")).toBe("finance");
    expect(sectorOf("AAPL")).toBe("tech");
    expect(sectorOf("BTC", "crypto")).toBe("crypto");
    expect(sectorOf("ZZZ", "etf")).toBe("broad");
  });
});

describe("termómetro del mercado", () => {
  it("euforia: todo arriba de sus medias y VIX bajo → codicia; pánico → miedo", () => {
    const members = Array.from({ length: 10 }, (_, k) => series(300, (i) => 100 * (1.002 + k * 0.0002) ** i));
    const idx = equalWeightIndex(members);
    const hot = marketThermometer({ index: idx, members, vix: [{ day: "2026-12-04", close: 12 }] });
    expect(hot.score).toBeGreaterThan(70);
    expect(["codicia", "codicia_extrema"]).toContain(hot.level);
    const falling = Array.from({ length: 10 }, (_, k) => series(300, (i) => 100 * (0.998 - k * 0.0002) ** i));
    const cold = marketThermometer({ index: equalWeightIndex(falling), members: falling, vix: [{ day: "2026-12-04", close: 38 }] });
    expect(cold.score).toBeLessThan(30);
    expect(["miedo", "miedo_extremo"]).toContain(cold.level);
    expect(cold.reading).toMatch(/miedo/i);
  });

  it("índice de igual peso: promedio de rendimientos diarios, base 100", () => {
    const a: Bar[] = [
      { day: "2026-01-01", close: 10 },
      { day: "2026-01-02", close: 11 },
    ];
    const b: Bar[] = [
      { day: "2026-01-01", close: 20 },
      { day: "2026-01-02", close: 20 },
    ];
    const idx = equalWeightIndex([a, b]);
    expect(idx.map((p) => Math.round(p.close * 100) / 100)).toEqual([100, 105]);
    expect(closeAt(idx, "2026-01-05")).toBeCloseTo(105);
  });
});

describe("análisis de la cartera", () => {
  const day0 = "2026-01-05"; // lunes
  const prices: Bar[] = [
    { day: "2026-01-05", close: 100 },
    { day: "2026-01-06", close: 110 },
    { day: "2026-01-07", close: 110 },
    { day: "2026-01-08", close: 121 },
  ];
  const asset = {
    id: "a",
    symbol: "SPY",
    kind: "etf",
    currency: "USD",
    pricePer: 1,
    prices,
    txs: [
      { date: day0, kind: "buy", quantity: "10", price: "100", fee: "0" },
      // Aporte grande el día 3: no debe parecer ganancia
      { date: "2026-01-07", kind: "buy", quantity: "10", price: "110", fee: "0" },
    ],
  };

  it("valor diario y rendimiento ponderado por tiempo sin que los aportes lo inflen", () => {
    const h = portfolioHistory([asset], [], { to: "2026-01-08" });
    expect(h.map((d) => d.value)).toEqual([1000, 1100, 2200, 2420]);
    expect(h.map((d) => d.flow)).toEqual([1000, 0, 1100, 0]);
    expect(h.at(-1)?.invested).toBe(2100);
    const idx = twrIndex(h);
    // +10 %, 0 %, +10 % → 121
    expect(idx.at(-1)?.close).toBeCloseTo(121, 6);
    expect(changeBetween(idx, "2026-01-06")).toBeCloseTo(0.1, 6);
  });

  it("activos en pesos se pasan a dólares con el MEP del día", () => {
    const ars = {
      ...asset,
      id: "b",
      currency: "ARS",
      prices: [{ day: day0, close: 1000 }],
      txs: [{ date: day0, kind: "buy", quantity: "2", price: "1000", fee: "0" }],
    };
    const h = portfolioHistory([ars], [{ day: day0, close: 1000 }], { to: day0 });
    expect(h[0]?.value).toBe(2);
  });

  it("riesgo: volatilidad, peor caída, beta 1 contra sí mismo", () => {
    const s = series(260, (i) => 100 * (1 + 0.1 * Math.sin(i / 10)) * 1.0004 ** i);
    const r = riskStats(s, s);
    expect(r.vol).toBeGreaterThan(0);
    expect(r.maxDrawdown).toBeLessThan(0);
    expect(r.beta).toBeCloseTo(1, 6);
    expect(r.correlation).toBeCloseTo(1, 6);
    expect(r.best?.pct).toBeGreaterThan(0);
    expect(r.worst?.pct).toBeLessThan(0);
  });

  it("concentración: posiciones efectivas y reparto", () => {
    const c = concentration([
      { key: "a", label: "A", value: 90 },
      { key: "b", label: "B", value: 10 },
    ]);
    expect(c.top?.label).toBe("A");
    expect(c.top?.pct).toBeCloseTo(90);
    expect(c.effectiveN).toBeCloseTo(1 / (0.81 + 0.01), 6);
    const eq = concentration(Array.from({ length: 10 }, (_, i) => ({ key: String(i), label: String(i), value: 1 })));
    expect(eq.effectiveN).toBeCloseTo(10, 6);
    expect(
      shareBy(
        [
          { c: "USD", v: 3 },
          { c: "ARS", v: 1 },
          { c: "USD", v: 0 },
        ],
        (x) => x.c,
        (x) => x.v,
      ),
    ).toEqual([
      { key: "USD", value: 3, pct: 75 },
      { key: "ARS", value: 1, pct: 25 },
    ]);
  });

  it("correlación: una serie consigo misma da 1 y con la opuesta −1", () => {
    const a = series(60, (i) => 100 + Math.sin(i) * 5);
    const b = series(60, (i) => 100 - Math.sin(i) * 5);
    const m = correlationMatrix([
      { key: "a", label: "A", bars: a },
      { key: "b", label: "B", bars: b },
    ]);
    expect(m.m[0]?.[0]).toBe(1);
    expect(m.m[0]?.[1]).toBeLessThan(-0.95);
  });

  it("chequeo: marca concentración, pesos y posiciones sin plan", () => {
    const h = portfolioHealth({
      totalUsd: 10000,
      positions: [
        { label: "GGAL", pct: 60, kind: "stock_ar", currency: "ARS", hasPlan: false, unrealizedPct: -30, stale: false },
        { label: "SPY", pct: 40, kind: "etf", currency: "USD", hasPlan: true, unrealizedPct: 10, stale: false },
      ],
      effectiveN: 1.9,
      arsPct: 60,
      cashPct: 0,
      cryptoPct: 0,
      driftMax: null,
      vol: 0.3,
      vsBench1y: -0.15,
    });
    const keys = h.findings.map((f) => f.key);
    expect(keys).toEqual(expect.arrayContaining(["concentracion", "diversificacion", "pesos", "plan", "perdida-GGAL", "benchmark"]));
    expect(h.findings[0]?.tone).toBe("bad");
    expect(h.score).toBeLessThan(60);
    expect(h.label).toBe("Para revisar");
  });

  it("dividendos: por año, frecuencia y próximo pago estimado", () => {
    const d = dividendProfile(
      [
        { day: "2026-03-14", amount: 0.51 },
        { day: "2026-06-13", amount: 0.51 },
        { day: "2026-09-12", amount: 0.51 },
        { day: "2025-12-10", amount: 0.485 },
      ],
      "2026-12-04",
    );
    expect(d.perYear).toBeCloseTo(0.51 * 3 + 0.485, 6);
    expect(d.frequency).toBe("trimestral");
    expect(d.next && d.next >= "2026-12-04").toBe(true);
  });
});

describe("proyección", () => {
  it("interés compuesto con aportes", () => {
    const rows = projectSavings({ initial: 1000, monthly: 100, years: 10, annualReturn: 0.07 });
    const last = rows.at(-1);
    expect(last?.contributed).toBe(1000 + 100 * 120);
    // Cálculo cerrado: valor futuro de 1.000 + anualidad mensual al (1,07)^(1/12)-1
    const rm = 1.07 ** (1 / 12) - 1;
    const fv = 1000 * (1 + rm) ** 120 + (100 * ((1 + rm) ** 120 - 1)) / rm;
    expect(last?.value).toBeCloseTo(fv, 6);
    const real = projectSavings({ initial: 1000, monthly: 0, years: 1, annualReturn: 0, inflation: 0.1 }).at(-1);
    expect(real?.real).toBeCloseTo(1000 / 1.1, 6);
  });

  it("aporte necesario, años hasta la meta y número para vivir de rentas", () => {
    const m = monthlyNeeded({ target: 100000, years: 20, initial: 0, annualReturn: 0.07 });
    const back = projectSavings({ initial: 0, monthly: m, years: 20, annualReturn: 0.07 }).at(-1)?.value ?? 0;
    expect(back).toBeCloseTo(100000, 0);
    expect(yearsToTarget({ target: 100000, initial: 0, monthly: m, annualReturn: 0.07 })).toBeCloseTo(20, 0);
    expect(yearsToTarget({ target: 1e12, initial: 0, monthly: 1, annualReturn: 0 })).toBeNull();
    expect(freedomNumber(2000)).toBe(600000);
  });

  it("Monte Carlo: el caso malo ≤ el del medio ≤ el bueno, y es repetible", () => {
    const a = monteCarlo({ initial: 10000, monthly: 200, years: 15, annualReturn: 0.07, annualVol: 0.15, target: 80000 });
    const b = monteCarlo({ initial: 10000, monthly: 200, years: 15, annualReturn: 0.07, annualVol: 0.15, target: 80000 });
    const last = a.rows.at(-1);
    expect(last && last.p10 <= last.p50 && last.p50 <= last.p90).toBe(true);
    expect(a.probability).toBe(b.probability);
    expect(a.probability).toBeGreaterThan(0);
    expect(a.probability).toBeLessThanOrEqual(1);
  });
});
