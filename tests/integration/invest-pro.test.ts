import { addDays, todayAR } from "@agencyos/core";
import { getDb, schema } from "@agencyos/db";
import { restoreMissing } from "@agencyos/modules/backups/restore";
import { buildExportZip, createBackup, listBackups, pruneBackups, readBackup, verifyExportZip } from "@agencyos/modules/backups/service";
import { investExport } from "@agencyos/modules/invest/export";
import { journalView } from "@agencyos/modules/invest/journal";
import { getPlanning, setPlanning } from "@agencyos/modules/invest/planning";
import { testPortfolio } from "@agencyos/modules/invest/portfolio-test";
import { retirementView } from "@agencyos/modules/invest/retirement";
import { addTx, createAsset } from "@agencyos/modules/invest/service";
import { snapshotChanges, takeSnapshot } from "@agencyos/modules/invest/snapshots";
import { weeklySummary } from "@agencyos/modules/invest/weekly";
import { buildXlsx } from "@agencyos/modules/shared/xlsx";
import { and, eq, inArray, sql } from "drizzle-orm";
import JSZip from "jszip";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeWorkspace } from "./helpers";

const SYMS = ["us:ZZPA", "us:ZZPB", "us:ZZPC"];
const prevDisabled = process.env.INVEST_PRICES_DISABLED;

beforeAll(async () => {
  process.env.INVEST_PRICES_DISABLED = "1";
  // Tres activos inventados con 3 años hábiles: uno sube parejo, otro volátil y otro casi quieto.
  const rows: { symbol: string; day: string; close: string }[] = [];
  let t = Date.parse(`${addDays(todayAR(), -3 * 365)}T12:00:00Z`);
  let a = 100;
  let b = 100;
  let c = 100;
  let i = 0;
  while (t <= Date.now()) {
    const d = new Date(t);
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) {
      const day = d.toISOString().slice(0, 10);
      a *= 1.0004;
      b *= 1 + Math.sin(i / 7) * 0.03;
      c *= 1 + (i % 2 ? 0.001 : -0.0009);
      rows.push(
        { symbol: "us:ZZPA", day, close: a.toFixed(4) },
        { symbol: "us:ZZPB", day, close: b.toFixed(4) },
        { symbol: "us:ZZPC", day, close: c.toFixed(4) },
      );
      i++;
    }
    t += 86_400_000;
  }
  for (let k = 0; k < rows.length; k += 1000)
    await getDb()
      .insert(schema.marketBar)
      .values(rows.slice(k, k + 1000))
      .onConflictDoUpdate({ target: [schema.marketBar.symbol, schema.marketBar.day], set: { close: sql`excluded.close` } });
});

afterAll(async () => {
  await getDb().delete(schema.marketBar).where(inArray(schema.marketBar.symbol, SYMS));
  if (prevDisabled === undefined) delete process.env.INVEST_PRICES_DISABLED;
  else process.env.INVEST_PRICES_DISABLED = prevDisabled;
});

async function seedPortfolio() {
  const ws = await makeWorkspace();
  const today = todayAR();
  const d = (n: number) => addDays(today, -n);
  const spy = await createAsset(ws, { kind: "etf", symbol: "SPY", currency: "USD", broker: "IBKR" });
  await addTx(ws, {
    assetId: spy.id,
    kind: "buy",
    date: d(200),
    quantity: "10",
    price: "500",
    plannedStop: "450",
    plannedTarget: "650",
    setup: "Tendencia",
    emotion: "tranquilo",
  });
  await addTx(ws, {
    assetId: spy.id,
    kind: "sell",
    date: d(3),
    quantity: "4",
    price: "560",
    mistakes: ["sali_antes"],
    discipline: "4",
    lesson: "Esperar el objetivo",
  });
  await addTx(ws, { assetId: spy.id, kind: "dividend", date: d(60), amount: "18,50" });
  await getDb().update(schema.investAsset).set({ lastPrice: "580", lastPriceAt: new Date() }).where(eq(schema.investAsset.id, spy.id));
  return { ws, spy, today };
}

describe("Inversiones · diario, rentas, Excel y carteras", () => {
  it("el diario guarda stop, setup, emoción, errores y disciplina, y calcula R", async () => {
    const { ws } = await seedPortfolio();
    const j = await journalView(ws);
    expect(j.trades).toHaveLength(1);
    const t = j.trades[0] as (typeof j.trades)[number];
    expect(t.pnlUsd).toBeCloseTo(4 * 60);
    // Riesgo planeado: 4 × (500 − 450) = 200 → 1,2 R.
    expect(t.r).toBeCloseTo(1.2);
    expect(t.setup).toBe("Tendencia");
    expect(t.mistakes).toEqual(["sali_antes"]);
    expect(t.discipline).toBe(4);
  });

  it("el stop tiene que estar debajo del precio de compra", async () => {
    const { ws, spy, today } = await seedPortfolio();
    await expect(addTx(ws, { assetId: spy.id, kind: "buy", date: today, quantity: "1", price: "500", plannedStop: "510" })).rejects.toThrow();
  });

  it("reglas de riesgo y de retiro: se guardan y validan", async () => {
    const { ws } = await seedPortfolio();
    expect((await getPlanning(ws)).riskPct).toBe(1);
    await setPlanning(ws, { riskPct: "0,5", monthlyExpenseUsd: "1.500", withdrawalPct: "3,5" });
    const p = await getPlanning(ws);
    expect(p).toMatchObject({ riskPct: 0.5, monthlyExpenseUsd: 1500, withdrawalPct: 3.5, maxPositionPct: 20 });
    await expect(setPlanning(ws, { riskPct: "50" })).rejects.toThrow();
  });

  it("vivir de rentas: cobros, número de libertad y simulación de retiro", async () => {
    const { ws } = await seedPortfolio();
    await setPlanning(ws, { monthlyExpenseUsd: "1000", withdrawalPct: "4" });
    const v = await retirementView(ws);
    expect(v.income.total).toBeCloseTo(18.5);
    expect(v.target).toBe(300_000);
    expect(v.progress).toBeCloseTo((6 * 580) / 300_000, 3);
    expect(v.sustainableMonthlyUsd).toBeCloseTo((6 * 580 * 0.04) / 12);
    expect(v.sims?.fijo.success).toBeGreaterThan(0);
    expect(v.sims?.barandas.success).toBeGreaterThanOrEqual(v.sims?.fijo.success ?? 0);
    expect(v.safe.fijo).toBeGreaterThan(0);
  });

  it("Excel de inversiones: 6 hojas con el diario y los cobros", async () => {
    const { ws } = await seedPortfolio();
    await takeSnapshot(ws);
    const x = await investExport(ws);
    expect(x.sheets.map((s) => s.name)).toEqual(["Cartera", "Operaciones", "Diario", "Fotos diarias", "Cobros", "Plan"]);
    const ops = x.sheets[1]?.rows ?? [];
    expect(ops).toHaveLength(4);
    expect(ops.some((r) => r.includes("Tendencia"))).toBe(true);
    expect(x.sheets[2]?.rows).toHaveLength(2);
    expect(x.sheets[3]?.rows).toHaveLength(2);
    const buf = await buildXlsx(x.sheets);
    const zip = await JSZip.loadAsync(buf);
    expect(Object.keys(zip.files).filter((f) => /^xl\/worksheets\/.+\.xml$/.test(f))).toHaveLength(6);
  });

  it("fotos diarias: cambio descontando lo que pusiste", async () => {
    const { ws, spy, today } = await seedPortfolio();
    const yesterday = addDays(today, -1);
    await takeSnapshot(ws, yesterday);
    // Hoy compra 1 más (aporte de 580) y el precio sube a 600.
    await addTx(ws, { assetId: spy.id, kind: "buy", date: today, quantity: "1", price: "580" });
    await getDb().update(schema.investAsset).set({ lastPrice: "600" }).where(eq(schema.investAsset.id, spy.id));
    await takeSnapshot(ws, today);
    const ch = await snapshotChanges(ws, { today });
    expect(ch.count).toBe(2);
    const dia = ch.points.find((p) => p.key === "dia");
    // De 6 × 580 = 3480 a 7 × 600 = 4200; menos el aporte de 580 → 140 de ganancia real.
    expect(dia?.change).toBeCloseTo(140);
  });

  it("resumen de la semana", async () => {
    const { ws } = await seedPortfolio();
    const s = await weeklySummary(ws.workspaceId);
    expect(s?.body).toContain("1 venta");
  });

  it("probar carteras: rebalanceo, referencia y repartos alternativos", async () => {
    const { ws } = await seedPortfolio();
    const r = await testPortfolio(ws, {
      rows: [
        { symbol: "ZZPA", pct: 50 },
        { symbol: "zzpb", pct: 30 },
        { symbol: "ZZPC", pct: 20 },
      ],
      rebalance: "trimestral",
      initial: 10_000,
      monthly: 100,
      bench: "ZZPA",
    });
    if (!r.ok) throw new Error(r.reason);
    expect(r.keys).toEqual(["us:ZZPA", "us:ZZPB", "us:ZZPC"]);
    expect(r.rebalances).toBeGreaterThanOrEqual(10);
    expect(r.contributed).toBeGreaterThan(10_000 + 30 * 100);
    expect(r.stats.cagr).not.toBeNull();
    expect(r.bench.stats?.maxDrawdown).toBeCloseTo(0, 3);
    expect(r.variants.map((v) => v.key)).toEqual(["minvol", "paridad", "iguales"]);
    const minvol = r.variants[0] as (typeof r.variants)[number];
    // El volátil (ZZPB) pesa poco en la de mínima volatilidad.
    expect(minvol.weights[1]).toBeLessThan(0.1);
    const missing = await testPortfolio(ws, { rows: [{ symbol: "ZZNADA", pct: 100 }] });
    expect(missing).toMatchObject({ ok: false, reason: "sin_datos", missing: ["ZZNADA"] });
  });
});

describe("Copias de seguridad de la app", () => {
  it("la exportación incluye inversiones y el admin no las ve", async () => {
    const { ws } = await seedPortfolio();
    const { buf, manifest } = await buildExportZip(ws);
    expect(manifest.tables.invest_tx).toBe(3);
    expect(manifest.tables.invest_asset).toBe(1);
    const admin = { ...ws, role: "admin" as const };
    const other = await buildExportZip(admin);
    expect(other.manifest.tables.invest_tx).toBeUndefined();
    expect((await verifyExportZip(buf)).app).toBe("agencyos");
    await expect(createBackup(admin, "manual")).rejects.toThrow();
  });

  it("copia cifrada, verificada, descargable y con recuperación sin pisar nada", async () => {
    const { ws, spy } = await seedPortfolio();
    const copy = await createBackup(ws, "manual");
    expect(copy.status).toBe("ok");
    expect(copy.sha256).toMatch(/^[0-9a-f]{64}$/);
    const list = await listBackups(ws);
    expect(list[0]?.id).toBe(copy.id);
    const { buf } = await readBackup(ws, copy.id);
    // Se pierde una operación (borrada de verdad).
    const [tx] = await getDb()
      .select()
      .from(schema.investTx)
      .where(and(eq(schema.investTx.assetId, spy.id), eq(schema.investTx.kind, "dividend")));
    await getDb()
      .delete(schema.investTx)
      .where(eq(schema.investTx.id, tx?.id as string));
    const dry = await restoreMissing(buf, { workspaceId: ws.workspaceId, apply: false });
    expect(dry.counts.invest_tx).toEqual({ inCopy: 3, missing: 1 });
    expect(
      await getDb()
        .select()
        .from(schema.investTx)
        .where(eq(schema.investTx.id, tx?.id as string)),
    ).toHaveLength(0);
    const done = await restoreMissing(buf, { workspaceId: ws.workspaceId, apply: true });
    expect(done.counts.invest_tx?.missing).toBe(1);
    const [back] = await getDb()
      .select()
      .from(schema.investTx)
      .where(eq(schema.investTx.id, tx?.id as string));
    expect(back?.amount).toBe(tx?.amount);
    // Otra vez: no hay nada que recuperar y no se duplica.
    expect((await restoreMissing(buf, { workspaceId: ws.workspaceId, apply: true })).counts.invest_tx?.missing).toBe(0);
    // Una copia de otro espacio no se aplica.
    const other = await makeWorkspace();
    await expect(restoreMissing(buf, { workspaceId: other.workspaceId, apply: false })).rejects.toThrow();
  });

  it("retención: de las manuales quedan las 5 más nuevas", async () => {
    const { ws } = await seedPortfolio();
    for (let i = 0; i < 7; i++) await createBackup(ws, "manual");
    await pruneBackups(ws.workspaceId);
    const list = await listBackups(ws);
    expect(list.filter((c) => c.status === "ok")).toHaveLength(5);
  });
});
