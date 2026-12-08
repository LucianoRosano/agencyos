import { addDays, todayAR } from "@agencyos/core";
import { getDb, schema } from "@agencyos/db";
import {
  addComponents,
  addLink,
  addLog,
  addTool,
  createDiy,
  createItem,
  createMaintenance,
  createRepair,
  doMaintenance,
  getDiy,
  homeOverview,
  homeToday,
  setRepairStatus,
  toggleComponent,
  undoMaintenance,
} from "@agencyos/modules/life/home";
import { createSkill } from "@agencyos/modules/life/learning";
import { listTrash, moveToTrash } from "@agencyos/modules/trash/service";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { makeWorkspace } from "./helpers";

const today = todayAR();

describe("Vida · Hogar y DIY", () => {
  it("inventario, mantenimiento, reparaciones y un proyecto de electrónica que cuenta como práctica", async () => {
    const ws = await makeWorkspace();
    const fridge = await createItem(ws, {
      name: "Heladera",
      kind: "appliance",
      room: "Cocina",
      purchasedOn: addDays(today, -300),
      warrantyUntil: addDays(today, 30),
      price: "900.000",
    });
    await expect(createItem(ws, { name: "X", purchasedOn: addDays(today, 2) })).rejects.toThrow(/futura/);
    await expect(createItem(ws, { name: "X", purchasedOn: addDays(today, -2), warrantyUntil: addDays(today, -10) })).rejects.toThrow(/antes de la compra/);

    const m = await createMaintenance(ws, { title: "Limpiar el filtro", itemId: fridge?.id, everyMonths: "6", nextDue: addDays(today, -3) });
    let o = await homeOverview(ws);
    expect(o.items[0]?.warranty.status).toBe("expiring");
    expect(o.maintenance[0]).toMatchObject({ itemName: "Heladera" });
    expect(o.maintenance[0]?.due.status).toBe("overdue");
    const done = await doMaintenance(ws, m?.id as string);
    expect(done.row?.lastDone).toBe(today);
    expect(done.row?.nextDue > today).toBe(true);
    await undoMaintenance(ws, m?.id as string, done.previous);
    o = await homeOverview(ws);
    expect(o.maintenance[0]?.nextDue).toBe(addDays(today, -3));

    const r = await createRepair(ws, { title: "No enfría", itemId: fridge?.id, who: "Técnico", cost: "45.000" });
    const st = await setRepairStatus(ws, r?.id as string, "done");
    expect(st.row?.doneOn).toBe(today);
    o = await homeOverview(ws);
    expect(o.repairCostYear).toBe(45000);

    const skill = await createSkill(ws, { title: "Electrónica", level: "1", target: "3" });
    const p = await createDiy(ws, {
      title: "Estación meteorológica",
      kind: "electronics",
      budget: "30000",
      skillId: skill?.id,
      components: "Arduino Nano — 12000\n2 × Sensor DHT22 — 5000",
    });
    expect(p?.components).toHaveLength(2);
    await addComponents(ws, p?.id as string, { lines: "Protoboard — 3000" });
    const comp = (await getDiy(ws, p?.id as string)).project.components[0];
    await toggleComponent(ws, p?.id as string, comp?.id as string);
    await addTool(ws, p?.id as string, { name: "Soldador", have: "on" });
    await addLink(ws, p?.id as string, { title: "Diagrama", url: "https://example.com/diagrama.png" });
    await expect(addLink(ws, p?.id as string, { title: "x", url: "javascript:alert(1)" })).rejects.toThrow();

    const prob = await addLog(ws, p?.id as string, { kind: "problem", text: "El sensor devuelve NaN" });
    await addLog(ws, p?.id as string, { kind: "solution", text: "Faltaba la resistencia pull-up", solves: prob?.id });
    await addLog(ws, p?.id as string, { kind: "progress", text: "Lectura estable" });

    const v = await getDiy(ws, p?.id as string);
    expect(v.budget).toMatchObject({ total: 25000, missingCost: 13000, missingCount: 2 });
    expect(v.openProblems).toHaveLength(0);
    expect(v.project.status).toBe("building");
    expect(v.skill?.title).toBe("Electrónica");
    expect(v.shopping).toContain("Sensor DHT22");
    const [sk] = await getDb()
      .select()
      .from(schema.learnSkill)
      .where(eq(schema.learnSkill.id, skill?.id as string));
    expect(sk?.lastPracticedOn).toBe(today);

    const t = await homeToday(ws);
    expect(t.maintenance).toHaveLength(1);
    expect(t.warranties).toHaveLength(1);
    expect(t.building.map((b) => b.title)).toEqual(["Estación meteorológica"]);

    await moveToTrash(ws, "diy_project", p?.id as string);
    expect((await homeOverview(ws)).projects).toHaveLength(0);
    expect((await listTrash(ws)).some((x) => x.id === p?.id)).toBe(true);
  });

  it("es solo del dueño", async () => {
    const ws = await makeWorkspace();
    const admin = { ...ws, role: "admin" as const };
    await expect(homeOverview(admin)).rejects.toThrow();
    await expect(createItem(admin, { name: "X" })).rejects.toThrow();
  });
});
