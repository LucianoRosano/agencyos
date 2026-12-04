import { addDays, todayAR } from "@agencyos/core";
import { getDb, schema } from "@agencyos/db";
import { clearMarketCache } from "@agencyos/modules/invest/market-data";
import { addTx, createAsset, setManualPrice } from "@agencyos/modules/invest/service";
import { studyAsset, studyReportDoc } from "@agencyos/modules/invest/study";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { makeWorkspace } from "./helpers";

const json = (data: unknown) => new Response(JSON.stringify(data), { status: 200, headers: { "content-type": "application/json" } });
const today = todayAR();
const ms = (day: string) => new Date(`${day}T15:00:00Z`).getTime();

/** Serie de 365 días: sube 0,2 % por día; el día `shock` cae 12 %. */
function closes(start: number, shock?: number) {
  const out: [string, number][] = [];
  let p = start;
  for (let i = 364; i >= 0; i--) {
    p *= 1.002 * (shock === i ? 0.88 : 1);
    out.push([addDays(today, -i), p]);
  }
  return out;
}

/** CoinGecko, data912 y Google Noticias simulados. */
const calls: string[] = [];
const fakeFetch = (async (input: string | URL | Request) => {
  const url = String(input);
  calls.push(url);
  if (url.includes("/coins/bitcoin/market_chart")) {
    const c = closes(40000, 3);
    return json({ prices: c.map(([d, p]) => [ms(d), p]), total_volumes: c.map(([d]) => [ms(d), 1e9]) });
  }
  if (url.includes("/coins/solana/market_chart")) return json({ prices: closes(100, 3).map(([d, p]) => [ms(d), p * 1.01]) });
  if (url.includes("/coins/bitcoin?")) {
    return json({
      name: "Bitcoin",
      market_cap_rank: 1,
      market_data: {
        market_cap: { usd: 1.2e12 },
        ath: { usd: 126000 },
        ath_date: { usd: "2025-10-06T00:00:00Z" },
        ath_change_percentage: { usd: -40 },
        circulating_supply: 19_900_000,
        max_supply: 21_000_000,
      },
    });
  }
  if (url.includes("/historical/usa_stocks/QQQ")) {
    const c = closes(500);
    return json({ ticker: "QQQ", dates: c.map(([d]) => d), prices: c.map(([, p]) => p) });
  }
  if (url.includes("/rss/search")) {
    return new Response(
      `<rss><channel><item><title>Bitcoin cae fuerte tras un anuncio - Diario</title><link>https://example.com/n1</link><pubDate>${new Date(ms(addDays(today, -3))).toUTCString()}</pubDate><source url="https://example.com">Diario</source></item></channel></rss>`,
      { status: 200 },
    );
  }
  return new Response("no", { status: 404 });
}) as typeof fetch;

describe("Estudiar un activo", () => {
  beforeEach(() => {
    clearMarketCache();
    calls.length = 0;
  });
  afterEach(() => {
    delete process.env.INVEST_PRICES_DISABLED;
  });

  it("uno tuyo: historial, comparación, noticias del día del golpe, datos de la cripto y tu posición", async () => {
    const ws = await makeWorkspace();
    const btc = await createAsset(ws, {
      kind: "crypto",
      symbol: "BTC",
      name: "Bitcoin",
      currency: "USD",
      autoPrice: "on",
      targetPrice: "200000",
      thesisMd: "Reserva de valor",
    });
    await addTx(ws, { assetId: btc.id, kind: "buy", date: addDays(today, -100), quantity: "0,1", price: "50.000" });

    const v = await studyAsset(ws, { activo: btc.id }, { fetchImpl: fakeFetch, today });
    expect(v.asset).toMatchObject({ id: btc.id, symbol: "BTC", owned: true, priceSource: "coingecko" });
    expect(v.study.points).toBeGreaterThan(300);
    expect(v.benchLabel).toBe("el Nasdaq 100 (QQQ)");
    expect(v.study.facts.find((f) => f.key === "supply")?.value).toMatch(/del máximo/);
    const shock = v.study.moves.find((m) => m.day === addDays(today, -3));
    expect(shock?.news[0]?.title).toBe("Bitcoin cae fuerte tras un anuncio");
    expect(v.study.position.join(" ")).toMatch(/Tu tesis: «Reserva de valor»/);
    expect(v.missing).toEqual([]);
    expect(v.source.url).toBe("https://www.coingecko.com/es/monedas/bitcoin");

    // Por tipo + símbolo encuentra el mismo activo (no lo duplica ni lo crea).
    const again = await studyAsset(ws, { tipo: "crypto", simbolo: "btc" }, { fetchImpl: fakeFetch, today });
    expect(again.asset.id).toBe(btc.id);

    const doc = await studyReportDoc(ws, { activo: btc.id }, { fetchImpl: fakeFetch });
    expect(doc.title).toBe("BTC · Bitcoin");
    expect(doc.sections.map((s) => s.title)).toEqual(expect.arrayContaining(["Qué está pasando", "Por qué se mueve", "¿Qué conviene?", "Para aprender"]));
  });

  it("uno que no tenés: lo estudia sin guardarlo y compara con Bitcoin", async () => {
    const ws = await makeWorkspace();
    const v = await studyAsset(ws, { tipo: "crypto", simbolo: "SOL" }, { fetchImpl: fakeFetch, today });
    expect(v.asset).toMatchObject({ id: null, owned: false, symbol: "SOL", priceKey: "solana", currency: "USD" });
    expect(v.benchLabel).toBe("Bitcoin");
    expect(v.study.why.join(" ")).toMatch(/Bitcoin/);
    const assets = await getDb().select().from(schema.investAsset);
    expect(assets.some((a) => a.workspaceId === ws.workspaceId)).toBe(false);
  });

  it("sin internet: usa los precios guardados y avisa con pocos datos; valida el símbolo y el permiso", async () => {
    process.env.INVEST_PRICES_DISABLED = "1";
    const ws = await makeWorkspace();
    const fci = await createAsset(ws, { kind: "fci", symbol: "FIMA", currency: "ARS" });
    for (let i = 5; i >= 0; i--) await setManualPrice(ws, fci.id, { price: String(100 + (5 - i) * 2), day: addDays(today, -i * 7) });
    const v = await studyAsset(ws, { activo: fci.id }, { fetchImpl: fakeFetch, today });
    expect(calls).toEqual([]);
    expect(v.study.points).toBe(6);
    expect(v.study.enough).toBe(false);
    expect(v.source.label).toBe("los precios guardados en AGENCYOS");
    expect(v.offline).toBe(true);

    await expect(studyAsset(ws, { tipo: "crypto", simbolo: "BTC<script>" }, { fetchImpl: fakeFetch })).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(studyAsset(ws, {}, { fetchImpl: fakeFetch })).rejects.toMatchObject({ code: "VALIDATION" });
    for (const role of ["admin", "member"] as const)
      await expect(studyAsset({ ...ws, role }, { tipo: "crypto", simbolo: "BTC" }, { fetchImpl: fakeFetch })).rejects.toMatchObject({ code: "FORBIDDEN" });
    const other = await makeWorkspace();
    await expect(studyAsset(other, { activo: fci.id }, { fetchImpl: fakeFetch })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
