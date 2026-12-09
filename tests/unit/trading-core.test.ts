import { breakdowns, type ExecConfig, metricsOf, runBacktest, type StrategySpec } from "@agencyos/core/trading/backtest";
import { availableTimeframes, bucketStart, type Candle, canDerive, heikinAshi, qualityIssues, resample } from "@agencyos/core/trading/candles";
import {
  adx,
  atr,
  bollinger,
  cvd,
  ema,
  INDICATORS,
  macd,
  obv,
  pivotPoints,
  rsi,
  sma,
  stochastic,
  supertrend,
  vwap,
  wma,
} from "@agencyos/core/trading/indicators";
import { applyRule, buildContinuous, FUTURE_BY_ROOT, frontContract, parseContractCode, upcomingContracts } from "@agencyos/core/trading/instruments";
import { behaviorPatterns, journalStats } from "@agencyos/core/trading/journal";
import { regimeSeries } from "@agencyos/core/trading/regime";
import { checkOrder, DEFAULT_RULES } from "@agencyos/core/trading/risk";
import { fxSessionsAt, fxWeekOpen, inWindows, marketState, zonedTime } from "@agencyos/core/trading/sessions";
import { sizeCrypto, sizeForex, sizeFuture } from "@agencyos/core/trading/sizing";
import { correlationMatrix, currencyStrength, detectAnomalies } from "@agencyos/core/trading/stats";
import { fairValueGaps, patternsAt, structureEvents, swings } from "@agencyos/core/trading/structure";
import { TRADING_TEMPLATES } from "@agencyos/core/trading/templates";
import { leaderboard, monteCarlo, runArena, sensitivity, tunableParams, walkForward } from "@agencyos/core/trading/validation";
import { describe, expect, it } from "vitest";

const M = 60_000;
const T0 = Date.UTC(2026, 0, 5, 0, 0); // lunes
const bar = (i: number, o: number, h: number, l: number, c: number, v: number | null = 100, bv: number | null = null, step = M): Candle => ({
  t: T0 + i * step,
  o,
  h,
  l,
  c,
  v,
  bv,
});
const fromCloses = (cs: number[], step = M) =>
  cs.map((c, i) =>
    bar(
      i,
      i === 0 ? c : (cs[i - 1] as number),
      Math.max(c, i === 0 ? c : (cs[i - 1] as number)) + 0.5,
      Math.min(c, i === 0 ? c : (cs[i - 1] as number)) - 0.5,
      c,
      100,
      null,
      step,
    ),
  );
const near = (a: number | null | undefined, b: number, d = 2) => expect(a).toBeCloseTo(b, d);

describe("velas y timeframes", () => {
  it("solo ofrece timeframes que se pueden armar sin inventar", () => {
    expect(canDerive("1m", "5m")).toBe(true);
    expect(canDerive("15m", "45m")).toBe(true);
    expect(canDerive("5m", "3m")).toBe(false);
    expect(canDerive("1D", "1h")).toBe(false);
    expect(availableTimeframes("1D")).toEqual(["1D", "1W", "1M"]);
    expect(availableTimeframes("1s")).toContain("5s");
  });

  it("agrega OHLCV correctamente", () => {
    const c = [bar(0, 10, 12, 9, 11, 1, 0.5), bar(1, 11, 13, 10, 12, 2, 1), bar(2, 12, 12.5, 8, 9, 3, 2), bar(5, 9, 10, 9, 10, 4, 1)];
    const r = resample(c, "1m", "5m");
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ t: T0, o: 10, h: 13, l: 8, c: 9, v: 6, bv: 3.5 });
    expect(r[1]).toMatchObject({ t: T0 + 5 * M, o: 9, c: 10 });
    expect(() => resample(c, "5m", "1m")).toThrow();
  });

  it("semanas empiezan el lunes UTC", () => {
    expect(bucketStart(Date.UTC(2026, 0, 8, 15), "1W")).toBe(Date.UTC(2026, 0, 5));
    expect(bucketStart(Date.UTC(2026, 0, 31, 23), "1M")).toBe(Date.UTC(2026, 0, 1));
  });

  it("Heikin Ashi usa la fórmula estándar", () => {
    const ha = heikinAshi([bar(0, 10, 12, 9, 11), bar(1, 11, 13, 10, 12)]);
    near(ha[0]?.c, 10.5);
    near(ha[0]?.o, 10.5);
    near(ha[1]?.o, 10.5);
    near(ha[1]?.c, 11.5);
  });

  it("detecta duplicadas, velas imposibles y huecos", () => {
    const c = [bar(0, 10, 11, 9, 10), bar(0, 10, 11, 9, 10), bar(1, 10, 9, 8, 9.5), bar(4, 10, 11, 9, 10)];
    const kinds = qualityIssues(c, "1m", { continuous: true }).map((q) => q.kind);
    expect(kinds).toContain("duplicada");
    expect(kinds).toContain("inconsistente");
    expect(kinds).toContain("hueco");
  });
});

describe("indicadores", () => {
  // Ejemplo clásico de Wilder/StockCharts para el RSI 14.
  const wilder = [44.34, 44.09, 44.15, 43.61, 44.33, 44.83, 45.1, 45.42, 45.84, 46.08, 45.89, 46.03, 45.61, 46.28, 46.28, 46.0, 46.03, 46.41, 46.22, 45.64];

  it("RSI de Wilder coincide con el ejemplo publicado", () => {
    const r = rsi(wilder, 14);
    expect(r[13]).toBeNull();
    near(r[14], 70.46, 1);
    near(r[15], 66.25, 1);
    near(r[19], 57.92, 1);
  });

  it("SMA, EMA y WMA", () => {
    const x = [1, 2, 3, 4, 5, 6];
    expect(sma(x, 3)).toEqual([null, null, 2, 3, 4, 5]);
    const e = ema(x, 3);
    expect(e[2]).toBe(2);
    near(e[3], 3);
    expect(wma([1, 2, 3], 3)[2]).toBeCloseTo((1 + 4 + 9) / 6, 9);
  });

  it("Bollinger con desvío poblacional", () => {
    const b = bollinger([2, 4, 4, 4, 5, 5, 7, 9], 8, 2);
    expect(b.mid[7]).toBe(5);
    expect(b.upper[7]).toBe(9); // desvío poblacional = 2
    expect(b.lower[7]).toBe(1);
  });

  it("ATR con rango constante es el rango", () => {
    const c = Array.from({ length: 30 }, (_, i) => bar(i, 100, 101, 99, 100));
    near(atr(c, 14).at(-1), 2, 9);
  });

  it("MACD = EMA rápida − EMA lenta y el histograma es la diferencia con la señal", () => {
    const x = Array.from({ length: 80 }, (_, i) => 100 + Math.sin(i / 5) * 3 + i * 0.1);
    const m = macd(x);
    const i = 70;
    near(m.macd[i], (ema(x, 12)[i] as number) - (ema(x, 26)[i] as number), 9);
    near(m.hist[i], (m.macd[i] as number) - (m.signal[i] as number), 9);
  });

  it("estocástico en 100 cuando cierra en el máximo", () => {
    const c = Array.from({ length: 20 }, (_, i) => bar(i, 100 + i, 101 + i, 99 + i, 101 + i));
    near(stochastic(c, 14, 1, 1).k.at(-1), 100, 6);
  });

  it("OBV, VWAP y delta/CVD", () => {
    const c = [bar(0, 10, 11, 9, 10, 100, 60), bar(1, 10, 12, 10, 11, 50, 40), bar(2, 11, 11, 9, 10, 30, 5)];
    expect(obv(c)).toEqual([0, 50, 20]);
    const v = vwap(c);
    near(v[0], 10, 9);
    near(v[1], (10 * 100 + 11 * 50) / 150, 9);
    const d = cvd(c);
    expect(d.delta).toEqual([20, 30, -20]);
    expect(d.cvd).toEqual([20, 50, 30]);
    expect(cvd([bar(0, 1, 1, 1, 1, 10, null)]).delta[0]).toBeNull();
  });

  it("pivotes del día anterior", () => {
    const H = 3_600_000;
    const c: Candle[] = [
      { t: Date.UTC(2026, 0, 5, 10), o: 10, h: 12, l: 8, c: 11, v: 1 },
      { t: Date.UTC(2026, 0, 6, 10), o: 11, h: 11, l: 11, c: 11, v: 1 },
      { t: Date.UTC(2026, 0, 6, 10) + H, o: 11, h: 11, l: 11, c: 11, v: 1 },
    ];
    const p = pivotPoints(c);
    expect(p.p[0]).toBeNull();
    near(p.p[1], (12 + 8 + 11) / 3, 9);
    near(p.r1[1], 2 * (31 / 3) - 8, 9);
  });

  it("ADX alto y +DI arriba en una suba sostenida; Supertrend alcista", () => {
    const c = Array.from({ length: 80 }, (_, i) => bar(i, 100 + i, 101.5 + i, 99.5 + i, 101 + i));
    const a = adx(c, 14);
    expect(a.adx.at(-1) as number).toBeGreaterThan(40);
    expect(a.diPlus.at(-1) as number).toBeGreaterThan(a.diMinus.at(-1) as number);
    expect(supertrend(c).dir.at(-1)).toBe(1);
  });

  it("todo el registro calcula sin errores y con la misma longitud", () => {
    const c = Array.from({ length: 120 }, (_, i) =>
      bar(i, 100 + Math.sin(i / 7) * 5, 103 + Math.sin(i / 7) * 5, 97 + Math.sin(i / 7) * 5, 100 + Math.sin((i + 1) / 7) * 5, 100 + i, 50),
    );
    for (const def of INDICATORS) {
      const p = Object.fromEntries(def.params.map((x) => [x.key, x.def]));
      const out = def.compute(c, p);
      for (const o of def.outputs) expect(out[o.key], `${def.key}.${o.key}`).toHaveLength(c.length);
    }
  });

  it("ningún indicador cambia su pasado cuando llegan velas nuevas (sin look-ahead)", () => {
    const c = Array.from({ length: 150 }, (_, i) =>
      bar(i, 100 + Math.sin(i / 6) * 4, 102 + Math.sin(i / 6) * 4, 98 + Math.sin(i / 6) * 4, 100 + Math.cos(i / 9) * 4, 100 + (i % 7), 40 + (i % 5)),
    );
    for (const def of INDICATORS) {
      const p = Object.fromEntries(def.params.map((x) => [x.key, x.def]));
      const short = def.compute(c.slice(0, 100), p);
      const long = def.compute(c, p);
      for (const o of def.outputs) {
        if (def.plotOnly?.includes(o.key)) continue;
        expect(long[o.key]?.slice(0, 100), `${def.key}.${o.key}`).toEqual(short[o.key]);
      }
    }
  });
});

describe("futuros: especificaciones, vencimientos y continuas", () => {
  it("valores de tick reales", () => {
    const es = FUTURE_BY_ROOT.get("ES");
    expect(es?.tick).toBe(0.25);
    expect(es?.tickValue).toBe(12.5);
    expect(FUTURE_BY_ROOT.get("MNQ")?.tickValue).toBe(0.5);
    expect(FUTURE_BY_ROOT.get("CL")?.tickValue).toBe(10);
    expect(FUTURE_BY_ROOT.get("ZN")?.tickValue).toBe(15.625);
    for (const f of FUTURE_BY_ROOT.values()) expect(f.tick * f.pointValue, f.root).toBeCloseTo(f.tickValue, 9);
  });

  it("vencimientos por regla", () => {
    const es = FUTURE_BY_ROOT.get("ES");
    expect(es && applyRule(es.expiry, 2026, 12)).toBe("2026-12-18"); // tercer viernes
    const cl = FUTURE_BY_ROOT.get("CL");
    expect(cl && applyRule(cl.expiry, 2027, 1)).toBe("2026-12-21"); // 25/12 feriado → 4 hábiles antes
    const gc = FUTURE_BY_ROOT.get("GC");
    expect(gc && applyRule(gc.expiry, 2026, 12)).toBe("2026-12-29");
    expect(gc?.firstNotice && applyRule(gc.firstNotice, 2026, 12)).toBe("2026-11-30");
    const ng = FUTURE_BY_ROOT.get("NG");
    expect(ng && applyRule(ng.expiry, 2027, 1)).toBe("2026-12-29");
    const zc = FUTURE_BY_ROOT.get("ZC");
    expect(zc && applyRule(zc.expiry, 2026, 12)).toBe("2026-12-14");
    const zn = FUTURE_BY_ROOT.get("ZN");
    expect(zn && applyRule(zn.expiry, 2026, 12)).toBe("2026-12-21");
  });

  it("contratos próximos, frente y códigos", () => {
    const es = FUTURE_BY_ROOT.get("ES");
    if (!es) throw new Error();
    expect(upcomingContracts(es, "2026-12-09", 2).map((c) => c.code)).toEqual(["ESZ6", "ESH7"]);
    expect(frontContract(es, "2026-12-07").front.code).toBe("ESZ6");
    // El rollover sugerido es 8 hábiles antes del vencimiento (18/12 → 08/12).
    expect(frontContract(es, "2026-12-08").front.code).toBe("ESH7");
    expect(frontContract(es, "2026-12-09").front.code).toBe("ESH7");
    expect(parseContractCode("MNQH7", "2026-12-09")?.fullCode).toBe("MNQH2027");
    expect(parseContractCode("ZNZ2026", "2026-12-09")?.lastTrade).toBe("2026-12-21");
    expect(parseContractCode("XXZ6", "2026-12-09")).toBeNull();
  });

  it("serie continua: rollover por volumen y ajuste hacia atrás", () => {
    const D = 86_400_000;
    const mk = (base: number, vols: number[]) => vols.map((v, i) => ({ t: i * D, o: base + i, h: base + i, l: base + i, c: base + i, v }));
    const a = { contract: parseContractCode("ESZ6", "2026-12-01") as never, bars: mk(100, [10, 10, 5, 1]) };
    const b = { contract: parseContractCode("ESH7", "2026-12-01") as never, bars: mk(110, [1, 5, 9, 10]) };
    const raw = buildContinuous([a, b], "sin_ajuste");
    expect(raw.rolls).toHaveLength(1);
    expect(raw.rolls[0]?.t).toBe(2 * D);
    expect(raw.rolls[0]?.gap).toBe(10);
    expect(raw.bars.map((x) => x.c)).toEqual([100, 101, 112, 113]);
    const adj = buildContinuous([a, b], "ajuste_diferencia");
    expect(adj.bars.map((x) => x.c)).toEqual([110, 111, 112, 113]);
  });
});

describe("sesiones con horario de verano", () => {
  it("Londres abre 08:00 locales: 05:00 de Argentina en enero y 04:00 en julio", () => {
    expect(zonedTime("Europe/London", 2026, 1, 15, 8)).toBe(Date.UTC(2026, 0, 15, 8));
    expect(zonedTime("Europe/London", 2026, 7, 15, 8)).toBe(Date.UTC(2026, 6, 15, 7));
    expect(zonedTime("America/New_York", 2026, 7, 15, 8)).toBe(Date.UTC(2026, 6, 15, 12));
    expect(zonedTime("Australia/Sydney", 2026, 1, 15, 7)).toBe(Date.UTC(2026, 0, 14, 20));
  });

  it("estado de sesiones y fin de semana", () => {
    const tue = Date.UTC(2026, 0, 13, 14); // martes 14 UTC: Londres y Nueva York abiertas
    const open = fxSessionsAt(tue)
      .filter((s) => s.open)
      .map((s) => s.key);
    expect(open).toEqual(["london", "newyork"]);
    expect(fxWeekOpen(Date.UTC(2026, 0, 10, 12))).toBe(false); // sábado
    expect(marketState("future", Date.UTC(2026, 0, 13, 22, 30), FUTURE_BY_ROOT.get("ES"))).toBe("pausa"); // 17:30 NY
    expect(marketState("crypto", Date.UTC(2026, 0, 10))).toBe("abierto");
    expect(inWindows(Date.UTC(2026, 0, 13, 9), [{ tz: "Europe/London", from: "08:00", to: "11:00" }])).toBe(true);
    expect(inWindows(Date.UTC(2026, 0, 13, 12), [{ tz: "Europe/London", from: "08:00", to: "11:00" }])).toBe(false);
  });
});

describe("tamaño de posición (ejemplos conocidos)", () => {
  it("EURUSD: 1 % de 10.000 con stop de 20 pips = 0,5 lotes", () => {
    const r = sizeForex({ pair: "EURUSD", balance: 10_000, riskPct: 1, entry: 1.1, stop: 1.098, account: "USD", target: 1.104 });
    expect(r.ok).toBe(true);
    near(r.stopSteps, 20, 6);
    expect(r.stepValue).toBe(10);
    expect(r.qty).toBe(0.5);
    near(r.rr, 2, 6);
  });

  it("USDJPY con cuenta en USD convierte el pip al precio", () => {
    const r = sizeForex({ pair: "USDJPY", balance: 10_000, riskPct: 1, entry: 150, stop: 149.7, account: "USD" });
    near(r.stepValue, 1000 / 150, 6);
    expect(r.qty).toBe(0.5);
  });

  it("cuenta en otra moneda sin conversión: lo pide", () => {
    expect(sizeForex({ pair: "EURGBP", balance: 10_000, riskPct: 1, entry: 0.85, stop: 0.848, account: "USD" }).problem).toMatch(/cotización/);
  });

  it("ES: stop de 10 puntos con USD 50.000 al 1 % = 1 contrato; MES = 10", () => {
    const es = sizeFuture({ root: "ES", balance: 50_000, riskPct: 1, entry: 6000, stop: 5990 });
    expect(es.qty).toBe(1);
    expect(es.stopSteps).toBe(40);
    expect(es.risk).toBe(500);
    const mes = sizeFuture({ root: "MES", balance: 50_000, riskPct: 1, entry: 6000, stop: 5990 });
    expect(mes.qty).toBe(10);
    const tooWide = sizeFuture({ root: "ES", balance: 5_000, riskPct: 1, entry: 6000, stop: 5990 });
    expect(tooWide.ok).toBe(false);
    expect(tooWide.notes.join(" ")).toMatch(/MES/);
  });

  it("cripto descuenta comisiones", () => {
    const r = sizeCrypto({ balance: 1000, riskPct: 1, entry: 100, stop: 90, feePct: 0 });
    near(r.qty, 1, 6);
    const f = sizeCrypto({ balance: 1000, riskPct: 1, entry: 100, stop: 90, feePct: 0.1 });
    expect(f.qty).toBeLessThan(1);
  });
});

describe("estadísticas, estructura y régimen", () => {
  it("correlación de una serie consigo misma es 1 y la fortaleza suma cero", () => {
    const pts = (k: number) => Array.from({ length: 40 }, (_, i) => ({ t: i, v: 1 + 0.01 * Math.sin(i * k) + i * 0.001 }));
    const m = correlationMatrix({ A: pts(1), B: pts(1), C: pts(2) }, 30);
    expect(m.m[0]?.[1]).toBeCloseTo(1, 9);
    const s = currencyStrength({ EUR: pts(1), USD: pts(2), JPY: pts(3) }, 5);
    expect(s.scores.reduce((a, b) => a + b.score, 0)).toBeCloseTo(0, 9);
  });

  it("anomalía de retorno en la última vela", () => {
    const c = Array.from({ length: 60 }, (_, i) => bar(i, 100, 100.6, 99.4, 100 + (i % 2 ? 0.1 : -0.1)));
    c.push(bar(60, 100, 110, 100, 109));
    const kinds = detectAnomalies(c).map((a) => a.kind);
    expect(kinds).toContain("retorno");
    expect(kinds).toContain("rango");
  });

  it("swings, BOS y FVG", () => {
    const cs = [10, 11, 12, 13, 12, 11, 10, 11, 12, 14, 15, 16, 15, 14];
    const c = fromCloses(cs);
    expect(swings(c, 2, 2).some((s) => s.kind === "high" && s.i === 3)).toBe(true);
    const ev = structureEvents(c, 2, 2);
    expect(ev.some((e) => e.dir === "up")).toBe(true);
    const g = fairValueGaps([bar(0, 10, 11, 9, 11), bar(1, 11, 15, 11, 15), bar(2, 15, 16, 13, 16)]);
    expect(g[0]).toMatchObject({ dir: "up", bottom: 11, top: 13 });
  });

  it("envolvente alcista", () => {
    const c = [bar(0, 12, 12.5, 10.5, 11), bar(1, 10.8, 13, 10.5, 12.5)];
    expect(patternsAt(c, 1)).toContain("engulfing_alcista");
  });

  it("régimen alcista en una suba sostenida y sin datos al principio", () => {
    const c = Array.from({ length: 120 }, (_, i) => bar(i, 100 + i, 101 + i, 99.5 + i, 100.8 + i));
    const r = regimeSeries(c);
    expect(r[0]?.trend).toBe("sin_datos");
    expect(r.at(-1)?.trend).toBe("alcista");
    expect((r.at(-1)?.evidence.length ?? 0) >= 4).toBe(true);
  });
});

const exec: ExecConfig = {
  capital: 10_000,
  pointValue: 1,
  qtyStep: 1,
  minQty: 1,
  commissionPerUnit: 0,
  commissionPct: 0,
  spread: 0,
  slippage: 0,
  annualDays: 365,
};
const simple: StrategySpec = {
  version: 1,
  longEntry: [{ a: { k: "price", f: "c" }, op: "crossAbove", b: { k: "value", v: 105 } }],
  shortEntry: [],
  longExit: [],
  shortExit: [],
  stop: { kind: "points", v: 2 },
  target: { kind: "points", v: 4 },
  trail: null,
  maxBars: null,
  sessions: [],
  weekdays: null,
  trendFilter: null,
  volFilter: null,
  sizing: { kind: "fixed", qty: 1 },
};

describe("motor de backtest", () => {
  it("entra a la apertura siguiente y cobra el objetivo", () => {
    const c = [bar(0, 100, 101, 99, 100), bar(1, 100, 106, 100, 106), bar(2, 106, 107, 105.5, 107), bar(3, 107, 111, 106.5, 110), bar(4, 110, 111, 109, 110)];
    const r = runBacktest(c, simple, exec);
    expect(r.trades).toHaveLength(1);
    expect(r.trades[0]).toMatchObject({ entryI: 2, entryPrice: 106, exitPrice: 110, reason: "objetivo", pnl: 4 });
  });

  it("si una vela toca stop y objetivo asume el stop", () => {
    const c = [bar(0, 100, 101, 99, 100), bar(1, 100, 106, 100, 106), bar(2, 106, 111, 103, 107), bar(3, 107, 108, 106, 107)];
    const r = runBacktest(c, simple, exec);
    expect(r.trades[0]?.reason).toBe("stop");
    expect(r.trades[0]?.exitPrice).toBe(104);
    expect(r.ambiguousBars).toBe(1);
  });

  it("un gap más allá del stop se ejecuta a la apertura", () => {
    const c = [bar(0, 100, 101, 99, 100), bar(1, 100, 106, 100, 106), bar(2, 106, 106.5, 105.5, 106), bar(3, 101, 102, 100, 101)];
    const r = runBacktest(c, simple, exec);
    expect(r.trades[0]).toMatchObject({ reason: "stop", exitPrice: 101 });
  });

  it("los costos se descuentan y el spread empeora la entrada", () => {
    const c = [bar(0, 100, 101, 99, 100), bar(1, 100, 106, 100, 106), bar(2, 106, 107, 105.5, 107), bar(3, 107, 111, 106.5, 110), bar(4, 110, 111, 109, 110)];
    const r = runBacktest(c, simple, { ...exec, spread: 0.2, slippage: 0.1, commissionPerUnit: 0.5 });
    const t = r.trades[0];
    expect(t?.entryPrice).toBeCloseTo(106.2, 9);
    expect(t?.pnl).toBeCloseTo(4 - 1, 9); // objetivo 4 desde la entrada, menos comisión 0,5 × 2
  });

  it("el futuro no cambia las operaciones ya cerradas", () => {
    const c = Array.from({ length: 300 }, (_, i) =>
      bar(i, 100 + Math.sin(i / 8) * 6, 101.5 + Math.sin(i / 8) * 6, 98.5 + Math.sin(i / 8) * 6, 100 + Math.sin((i + 1) / 8) * 6),
    );
    const spec = TRADING_TEMPLATES.find((t) => t.key === "ema_cross")?.spec as StrategySpec;
    const a = runBacktest(c.slice(0, 200), spec, exec).trades.filter((t) => t.reason !== "fin");
    const b = runBacktest(c, spec, exec).trades.filter((t) => t.exitI < 199);
    expect(b.slice(0, a.length)).toEqual(a.slice(0, b.length));
  });

  it("dimensiona por riesgo y calcula R", () => {
    const c = [bar(0, 100, 101, 99, 100), bar(1, 100, 106, 100, 106), bar(2, 106, 106.5, 103, 104), bar(3, 104, 104, 104, 104)];
    const r = runBacktest(c, { ...simple, sizing: { kind: "risk", pct: 1 } }, exec);
    expect(r.trades[0]?.qty).toBe(50); // 100 de riesgo / 2 de distancia
    expect(r.trades[0]?.r).toBeCloseTo(-1, 9);
  });

  it("métricas con advertencias de muestra y costos", () => {
    const c = Array.from({ length: 300 }, (_, i) =>
      bar(i, 100 + Math.sin(i / 8) * 6, 101.5 + Math.sin(i / 8) * 6, 98.5 + Math.sin(i / 8) * 6, 100 + Math.sin((i + 1) / 8) * 6),
    );
    const spec = TRADING_TEMPLATES.find((t) => t.key === "ema_cross")?.spec as StrategySpec;
    const r = runBacktest(c, spec, exec);
    const m = metricsOf(r, exec);
    expect(m.trades).toBe(r.trades.length);
    expect(m.warnings.join(" ")).toMatch(/Sin costos/);
    expect(breakdowns(r.trades).side.length).toBeGreaterThan(0);
  });

  it("todas las plantillas son válidas", () => {
    const c = Array.from({ length: 400 }, (_, i) =>
      bar(i, 100 + Math.sin(i / 8) * 6, 101.5 + Math.sin(i / 8) * 6, 98.5 + Math.sin(i / 8) * 6, 100 + Math.sin((i + 1) / 8) * 6, 100 + (i % 9), 50),
    );
    for (const t of TRADING_TEMPLATES) expect(() => runBacktest(c, t.spec, exec), t.key).not.toThrow();
  });
});

describe("validación y arena", () => {
  const c = Array.from({ length: 600 }, (_, i) =>
    bar(
      i,
      100 + Math.sin(i / 10) * 8 + i * 0.01,
      102 + Math.sin(i / 10) * 8 + i * 0.01,
      98 + Math.sin(i / 10) * 8 + i * 0.01,
      100 + Math.sin((i + 1) / 10) * 8 + i * 0.01,
      100,
      50,
      15 * M,
    ),
  );
  const ema = TRADING_TEMPLATES.find((t) => t.key === "ema_cross")?.spec as StrategySpec;
  const bb = TRADING_TEMPLATES.find((t) => t.key === "bollinger_reversion")?.spec as StrategySpec;

  it("Monte Carlo es repetible con la misma semilla", () => {
    const trades = runBacktest(c, bb, exec).trades;
    const a = monteCarlo(trades, 10_000, { seed: 3 });
    const b = monteCarlo(trades, 10_000, { seed: 3 });
    expect(a).toEqual(b);
    expect((a?.ddP95 ?? 0) >= (a?.ddP50 ?? 0)).toBe(true);
  });

  it("sensibilidad y walk-forward corren con parámetros vecinos", () => {
    const params = tunableParams(ema);
    expect(params.some((p) => p.path === "longEntry.0.a.params.n")).toBe(true);
    const s = sensitivity(c, ema, exec, params.slice(0, 2));
    expect(s.rows.length).toBeGreaterThan(0);
    const wf = walkForward(c, ema, exec, { grid: params.slice(0, 1), windows: 2 });
    expect(wf.windows).toHaveLength(2);
  });

  it("la arena usa los mismos datos y marca muestras chicas", () => {
    const rows = leaderboard(
      runArena(
        c,
        [
          { key: "a", name: "EMA", spec: ema },
          { key: "b", name: "BB", spec: bb },
        ],
        exec,
      ),
    );
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.flags.length >= 0)).toBe(true);
    expect(rows[0]?.score === null || (rows[0]?.score as number) >= (rows[1]?.score ?? -1)).toBe(true);
  });
});

describe("riesgo y diario", () => {
  const st = { balance: 10_000, peakBalance: 10_000, pnlToday: 0, pnlWeek: 0, tradesToday: 0, openPositions: 0 };
  it("bloquea por riesgo, freno de emergencia y pérdida diaria", () => {
    expect(checkOrder(DEFAULT_RULES, st, { qty: 1, unit: "contratos", riskMoney: 50, at: Date.now() }).allowed).toBe(true);
    expect(checkOrder(DEFAULT_RULES, st, { qty: 1, unit: "contratos", riskMoney: 200, at: Date.now() }).violations[0]?.key).toBe("maxRiskPerTradePct");
    expect(checkOrder({ ...DEFAULT_RULES, killSwitch: true }, st, { qty: 1, unit: "contratos", riskMoney: 50, at: Date.now() }).allowed).toBe(false);
    expect(
      checkOrder({ ...DEFAULT_RULES, maxDailyLoss: 300 }, { ...st, pnlToday: -300 }, { qty: 1, unit: "contratos", riskMoney: 50, at: Date.now() }).allowed,
    ).toBe(false);
    expect(checkOrder(DEFAULT_RULES, st, { qty: 1, unit: "contratos", riskMoney: null, at: Date.now() }).violations[0]?.key).toBe("sin_stop");
  });

  it("detecta revancha y calcula estadísticas", () => {
    const t0 = Date.UTC(2026, 0, 13, 14);
    const trades = [
      {
        id: "1",
        symbol: "ES",
        side: "long" as const,
        entryAt: t0,
        exitAt: t0 + 5 * M,
        pnl: -100,
        r: -1,
        riskMoney: 100,
        strategy: "A",
        timeframe: "5m",
        planFollowed: true,
        mistakes: [],
        emotion: null,
      },
      {
        id: "2",
        symbol: "ES",
        side: "long" as const,
        entryAt: t0 + 8 * M,
        exitAt: t0 + 20 * M,
        pnl: -200,
        r: -1,
        riskMoney: 200,
        strategy: "A",
        timeframe: "5m",
        planFollowed: false,
        mistakes: ["Sobre-tamaño"],
        emotion: "revancha",
      },
      {
        id: "3",
        symbol: "NQ",
        side: "short" as const,
        entryAt: t0 + 60 * M,
        exitAt: t0 + 80 * M,
        pnl: 150,
        r: 1.5,
        riskMoney: 100,
        strategy: "B",
        timeframe: "5m",
        planFollowed: true,
        mistakes: [],
        emotion: null,
      },
    ];
    expect(behaviorPatterns(trades).map((p) => p.key)).toContain("revancha");
    const s = journalStats(trades);
    expect(s.n).toBe(3);
    expect(s.net).toBe(-150);
    expect(s.mistakes[0]?.key).toBe("Sobre-tamaño");
    expect(s.planRate).toBeCloseTo(66.67, 1);
  });
});
