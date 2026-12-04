import { addDays, startOfMonth, todayAR } from "@agencyos/core";
import { getDb, schema } from "@agencyos/db";
import { getMonthGoals, setMonthGoals } from "@agencyos/modules/business/goals";
import { createClient, setClientStatus } from "@agencyos/modules/crm/service";
import { createAccount, createTransaction } from "@agencyos/modules/finance/service";
import { describe, expect, it } from "vitest";
import { makeWorkspace } from "./helpers";

describe("Metas del mes", () => {
  it("guarda las metas y mide cobros, clientes nuevos y proyectos entregados del mes", async () => {
    const ws = await makeWorkspace();
    const today = todayAR();
    const empty = await getMonthGoals(ws);
    expect(empty).toMatchObject({ defined: false, items: [], canEdit: true });

    await setMonthGoals(ws, { cashArs: "3.000.000", newClients: "2", deliveredProjects: "", cashUsd: "" });
    const ledgerId = ws.ledgers.find((l) => l.name === "Agencia")?.id as string;
    const acc = await createAccount(ws, { name: "Banco", ledgerId, kind: "bank", currency: "ARS", openingBalance: "0" });
    await createTransaction(ws, { kind: "income", amount: "1.200.000", accountId: acc.id, date: today });
    // Un ingreso del mes anterior no cuenta
    await createTransaction(ws, { kind: "income", amount: "999999", accountId: acc.id, date: addDays(startOfMonth(today), -1) });
    await createClient(ws, { name: "Alta directa", status: "active" });
    const p = await createClient(ws, { name: "Prospecto convertido", status: "prospect" });
    await setClientStatus(ws, p.id, "active");
    await createClient(ws, { name: "Sigue prospecto", status: "prospect" });

    const g = await getMonthGoals(ws, { today });
    expect(g.defined).toBe(true);
    expect(g.values).toMatchObject({ cashArs: "3000000.00", cashUsd: null, newClients: 2, deliveredProjects: null });
    expect(g.items.map((i) => i.key)).toEqual(["cashArs", "newClients"]);
    const [cash, clients] = g.items;
    expect(cash).toMatchObject({ label: "Cobros en ARS", actual: 1200000, target: 3000000, pct: 40, targetText: "$ 3.000.000" });
    expect(cash?.missingText ?? "").toMatch(/^Faltan \$ 1\.800\.000/);
    expect(clients).toMatchObject({ actual: 2, pct: 100, status: "done", missingText: null });

    // Proyecto entregado este mes
    await setMonthGoals(ws, { cashArs: "3000000", newClients: "2", deliveredProjects: "1" });
    await getDb()
      .insert(schema.project)
      .values({
        workspaceId: ws.workspaceId,
        spaceId: ws.spaces[0]?.id as string,
        name: "Web entregada",
        status: "done",
        deliveredDate: today,
      });
    const g2 = await getMonthGoals(ws, { today });
    expect(g2.items.find((i) => i.key === "deliveredProjects")).toMatchObject({ actual: 1, status: "done" });
  });

  it("valida los números y respeta los permisos", async () => {
    const ws = await makeWorkspace();
    await expect(setMonthGoals(ws, { newClients: "abc" })).rejects.toThrow("Tiene que ser un número entero");
    await expect(setMonthGoals(ws, { deliveredProjects: "2.5" })).rejects.toThrow("Tiene que ser un número entero");
    await expect(setMonthGoals(ws, { cashArs: "mucho" })).rejects.toThrow("Monto inválido");
    await expect(setMonthGoals({ ...ws, role: "member" }, { newClients: "1" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(getMonthGoals({ ...ws, role: "member" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    // Aislamiento: las metas de otro espacio de trabajo no se ven
    await setMonthGoals(ws, { newClients: "5" });
    const other = await makeWorkspace("Otro");
    expect((await getMonthGoals(other)).defined).toBe(false);
  });
});
