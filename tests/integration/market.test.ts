import { AR_PANEL, addDays, todayAR } from "@agencyos/core";
import { getDb, schema } from "@agencyos/db";
import { addTx, createAsset } from "@agencyos/modules/invest/service";
import { backfillAssetHistory, refreshMarketHistory, refreshMarketLive, storeSignalsAndNotify } from "@agencyos/modules/market/jobs";
import { marketOverview, marketSymbolDetail, portfolioAnalysis, simulatorSeed } from "@agencyos/modules/market/queries";
import { and, eq, like, sql } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { makeWorkspace } from "./helpers";

const json = (data: unknown) => new Response(JSON.stringify(data), { status: 200, headers: { "content-type": "application/json" } });
const today = todayAR();
const isWeekday = (d: string) => ![0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay());
const ms = (day: string) => new Date(`${day}T15:00:00Z`).getTime();

/** Días hábiles de los últimos `n` días, con un precio que crece `drift` por día. */
function series(start: number, drift: number, n = 500) {
  const out: { day: string; close: number }[] = [];
  let p = start;
  for (let i = n; i >= 0; i--) {
    const day = addDays(today, -i);
    if (!isWeekday(day)) continue;
    p *= 1 + drift + (i % 3 === 0 ? 0.004 : -0.003);
    out.push({ day, close: p });
  }
  return out;
}

/** Las que suben: el panel argentino y casi todas las de EE. UU.; NFLX y PFE bajan. */
const DOWN = new Set(["NFLX", "PFE"]);
const calls: string[] = [];
const fakeFetch = (async (input: string | URL | Request) => {
  const url = String(input);
  calls.push(url);
  const m = url.match(/\/historical\/(stocks|usa_stocks)\/([^/?]+)/);
  if (m) {
    const t = decodeURIComponent(m[2] as string);
    if (t === "BRK.B") return new Response('{"detail":"Ticker no encontrado"}', { status: 404 });
    const s = series(t === "SPY" ? 500 : 100, DOWN.has(t) ? -0.002 : m[1] === "stocks" ? 0.0025 : 0.0012);
    return m[1] === "stocks"
      ? json(s.map((x) => ({ date: x.day, o: x.close, h: x.close, l: x.close, c: x.close, v: 1000 })))
      : json({ ticker: t, dates: s.map((x) => x.day), prices: s.map((x) => x.close) });
  }
  if (url.includes("/v8/finance/chart/")) {
    const sym = decodeURIComponent(url.split("/v8/finance/chart/")[1]?.split("?")[0] ?? "");
    if (url.includes("events=div")) {
      return json({
        chart: {
          result: [
            {
              meta: {},
              events: {
                dividends: {
                  a: { amount: 0.5, date: ms(addDays(today, -40)) / 1000 },
                  b: { amount: 0.5, date: ms(addDays(today, -130)) / 1000 },
                  c: { amount: 0.5, date: ms(addDays(today, -220)) / 1000 },
                  d: { amount: 0.5, date: ms(addDays(today, -310)) / 1000 },
                },
              },
            },
          ],
        },
      });
    }
    const s = series(sym === "^VIX" ? 18 : sym === "^TNX" ? 4.2 : 400, 0);
    return json({
      chart: {
        result: [
          {
            meta: { regularMarketPrice: s.at(-1)?.close },
            timestamp: s.map((x) => ms(x.day) / 1000),
            indicators: { quote: [{ close: s.map((x) => x.close) }] },
          },
        ],
      },
    });
  }
  if (url.includes("/v7/finance/spark")) {
    const syms = decodeURIComponent(url.split("symbols=")[1]?.split("&")[0] ?? "").split(",");
    return json({ spark: { result: syms.map((s) => ({ symbol: s, response: [{ meta: { regularMarketPrice: 123.45 } }] })) } });
  }
  if (url.includes("/market_chart")) {
    const s = series(url.includes("bitcoin") ? 60000 : 3000, 0.001, 365);
    return json({ prices: s.map((x) => [ms(x.day), x.close]) });
  }
  if (url.includes("/fng/"))
    return json({
      data: [
        { value: "22", timestamp: String(ms(today) / 1000) },
        { value: "30", timestamp: String(ms(addDays(today, -1)) / 1000) },
      ],
    });
  if (url.includes("/global"))
    return json({ data: { total_market_cap: { usd: 3.1e12 }, market_cap_percentage: { btc: 58.2 }, market_cap_change_percentage_24h_usd: -1.2 } });
  if (url.includes("/live/arg_stocks")) return json(AR_PANEL.map((x) => ({ symbol: x.symbol, c: 999 })));
  if (url.includes("/live/usa_stocks"))
    return json([
      { symbol: "AAPL", c: 321 },
      { symbol: "BRK.B", c: 480 },
    ]);
  return new Response("no", { status: 404 });
}) as typeof fetch;

async function seedFx() {
  // Dólar CCL y MEP que suben 0,1 % por día (las acciones argentinas en pesos suben 0,25 %: en dólares, ≈ 0,15 %).
  await getDb().execute(sql`
    insert into fx_rate (day, source, buy, sell)
    select d::date, s.source, round((1000 * power(1.001, 800 - (${today}::date - d::date)))::numeric, 2), round((1000 * power(1.001, 800 - (${today}::date - d::date)))::numeric, 2)
    from generate_series(${today}::date - 800, ${today}::date, interval '1 day') d, (values ('contadoconliqui'), ('bolsa')) s(source)
    on conflict (day, source) do update set buy = excluded.buy, sell = excluded.sell`);
  await getDb().execute(sql`
    insert into econ_series (series, day, value)
    select 'inflacion', (date_trunc('month', m) + interval '1 month - 1 day')::date, 2
    from generate_series(${today}::date - 800, ${today}::date - 31, interval '1 month') m
    on conflict (series, day) do update set value = excluded.value`);
}

describe("Mercado: indicador de acciones, termómetro y análisis de la cartera", () => {
  beforeAll(async () => {
    await getDb().delete(schema.marketBar);
    await getDb().delete(schema.marketSignal);
    await seedFx();
  });
  afterEach(() => {
    delete process.env.INVEST_PRICES_DISABLED;
  });

  it("baja el historial de todo el universo (con Yahoo si data912 no lo tiene) y calcula el indicador", async () => {
    const r = await refreshMarketHistory({ fetchImpl: fakeFetch, today });
    expect(r.errors).toEqual([]);
    expect(r.symbols).toBeGreaterThan(60);
    const brk = await getDb().select().from(schema.marketBar).where(eq(schema.marketBar.symbol, "us:BRK-B"));
    expect(brk.length).toBeGreaterThan(200);
    const vix = await getDb().select().from(schema.marketBar).where(eq(schema.marketBar.symbol, "idx:VIX"));
    expect(Number(vix.at(-1)?.close)).toBeGreaterThan(5);
    const fng = await getDb().select().from(schema.econSeries).where(eq(schema.econSeries.series, "fng_cripto"));
    expect(fng.map((x) => Number(x.value)).sort()).toEqual([22, 30]);
    const cap = await getDb().select().from(schema.econSeries).where(eq(schema.econSeries.series, "cripto_cap_mm"));
    expect(Number(cap[0]?.value)).toBeCloseTo(3100, 0);
    const sig = await getDb().select().from(schema.marketSignal).where(eq(schema.marketSignal.symbol, "us:AAPL"));
    expect(sig[0]?.level).toMatch(/alcista/);
    const nflx = await getDb().select().from(schema.marketSignal).where(eq(schema.marketSignal.symbol, "us:NFLX"));
    expect(nflx[0]?.level).toMatch(/bajista/);
  });

  it("resumen: termómetros, referencias, sectores, panel en dólares y el indicador con lo tuyo marcado", async () => {
    const ws = await makeWorkspace();
    const aapl = await createAsset(ws, { kind: "cedear", symbol: "AAPL", name: "Apple", currency: "ARS", autoPrice: "on" });
    await addTx(ws, { assetId: aapl.id, kind: "buy", date: addDays(today, -200), quantity: "10", price: "10000" });
    await createAsset(ws, { kind: "stock_us", symbol: "PFE", name: "Pfizer", currency: "USD", autoPrice: "on", watch: "on" });

    const o = await marketOverview(ws, { today });
    expect(o.empty).toBe(false);
    expect(o.cclOk).toBe(true);
    expect(o.thermo.us.score).not.toBeNull();
    expect(o.thermo.ar.parts.map((p) => p.key)).toEqual(expect.arrayContaining(["impulso", "amplitud"]));
    expect(o.thermo.crypto).toMatchObject({ value: 22, label: "Miedo extremo", capMm: 3100 });
    expect(o.refs.map((r) => r.label)).toEqual(expect.arrayContaining(["S&P 500 (SPY)", "Panel líder en dólares", "Bitcoin", "VIX (miedo en Wall Street)"]));
    expect(o.sectorsUs.length).toBe(11);
    expect(o.arHeat.length).toBe(AR_PANEL.length);
    const row = o.rows.find((r) => r.key === "us:AAPL");
    expect(row).toMatchObject({ mine: "tengo", assetId: aapl.id, unit: "USD" });
    expect(o.rows.find((r) => r.key === "us:PFE")?.mine).toBe("sigo");
    expect(o.rows.find((r) => r.key === "ar:GGAL")?.unit).toBe("USD CCL");
    expect(o.breadth.up).toBeGreaterThan(o.breadth.down);
    expect(o.charts.spy.length).toBeGreaterThan(200);
  });

  it("ficha de una acción: el porqué del puntaje, medias, contra el mercado y parecidas; valida símbolo y permiso", async () => {
    const ws = await makeWorkspace();
    const d = await marketSymbolDetail(ws, "us:aapl", { today });
    expect(d?.key).toBe("us:AAPL");
    expect(d?.signal.parts.map((p) => p.key)).toEqual(expect.arrayContaining(["tendencia", "impulso", "relativa", "rsi"]));
    expect(d?.chart.at(-1)?.sma200).not.toBeNull();
    expect(d?.benchLabel).toBe("S&P 500");
    expect(d?.peers.length).toBeGreaterThan(2);
    const ar = await marketSymbolDetail(ws, "ar:GGAL", { today });
    expect(ar?.unit).toBe("USD CCL");
    expect(ar?.priceArs).toBeGreaterThan(0);
    expect(await marketSymbolDetail(ws, "us:<script>", { today })).toBeNull();
    expect(await marketSymbolDetail(ws, "asset:0195f3a2-0000-7000-8000-000000000000", { today })).toBeNull();
    for (const role of ["admin", "member"] as const) await expect(marketSymbolDetail({ ...ws, role }, "us:AAPL")).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("análisis: rendimiento real contra el S&P 500, en pesos contra la inflación, riesgo, exposición y salud", async () => {
    const ws = await makeWorkspace();
    const ko = await createAsset(ws, { kind: "stock_us", symbol: "KO", name: "Coca-Cola", currency: "USD", autoPrice: "on", thesisMd: "Dividendos" });
    const ced = await createAsset(ws, { kind: "cedear", symbol: "MSFT", name: "Microsoft", currency: "ARS", autoPrice: "on" });
    await addTx(ws, { assetId: ko.id, kind: "buy", date: addDays(today, -300), quantity: "10", price: "60" });
    await addTx(ws, { assetId: ko.id, kind: "buy", date: addDays(today, -100), quantity: "10", price: "65" });
    await addTx(ws, { assetId: ko.id, kind: "dividend", date: addDays(today, -40), amount: "5" });
    await addTx(ws, { assetId: ced.id, kind: "buy", date: addDays(today, -250), quantity: "5", price: "20000" });
    const db = getDb();
    for (const [id, base] of [
      [ko.id, 60],
      [ced.id, 20000],
    ] as const)
      await db
        .insert(schema.investPrice)
        .values(series(base, 0.001, 310).map((x) => ({ workspaceId: ws.workspaceId, assetId: id, day: x.day, price: x.close.toFixed(4), source: "historial" })))
        .onConflictDoNothing();
    await db.update(schema.investAsset).set({ lastPrice: "75", lastPriceAt: new Date() }).where(eq(schema.investAsset.id, ko.id));
    await db.update(schema.investAsset).set({ lastPrice: "26000", lastPriceAt: new Date() }).where(eq(schema.investAsset.id, ced.id));

    const a = await portfolioAnalysis(ws, { period: "1a", today, fetchImpl: fakeFetch });
    if (a.empty) throw new Error("vacío");
    expect(a.index.length).toBeGreaterThan(150);
    expect(a.benches.map((b) => b.key)).toEqual(expect.arrayContaining(["spy", "panel", "btc", "gld"]));
    expect(a.ars.inflation).toBeGreaterThan(0.15);
    expect(a.ars.mep).toBeGreaterThan(0.2);
    expect(a.risk.vol).not.toBeNull();
    expect(a.exposure.moneda.map((x) => x.key)).toEqual(["Dólar"]);
    expect(a.exposure.region[0]?.key).toBe("EE. UU. y el mundo");
    expect(a.health.findings.length).toBeGreaterThan(0);
    expect(a.corr?.keys.length).toBe(2);
    expect(a.dividends.received[0]).toMatchObject({ symbol: "KO", amount: 5 });
    expect(a.dividends.estimates.find((e) => e.symbol === "KO")?.frequency).toBe("trimestral");
    expect(a.monthly.years.length).toBeGreaterThan(0);

    const seed = await simulatorSeed(ws, { today });
    expect(seed.valueUsd).toBeGreaterThan(1000);
    expect(seed.monthlyUsd).toBeGreaterThan(0);

    const empty = await portfolioAnalysis(await makeWorkspace(), { today });
    expect(empty.empty).toBe(true);
  });

  it("avisa cuando algo tuyo cambia de tendencia (una vez por día) y completa el historial de los activos", async () => {
    const ws = await makeWorkspace();
    const pfe = await createAsset(ws, { kind: "stock_us", symbol: "PFE", name: "Pfizer", currency: "USD", autoPrice: "on" });
    await addTx(ws, { assetId: pfe.id, kind: "buy", date: addDays(today, -30), quantity: "3", price: "30" });
    const [now] = await getDb().select().from(schema.marketSignal).where(eq(schema.marketSignal.symbol, "us:PFE"));
    if (!now) throw new Error("sin señal");
    await getDb()
      .insert(schema.marketSignal)
      .values({ symbol: "us:PFE", day: addDays(now.day, -1), score: "70", level: "alcista" })
      .onConflictDoNothing();
    const r = await storeSignalsAndNotify({ today });
    expect(r.notified).toBeGreaterThanOrEqual(1);
    const notes = await getDb()
      .select()
      .from(schema.notification)
      .where(and(eq(schema.notification.workspaceId, ws.workspaceId), eq(schema.notification.type, "inversion.senal")));
    expect(notes[0]?.title).toMatch(/^PFE: el indicador pasó de alcista a (bajista|muy bajista)/);
    expect(notes[0]?.url).toBe("/inversiones/mercado/us%3APFE");
    await storeSignalsAndNotify({ today });
    const again = await getDb()
      .select()
      .from(schema.notification)
      .where(and(eq(schema.notification.workspaceId, ws.workspaceId), eq(schema.notification.type, "inversion.senal")));
    expect(again.length).toBe(notes.length);

    const btc = await createAsset(ws, { kind: "crypto", symbol: "BTC", name: "Bitcoin", currency: "USD", autoPrice: "on" });
    const b = await backfillAssetHistory({ fetchImpl: fakeFetch });
    expect(b.filled).toBeGreaterThanOrEqual(1);
    const hist = await getDb()
      .select()
      .from(schema.investPrice)
      .where(and(eq(schema.investPrice.assetId, btc.id), eq(schema.investPrice.source, "historial")));
    expect(hist.length).toBeGreaterThan(200);
  });

  it("en vivo: guarda el precio de hoy solo en días hábiles; sin internet no hace nada", async () => {
    const monday = new Date("2026-11-30T17:00:00Z");
    await getDb().delete(schema.marketBar).where(eq(schema.marketBar.day, "2026-11-30"));
    const r = await refreshMarketLive({ fetchImpl: fakeFetch, now: monday });
    expect(r.errors).toEqual([]);
    const rows = await getDb()
      .select()
      .from(schema.marketBar)
      .where(and(eq(schema.marketBar.day, "2026-11-30"), like(schema.marketBar.symbol, "%")));
    const by = new Map(rows.map((x) => [x.symbol, Number(x.close)]));
    expect(by.get("ar:GGAL")).toBe(999);
    expect(by.get("us:AAPL")).toBe(321);
    expect(by.get("us:SPY")).toBeCloseTo(123.45);
    expect(by.get("us:BRK-B")).toBe(480);
    const saturday = await refreshMarketLive({ fetchImpl: fakeFetch, now: new Date("2026-11-28T17:00:00Z") });
    expect(saturday.skipped).toBe(true);

    process.env.INVEST_PRICES_DISABLED = "1";
    calls.length = 0;
    expect((await refreshMarketHistory({ fetchImpl: fakeFetch })).skipped).toBe(true);
    expect(calls).toEqual([]);
  });
});
