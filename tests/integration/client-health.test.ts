import { addDays, todayAR } from "@agencyos/core";
import { getDb, schema } from "@agencyos/db";
import { clientHealth, clientsHealth, healthOverview } from "@agencyos/modules/crm/health";
import { createClient } from "@agencyos/modules/crm/service";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { makeWorkspace } from "./helpers";

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);

describe("Salud de clientes (señales reales de la base)", () => {
  it("junta conversaciones, cobros, encuesta, proyectos, entregas, sitios, dominios y abonos del cliente", async () => {
    const ws = await makeWorkspace();
    const db = getDb();
    const today = todayAR();
    const sick = await createClient(ws, { name: "Panadería La Espiga", status: "active" });
    const fine = await createClient(ws, { name: "Estudio Sano", status: "active" });
    const prospect = await createClient(ws, { name: "Prospecto X", status: "prospect" });
    // Clientes con antigüedad (sin conversaciones se penaliza recién a las 3 semanas del alta)
    await db
      .update(schema.client)
      .set({ createdAt: daysAgo(200) })
      .where(eq(schema.client.workspaceId, ws.workspaceId));
    const w = ws.workspaceId;
    await db.insert(schema.interaction).values([
      { workspaceId: w, clientId: sick.id, kind: "call", occurredAt: daysAgo(70), summaryMd: "Charla" },
      { workspaceId: w, clientId: fine.id, kind: "whatsapp", occurredAt: daysAgo(2), summaryMd: "Todo bien" },
    ]);
    await db.insert(schema.receivable).values([
      { workspaceId: w, clientId: sick.id, concept: "Abono", amount: "85000.00", currency: "ARS", dueDate: addDays(today, -40), status: "overdue" },
      // pagado: no cuenta
      {
        workspaceId: w,
        clientId: fine.id,
        concept: "Abono",
        amount: "50000.00",
        currency: "ARS",
        dueDate: addDays(today, -40),
        status: "paid",
        paidAmount: "50000.00",
      },
    ]);
    const space = ws.spaces[0]?.id as string;
    const [blocked] = await db
      .insert(schema.project)
      .values({ workspaceId: w, spaceId: space, clientId: sick.id, name: "Tienda", status: "blocked", targetDate: addDays(today, -10) })
      .returning();
    await db.insert(schema.deliverable).values({ workspaceId: w, projectId: blocked?.id as string, title: "Diseño home", dueDate: addDays(today, -5) });
    await db.insert(schema.clientFeedback).values({ workspaceId: w, projectId: blocked?.id as string, clientId: sick.id, userId: "u-portal", score: 4 });
    const [site] = await db.insert(schema.site).values({ workspaceId: w, clientId: sick.id, name: "laespiga.com.ar", monitorEnabled: true }).returning();
    await db
      .insert(schema.siteEnvironment)
      .values({ workspaceId: w, siteId: site?.id as string, kind: "prod", url: "https://laespiga.com.ar", lastStatus: "down" });
    await db.insert(schema.domain).values({ workspaceId: w, clientId: sick.id, name: "laespiga.com.ar", expiresOn: addDays(today, 10) });
    await db.insert(schema.retainer).values({
      workspaceId: w,
      clientId: sick.id,
      concept: "Mantenimiento",
      amount: "85000.00",
      startDate: addDays(today, -300),
      nextIssueDate: addDays(today, 5),
      status: "paused",
    });

    const rows = await clientsHealth(ws);
    expect(rows.map((r) => r.name)).toEqual(["Panadería La Espiga", "Estudio Sano"]);
    const [s, f] = rows;
    expect(s?.health.level).toBe("risk");
    const areas = new Set(s?.health.reasons.map((r) => r.area));
    for (const a of ["contact", "money", "satisfaction", "projects", "deliverables", "sites", "retainer"]) expect(areas.has(a as never)).toBe(true);
    expect(s?.health.reasons.map((r) => r.text)).toEqual(
      expect.arrayContaining([
        "Hace 70 días que no hablan",
        "Puso 4/10 en la encuesta",
        "«Tienda» está bloqueado",
        "laespiga.com.ar está caído",
        "Abono «Mantenimiento» en pausa",
      ]),
    );
    expect(f?.health).toMatchObject({ score: 100, level: "healthy", reasons: [] });
    expect(f?.health.good).toContain("Hablaron hace 2 días");

    // Un prospecto no se mide; la ficha recibe null
    expect(await clientHealth(ws, prospect.id)).toBeNull();
    expect((await clientHealth(ws, sick.id))?.level).toBe("risk");

    const ov = await healthOverview(ws);
    expect(ov.total).toBe(2);
    expect(ov.counts).toEqual({ healthy: 1, attention: 0, risk: 1 });
    expect(ov.needsAttention.map((r) => r.name)).toEqual(["Panadería La Espiga"]);

    // Aislamiento: otro workspace no ve nada
    const other = await makeWorkspace("Otro");
    expect(await clientsHealth(other)).toEqual([]);
    expect(await clientHealth(other, sick.id)).toBeNull();
  });

  it("un colaborador (sin CRM) no puede ver la salud de los clientes", async () => {
    const ws = await makeWorkspace();
    const c = await createClient(ws, { name: "Cliente con deuda", status: "active" });
    await expect(clientHealth({ ...ws, role: "member" }, c.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(healthOverview({ ...ws, role: "member" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
