import {
  type Bar,
  backtest,
  describeRules,
  equityChart,
  indicator,
  makeSeries,
  metricsOf,
  nameOf,
  type Rules,
  rulesProblem,
  TEMPLATES,
  todaySignal,
  toPine,
  toPython,
  yearlyReturns,
} from "@agencyos/core/strategy";
import { hasEdge, neighborVariants, rng, robustness, searchStrategies } from "@agencyos/core/strategy-lab";
import { describe, expect, it } from "vitest";

/** Serie de ruedas hábiles desde 2015 con la función de precio dada. */
function series(n: number, f: (i: number) => number): Bar[] {
  const out: Bar[] = [];
  let d = Date.parse("2015-01-05T12:00:00Z");
  while (out.length < n) {
    const day = new Date(d);
    if (day.getUTCDay() !== 0 && day.getUTCDay() !== 6) out.push({ day: day.toISOString().slice(0, 10), close: f(out.length) });
    d += 86_400_000;
  }
  return out;
}

/** Tendencias largas con ruido (repetible). */
function trending(n: number, seed = 7) {
  const r = rng(seed);
  let p = 100;
  return series(n, (i) => {
    const regime = Math.floor(i / 180) % 3 === 2 ? -0.0012 : 0.0011;
    p *= 1 + regime + (r() - 0.5) * 0.025;
    return p;
  });
}

const P = { k: "precio" } as const;
const above200: Rules = {
  entry: [{ a: P, op: "mayor", b: { k: "sma", n: 200 } }],
  exit: [{ a: P, op: "menor", b: { k: "sma", n: 200 } }],
  stop: null,
  target: null,
  trail: null,
  maxDays: null,
};

describe("indicadores", () => {
  const s = makeSeries(series(60, (i) => 100 + i));
  it("media, exponencial, máximo anterior y variación", () => {
    expect(indicator(s, { k: "sma", n: 5 })[4]).toBe(102);
    expect(Number.isNaN(indicator(s, { k: "sma", n: 5 })[3] as number)).toBe(true);
    expect(indicator(s, { k: "max", n: 10 })[20]).toBe(119);
    expect(indicator(s, { k: "min", n: 10 })[20]).toBe(110);
    expect(indicator(s, { k: "roc", n: 10 })[10]).toBeCloseTo(10, 6);
    expect(indicator(s, { k: "ema", n: 5 })[30]).toBeLessThan(130);
  });
  it("RSI: siempre sube → 100; banda de Bollinger arriba de la media", () => {
    expect(indicator(s, { k: "rsi", n: 14 })[40]).toBe(100);
    const up = indicator(s, { k: "boll_sup", n: 20, d: 2 })[40] as number;
    expect(up).toBeGreaterThan(indicator(s, { k: "sma", n: 20 })[40] as number);
  });
});

describe("simulación", () => {
  it("sube parejo: entra al día siguiente de la señal, una sola operación abierta y paga el costo", () => {
    const s = makeSeries(series(400, (i) => 100 * 1.001 ** i));
    const bt = backtest(s, above200, { cost: 0.01 });
    expect(bt.trades).toHaveLength(1);
    expect(bt.trades[0]?.reason).toBe("abierta");
    const m = metricsOf(s, bt);
    expect(m.totalReturn).toBeGreaterThan(0);
    expect(m.totalReturn).toBeLessThan(m.buyHold.totalReturn);
    expect(m.maxDrawdown).toBeCloseTo(-0.01, 2);
    expect(m.stability).toBeGreaterThan(0.95);
  });

  it("stop, objetivo y máximo de ruedas", () => {
    const zig = makeSeries(series(300, (i) => (i < 210 ? 100 + i * 0.1 : i < 230 ? 121 - (i - 210) * 2 : 81 + (i - 230))));
    const withStop: Rules = { ...above200, exit: [], stop: 0.05 };
    const t = backtest(zig, withStop, { cost: 0 }).trades;
    expect(t.some((x) => x.reason === "stop")).toBe(true);
    const target = backtest(zig, { ...above200, exit: [], target: 0.005 }, { cost: 0 }).trades;
    expect(target[0]?.reason).toBe("objetivo");
    expect(target[0]?.ret).toBeCloseTo(0.005, 6);
    const timed = backtest(zig, { ...above200, exit: [], maxDays: 3 }, { cost: 0 }).trades;
    expect(timed[0]?.reason).toBe("tiempo");
    expect(timed[0]?.bars).toBe(4);
  });

  it("qué dice hoy, años y curva", () => {
    const s = makeSeries(trending(1500));
    const t = todaySignal(s, above200);
    expect(["comprar", "vender", "mantener", "esperar"]).toContain(t.action);
    const bt = backtest(s, above200, { cost: 0.005 });
    const ys = yearlyReturns(s, bt);
    expect(ys.length).toBeGreaterThanOrEqual(5);
    const ch = equityChart(s, bt, 100);
    expect(ch.length).toBeLessThanOrEqual(102);
    expect(ch[0]?.strategy).toBe(100);
  });
});

describe("reglas en palabras, validación y código", () => {
  it("explica y nombra", () => {
    const d = describeRules({ ...above200, stop: 0.08, maxDays: 20 });
    expect(d.entry[0]).toBe("El precio está arriba de la media de 200 días");
    expect(d.risk[0]).toContain("8 %");
    expect(nameOf(above200)).toBe("Tendencia sobre la media de 200");
    expect(nameOf(TEMPLATES.find((t) => t.key === "ruptura-55")?.rules as Rules)).toBe("Ruptura de 55 días");
  });
  it("rechaza comparaciones sin sentido y salidas faltantes", () => {
    expect(rulesProblem(above200)).toBeNull();
    for (const t of TEMPLATES) expect(rulesProblem(t.rules), t.key).toBeNull();
    expect(rulesProblem({ ...above200, entry: [{ a: P, op: "mayor", b: { k: "rsi", n: 14 } }] })).toMatch(/no tiene sentido/);
    expect(rulesProblem({ ...above200, entry: [{ a: P, op: "mayor", b: { k: "valor", v: 3 } }] })).toMatch(/no tiene sentido/);
    expect(rulesProblem({ ...above200, exit: [] })).toMatch(/forma de salir/);
    expect(rulesProblem({ ...above200, stop: 2 })).toMatch(/stop/);
    expect(rulesProblem({ ...above200, entry: [] })).toMatch(/al menos una/);
  });
  it("exporta a TradingView y Python", () => {
    const rsi2 = TEMPLATES.find((t) => t.key === "rsi-2")?.rules as Rules;
    const pine = toPine(rsi2, "RSI 2", 0.5);
    expect(pine).toContain("//@version=5");
    expect(pine).toContain("ta.rsi(close, 2) < 10");
    expect(pine).toContain("commission_value = 0.5");
    expect(pine).toContain("barsIn >= 10");
    const macd = toPine(TEMPLATES.find((t) => t.key === "macd")?.rules as Rules, "MACD", 0.5);
    expect(macd).toContain("ta.macd(close, 12, 26, 9)");
    expect(macd).toContain("ta.crossover(macdLine, signalLine)");
    const py = toPython(rsi2, "RSI 2", 0.005);
    expect(py).toContain("rsi(c, 2)");
    expect(py).toContain("MAX_DAYS = None, None, None, 10");
  });
});

describe("robustez y búsqueda", () => {
  it("parámetros vecinos: mueve un número por vez", () => {
    const v = neighborVariants(above200);
    expect(v.length).toBeGreaterThanOrEqual(4);
    expect(v.every((x) => x.entry[0]?.b.k === "sma")).toBe(true);
  });

  it("en un mercado con tendencias, la media de 200 pasa pruebas; en ruido puro no se distingue del azar", () => {
    const good = makeSeries(trending(2400));
    const rob = robustness(good, above200, { cost: 0.003, seed: 1 });
    expect(rob.tests.map((t) => t.key)).toEqual(["oos", "vecinos", "walkforward", "montecarlo", "azar", "costos"]);
    expect(rob.full.trades).toBeGreaterThan(3);
    expect(rob.score).toBeGreaterThanOrEqual(0);
    expect(rob.score).toBeLessThanOrEqual(100);

    const r = rng(99);
    let p = 100;
    const noise = makeSeries(series(2400, () => (p *= 1 + (r() - 0.5) * 0.02)));
    const rsi2: Rules = TEMPLATES.find((t) => t.key === "rsi-2")?.rules as Rules;
    const bad = robustness(noise, { ...rsi2, entry: [rsi2.entry[0] as Rules["entry"][number]] }, { cost: 0.01, seed: 1 });
    expect(["fragil", "suerte"]).toContain(bad.verdict);
  });

  it("busca, es repetible con la misma semilla y respeta el riesgo elegido", () => {
    const s = makeSeries(trending(2000, 3));
    const t0 = Date.now();
    const a = searchStrategies(s, { style: "cualquiera", risk: "baja", maxConds: 2, cost: 0.005, seed: 42, keep: 5 });
    const ms = Date.now() - t0;
    expect(ms).toBeLessThan(20_000);
    expect(a.results.length).toBeGreaterThan(0);
    expect(a.evaluated).toBeGreaterThan(200);
    for (const x of a.results) {
      expect(rulesProblem(x.rules)).toBeNull();
      expect(x.rules.stop !== null || x.rules.trail !== null).toBe(true);
      expect(Math.max(x.rules.stop ?? 0, x.rules.trail ?? 0)).toBeLessThanOrEqual(0.07);
      expect(x.rules.entry.length).toBeLessThanOrEqual(2);
    }
    const sorted = a.results.map((x) => x.robustness.score);
    expect([...sorted].sort((x, y) => y - x)).toEqual(sorted);
    const b = searchStrategies(makeSeries(trending(2000, 3)), { style: "cualquiera", risk: "baja", maxConds: 2, cost: 0.005, seed: 42, keep: 5 });
    expect(b.results.map((x) => JSON.stringify(x.rules))).toEqual(a.results.map((x) => JSON.stringify(x.rules)));
  });

  it("calibración: con precios al azar (sin nada que encontrar) casi nunca devuelve algo «confiable»", () => {
    /** Caminata al azar con tendencia de fondo: comprar gana plata, pero ninguna regla tiene ventaja real. */
    const walk = (seed: number, drift: number, vol: number) => {
      const r = rng(seed);
      let p = 100;
      return makeSeries(
        Array.from({ length: 2600 }, (_, i) => {
          const g = Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());
          p *= Math.exp(drift + vol * g);
          return { day: new Date(Date.UTC(2015, 0, 1) + i * 86_400_000).toISOString().slice(0, 10), close: p };
        }),
      );
    };
    let trusted = 0;
    let runs = 0;
    for (let k = 1; k <= 6; k++) {
      const s = walk(k * 101, k % 2 ? 0.0004 : 0, 0.013);
      for (const style of ["tendencia", "rebote"] as const) {
        const res = searchStrategies(s, { style, risk: "media", maxConds: 2, cost: 0.005, seed: k });
        runs++;
        if (res.results.some((x) => x.robustness.verdict === "robusta" || x.robustness.verdict === "prometedora")) trusted++;
      }
    }
    // Sin la corrección (pruebas sobre toda la historia y sin exigir más por mostrar varias) daba «confiable» en ~3 de cada 4.
    expect(trusted).toBeLessThanOrEqual(2);
    expect(runs).toBe(12);
  });

  it("ganar plata no alcanza: hay que ganarle a comprar y quedarse en rendimiento o en riesgo", () => {
    const base = { totalReturn: 0.5, years: 5, buyHold: { totalReturn: 1, cagr: 0.15, maxDrawdown: -0.3 } };
    expect(hasEdge({ ...base, cagr: 0.08, maxDrawdown: -0.25, retDD: 0.32 } as never)).toBe(false);
    expect(hasEdge({ ...base, cagr: 0.1, maxDrawdown: -0.12, retDD: 0.83 } as never)).toBe(true);
    expect(hasEdge({ ...base, cagr: 0.16, maxDrawdown: -0.4, retDD: 0.4 } as never)).toBe(true);
    expect(hasEdge({ ...base, cagr: -0.01, maxDrawdown: -0.05, retDD: -0.2 } as never)).toBe(false);
  });
});
