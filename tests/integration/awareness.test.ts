import { addDays, todayAR } from "@agencyos/core";
import { getDb, schema } from "@agencyos/db";
import { setMonthGoals } from "@agencyos/modules/business/goals";
import { createClient } from "@agencyos/modules/crm/service";
import { createAccount, createPayable, createReceivable, createSubscription, createTransaction } from "@agencyos/modules/finance/service";
import { awarenessForWorkspace } from "@agencyos/modules/notifications/awareness";
import { addBlocker, createProject } from "@agencyos/modules/projects/service";
import { createAssessment, createCourse } from "@agencyos/modules/study/service";
import { createTask } from "@agencyos/modules/tasks/service";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { makeWorkspace } from "./helpers";

async function types(workspaceId: string) {
  const rows = await getDb()
    .select({ type: schema.notification.type, title: schema.notification.title })
    .from(schema.notification)
    .where(eq(schema.notification.workspaceId, workspaceId));
  return rows;
}

describe("Avisos de todo (job diario)", () => {
  it("avisa tareas vencidas, plata por vencer, proyectos, bloqueos, facultad y metas; una sola vez", async () => {
    const ws = await makeWorkspace();
    const today = todayAR();
    await createTask(ws, { title: "Llamar al contador", dueDate: addDays(today, -1) });
    const c = await createClient(ws, { name: "Panadería La Espiga", status: "active" });
    await createReceivable(ws, { clientId: c.id, concept: "Anticipo", amount: "1000", currency: "ARS", dueDate: addDays(today, 3) });
    const agencia = ws.ledgers[0]?.id;
    await createPayable(ws, {
      ledgerId: agencia,
      counterpart: "Hosting SA",
      concept: "Plan anual",
      amount: "500",
      currency: "ARS",
      dueDate: addDays(today, 1),
    });
    await createSubscription(ws, {
      ledgerId: agencia,
      vendor: "Figma",
      amount: "15",
      currency: "USD",
      frequency: "monthly",
      nextDue: addDays(today, 3),
      notifyDaysBefore: "3",
    });
    const p = await createProject(ws, { name: "Web Espiga", clientId: c.id, status: "in_progress", nextAction: "Fotos", targetDate: addDays(today, 3) });
    await createProject(ws, { name: "Tienda vieja", status: "in_progress", nextAction: "Pagos", targetDate: addDays(today, -1) });
    await addBlocker(ws, p.id, { waitingFor: "Fotos del cliente", revisitOn: today });
    const course = await createCourse(ws, { name: "Álgebra" });
    await createAssessment(ws, course.id, { kind: "parcial", title: "Parcial 1", date: addDays(today, 7) });
    const caja = await createAccount(ws, { name: "Caja", ledgerId: agencia, kind: "cash", currency: "ARS", openingBalance: "0" });
    await createTransaction(ws, { kind: "income", amount: "200000", accountId: caja.id, date: today });
    await setMonthGoals(ws, { cashArs: "100000" });

    const r = await awarenessForWorkspace(ws.workspaceId, ws.userId, today);
    const got = await types(ws.workspaceId);
    const t = got.map((x) => x.type);
    expect(t).toEqual(
      expect.arrayContaining([
        "tarea.vencida",
        "cobro.por_vencer",
        "pago.por_vencer",
        "suscripcion.por_cobrar",
        "proyecto.fecha_cerca",
        "proyecto.atrasado",
        "bloqueo.revisar",
        "facultad.evaluacion",
        "meta.cumplida",
      ]),
    );
    expect(got.find((x) => x.type === "tarea.vencida")?.title).toBe("Ayer quedó 1 tarea sin hacer");
    expect(got.find((x) => x.type === "facultad.evaluacion")?.title).toBe("Parcial de Álgebra en 7 días");
    expect(got.find((x) => x.type === "meta.cumplida")?.title).toContain("¡Meta cumplida!");
    expect(Object.values(r).reduce((a, b) => a + b, 0)).toBe(got.length);

    // Idempotente: el mismo día no repite nada.
    await awarenessForWorkspace(ws.workspaceId, ws.userId, today);
    expect((await types(ws.workspaceId)).length).toBe(got.length);
  });

  it("respeta las preferencias: un tipo apagado no llega", async () => {
    const ws = await makeWorkspace();
    const today = todayAR();
    await getDb()
      .insert(schema.notificationPreference)
      .values({ workspaceId: ws.workspaceId, userId: ws.userId, eventType: "tarea.vencida", inApp: false, push: false, email: false });
    await createTask(ws, { title: "Vieja", dueDate: addDays(today, -1) });
    await awarenessForWorkspace(ws.workspaceId, ws.userId, today);
    const rows = await getDb()
      .select()
      .from(schema.notification)
      .where(and(eq(schema.notification.workspaceId, ws.workspaceId), eq(schema.notification.type, "tarea.vencida")));
    expect(rows).toHaveLength(0);
  });
});
