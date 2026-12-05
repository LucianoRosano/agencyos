import {
  addDays,
  buyChannels,
  cardSavings,
  carryView,
  changesOf,
  convert,
  cumulativeInflation,
  DOLLAR_INFO,
  dollarBySlug,
  dollarVsInflation,
  FX_IMPACTS,
  type FxContext,
  type FxPoint,
  fxAdvice,
  fxScenario,
  gapPct,
  IMPACT_AREAS,
  impactTagsOf,
  monthYearName,
  pctChange,
  type Quote,
  realLevel,
  sellChannels,
  spreadPct,
  valueAt,
  whatsHappening,
} from "@agencyos/core";
import { describe, expect, it } from "vitest";

const series = (start: string, days: number, f: (i: number) => number): FxPoint[] =>
  Array.from({ length: days }, (_, i) => ({ day: addDays(start, i), value: f(i) }));

/** Inflación mensual fija desde un mes (día = fin de mes). */
const monthly = (fromYm: string, n: number, v: number | ((i: number) => number)): FxPoint[] =>
  Array.from({ length: n }, (_, i) => {
    const [y, m] = fromYm.split("-").map(Number) as [number, number];
    const d = new Date(Date.UTC(y, m - 1 + i + 1, 0));
    return { day: d.toISOString().slice(0, 10), value: typeof v === "function" ? v(i) : v };
  });

const QUOTES: Quote[] = [
  { key: "oficial", buy: 1595, sell: 1645 },
  { key: "blue", buy: 1640, sell: 1660 },
  { key: "bolsa", buy: 1654.4, sell: 1656.5 },
  { key: "contadoconliqui", buy: 1747.7, sell: 1748.6 },
  { key: "cripto", buy: 1742.88, sell: 1747 },
  { key: "tarjeta", buy: 2073.5, sell: 2138.5 },
  { key: "mayorista", buy: 1610, sell: 1619 },
];

describe("divisas · cálculos básicos", () => {
  it("busca el último valor en o antes de un día", () => {
    const s = series("2026-01-01", 10, (i) => 100 + i);
    expect(valueAt(s, "2026-01-05")?.value).toBe(104);
    expect(valueAt(s, "2025-12-31")).toBeNull();
    expect(valueAt(s, "2027-01-01")?.value).toBe(109);
  });

  it("variaciones, brecha y diferencia compra/venta", () => {
    expect(pctChange(100, 110)).toBeCloseTo(10);
    expect(pctChange(0, 110)).toBeNull();
    expect(gapPct(1656.5, 1645)).toBeCloseTo(0.699, 2);
    expect(spreadPct(1595, 1645)).toBeCloseTo(3.04, 2);
    const s = series("2025-12-01", 400, (i) => 1000 + i);
    const today = addDays("2025-12-01", 399);
    const c = changesOf(s, 1500, today);
    expect(c.d1).toBeCloseTo((1500 / 1398 - 1) * 100);
    expect(c.d7).not.toBeNull();
    expect(c.ytd).toBeCloseTo((1500 / valueAt(s, "2026-12-31")?.value - 1) * 100);
  });

  it("inflación acumulada y el dólar contra la inflación", () => {
    const inf = monthly("2025-01", 22, 2); // hasta 2026-10
    expect(cumulativeInflation(inf, "2026-01", "2026-03")).toBeCloseTo((1.02 ** 3 - 1) * 100);
    // Dólar que sube 1 % por mes → pierde contra 2 % de inflación.
    const dollar = series("2024-12-01", 760, (i) => 1000 * 1.01 ** (i / 30.4));
    const v = dollarVsInflation(dollar, inf, 12);
    expect(v?.month).toBe("2026-10");
    expect(v?.inflationPct).toBeCloseTo((1.02 ** 12 - 1) * 100);
    expect(v?.dollarPct).toBeGreaterThan(11);
    expect(v?.dollarPct).toBeLessThan(14);
    expect(v?.realPct).toBeLessThan(-8);
  });

  it("nivel real: si los precios suben más que el dólar, hoy está barato contra su historia", () => {
    const inf = monthly("2020-01", 82, 3);
    const dollar = series("2020-01-01", 2500, (i) => 100 * 1.015 ** (i / 30.4));
    const today = "2026-11-30";
    const r = realLevel(dollar, inf, valueAt(dollar, today)?.value, today);
    expect(r).not.toBeNull();
    expect(r?.percentile).toBeLessThan(10);
    expect(r?.vsAverage).toBeLessThan(0);
    expect(r?.priciest.month.startsWith("2020")).toBe(true);
    expect(realLevel(dollar, inf.slice(0, 5), 100, today)).toBeNull();
  });

  it("plazo fijo contra dólar: punto de equilibrio y quién ganó el último mes", () => {
    const c = carryView(24, 1500, 1480, 1.5);
    expect(c?.monthlyPct).toBeCloseTo((24 * 30) / 365);
    expect(c?.breakeven).toBeCloseTo(1500 * (1 + (24 * 30) / 365 / 100));
    expect(c?.last30?.winner).toBe("pesos");
    expect(c?.realMonthlyPct).toBeGreaterThan(0);
    expect(carryView(24, 1500, 1400, 3)?.last30?.winner).toBe("dolar");
    expect(carryView(null, 1500, 1400, 3)).toBeNull();
  });
});

describe("divisas · dónde conviene", () => {
  it("la mejor opción para comprar es la legal más barata; el blue nunca es la «mejor»", () => {
    const b = buyChannels(QUOTES, 1000);
    expect(b.best?.key).toBe("oficial");
    expect(b.channels.map((c) => c.key)).toEqual(["oficial", "bolsa", "blue", "cripto"]);
    expect(b.channels.find((c) => c.key === "bolsa")?.extra).toBeCloseTo(11500);
    const onlyBlueCheap = buyChannels([
      { key: "blue", buy: 1000, sell: 1010 },
      { key: "bolsa", buy: 1100, sell: 1105 },
    ]);
    expect(onlyBlueCheap.channels[0]?.key).toBe("blue");
    expect(onlyBlueCheap.best?.key).toBe("bolsa");
  });

  it("para vender, el que más paga (legal)", () => {
    const s = sellChannels(QUOTES, 100);
    expect(s.best?.key).toBe("cripto");
    expect(s.channels.map((c) => c.key)).toEqual(["cripto", "bolsa", "blue", "oficial"]);
  });

  it("tarjeta: cuánto ahorrás pagando con dólares propios", () => {
    const c = cardSavings(QUOTES, 100);
    expect(c?.withCard).toBeCloseTo(213850);
    expect(c?.withOwn).toBeCloseTo(164500);
    expect(c?.via).toBe("Oficial");
    expect(c?.surchargePct).toBeCloseTo(30);
    expect(c?.savingsPct).toBeGreaterThan(20);
    expect(cardSavings([{ key: "oficial", buy: 1, sell: 2 }])).toBeNull();
  });

  it("convierte entre monedas usando pesos como puente", () => {
    expect(convert(100, 1656.5, 1)).toBeCloseTo(165650);
    expect(convert(165650, 1, 1656.5)).toBeCloseTo(100);
    expect(convert(10, 1800, 1656.5)).toBeCloseTo(10.866, 2);
    expect(convert(10, 0, 1)).toBeNull();
  });
});

describe("divisas · qué está pasando y qué conviene", () => {
  const board = (over: Partial<Record<string, { d7?: number; gap?: number; gap30?: number }>> = {}): FxContext["board"] =>
    (["oficial", "bolsa", "blue", "contadoconliqui"] as const).map((k) => {
      const q = QUOTES.find((x) => x.key === k) as (typeof QUOTES)[number];
      const o = over[k] ?? {};
      return {
        key: k,
        sell: q.sell,
        buy: q.buy,
        changes: { d1: 0.1, d7: o.d7 ?? 0.5, d30: 1.2, d365: 20, ytd: 18 },
        gap: o.gap ?? (k === "oficial" ? null : gapPct(q.sell, 1645)),
        gap30: o.gap30 ?? null,
      };
    });
  const base: FxContext = {
    today: "2026-12-04",
    board: board(),
    inflation: monthly("2025-11", 12, 2),
    riskNow: 984,
    risk30: 1100,
    tna: 20,
    vsInflation: { month: "2026-10", months: 12, dollarPct: 15, inflationPct: 27, realPct: -9.4 },
    real: {
      percentile: 18,
      since: "2017-01",
      vsAverage: -22,
      yearAgoToday: 1900,
      cheapest: { month: "2017-12", value: 1200 },
      priciest: { month: "2019-09", value: 3500 },
      inflationUntil: "2026-10",
    },
  };

  it("arma la lectura con datos (calma, brecha, inflación, nivel real, tasa, riesgo y temporada)", () => {
    const ins = whatsHappening(base);
    const keys = ins.map((i) => i.key);
    expect(keys).toEqual(["calma", "brecha", "inflacion", "real", "tasa", "riesgo", "canje", "temporada"]);
    expect(ins.find((i) => i.key === "brecha")?.title).toMatch(/mínima/);
    expect(ins.find((i) => i.key === "inflacion")?.title).toBe("Los precios subieron más que el dólar");
    expect(ins.find((i) => i.key === "real")?.tone).toBe("good");
    expect(ins.find((i) => i.key === "tasa")?.title).toMatch(/pierde/);
    expect(ins.find((i) => i.key === "riesgo")?.body).toBe("Bajó 116 puntos en un mes.");
    expect(ins.find((i) => i.key === "temporada")?.title).toBe("Temporada de verano");
    for (const i of ins) expect(i.why.length).toBeGreaterThan(40);
  });

  it("detecta una semana de suba y una brecha que se abre", () => {
    const ins = whatsHappening({ ...base, today: "2027-09-10", board: board({ bolsa: { d7: 4, gap: 25, gap30: 12 }, blue: { d7: 5, gap: 28 } }) });
    expect(ins[0]?.key).toBe("semana");
    expect(ins[0]?.tone).toBe("up");
    const gap = ins.find((i) => i.key === "brecha");
    expect(gap?.tone).toBe("warn");
    expect(gap?.body).toMatch(/Se abrió/);
    expect(ins.find((i) => i.key === "temporada")?.title).toBe("Época electoral");
  });

  it("ideas según tu situación, con los números de hoy", () => {
    const adv = fxAdvice(base, QUOTES, carryView(20, 1656.5, 1640, 2));
    expect(adv.map((a) => a.key)).toEqual(["ahorrar", "pesos", "viajar", "cobras", "deudas"]);
    expect(adv[0]?.points[0]).toMatch(/Oficial: USD 1\.000 te salen \$ 1\.645\.000/);
    expect(adv[0]?.points.some((p) => /barato contra su historia/.test(p))).toBe(true);
    expect(adv[2]?.points[0]).toMatch(/ahorrás/);
  });

  it("mes y año en castellano", () => {
    expect(monthYearName("2026-10")).toBe("octubre 2026");
  });
});

describe("divisas · tu exposición e impacto", () => {
  const e = {
    savingsUsd: 2000,
    investUsd: 1000,
    receivableUsd: 500,
    payableUsd: 300,
    monthlyCostsUsd: 120,
    monthlyIncomeUsd: 800,
    rate: 1650,
    rateLabel: "MEP",
  };

  it("simula una suba y una baja", () => {
    const up = fxScenario(e, 10);
    expect(up.netUsd).toBe(3200);
    expect(up.wealthArs).toBeCloseTo(3200 * 165);
    expect(up.costsArs).toBeCloseTo(120 * 165);
    expect(up.monthlyArs).toBeCloseTo((800 - 120) * 165);
    expect(up.verdict).toBe("gana");
    expect(fxScenario(e, -10).verdict).toBe("pierde");
    expect(fxScenario({ ...e, savingsUsd: 0, investUsd: 0, receivableUsd: 0, payableUsd: 0, monthlyCostsUsd: 0, monthlyIncomeUsd: 0 }, 10).verdict).toBe(
      "neutro",
    );
  });

  it("catálogo de impacto completo y coherente", () => {
    expect(FX_IMPACTS.length).toBeGreaterThanOrEqual(25);
    expect(new Set(FX_IMPACTS.map((i) => i.key)).size).toBe(FX_IMPACTS.length);
    for (const a of IMPACT_AREAS) expect(FX_IMPACTS.some((i) => i.area === a)).toBe(true);
    for (const i of FX_IMPACTS) {
      expect(i.up.text.length).toBeGreaterThan(20);
      expect(i.down.text.length).toBeGreaterThan(10);
      expect(i.tip.length).toBeGreaterThan(20);
    }
    const tags = impactTagsOf({ ...e, subsUsd: 20 });
    expect([...tags].sort()).toEqual(["costs_usd", "debt_usd", "income_usd", "invest", "savings_usd", "subs_usd"]);
  });

  it("cada dólar tiene su ficha y su dirección", () => {
    expect(dollarBySlug("mep")?.key).toBe("bolsa");
    expect(dollarBySlug("ccl")?.key).toBe("contadoconliqui");
    expect(dollarBySlug("x")).toBeNull();
    expect(DOLLAR_INFO.blue.legal).toBe(false);
    expect(DOLLAR_INFO.tarjeta.buyable).toBe(false);
  });
});
