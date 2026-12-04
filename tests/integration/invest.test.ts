import { addDays, todayAR } from "@agencyos/core";
import { getDb, schema } from "@agencyos/db";
import { investDaily } from "@agencyos/modules/invest/alerts";
import { refreshInvestPrices } from "@agencyos/modules/invest/prices";
import { getAssetDetail, getPortfolio, getYearReport, listInvestTxs } from "@agencyos/modules/invest/queries";
import { addTx, createAsset, getTargets, savePlan, setManualPrice, setTargets, updateAsset, updateTx } from "@agencyos/modules/invest/service";
import { moveToTrash } from "@agencyos/modules/trash/service";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { makeWorkspace } from "./helpers";

const json = (data: unknown) => new Response(JSON.stringify(data), { status: 200, headers: { "content-type": "application/json" } });

/** Fuentes simuladas: CoinGecko y los paneles de data912. */
const fakeFetch = (prices: { btc?: number; ggal?: number; spy?: number; al30?: number }) =>
  (async (input: string | URL | Request) => {
    const url = String(input);
    if (url.includes("/simple/price")) return json({ bitcoin: { usd: prices.btc ?? 60000, usd_24h_change: -12.5, ars: 90_000_000 } });
    if (url.endsWith("/live/arg_stocks")) return json([{ symbol: "GGAL", c: prices.ggal ?? 8000, px_bid: 7990, px_ask: 8010, pct_change: 1.2 }]);
    if (url.endsWith("/live/arg_bonds")) return json([{ symbol: "AL30D", c: prices.al30 ?? 70, pct_change: 0.1 }]);
    if (url.endsWith("/live/usa_stocks")) return json([{ symbol: "SPY", c: prices.spy ?? 600, pct_change: 0.4 }]);
    if (url.includes("/live/")) return json([]);
    return new Response("no", { status: 404 });
  }) as typeof fetch;

async function notificationsOf(workspaceId: string, type: string) {
  return getDb()
    .select()
    .from(schema.notification)
    .where(and(eq(schema.notification.workspaceId, workspaceId), eq(schema.notification.type, type)));
}

describe("Inversiones", () => {
  it("cartera con cripto, acción argentina y bono: posiciones, totales en USD con MEP y distribución vs. objetivo", async () => {
    const ws = await makeWorkspace();
    const today = todayAR();
    const d = (n: number) => addDays(today, -n);
    await getDb()
      .insert(schema.fxRate)
      .values({ day: today, source: "bolsa", buy: "1000.0000", sell: "1000.0000" })
      .onConflictDoUpdate({ target: [schema.fxRate.day, schema.fxRate.source], set: { buy: "1000.0000", sell: "1000.0000" } });

    const btc = await createAsset(ws, {
      kind: "crypto",
      symbol: "btc",
      currency: "USD",
      broker: "Binance",
      autoPrice: "on",
      targetPrice: "100.000",
      stopPrice: "40.000",
    });
    expect(btc).toMatchObject({ symbol: "BTC", priceSource: "coingecko", priceKey: "bitcoin", pricePer: 1 });
    const ggal = await createAsset(ws, { kind: "stock_ar", symbol: "GGAL", currency: "ARS", broker: "IOL", autoPrice: "on" });
    expect(ggal).toMatchObject({ priceSource: "byma", priceKey: "GGAL" });
    const al30 = await createAsset(ws, { kind: "bond", symbol: "AL30D", currency: "USD", broker: "IOL", autoPrice: "on" });
    expect(al30.pricePer).toBe(100);

    await addTx(ws, { assetId: btc.id, kind: "buy", date: d(400), quantity: "0,01", price: "40.000", fee: "2" });
    await addTx(ws, { assetId: btc.id, kind: "buy", date: d(200), quantity: "0,01", price: "50000", fee: "2" });
    await addTx(ws, { assetId: ggal.id, kind: "buy", date: d(100), quantity: "100", price: "6000" });
    await addTx(ws, { assetId: ggal.id, kind: "dividend", date: d(10), amount: "5000" });
    await addTx(ws, { assetId: al30.id, kind: "buy", date: d(50), quantity: "1.000", price: "65" });
    // No se puede vender más de lo que había a esa fecha
    await expect(addTx(ws, { assetId: ggal.id, kind: "sell", date: d(5), quantity: "150", price: "8000" })).rejects.toThrow("no podés vender más que eso");
    await expect(addTx(ws, { assetId: ggal.id, kind: "buy", date: addDays(today, 1), quantity: "1", price: "1" })).rejects.toThrow(
      "La fecha no puede ser futura",
    );
    await expect(addTx(ws, { assetId: ggal.id, kind: "buy", date: d(1), quantity: "", price: "1" })).rejects.toThrow("Escribí la cantidad");
    await expect(addTx(ws, { assetId: ggal.id, kind: "buy", date: d(1), quantity: "uno", price: "1" })).rejects.toThrow("Cantidad: escribí un número");

    const r = await refreshInvestPrices({ workspaceId: ws.workspaceId, fetchImpl: fakeFetch({ btc: 60000, ggal: 8000, al30: 70 }) });
    expect(r).toMatchObject({ updated: 3, missing: [] });

    await setTargets(ws, { t_crypto: "50", t_stock_ar: "20", t_bond: "30" });
    expect(await getTargets(ws)).toEqual({ crypto: 50, stock_ar: 20, bond: 30 });
    await expect(setTargets(ws, { t_crypto: "80", t_etf: "40" })).rejects.toThrow("tienen que sumar 100 % o menos");

    const p = await getPortfolio(ws, { today });
    expect(p.fx).toMatchObject({ source: "bolsa", rate: 1000 });
    const by = Object.fromEntries(p.holdings.map((h) => [h.symbol, h]));
    // BTC: 0,02 a US$ 60.000 = 1200; costo 904
    expect(by.BTC?.position).toMatchObject({ quantity: "0.02", marketValue: "1200.00", costBasis: "904.00", unrealized: "296.00" });
    expect(by.BTC?.annual).not.toBeNull();
    // GGAL: 100 × $ 8000 = $ 800.000 → US$ 800 con MEP 1000; dividendo $ 5000
    expect(by.GGAL?.position).toMatchObject({ marketValue: "800000.00", income: "5000.00" });
    expect(by.GGAL?.valueUsd).toBe(800);
    // AL30D: 1000 nominales × 70 / 100 = 700
    expect(by.AL30D?.position.marketValue).toBe("700.00");
    expect(p.totals.valueUsd).toBeCloseTo(2700, 6);
    expect(p.totals.incomeYearUsd).toBeCloseTo(5, 6);
    expect(p.holdings.map((h) => h.symbol)).toEqual(["BTC", "GGAL", "AL30D"]);
    const crypto = p.allocation.find((a) => a.key === "crypto");
    expect(crypto?.pct).toBeCloseTo((1200 / 2700) * 100, 6);
    expect(crypto?.move).toBeCloseTo(1350 - 1200, 6);
    expect(p.brokers.map((b) => b.name)).toEqual(["IOL", "Binance"]);

    // Movimiento fuerte del día (−12,5 % en cripto) avisó una vez, solo al dueño
    const moves = await notificationsOf(ws.workspaceId, "inversion.movimiento");
    expect(moves).toHaveLength(1);
    expect(moves[0]?.title).toBe("BTC bajó 12,5 % hoy");

    // Venta parcial y ganancia realizada del año
    await addTx(ws, { assetId: ggal.id, kind: "sell", date: d(1), quantity: "40", price: "9000", fee: "100" });
    const detail = await getAssetDetail(ws, ggal.id);
    expect(detail?.asset.position).toMatchObject({ quantity: "60", realized: "119900.00" });
    expect(detail?.prices.length).toBeGreaterThan(0);
    const report = await getYearReport(ws, today.slice(0, 4));
    const g = report.rows.find((x) => x.symbol === "GGAL");
    expect(g).toMatchObject({ quantityEnd: "60", priceEnd: "8000" });
    expect(report.totals.find((t) => t.currency === "ARS")?.income).toBe(5000);
    expect((await listInvestTxs(ws, { assetId: ggal.id })).map((t) => t.tx.kind)).toEqual(["sell", "dividend", "buy"]);
  });

  it("alertas de objetivo, revisión y compra; aportes periódicos y fecha de revisión", async () => {
    const ws = await makeWorkspace();
    const today = todayAR();
    const spy = await createAsset(ws, { kind: "etf", symbol: "SPY", currency: "USD", autoPrice: "on", targetPrice: "650", stopPrice: "500" });
    expect(spy).toMatchObject({ priceSource: "usa", priceKey: "SPY" });
    await addTx(ws, { assetId: spy.id, kind: "buy", date: addDays(today, -30), quantity: "2", price: "550" });
    await refreshInvestPrices({ workspaceId: ws.workspaceId, fetchImpl: fakeFetch({ spy: 660 }) });
    expect(await notificationsOf(ws.workspaceId, "inversion.objetivo")).toHaveLength(1);
    // Avisa una sola vez aunque siga arriba
    await refreshInvestPrices({ workspaceId: ws.workspaceId, fetchImpl: fakeFetch({ spy: 670 }) });
    expect(await notificationsOf(ws.workspaceId, "inversion.objetivo")).toHaveLength(1);
    // Cambiar el objetivo rearma la alerta
    await updateAsset(ws, spy.id, { kind: "etf", symbol: "SPY", currency: "USD", autoPrice: "on", targetPrice: "700", stopPrice: "500" });
    await refreshInvestPrices({ workspaceId: ws.workspaceId, fetchImpl: fakeFetch({ spy: 480 }) });
    const stops = await notificationsOf(ws.workspaceId, "inversion.revisar");
    expect(stops).toHaveLength(1);
    expect(stops[0]?.priority).toBe("urgent");

    // Lista de seguimiento: avisa cuando baja al precio de compra; al comprar pasa a la cartera
    const eth = await createAsset(ws, { kind: "fci", symbol: "FCI-AHORRO", currency: "ARS", watch: "on", buyBelow: "1.200" });
    expect(eth).toMatchObject({ watch: true, priceSource: "manual" });
    await setManualPrice(ws, eth.id, { price: "1.150" });
    expect(await notificationsOf(ws.workspaceId, "inversion.oportunidad")).toHaveLength(1);
    await addTx(ws, { assetId: eth.id, kind: "buy", date: today, quantity: "100", price: "1150" });
    const p = await getPortfolio(ws, { today });
    expect(p.watch).toHaveLength(0);
    expect(p.holdings.map((h) => h.symbol)).toContain("FCI-AHORRO");

    // Aporte mensual que toca hoy: avisa, enlaza a «registrar compra» y pasa al mes siguiente
    await savePlan(ws, spy.id, { amount: "100", frequency: "monthly", nextDate: today, active: "on" });
    await updateAsset(ws, spy.id, { kind: "etf", symbol: "SPY", currency: "USD", autoPrice: "on", reviewDate: today });
    await investDaily(today);
    const plans = await notificationsOf(ws.workspaceId, "inversion.aporte");
    expect(plans).toHaveLength(1);
    expect(plans[0]?.url).toBe(`/inversiones/activos/${spy.id}?operar=buy&monto=100.00`);
    const [plan] = await getDb().select().from(schema.investPlan).where(eq(schema.investPlan.assetId, spy.id));
    expect(plan?.nextDate > today).toBe(true);
    expect(await notificationsOf(ws.workspaceId, "inversion.revision_plan")).toHaveLength(1);
    // Correr el job de nuevo el mismo día no duplica
    await investDaily(today);
    expect(await notificationsOf(ws.workspaceId, "inversion.aporte")).toHaveLength(1);
  });

  it("solo el dueño: ni administradores ni colaboradores; aislamiento entre workspaces; papelera", async () => {
    const ws = await makeWorkspace();
    const a = await createAsset(ws, { kind: "cash", symbol: "USD", currency: "USD" });
    const t = await addTx(ws, { assetId: a.id, kind: "buy", date: todayAR(), quantity: "500", price: "1" });
    for (const role of ["admin", "member"] as const) {
      await expect(getPortfolio({ ...ws, role })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(createAsset({ ...ws, role }, { kind: "cash", symbol: "X", currency: "USD" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    const other = await makeWorkspace("Otro");
    expect((await getPortfolio(other)).holdings).toHaveLength(0);
    expect(await getAssetDetail(other, a.id)).toBeNull();
    await expect(addTx(other, { assetId: a.id, kind: "buy", date: todayAR(), quantity: "1", price: "1" })).rejects.toMatchObject({ code: "NOT_FOUND" });

    // Editar una compra que dejaría una venta en negativo: no se permite
    await addTx(ws, { assetId: a.id, kind: "sell", date: todayAR(), quantity: "300", price: "1" });
    await expect(updateTx(ws, t.id, { assetId: a.id, kind: "buy", date: todayAR(), quantity: "100", price: "1" })).rejects.toThrow(
      "no podés vender más que eso",
    );

    await moveToTrash(ws, "invest_asset", a.id);
    expect((await getPortfolio(ws)).holdings).toHaveLength(0);
    await expect(moveToTrash({ ...ws, role: "admin" }, "invest_tx", t.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
