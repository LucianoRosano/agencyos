import { addMonths, todayAR } from "@agencyos/core";
import { getDb, schema } from "@agencyos/db";
import { forecastAccuracy, forecastVenture, saveVentureForecast, stockForecast } from "@agencyos/modules/forecast/service";
import { buildMcpServer } from "@agencyos/modules/mcp/server";
import { createMcpToken, ctxFromToken } from "@agencyos/modules/mcp/tokens";
import { MAX_SIGNAL_ALERTS, monitoringAlerts } from "@agencyos/modules/objectives/jobs";
import {
  activateObjective,
  addObjectiveStep,
  advanceObjective,
  cancelObjective,
  createObjective,
  decideObjectiveStep,
  getObjective,
  listObjectives,
  pauseObjective,
  registerObjectiveSpend,
  replanObjective,
  resumeObjective,
  updateKpiValue,
} from "@agencyos/modules/objectives/service";
import {
  compareQuotes,
  createPurchaseOrder,
  createQuote,
  getPurchaseOrder,
  orderFromQuote,
  previewImport,
  receivePurchaseItem,
  saveImportEstimate,
  setPurchaseOrderStatus,
} from "@agencyos/modules/procurement/service";
import {
  addIncidentNote,
  createIncident,
  createRisk,
  incidentFromSignal,
  incidentStats,
  monitorSignals,
  riskOverview,
  saveIncidentPostmortem,
  setIncidentStatus,
} from "@agencyos/modules/risk/service";
import { setTaskStatus } from "@agencyos/modules/tasks/service";
import { compareSimulations, getSimulation, listSimulations, previewSimulation, saveSimulation } from "@agencyos/modules/twin/service";
import { createVenture, saveVentureMonth } from "@agencyos/modules/ventures/service";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { agentCtx, makeWorkspace } from "./helpers";

const today = todayAR();
const monthsAgo = (n: number) => addMonths(`${today.slice(0, 7)}-01`, -n).slice(0, 7);

/** Negocio con `n` meses cerrados: ventas que crecen 2 % por mes, costo 60 %, gastos fijos 250.000. */
async function ventureWithMonths(ws: Awaited<ReturnType<typeof makeWorkspace>>, n: number, name = "Librería Test") {
  const v = await createVenture(ws, { name, kind: "libreria" });
  for (let i = n; i >= 1; i--) {
    const sales = Math.round(1_000_000 * 1.02 ** (n - i));
    await saveVentureMonth(ws, v.id, { month: monthsAgo(i), sales: String(sales), cogs: String(Math.round(sales * 0.6)), expenses: "250000" });
  }
  return v;
}

/** «Avanzar» hasta que no quede nada listo (o el objetivo termine). */
async function drain(ws: Awaited<ReturnType<typeof makeWorkspace>>, id: string) {
  for (let i = 0; i < 10; i++) {
    const r = await advanceObjective(ws, id);
    if (r.ran === 0 || r.finished) return r;
  }
  return null;
}

describe("Objetivos con plan y ejecución controlada", () => {
  it("plan propuesto → activación humana → pasos según autonomía → tareas y aprobaciones → cierre", async () => {
    const ws = await makeWorkspace();
    const v = await ventureWithMonths(ws, 6);
    const lastSales = Math.round(1_000_000 * 1.02 ** 5);

    const o = await createObjective(ws, {
      title: "Vender 20 % más en la librería",
      ventureId: v.id,
      kpiMetric: "venture_sales",
      kpiTarget: String(Math.round(lastSales * 1.2)),
      budget: "300000",
      autonomyLevel: "2",
    });
    expect(o.kind).toBe("crecer_ventas");
    expect(o.status).toBe("draft");
    expect(o.kpis[0]).toMatchObject({ metric: "venture_sales", baseline: lastSales, current: lastSales });
    let d = await getObjective(ws, o.id);
    expect(d?.steps.length).toBeGreaterThan(5);
    expect(d?.steps.some((s) => s.kind === "approval" && s.action === "financial")).toBe(true);

    // Avanzar sin activar no corre; un agente no puede activar.
    await expect(advanceObjective(ws, o.id)).rejects.toMatchObject({ code: "VALIDATION" });
    const bot = agentCtx(ws, ["read:agency", "write:agency"]);
    await expect(activateObjective(bot, o.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await activateObjective(ws, o.id);

    // Primera corrida: memoria → medición → situación. Lo que queda listo al terminar un paso entra en la misma
    // corrida, hasta el tope de 3.
    const r1 = await advanceObjective(ws, o.id);
    expect(r1.ran).toBe(3);
    expect(r1.stoppedBy).toContain("Tope de 3");
    // Corridas hasta que no quede nada listo.
    await drain(ws, o.id);
    d = await getObjective(ws, o.id);
    const byTitle = (t: string) => d?.steps.find((s) => s.title.startsWith(t));
    // Con nivel 2, guardar un pronóstico o una simulación (crear registros) espera aprobación.
    expect(byTitle("Pronóstico de ventas")?.status).toBe("waiting_approval");
    expect(byTitle("Situación del negocio")?.status).toBe("done");

    // Aprobar el pronóstico lo ejecuta ahora y queda guardado.
    const fc = byTitle("Pronóstico de ventas");
    await decideObjectiveStep(ws, o.id, fc?.id ?? "", { decision: "approve" });
    // Un agente nunca decide aprobaciones.
    const sim = byTitle("Simular la meta");
    await expect(decideObjectiveStep(bot, o.id, sim?.id ?? "", { decision: "approve" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await drain(ws, o.id);
    d = await getObjective(ws, o.id);
    expect(byTitle("Pronóstico de ventas")?.status).toBe("done");
    const simStep = d?.steps.find((s) => s.title.startsWith("Simular la meta"));
    expect(simStep?.status).toBe("waiting_approval");
    await decideObjectiveStep(ws, o.id, simStep?.id ?? "", { decision: "approve" });
    const sims = await listSimulations(ws);
    expect(sims[0]?.name).toContain("Objetivo:");
    // La simulación usa la meta: demanda +20 %.
    const s = await getSimulation(ws, sims[0]?.id ?? "");
    expect(s?.result.model.levers.demandChangePct).toBe(20);
    expect(s?.result.model.baseline.provenance.sales).toBe("real");

    await drain(ws, o.id);
    d = await getObjective(ws, o.id);
    // El trabajo humano es una tarea; se marca hecho al completar la tarea.
    const task = d?.steps.find((x) => x.kind === "task");
    expect(task?.status).toBe("waiting_human");
    expect(task?.taskId).toBeTruthy();
    await setTaskStatus(ws, task?.taskId ?? "", "done");
    await advanceObjective(ws, o.id);
    d = await getObjective(ws, o.id);
    expect(d?.steps.find((x) => x.id === task?.id)?.status).toBe("done");
    await drain(ws, o.id);
    d = await getObjective(ws, o.id);

    // La aprobación de dinero se registra, nunca se ejecuta.
    const money = d?.steps.find((x) => x.kind === "approval");
    expect(money?.status).toBe("waiting_approval");
    await decideObjectiveStep(ws, o.id, money?.id ?? "", { decision: "approve", note: "Hasta 300.000" });
    d = await getObjective(ws, o.id);
    if (d?.objective.status === "active") await drain(ws, o.id);
    d = await getObjective(ws, o.id);
    expect(d?.steps.find((x) => x.id === money?.id)?.resultMd).toContain("no paga");
    expect(d?.objective.status).toBe("done");
    expect(d?.objective.resultMd).toContain("Plan completo");
    expect(d?.events.length).toBeGreaterThan(5);
  });

  it("presupuesto, pausa, tope de pasos, replanificación y aislamiento", async () => {
    const ws = await makeWorkspace();
    const o = await createObjective(ws, {
      title: "Ordenar mis finanzas personales",
      kind: "otro",
      budget: "1000",
      kpiMetric: "manual",
      kpiLabel: "Deudas pagadas",
      kpiUnit: "cuotas",
      kpiTarget: "10",
      autonomyLevel: "3",
    });
    // Sin negocio no hay pasos que dependan de números reales.
    const d0 = await getObjective(ws, o.id);
    expect(d0?.steps.some((s) => s.kind === "simulate" || s.kind === "forecast" || s.kind === "measure")).toBe(false);
    await activateObjective(ws, o.id);
    await updateKpiValue(ws, o.id, { key: "k1", value: "4" });
    expect((await getObjective(ws, o.id))?.objective.kpis[0]).toMatchObject({ current: 4, baseline: 4 });

    // Gastar de más pausa solo; retomar exige subir el presupuesto.
    await registerObjectiveSpend(ws, o.id, { amount: "1500", note: "Asesor" });
    let d = await getObjective(ws, o.id);
    expect(d?.objective.status).toBe("paused");
    expect(d?.overBudget).toBe(true);
    await expect(resumeObjective(ws, o.id)).rejects.toMatchObject({ code: "VALIDATION" });
    await getDb().update(schema.objective).set({ budget: "5000" }).where(eq(schema.objective.id, o.id));
    await resumeObjective(ws, o.id);

    // Tope de iteraciones: se pausa solo y al retomarlo el contador vuelve a cero.
    await getDb().update(schema.objective).set({ iterations: 60 }).where(eq(schema.objective.id, o.id));
    const r = await advanceObjective(ws, o.id);
    expect(r.ran).toBe(0);
    expect(r.stoppedBy).toContain("tope");
    d = await getObjective(ws, o.id);
    expect(d?.objective.status).toBe("paused");
    await resumeObjective(ws, o.id);
    expect((await getObjective(ws, o.id))?.objective.iterations).toBe(0);

    // Agregar un paso y replanificar mantiene lo empezado.
    await addObjectiveStep(ws, o.id, { title: "Llamar al banco", kind: "task" });
    await advanceObjective(ws, o.id);
    const before = (await getObjective(ws, o.id))?.steps.filter((s) => s.status !== "pending").length ?? 0;
    await replanObjective(ws, o.id);
    d = await getObjective(ws, o.id);
    expect(d?.steps.filter((s) => s.status !== "pending").length).toBe(before);
    expect(d?.objective.replans).toBe(1);

    await pauseObjective(ws, o.id, { reason: "Vacaciones" });
    await cancelObjective(ws, o.id);
    expect((await getObjective(ws, o.id))?.objective.status).toBe("cancelled");

    // Un agente puede proponer, pero con autonomía máxima 2; otro espacio de trabajo no lo ve.
    const bot = agentCtx(ws, ["read:agency", "write:agency"]);
    const proposed = await createObjective(bot, { title: "Propuesta del agente", autonomyLevel: "5" });
    expect(proposed.autonomyLevel).toBe(2);
    const other = await makeWorkspace();
    expect(await getObjective(other, o.id)).toBeNull();
    expect((await listObjectives(other)).length).toBe(0);
    await expect(listObjectives({ ...ws, role: "member" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("Simulador", () => {
  it("línea base real, supuestos a la vista, historial y comparación", async () => {
    const ws = await makeWorkspace();
    const v = await ventureWithMonths(ws, 4);
    const p = await previewSimulation(ws, { ventureId: v.id, priceChangePct: "10", elasticity: "-0,5" });
    expect(p.model.baseline.realMonths).toBe(3);
    expect(p.model.baseline.provenance).toEqual({ sales: "real", cogsPct: "real", fixedCosts: "real" });
    expect(p.model.baseline.cogsPct).toBeCloseTo(60, 0);
    expect(p.assumptions.real.length).toBe(3);
    expect(p.assumptions.supuestos.some((t) => t.startsWith("Precio +10"))).toBe(true);
    expect(p.scenarios.base.totalNet).toBeGreaterThan(p.scenarios.sinCambios.totalNet);
    // Un valor escrito a mano reemplaza el real y queda como supuesto.
    const q = await previewSimulation(ws, { ventureId: v.id, fixedCosts: "300.000" });
    expect(q.model.baseline.provenance.fixedCosts).toBe("supuesto");
    expect(q.model.baseline.fixedCosts).toBe(300000);

    await expect(saveSimulation(ws, { name: "Vacía" })).rejects.toMatchObject({ code: "VALIDATION" });
    const a = await saveSimulation(ws, { name: "Subir 10 %", ventureId: v.id, priceChangePct: "10" });
    const b = await saveSimulation(ws, { name: "Más publicidad", ventureId: v.id, adSpend: "100000", adReturn: "3" });
    expect((await listSimulations(ws)).map((s) => s.name)).toEqual(["Más publicidad", "Subir 10 %"]);
    // Guardada: no cambia aunque se carguen meses nuevos.
    const before = (await getSimulation(ws, a.id))?.result.scenarios.base.totalNet;
    await saveVentureMonth(ws, v.id, { month: monthsAgo(0), sales: "9000000", cogs: "1", expenses: "1" });
    expect((await getSimulation(ws, a.id))?.result.scenarios.base.totalNet).toBe(before);
    expect((await compareSimulations(ws, [a.id, b.id, a.id])).length).toBe(2);
    const other = await makeWorkspace();
    expect(await getSimulation(other, a.id)).toBeNull();
    await expect(previewSimulation(other, { ventureId: v.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("Predicciones", () => {
  it("pronóstico con rango, sin mes en curso, guardado idempotente y precisión contra lo real", async () => {
    const ws = await makeWorkspace();
    const v = await ventureWithMonths(ws, 14);
    await saveVentureMonth(ws, v.id, { month: monthsAgo(0), sales: "10", cogs: "1", expenses: "1" });
    const f = await forecastVenture(ws, v.id, "venture_sales", { horizon: 3 });
    expect(f.history.length).toBe(14);
    expect(f.warnings.some((w) => w.includes("mes en curso"))).toBe(true);
    if (!f.result.ok) throw new Error(f.result.reason);
    const p1 = f.result.points[0];
    expect(p1?.lo80).toBeLessThanOrEqual(p1?.value ?? 0);
    expect(p1?.hi80).toBeGreaterThanOrEqual(p1?.value ?? 0);
    // El primer mes pronosticado es el actual (el último cerrado es el anterior).
    expect(f.periods[0]).toBe(today.slice(0, 7));

    const r1 = await saveVentureForecast(ws, v.id, "venture_sales");
    const r2 = await saveVentureForecast(ws, v.id, "venture_sales");
    expect(r2?.id).toBe(r1?.id);

    // Un pronóstico viejo (hecho hace 3 meses) se compara con lo que pasó.
    await getDb()
      .insert(schema.forecastRun)
      .values({
        workspaceId: ws.workspaceId,
        subject: "venture_sales",
        subjectId: v.id,
        subjectName: v.name,
        firstPeriod: monthsAgo(3),
        method: "drift",
        horizon: 2,
        n: 11,
        points: [
          { period: monthsAgo(3), value: 1_250_000, lo80: 1_200_000, hi80: 1_300_000, lo95: 1_100_000, hi95: 1_400_000 },
          { period: monthsAgo(2), value: 1_000_000, lo80: 990_000, hi80: 1_010_000, lo95: 980_000, hi95: 1_020_000 },
        ],
      });
    const acc = await forecastAccuracy(ws, v.id, "venture_sales");
    expect(acc.compared.length).toBe(2);
    expect(acc.stats?.coverage80).toBe(50);

    // Sin comercio vinculado no hay reposición; con pocos meses no se inventa.
    expect((await stockForecast(ws, v.id)).linked).toBe(false);
    const nueva = await ventureWithMonths(ws, 2, "Nueva");
    const g = await forecastVenture(ws, nueva.id);
    expect(g.result.ok).toBe(false);
  });

  it("un mes sin cargar corta la serie (no es «cero ventas»)", async () => {
    const ws = await makeWorkspace();
    const v = await ventureWithMonths(ws, 8);
    await getDb()
      .delete(schema.ventureMonth)
      .where(and(eq(schema.ventureMonth.ventureId, v.id), eq(schema.ventureMonth.month, monthsAgo(3))));
    const f = await forecastVenture(ws, v.id);
    expect(f.history.map((h) => h.month)).toEqual([monthsAgo(2), monthsAgo(1)]);
    expect(f.warnings.some((w) => w.includes("sin cargar"))).toBe(true);
    expect(f.result.ok).toBe(false);
  });
});

describe("Riesgos, incidentes y monitoreo", () => {
  it("matriz, contingencia obligatoria en lo crítico, incidentes sin duplicar y con causa", async () => {
    const ws = await makeWorkspace();
    await expect(createRisk(ws, { title: "Corte de proveedor único", category: "operativo", probability: "4", impact: "5" })).rejects.toMatchObject({
      code: "VALIDATION",
    });
    await createRisk(ws, {
      title: "Corte de proveedor único",
      category: "operativo",
      probability: "4",
      impact: "5",
      contingency: "Tener un segundo proveedor cotizado",
      reviewOn: "2020-01-01",
    });
    await createRisk(ws, { title: "Suba del dólar", category: "financiero", probability: "3", impact: "3" });
    const ov = await riskOverview(ws);
    expect(ov.counts).toMatchObject({ active: 2, critico: 1, reviewDue: 1 });
    expect(ov.matrix[4]?.[3]).toBe(1);
    expect(ov.risks[0]?.level).toBe("critico");

    // Señales reales: una copia fallida y un proceso con error.
    await getDb().insert(schema.backupCopy).values({ workspaceId: ws.workspaceId, kind: "auto", status: "failed", error: "Disco lleno" });
    const job = `test-eco-${ws.workspaceId.slice(0, 8)}`;
    await getDb()
      .insert(schema.jobRun)
      .values([
        { name: job, ok: false, error: "timeout" },
        { name: job, ok: false, error: "timeout" },
      ]);
    try {
      const sig = await monitorSignals(ws);
      const backup = sig.find((s) => s.source === "copias");
      expect(backup?.severity).toBe("alta");
      expect(sig.find((s) => s.key.startsWith(`trabajo:${job}`))?.count).toBe(2);
      expect(sig.some((s) => s.source === "riesgos")).toBe(true);
      // De señal a incidente, sin duplicar.
      const i1 = await incidentFromSignal(ws, backup?.key ?? "");
      const i2 = await incidentFromSignal(ws, backup?.key ?? "");
      expect(i2.id).toBe(i1.id);
      expect(i2.duplicate).toBe(true);
      expect((await monitorSignals(ws)).find((s) => s.key === backup?.key)?.incidentId).toBe(i1.id);

      await addIncidentNote(ws, i1.id, { text: "Se liberó espacio" });
      await setIncidentStatus(ws, i1.id, "mitigado");
      await expect(setIncidentStatus(ws, i1.id, "resuelto")).rejects.toMatchObject({ code: "VALIDATION" });
      await saveIncidentPostmortem(ws, i1.id, { rootCause: "Retención mal configurada", lessons: "Alertar al 80 %" });
      const done = await setIncidentStatus(ws, i1.id, "resuelto");
      expect(done?.resolvedAt).not.toBeNull();
      expect(done?.timeline.length).toBe(4);
      const st = await incidentStats(ws);
      expect(st.open).toBe(0);
      expect(st.mttrHours).not.toBeNull();
      // Resuelto: la misma señal puede abrir un incidente nuevo.
      const i3 = await incidentFromSignal(ws, backup?.key ?? "");
      expect(i3.id).not.toBe(i1.id);
      await createIncident(ws, { title: "Caída del POS", severity: "media" });
    } finally {
      await getDb().delete(schema.jobRun).where(eq(schema.jobRun.name, job));
    }
    const other = await makeWorkspace();
    expect((await monitorSignals(other)).some((s) => s.source === "copias")).toBe(false);
  });

  it("avisos del monitoreo: solo lo grave, uno por causa y día, con tope por corrida", async () => {
    const ws = await makeWorkspace();
    // 7 dominios vencidos (gravedad crítica) → 5 avisos + 1 resumen; la segunda corrida no repite nada.
    for (let i = 0; i < MAX_SIGNAL_ALERTS + 2; i++)
      await getDb()
        .insert(schema.domain)
        .values({ workspaceId: ws.workspaceId, name: `vencido-${i}-${ws.workspaceId.slice(0, 6)}.com.ar`, expiresOn: "2020-01-01" });
    const first = await monitoringAlerts(new Date(), { workspaceIds: [ws.workspaceId] });
    expect(first.sent).toBe(MAX_SIGNAL_ALERTS + 1);
    const again = await monitoringAlerts(new Date(), { workspaceIds: [ws.workspaceId] });
    expect(again.sent).toBe(0);
    const rows = await getDb().select().from(schema.notification).where(eq(schema.notification.workspaceId, ws.workspaceId));
    expect(rows.filter((r) => r.type === "monitoreo.senal").length).toBe(MAX_SIGNAL_ALERTS + 1);
    expect(rows.some((r) => r.priority === "urgent")).toBe(true);
  });
});

describe("Compras", () => {
  it("cotizaciones comparables, órdenes con aprobación humana y recepción", async () => {
    const ws = await makeWorkspace();
    await createQuote(ws, {
      supplierName: "Papelera Sur",
      product: "Cuaderno A4",
      currency: "ARS",
      unitPrice: "1.500",
      leadTimeDays: "5",
      paymentTermsDays: "30",
    });
    const b = await createQuote(ws, {
      supplierName: "Mayorista Norte",
      product: "cuaderno a4 ",
      currency: "ARS",
      unitPrice: "1.300",
      leadTimeDays: "20",
      minQty: "100",
    });
    await createQuote(ws, { supplierName: "Fábrica China", product: "Cuaderno A4", currency: "USD", unitPrice: "0,8", origin: "alibaba", leadTimeDays: "60" });
    const cmp = await compareQuotes(ws, { today });
    expect(cmp.length).toBe(1);
    expect(cmp[0]?.currencies.sort()).toEqual(["ARS", "USD"]);
    const ars = cmp[0]?.quotes.filter((q) => q.currency === "ARS") ?? [];
    expect(ars.map((q) => q.score?.rank)).toEqual([1, 2]);
    expect(cmp[0]?.quotes.find((q) => q.currency === "USD")?.score?.of).toBe(1);

    const o = await orderFromQuote(ws, b.id);
    let d = await getPurchaseOrder(ws, o.id);
    expect(d?.items[0]).toMatchObject({ qty: 100, unitPrice: "1300.00" });
    expect(d?.order.total).toBe("130000.00");
    expect(d?.order.number).toBe(1);
    const bot = agentCtx(ws, ["read:agency", "write:agency"]);
    await expect(setPurchaseOrderStatus(bot, o.id, "aprobada")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(setPurchaseOrderStatus(ws, o.id, "recibida")).rejects.toMatchObject({ code: "VALIDATION" });
    await setPurchaseOrderStatus(ws, o.id, "aprobada");
    await expect(receivePurchaseItem(ws, o.id, { itemId: d?.items[0]?.id, receivedQty: "10" })).rejects.toMatchObject({ code: "VALIDATION" });
    await setPurchaseOrderStatus(ws, o.id, "enviada");
    await expect(receivePurchaseItem(ws, o.id, { itemId: d?.items[0]?.id, receivedQty: "101" })).rejects.toMatchObject({ code: "VALIDATION" });
    expect((await receivePurchaseItem(ws, o.id, { itemId: d?.items[0]?.id, receivedQty: "40" }))?.status).toBe("recibida_parcial");
    expect((await receivePurchaseItem(ws, o.id, { itemId: d?.items[0]?.id, receivedQty: "100" }))?.status).toBe("recibida");
    await expect(setPurchaseOrderStatus(ws, o.id, "cancelada")).rejects.toMatchObject({ code: "VALIDATION" });

    const o2 = await createPurchaseOrder(ws, {
      supplierName: "Otro",
      currency: "USD",
      items: JSON.stringify([
        { description: "Lápices", qty: 10, unitPrice: "0.25" },
        { description: "Gomas", qty: 3, unitPrice: "1.10" },
      ]),
    });
    d = await getPurchaseOrder(ws, o2.id);
    expect(d?.order).toMatchObject({ number: 2, total: "5.80" });
    const other = await makeWorkspace();
    expect(await getPurchaseOrder(other, o2.id)).toBeNull();
  });

  it("costo de importación con supuestos declarados", async () => {
    const ws = await makeWorkspace();
    const r = await previewImport(ws, { fobUsd: "1.000", freightUsd: "200", fxRate: "1.000", quantity: "100", dutyPct: "20" });
    expect(r.assumptions[0]).toContain("Valores típicos sin verificar");
    expect(r.assumptions[0]).not.toContain("Derecho de importación");
    expect(r.lines.find((l) => l.key === "duty")?.ars).toBe(Math.round(1_212_000 * 0.2));
    expect(r.landedPerUnitArs).toBeGreaterThan(0);
    const e = await saveImportEstimate(ws, { name: "Cuadernos China", fobUsd: "1000", fxRate: "1000" });
    expect((e.result as { cashArs: number }).cashArs).toBeGreaterThan(1_000_000);
    await expect(previewImport(ws, { fobUsd: "0", fxRate: "1000" })).rejects.toMatchObject({ name: "ZodError" });
  });
});

describe("MCP del ecosistema 3.0", () => {
  it("las herramientas nuevas respetan la gobernanza: proponer sí, activar y aprobar nunca", async () => {
    const owner = await makeWorkspace();
    const v = await ventureWithMonths(owner, 6);
    const { token } = await createMcpToken(owner, { name: "Claude", scopes: ["read:agency", "write:agency"] });
    const ctx = await ctxFromToken(token);
    if (!ctx) throw new Error("token");
    const server = buildMcpServer(ctx);
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(a);
    const client = new Client({ name: "test", version: "1" });
    await client.connect(b);
    const names = (await client.listTools()).tools.map((t) => t.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "listar_objetivos_de_negocio",
        "ver_objetivo_de_negocio",
        "proponer_objetivo_de_negocio",
        "avanzar_objetivo_de_negocio",
        "simular_negocio",
        "pronosticar_negocio",
        "senales_monitoreo",
        "listar_riesgos",
        "registrar_riesgo",
        "comparar_cotizaciones",
        "cargar_cotizacion",
        "estimar_importacion",
      ]),
    );
    const call = async (name: string, args: Record<string, unknown>) => {
      const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
      const text = r.content[0]?.text ?? "";
      return { error: Boolean(r.isError), body: r.isError ? { message: text } : JSON.parse(text) };
    };
    const prop = await call("proponer_objetivo_de_negocio", { titulo: "Vender más en la librería", negocio_id: v.id });
    expect(prop.error).toBe(false);
    expect(prop.body.estado).toBe("Plan para revisar");
    // Sin activar (lo hace una persona) no avanza.
    expect((await call("avanzar_objetivo_de_negocio", { id: prop.body.id })).error).toBe(true);
    await activateObjective(owner, prop.body.id);
    const adv = await call("avanzar_objetivo_de_negocio", { id: prop.body.id });
    expect(adv.error).toBe(false);
    // El token solo tiene alcance de agencia: el paso de memoria (lee notas) falla por permisos y frena a los que
    // dependen de él. Se respeta el alcance del token, no el del dueño.
    expect(adv.body.pasos_ejecutados).toBe(1);
    const det = await call("ver_objetivo_de_negocio", { id: prop.body.id });
    expect(det.body.pasos[0]).toMatchObject({ estado: "Falló" });
    expect(det.body.pasos[0].resultado).toContain("alcance");

    const sim = await call("simular_negocio", { negocio_id: v.id, precio_pct: 10 });
    expect(sim.body.datos_reales.length).toBe(3);
    expect(sim.body.aviso).toContain("estimación");
    const fc = await call("pronosticar_negocio", { negocio_id: v.id });
    expect(fc.body.pronostico.length).toBe(3);
    const imp = await call("estimar_importacion", { fob_usd: 1000, tipo_de_cambio: 1000 });
    expect(imp.body.supuestos[0]).toContain("sin verificar");
    expect((await call("registrar_riesgo", { titulo: "Crítico sin plan", categoria: "legal", probabilidad: 5, impacto: 5 })).error).toBe(true);
    const cq = await client.callTool({
      name: "cargar_cotizacion",
      arguments: { proveedor: "Proveedor X", producto: "Yerba", moneda: "USD", precio_unitario: "2,5" },
    });
    expect(cq.isError, JSON.stringify(cq.content)).toBeFalsy();
    const cmp = await call("comparar_cotizaciones", {});
    expect(cmp.body[0]?.cotizaciones[0]?.puntaje).toBe(100);
  });
});
