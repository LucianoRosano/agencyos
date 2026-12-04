import { addDays, todayAR } from "@agencyos/core";
import { getDb, schema } from "@agencyos/db";
import { createAccount, createSubscription, createTransaction } from "@agencyos/modules/finance/service";
import { backfillDollars, backfillEconomy, backfillWorld, refreshFxHistory } from "@agencyos/modules/fx/history";
import { fxAfterRefresh } from "@agencyos/modules/fx/jobs";
import { dollarDetail, fxExposure, fxOverview, fxSnapshot, latestDollars, listFxAlerts, worldCurrencies } from "@agencyos/modules/fx/queries";
import { createFxAlert, refreshFxRates } from "@agencyos/modules/fx/service";
import { moveToTrash } from "@agencyos/modules/trash/service";
import { and, eq, like } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { makeWorkspace } from "./helpers";

const today = todayAR();
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/** Historial de prueba: cada dólar sube 0,1 % por día desde hace 800 días. Datos SOLO de test. */
function dollarHistory(source: string, base: number) {
  return Array.from({ length: 800 }, (_, i) => {
    const v = base * 1.001 ** (i - 800);
    return { casa: source, compra: Number((v * 0.98).toFixed(2)), venta: Number(v.toFixed(2)), fecha: addDays(today, i - 800) };
  });
}
const BASE: Record<string, number> = { oficial: 1600, bolsa: 1650, blue: 1660, contadoconliqui: 1740, tarjeta: 2080, mayorista: 1580, cripto: 1745 };
/** Últimos n fines de mes completos (el último es el del mes pasado). */
const monthEnds = (n: number) => {
  const [y, m] = today.split("-").map(Number) as [number, number];
  return Array.from({ length: n }, (_, i) => new Date(Date.UTC(y, m - 1 - (n - 1 - i), 0)).toISOString().slice(0, 10));
};

const fakeFetch = (async (input: RequestInfo | URL) => {
  const url = String(input);
  const m = url.match(/cotizaciones\/dolares\/(\w+)$/);
  if (m) return json(dollarHistory(m[1] as string, BASE[m[1] as string] ?? 1000));
  if (url.endsWith("/indices/inflacion")) return json(monthEnds(30).map((fecha) => ({ fecha, valor: 2.5 })));
  if (url.endsWith("/indices/riesgo-pais")) return json(Array.from({ length: 90 }, (_, i) => ({ fecha: addDays(today, i - 90), valor: 1100 - i * 1.5 })));
  if (url.endsWith("/tasas/plazoFijo"))
    return json([
      { entidad: "A", tnaClientes: 0.2 },
      { entidad: "B", tnaClientes: 0.22 },
      { entidad: "C", tnaClientes: 0 },
      { entidad: "D", tnaClientes: 0.18 },
    ]);
  if (url.includes("frankfurter") || url.includes("/v1/20") || url.includes("..?base=USD")) {
    const rates: Record<string, Record<string, number>> = {};
    for (let i = 0; i < 60; i++) rates[addDays(today, i - 60)] = { EUR: 0.9 + i * 0.0005, BRL: 5.5, GBP: 0.78 };
    return json({ amount: 1, base: "USD", rates });
  }
  if (url.endsWith("/v1/dolares"))
    return json(Object.entries(BASE).map(([casa, v]) => ({ moneda: "USD", casa, compra: v * 0.98, venta: v, fechaActualizacion: `${today}T15:00:00.000Z` })));
  if (url.endsWith("/v1/cotizaciones"))
    return json([
      { moneda: "USD", casa: "oficial", compra: 1560, venta: 1600 },
      { moneda: "EUR", casa: "oficial", compra: 1730, venta: 1750 },
      { moneda: "UYU", casa: "oficial", compra: 39.5, venta: 39.7 },
    ]);
  return json({ error: "no" }, 404);
}) as unknown as typeof fetch;

async function loadAll() {
  await getDb().delete(schema.fxRate);
  await getDb().delete(schema.econSeries);
  process.env.FX_WORLD_URL = "https://frankfurter.test";
  const h = await refreshFxHistory(fakeFetch);
  await refreshFxRates(fakeFetch);
  return h;
}

describe("Divisas", () => {
  beforeEach(() => {
    delete process.env.FX_DISABLED;
  });

  it("trae el historial de cada dólar, la economía y el mundo, y lo vuelve a traer sin duplicar", async () => {
    const h = (await loadAll()) as Awaited<ReturnType<typeof refreshFxHistory>> & { dollars: { saved: number; failed: string[] } };
    expect(h.skipped).toBe(false);
    if (h.skipped) return;
    expect(h.dollars.failed).toEqual([]);
    expect(h.dollars.saved).toBe(7 * 800);
    expect(h.economy.failed).toEqual([]);
    expect(h.world.saved).toBe(180);
    const pf = await getDb().select().from(schema.econSeries).where(eq(schema.econSeries.series, "plazo_fijo"));
    expect(Number(pf[0]?.value)).toBeCloseTo(20); // mediana de 18, 20 y 22 (el 0 no cuenta)
    // Segunda vez: solo los últimos días.
    const again = await backfillDollars(fakeFetch);
    expect(again.saved).toBeLessThan(7 * 20);
    expect((await backfillEconomy(fakeFetch)).failed).toEqual([]);
    expect((await backfillWorld(fakeFetch)).failed).toEqual([]);
    const eur = await getDb()
      .select()
      .from(schema.fxRate)
      .where(and(eq(schema.fxRate.source, "eur"), eq(schema.fxRate.day, today)));
    expect(eur[0]?.sell).toBe("1750.0000");
    // Si una fuente falla, sigue con las demás.
    const broken = (async (u: RequestInfo | URL) => (String(u).includes("blue") ? json({}, 500) : fakeFetch(u))) as typeof fetch;
    expect((await backfillDollars(broken)).failed).toEqual(["blue"]);
    process.env.FX_DISABLED = "1";
    expect(await refreshFxHistory(fakeFetch)).toEqual({ skipped: true });
  });

  it("tablero: cada dólar con variaciones y brecha, indicadores, qué pasa y qué conviene", async () => {
    await loadAll();
    const ws = await makeWorkspace();
    const ov = await fxOverview(ws);
    expect(ov.empty).toBe(false);
    const mep = ov.cards.find((c) => c.key === "bolsa");
    expect(mep?.sell).toBe(1650);
    expect(mep?.gap).toBeCloseTo((1650 / 1600 - 1) * 100);
    expect(mep?.changes.d1).toBeCloseTo(0.1, 1);
    expect(mep?.changes.d30).toBeCloseTo((1.001 ** 30 - 1) * 100, 0);
    expect(mep?.spark.length).toBe(90);
    expect(ov.others.map((o) => o.code)).toEqual(["EUR", "UYU"]);
    expect(ov.indicators.tna?.value).toBeCloseTo(20);
    expect(ov.indicators.lastInflation?.value).toBe(2.5);
    expect(ov.indicators.risk?.value).toBeLessThan(1000);
    expect(ov.vsInflation?.inflationPct).toBeCloseTo((1.025 ** 12 - 1) * 100);
    expect(ov.vsInflation?.realPct).toBeGreaterThan(0); // 0,1 % por día le gana a 2,5 % por mes
    expect(ov.insights.map((i) => i.key)).toContain("brecha");
    expect(ov.insights.map((i) => i.key)).toContain("tasa");
    expect(ov.advice[0]?.points[0]).toMatch(/Oficial/);
    expect(ov.carry?.breakeven).toBeGreaterThan(1650);

    const d = await dollarDetail(ws, "blue", "3m");
    expect(d.points.length).toBeGreaterThan(85);
    expect(d.gapLine.length).toBe(d.points.length);
    expect(d.max?.value).toBe(1660);
    expect(d.info.legal).toBe(false);

    const world = await worldCurrencies(ws);
    const eur = world.list.find((c) => c.code === "EUR");
    expect(eur?.arsOficial).toBeCloseTo(1600 / eur?.perUsd);
    expect(eur?.vsUsd30).toBeLessThan(0);
    expect(world.list.find((c) => c.code === "UYU")?.arsOficial).toBe(39.7);
    expect(world.list[0]?.code).toBe("EUR");

    const snap = await fxSnapshot(ws);
    expect(snap?.cards.map((c) => c.key)).toEqual(["oficial", "bolsa", "blue", "tarjeta"]);
    expect((await latestDollars()).mep).toBe(1650);
  });

  it("tu exposición con tus datos y la simulación de suba y baja", async () => {
    await loadAll();
    const ws = await makeWorkspace();
    const ledger = ws.ledgers[0]?.id as string;
    const usd = await createAccount(ws, { name: "Caja de ahorro USD", ledgerId: ledger, currency: "USD", openingBalance: "1.000" });
    await createTransaction(ws, { kind: "income", date: today, amount: "600", accountId: usd.id });
    await createTransaction(ws, { kind: "expense", date: today, amount: "90", accountId: usd.id });
    await createSubscription(ws, { ledgerId: ledger, vendor: "Hosting", amount: "40", currency: "USD", nextDue: addDays(today, 10) });
    const ex = await fxExposure(ws);
    expect(ex.has).toBe(true);
    expect(ex.exposure.savingsUsd).toBeCloseTo(1510);
    expect(ex.exposure.monthlyIncomeUsd).toBeCloseTo(200);
    expect(ex.exposure.monthlyCostsUsd).toBeCloseTo(40);
    expect(ex.exposure.rate).toBe(1650);
    expect(ex.tags).toContain("savings_usd");
    expect(ex.tags).toContain("subs_usd");
    const up10 = ex.scenarios.find((s) => s.pct === 10);
    expect(up10?.wealthArs).toBeCloseTo(1510 * 165);
    expect(up10?.verdict).toBe("gana");

    const empty = await makeWorkspace();
    expect((await fxExposure(empty)).has).toBe(false);
  });

  it("alertas: validan, suenan una vez por día y se borran con papelera; aviso de movimiento grande", async () => {
    await loadAll();
    const ws = await makeWorkspace();
    await expect(createFxAlert(ws, { source: "blue", kind: "above", threshold: "" })).rejects.toMatchObject({ name: "ZodError" });
    await expect(createFxAlert(ws, { source: "oficial", kind: "gap", threshold: "10" })).rejects.toMatchObject({ name: "ZodError" });
    await expect(createFxAlert(ws, { source: "blue", kind: "move", threshold: "150" })).rejects.toMatchObject({ name: "ZodError" });
    const above = await createFxAlert(ws, { source: "blue", kind: "above", threshold: "1.600", note: "Para el alquiler" });
    expect(Number(above.threshold)).toBe(1600); // formato argentino: «1.600» son mil seiscientos
    const below = await createFxAlert(ws, { source: "bolsa", kind: "below", threshold: "1000" });
    const gap = await createFxAlert(ws, { source: "bolsa", kind: "gap", threshold: "2" });
    expect((await listFxAlerts(ws)).length).toBe(3);

    // El blue sube 5 % hoy: suena su alerta, la de brecha y el aviso de movimiento grande.
    await getDb()
      .update(schema.fxRate)
      .set({ sell: "1743.0000" })
      .where(and(eq(schema.fxRate.source, "blue"), eq(schema.fxRate.day, today)));
    await fxAfterRefresh(today);
    const notes = await getDb().select().from(schema.notification).where(eq(schema.notification.workspaceId, ws.workspaceId));
    const titles = notes.map((n) => n.title).sort();
    expect(titles).toContain("El dólar Blue pasó $ 1.600: está en $ 1.743");
    expect(titles.some((t) => t.startsWith("La brecha del dólar MEP con el oficial llegó a"))).toBe(true);
    expect(titles.some((t) => t.startsWith("El dólar Blue sube 5"))).toBe(true);
    expect(notes.find((n) => n.title.startsWith("El dólar Blue pasó"))?.body).toBe("Para el alquiler");
    const [fired] = await getDb().select().from(schema.fxAlert).where(eq(schema.fxAlert.id, above.id));
    expect(fired?.lastFiredDay).toBe(today);
    const [quiet] = await getDb().select().from(schema.fxAlert).where(eq(schema.fxAlert.id, below.id));
    expect(quiet?.lastFiredDay).toBeNull();

    // Otra corrida el mismo día: nada nuevo.
    await fxAfterRefresh(today);
    const again = await getDb().select().from(schema.notification).where(eq(schema.notification.workspaceId, ws.workspaceId));
    expect(again.length).toBe(notes.length);

    await moveToTrash(ws, "fx_alert", gap.id);
    expect((await listFxAlerts(ws)).map((a) => a.id).sort()).toEqual([above.id, below.id].sort());
    await getDb().delete(schema.notification).where(like(schema.notification.type, "divisas.%"));
  });

  it("un colaborador no ve divisas; un administrador sí", async () => {
    const ws = await makeWorkspace();
    await expect(fxOverview({ ...ws, role: "member" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(createFxAlert({ ...ws, role: "member" }, { source: "blue", kind: "above", threshold: "1" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    const admin = await fxExposure({ ...ws, role: "admin" });
    expect(admin.sources).toEqual(["finanzas"]);
  });
});
