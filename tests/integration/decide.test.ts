import { addDays, todayAR } from "@agencyos/core";
import { getDb, schema } from "@agencyos/db";
import {
  createEval,
  decisionsDaily,
  evalLearning,
  evalReportDoc,
  getEval,
  listEvals,
  recordOutcome,
  setChoice,
  updateEval,
} from "@agencyos/modules/decide/service";
import { moveToTrash } from "@agencyos/modules/trash/service";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { agentCtx, makeWorkspace } from "./helpers";

const sale = {
  kind: "sale",
  title: "Vender plantillas",
  currency: "ARS",
  in_price: "10.000",
  in_unitCost: "3.000",
  in_platformPct: "10",
  in_fixedMonthly: "50000",
  in_unitsPerMonth: "20",
  pros: JSON.stringify([
    { text: "Ingreso pasivo", kind: "pro", weight: 3 },
    { text: "Hay que hacer marketing", kind: "con", weight: 2 },
  ]),
};

describe("¿Conviene?", () => {
  it("crea, recalcula al editar y guarda el veredicto", async () => {
    const ws = await makeWorkspace();
    const e = await createEval(ws, sale);
    expect(e).toMatchObject({ kind: "sale", verdict: "good", choice: "pending" });
    expect(e.inputs).toMatchObject({ price: "10.000", unitCost: "3.000" });
    expect(e.pros).toHaveLength(2);

    const u = await updateEval(ws, e.id, { ...sale, in_price: "3.000" });
    expect(u.verdict).toBe("bad");
    const full = await getEval(ws, e.id);
    expect(full.result.verdict.title).toBe("No conviene");

    await expect(createEval(ws, { ...sale, in_price: "mil" })).rejects.toThrow("escribí solo un número");
    await expect(createEval(ws, { ...sale, title: "x" })).rejects.toThrow();
    await expect(createEval(ws, { ...sale, pros: "{roto" })).rejects.toThrow();
  });

  it("decidir, revisar con aviso y aprender", async () => {
    const ws = await makeWorkspace();
    const e = await createEval(ws, {
      kind: "installments",
      title: "Notebook en cuotas",
      currency: "ARS",
      in_cashPrice: "1000000",
      in_count: "6",
      in_installment: "170000",
      in_ratePct: "3",
    });
    await expect(recordOutcome(ws, e.id, { outcome: "better" })).rejects.toThrow("Primero marcá qué decidiste");
    await expect(setChoice(ws, e.id, { choice: "yes", reviewOn: addDays(todayAR(), -1) })).rejects.toThrow("hoy o más adelante");

    const today = todayAR();
    const d = await setChoice(ws, e.id, { choice: "yes", reviewOn: today });
    expect(d).toMatchObject({ choice: "yes", decidedOn: today, reviewOn: today });
    expect((await listEvals(ws, { status: "review" })).map((r) => r.id)).toEqual([e.id]);
    expect(await listEvals(ws, { status: "pending" })).toHaveLength(0);

    expect(await decisionsDaily(today)).toBeGreaterThanOrEqual(1);
    expect(await decisionsDaily(today)).toBe(0); // una sola vez
    const notes = await getDb()
      .select()
      .from(schema.notification)
      .where(and(eq(schema.notification.workspaceId, ws.workspaceId), eq(schema.notification.type, "evaluacion.revisar")));
    expect(notes).toHaveLength(1);
    expect(notes[0]?.url).toBe(`/conviene/${e.id}?revisar=1`);

    await recordOutcome(ws, e.id, { outcome: "worse", learnedMd: "Las cuotas subieron con la tarjeta." });
    expect(await listEvals(ws, { status: "review" })).toHaveLength(0);
    const l = await evalLearning(ws);
    expect(l).toMatchObject({ decided: 1, reviewed: 1, worse: 1 });
    expect(l.lessons[0]?.learned).toContain("tarjeta");

    // Por defecto, revisar en 3 meses si lo hiciste.
    const e2 = await createEval(ws, { ...sale, title: "Otra" });
    const d2 = await setChoice(ws, e2.id, { choice: "yes" });
    expect(d2.reviewOn && d2.reviewOn > today).toBe(true);
  });

  it("informe imprimible con veredicto, cuentas y lo cargado", async () => {
    const ws = await makeWorkspace();
    const e = await createEval(ws, {
      kind: "business",
      title: "Abrir tienda online",
      currency: "USD",
      in_investment: "2000",
      in_monthlyRevenue: "1500",
      in_monthlyCosts: "600",
      in_horizon: "12",
      in_ratePct: "10",
      notesMd: "Probar primero con 10 productos.",
    });
    const doc = await evalReportDoc(ws, e.id);
    expect(doc.title).toBe("Abrir tienda online");
    expect(doc.facts?.[0]).toMatchObject({ k: "Veredicto", v: "Conviene" });
    const titles = doc.sections.map((s) => s.title);
    expect(titles).toContain("Las cuentas");
    expect(titles).toContain("Cómo evoluciona");
    expect(titles).toContain("Lo que cargaste");
    expect(titles).toContain("Notas");
    expect(titles.at(-1)).toBe("Decisión y aprendizaje");
  });

  it("aislamiento, permisos y papelera", async () => {
    const ws = await makeWorkspace();
    const other = await makeWorkspace();
    const e = await createEval(ws, sale);
    await expect(getEval(other, e.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(updateEval(other, e.id, sale)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(listEvals({ ...ws, role: "member" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(createEval({ ...ws, role: "member" }, sale)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await listEvals({ ...ws, role: "admin" })).toHaveLength(1);
    expect(await listEvals(agentCtx(ws, ["read:all"]))).toHaveLength(1);
    await expect(createEval(agentCtx(ws, ["read:all"]), sale)).rejects.toMatchObject({ code: "FORBIDDEN" });

    await moveToTrash(ws, "decision_eval", e.id);
    expect(await listEvals(ws)).toHaveLength(0);
    await expect(getEval(ws, e.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
