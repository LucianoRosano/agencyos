import { addDays, todayAR } from "@agencyos/core";
import { createAccount, createTransaction } from "@agencyos/modules/finance/service";
import {
  addAlternative,
  addSavingsMove,
  canIAfford,
  createAsset,
  createPurchase,
  createSavingsGoal,
  moneyOverview,
  personalLedgerIds,
  removeSavingsMove,
  setPurchaseStatus,
} from "@agencyos/modules/life/money";
import { listTrash, moveToTrash } from "@agencyos/modules/trash/service";
import { describe, expect, it } from "vitest";
import { makeWorkspace } from "./helpers";

const today = todayAR();
const monthsAgo = (k: number) => {
  const [y, m] = today.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 - k, 10)).toISOString().slice(0, 10);
};

describe("Vida · Plata personal", () => {
  it("patrimonio, objetivos, ¿me lo puedo permitir? y compras pensadas sobre el libro Personal", async () => {
    const ws = await makeWorkspace();
    const ledgers = await personalLedgerIds(ws);
    expect(ledgers).toHaveLength(1);
    const personal = ws.ledgers.find((l) => l.id === ledgers[0]);
    expect(personal?.name).toMatch(/personal/i);
    const agency = ws.ledgers.find((l) => l.id !== ledgers[0]);

    const acc = await createAccount(ws, {
      ledgerId: personal?.id,
      name: "Caja de ahorro",
      kind: "bank",
      currency: "ARS",
      openingBalance: "2500000",
      openingDate: monthsAgo(4),
    });
    const other = await createAccount(ws, {
      ledgerId: agency?.id,
      name: "Cuenta agencia",
      kind: "bank",
      currency: "ARS",
      openingBalance: "9000000",
      openingDate: monthsAgo(4),
    });
    for (const k of [1, 2, 3]) {
      await createTransaction(ws, { kind: "income", accountId: acc.id, date: monthsAgo(k), amount: "1000000", description: "Sueldo" });
      await createTransaction(ws, { kind: "expense", accountId: acc.id, date: monthsAgo(k), amount: "700000", description: "Gastos" });
    }
    // Lo de la agencia no cuenta.
    await createTransaction(ws, { kind: "income", accountId: other.id, date: monthsAgo(1), amount: "5000000", description: "Cobro" });

    const goal = await createSavingsGoal(ws, {
      title: "Fondo de emergencia",
      target: "2.100.000",
      currency: "ARS",
      monthly: "100000",
      dueDate: addDays(today, 365),
    });
    await expect(createSavingsGoal(ws, { title: "x", target: "0" })).rejects.toMatchObject({ name: "ZodError" });
    await addSavingsMove(ws, goal?.id as string, { amount: "300.000" });
    const back = await addSavingsMove(ws, goal?.id as string, { amount: "-50000" });
    await removeSavingsMove(ws, back?.id as string);
    await expect(addSavingsMove(ws, goal?.id as string, { amount: "abc" })).rejects.toMatchObject({ name: "ZodError" });

    await createAsset(ws, { name: "Auto", kind: "vehicle", value: "8000000", currency: "ARS" });
    await createAsset(ws, { name: "Tarjeta", kind: "debt", value: "200000", currency: "ARS" });

    const o = await moneyOverview(ws);
    expect(o.hasLedger).toBe(true);
    expect(o.accounts.map((a) => a.name)).toEqual(["Caja de ahorro"]);
    expect(o.worth.ARS).toMatchObject({ cash: 3400000, owned: 8000000, owed: 200000, total: 11200000 });
    expect(o.savings[0]).toMatchObject({ saved: 300000 });
    expect(o.savings[0]?.pace.status).toBe("ontrack");
    expect(o.stats.ARS).toMatchObject({ avgIncome: 1000000, avgExpense: 700000, monthsOfData: 3 });

    const cheap = await canIAfford(ws, { price: "150.000", currency: "ARS" });
    expect(cheap.result.verdict).toBe("yes");
    const big = await canIAfford(ws, { price: "1.500.000", currency: "ARS" });
    expect(big.result.verdict).toBe("tight");
    const cuotas = await canIAfford(ws, { price: "2.400.000", currency: "ARS", installments: "6" });
    expect(cuotas.result.verdict).toBe("no");
    expect((await canIAfford(ws, { price: "100", currency: "USD" })).result.verdict).toBe("unknown");

    // Compra cara: queda en espera unos días; con alternativas.
    const p = await createPurchase(ws, { title: "Notebook", price: "1.500.000", currency: "ARS", alternatives: "Usada — 900.000\nTablet" });
    expect(p?.waitUntil).toBe(addDays(today, 30));
    expect(p?.alternatives.map((a) => [a.title, a.price])).toEqual([
      ["Usada", "900000.00"],
      ["Tablet", null],
    ]);
    const urgent = await createPurchase(ws, { title: "Remedio", price: "30000", priority: "1" });
    expect(urgent?.waitUntil).toBeNull();
    await addAlternative(ws, p?.id as string, { title: "Reparar la vieja", price: "200000" });
    const done = await setPurchaseStatus(ws, p?.id as string, "dropped");
    expect(done.row?.status).toBe("dropped");
    expect(done.previous).toBe("thinking");

    await moveToTrash(ws, "savings_goal", goal?.id as string);
    expect((await moneyOverview(ws)).savings).toHaveLength(0);
    const admin = { ...ws, role: "admin" as const };
    await expect(moneyOverview(admin)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect((await listTrash(admin)).some((t) => t.id === goal?.id)).toBe(false);
  });
});
