import { addDays, todayAR } from "@agencyos/core";
import { getDb, schema } from "@agencyos/db";
import { createClient } from "@agencyos/modules/crm/service";
import { createEval } from "@agencyos/modules/decide/service";
import { createAccount, createReceivable, createSubscription, createTransaction } from "@agencyos/modules/finance/service";
import { createNote } from "@agencyos/modules/notes/service";
import { createProject } from "@agencyos/modules/projects/service";
import { REPORTS, resolvePeriod, resolveWeek } from "@agencyos/modules/reports/catalog";
import { buildReport } from "@agencyos/modules/reports/service";
import { createAssessment, createCourse } from "@agencyos/modules/study/service";
import { createTask } from "@agencyos/modules/tasks/service";
import { describe, expect, it } from "vitest";
import { renderReportHtml } from "../../packages/pdf/src/report";
import { makeWorkspace } from "./helpers";

describe("Informes para imprimir", () => {
  it("arma todos los informes con datos reales y se dibujan sin errores", async () => {
    const ws = await makeWorkspace();
    const today = todayAR();
    const agencia = ws.ledgers.find((l) => l.name === "Agencia")?.id ?? ws.ledgers[0]?.id;
    const caja = await createAccount(ws, { name: "Caja", ledgerId: agencia, kind: "cash", currency: "ARS", openingBalance: "0" });
    const c = await createClient(ws, { name: "Panadería La Espiga", status: "active" });
    await createTransaction(ws, { kind: "income", amount: "150000", accountId: caja.id, date: today, clientId: c.id, description: "Sitio web" });
    await createTransaction(ws, { kind: "expense", amount: "12000", accountId: caja.id, date: today, counterpart: "Hosting SA", description: "Hosting" });
    await createReceivable(ws, { clientId: c.id, concept: "Segundo pago", amount: "50000", currency: "ARS", dueDate: addDays(today, -2) });
    await createSubscription(ws, { ledgerId: agencia, vendor: "Figma", amount: "15", currency: "USD", frequency: "monthly", nextDue: addDays(today, 5) });
    await createProject(ws, { name: "Web Espiga", clientId: c.id, status: "in_progress", nextAction: "Cargar fotos", targetDate: addDays(today, -1) });
    await createTask(ws, { title: "Llamar a la panadería", dueDate: today });
    await createTask(ws, { title: "Tarea vieja", dueDate: addDays(today, -3) });
    await createNote(ws, { title: "Ideas de diciembre", bodyMd: "# Ideas\n\n- **Vender** plantillas" });
    const course = await createCourse(ws, { name: "Álgebra" });
    await createAssessment(ws, course.id, { kind: "parcial", title: "Parcial 1", date: addDays(today, 3), topicsMd: "Matrices" });
    await createEval(ws, { kind: "sale", title: "Vender plantillas", currency: "ARS", in_price: "10000", in_unitCost: "2000" });

    const period = resolvePeriod({ periodo: "mes" }, today);
    for (const def of REPORTS) {
      const doc = await buildReport(ws, def.key, def.period === "week" ? resolveWeek(today) : period);
      expect(doc.title, def.key).toBeTruthy();
      expect(doc.sections.length, def.key).toBeGreaterThan(0);
      const html = renderReportHtml(doc);
      expect(html, def.key).toContain(doc.title.replace("¿", "¿"));
    }

    const ventas = await buildReport(ws, "ventas", period);
    expect(ventas.facts?.[0]).toMatchObject({ k: "Cobrado", v: "$ 150.000" });
    expect(JSON.stringify(ventas.sections)).toContain("Segundo pago (vencido)");
    const compras = await buildReport(ws, "compras", period);
    expect(JSON.stringify(compras.sections)).toContain("Figma");
    const tareas = await buildReport(ws, "tareas", period);
    expect(tareas.sections.map((s) => s.title)).toEqual(expect.arrayContaining(["Vencidas", "Hoy"]));
    const notas = renderReportHtml(await buildReport(ws, "notas", period));
    expect(notas).toContain("<strong>Vender</strong>");
    const agenda = await buildReport(ws, "agenda", resolveWeek(today));
    expect(agenda.sections).toHaveLength(7);
    expect(JSON.stringify(agenda.sections)).toContain("Parcial 1");
    const { createHabit, logHabit, saveLifeCheck } = await import("@agencyos/modules/life/service");
    const habit = await createHabit(ws, { name: "Caminar", area: "health" });
    await logHabit(ws, habit.id, {});
    await saveLifeCheck(ws, {
      month: today.slice(0, 7),
      health: "8",
      mind: "6",
      money: "5",
      work: "7",
      relationships: "8",
      learning: "4",
      home: "6",
      fun: "7",
    });
    const vida = await buildReport(ws, "vida", period);
    expect(vida.facts?.[0]).toMatchObject({ k: "Hábitos de hoy", v: "1 de 1" });
    expect(JSON.stringify(vida.sections)).toContain("Caminar");
    expect(JSON.stringify(vida.sections)).toContain("Lo más flojo este mes: Aprender.");
    expect(renderReportHtml(vida)).toContain("Tu revisión del mes");
    for (const [source, sell] of [
      ["oficial", "1050"],
      ["bolsa", "1200"],
      ["blue", "1250"],
      ["tarjeta", "1365"],
    ] as const)
      await getDb()
        .insert(schema.fxRate)
        .values({ day: todayAR(), source, buy: null, sell })
        .onConflictDoUpdate({ target: [schema.fxRate.day, schema.fxRate.source], set: { sell } });
    const divisas = await buildReport(ws, "divisas", period);
    expect(divisas.facts?.[1]).toMatchObject({ k: "MEP", v: "$ 1.200" });
    expect(JSON.stringify(divisas.sections)).toContain("Si el dólar sube");
    expect(renderReportHtml(divisas)).toContain("No es una recomendación");
    const mercado = await buildReport(ws, "mercado", period);
    expect(mercado.title).toBe("Mercado y tu cartera");
    expect(renderReportHtml(mercado)).toContain("no son una recomendación");
    const proyectos = await buildReport(ws, "proyectos", period);
    expect(JSON.stringify(proyectos.sections)).toContain("(atrasado)");
  });

  it("permisos: el colaborador no ve informes; inversiones solo el dueño; aislamiento entre espacios", async () => {
    const ws = await makeWorkspace();
    const other = await makeWorkspace();
    const p = resolvePeriod({});
    await expect(buildReport({ ...ws, role: "member" }, "ventas", p)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(buildReport({ ...ws, role: "admin" }, "inversiones", p)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(buildReport({ ...ws, role: "admin" }, "vida", p)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(buildReport({ ...ws, role: "admin" }, "mercado", p)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(buildReport({ ...ws, role: "member" }, "divisas", p)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect((await buildReport({ ...ws, role: "admin" }, "ventas", p)).title).toBe("Ventas y cobros");
    await expect(buildReport(ws, "no-existe", p)).rejects.toMatchObject({ code: "NOT_FOUND" });

    const c = await createClient(other, { name: "Cliente de otro" });
    const doc = await buildReport(ws, "clientes", p);
    expect(JSON.stringify(doc)).not.toContain(c.name);
  });

  it("períodos: presets, fechas propias y fechas inválidas", () => {
    expect(resolvePeriod({ periodo: "mes-pasado" }, "2026-03-15")).toMatchObject({ from: "2026-02-01", to: "2026-02-28", label: "Febrero 2026" });
    expect(resolvePeriod({ periodo: "anio" }, "2026-03-15")).toMatchObject({ from: "2026-01-01", to: "2026-12-31" });
    expect(resolvePeriod({ desde: "2026-01-10", hasta: "2026-01-20" })).toMatchObject({ from: "2026-01-10", to: "2026-01-20", preset: null });
    expect(resolvePeriod({ desde: "2026-02-10", hasta: "2026-01-20" }, "2026-03-15").preset).toBe("mes");
    expect(resolvePeriod({ desde: "x", hasta: "y" }, "2026-03-15").from).toBe("2026-03-01");
    expect(resolveWeek("2026-03-02")).toMatchObject({ from: "2026-03-02", to: "2026-03-08" });
  });
});
