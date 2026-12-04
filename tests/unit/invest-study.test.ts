import { addDays, analyzeStudy, changeSince, correlation, type DailyPoint, maxDrawdown, pairedReturns, rsi, sma } from "@agencyos/core";
import { describe, expect, it } from "vitest";
import { parseNewsRss } from "../../packages/modules/src/invest/market-data";

/** Serie diaria determinística: `n` días hasta `end`, con un retorno diario base y un vaivén. */
function series(n: number, daily: number, opts: { start?: number; end?: string; wiggle?: number; shockDay?: number; shock?: number } = {}): DailyPoint[] {
  const end = opts.end ?? "2026-12-04";
  const out: DailyPoint[] = [];
  let p = opts.start ?? 100;
  for (let i = 0; i < n; i++) {
    const w = (opts.wiggle ?? 0.004) * Math.sin(i * 1.7);
    p *= 1 + daily + w + (opts.shockDay === i ? (opts.shock ?? 0) : 0);
    out.push({ day: addDays(end, i - n + 1), close: p });
  }
  return out;
}

describe("indicadores", () => {
  it("media móvil, RSI y caída máxima", () => {
    expect(sma([1, 2, 3, 4], 2)).toEqual([null, 1.5, 2.5, 3.5]);
    const up = Array.from({ length: 30 }, (_, i) => 100 + i);
    expect(rsi(up)).toBe(100);
    const down = Array.from({ length: 30 }, (_, i) => 100 - i);
    expect(rsi(down)).toBe(0);
    expect(maxDrawdown([100, 120, 60, 90])).toBeCloseTo(-0.5);
  });

  it("variación por días de calendario y correlación", () => {
    const s = series(400, 0.001, { wiggle: 0 });
    expect(changeSince(s, 30)).toBeCloseTo(1.001 ** 30 - 1, 6);
    expect(changeSince(s, 1000)).toBeNull();
    const b = s.map((p, i) => ({ ...p, close: p.close * (1 + 0.01 * Math.sin(i)) }));
    const { ra, rb } = pairedReturns(b, b);
    expect(correlation(ra, rb)).toBeCloseTo(1, 6);
  });
});

describe("estudio de un activo", () => {
  it("suba firme: tendencia, cambios, niveles y consejos sin recomendar", () => {
    const s = series(400, 0.003);
    const r = analyzeStudy({ kind: "stock_us", symbol: "ACME", name: "Acme", currency: "USD", series: s });
    expect(r.enough).toBe(true);
    expect(r.mood.level).toBe("up_strong");
    expect(r.headline).toMatch(/^Acme: en suba firme/);
    expect(r.changes.find((c) => c.key === "d30")?.pct).toBeGreaterThan(0);
    expect(r.facts.map((f) => f.key)).toEqual(expect.arrayContaining(["sma200", "sma50", "rsi", "vol", "dd", "range"]));
    expect(r.pros.join(" ")).toMatch(/media de 200 días/);
    expect(r.advice.map((a) => a.title)).toEqual(expect.arrayContaining(["Si pensás a largo plazo (años)", "Si querés comprar ahora", "Siempre"]));
    expect(r.advice.find((a) => a.title === "Siempre")?.text).toMatch(/Nadie sabe/);
    expect(r.lines.sma200.at(-1)).not.toBeNull();
    expect(r.glossary.length).toBeGreaterThan(8);
  });

  it("baja fuerte y sobrevendido", () => {
    const s = series(400, -0.003, { wiggle: 0.001 });
    const r = analyzeStudy({ kind: "crypto", symbol: "XYZ", currency: "USD", series: s });
    expect(r.mood.level).toBe("down_strong");
    expect(r.cons.join(" ")).toMatch(/debajo de su media de 200 días/);
    expect(r.happening.join(" ")).toMatch(/sobrevendido/);
  });

  it("compara con el mercado y explica los días de movimiento grande con sus noticias", () => {
    const bench = series(200, 0.001, { wiggle: 0.006 });
    const shockIdx = 190;
    const s = bench.map((p, i) => ({ day: p.day, close: p.close * (i >= shockIdx ? 1.12 : 1) }));
    const shockDay = s[shockIdx]?.day as string;
    const r = analyzeStudy({
      kind: "stock_us",
      symbol: "ACME",
      currency: "USD",
      series: s,
      bench: { label: "el S&P 500 (SPY)", series: bench },
      news: [{ title: "Acme presentó resultados récord", url: "https://example.com/a", source: "Diario", day: shockDay }],
    });
    expect(r.why[0]).toMatch(/Le fue mejor que el S&P 500/);
    const move = r.moves.find((m) => m.day === shockDay);
    expect(move?.note).toMatch(/fue algo propio/);
    expect(move?.news[0]?.title).toBe("Acme presentó resultados récord");
    expect(r.facts.find((f) => f.key === "corr")).toBeTruthy();
  });

  it("CEDEAR: separa el efecto del dólar; en pesos mide en dólares MEP", () => {
    const usd = series(120, 0.002, { wiggle: 0, start: 1000 });
    const under = series(120, 0.0005, { wiggle: 0, start: 200 });
    const ars = under.map((p, i) => ({ day: p.day, close: (p.close * (usd[i]?.close as number)) / 20 }));
    const r = analyzeStudy({
      kind: "cedear",
      symbol: "ACME",
      currency: "ARS",
      series: ars,
      underlying: { label: "ACME", series: under },
      usd,
    });
    expect(r.why.join(" ")).toMatch(/dólar CCL/);
    expect(r.why.join(" ")).toMatch(/dólares MEP/);
    expect(r.facts.find((f) => f.key === "usd")?.value).toMatch(/30 días/);
  });

  it("posición: resultado, objetivo cercano, tesis y peso en la cartera", () => {
    const s = series(100, 0.004, { wiggle: 0 });
    const last = s.at(-1)?.close as number;
    const r = analyzeStudy({
      kind: "crypto",
      symbol: "BTC",
      name: "Bitcoin",
      currency: "USD",
      series: s,
      position: {
        quantity: 0.5,
        avgCost: last / 1.5,
        targetPrice: last * 1.02,
        stopPrice: null,
        buyBelow: null,
        watch: false,
        thesis: "Reserva de valor",
        weight: 40,
      },
    });
    expect(r.position[0]).toMatch(/vas \+50,0 %/);
    expect(r.position.join(" ")).toMatch(/Tu tesis: «Reserva de valor»/);
    const mine = r.advice.find((a) => a.title === "Si ya lo tenés")?.text ?? "";
    expect(mine).toMatch(/cerca \(o arriba\) de tu objetivo/);
    expect(mine).toMatch(/40 % de tu cartera/);
    expect(r.levels.find((l) => l.key === "target")).toBeTruthy();
  });

  it("pocos datos: estudio parcial sin romperse; sin datos: mensaje claro", () => {
    const r = analyzeStudy({ kind: "etf", symbol: "SPY", currency: "USD", series: series(8, 0.01) });
    expect(r.enough).toBe(false);
    expect(r.headline).toMatch(/pocos datos \(8 días\)/);
    expect(r.facts.find((f) => f.key === "sma200")).toBeUndefined();
    const none = analyzeStudy({ kind: "etf", symbol: "SPY", currency: "USD", series: [] });
    expect(none.headline).toMatch(/Todavía no hay precios/);
    expect(none.points).toBe(0);
  });
});

describe("noticias", () => {
  it("lee el RSS de Google Noticias (título sin el medio, fecha en Argentina)", () => {
    const xml = `<?xml version="1.0"?><rss><channel>
      <item><title>Bitcoin sube por compras de fondos &amp; ETFs - Ámbito</title><link>https://news.google.com/rss/articles/abc?oc=5</link>
      <pubDate>Thu, 03 Dec 2026 02:30:00 GMT</pubDate><source url="https://www.ambito.com">Ámbito</source></item>
      <item><title>Sin enlace</title><link>javascript:alert(1)</link></item>
    </channel></rss>`;
    const items = parseNewsRss(xml);
    expect(items).toHaveLength(1);
    expect(items[0]).toEqual({
      title: "Bitcoin sube por compras de fondos & ETFs",
      url: "https://news.google.com/rss/articles/abc?oc=5",
      source: "Ámbito",
      day: "2026-12-02",
    });
  });
});
