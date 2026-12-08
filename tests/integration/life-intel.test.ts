import { addDays, todayAR } from "@agencyos/core";
import { getDb, schema } from "@agencyos/db";
import { createExperience, markExperienceDone } from "@agencyos/modules/life/experiences";
import { createItem, createMaintenance } from "@agencyos/modules/life/home";
import {
  addFact,
  balanceView,
  exportPersonal,
  getLifeModules,
  lifeSnapshot,
  opportunitiesView,
  opportunityFeedback,
  profileView,
  saveBalancePrefs,
  saveLifeModules,
  setFactStatus,
  syncDerivedFacts,
} from "@agencyos/modules/life/intel";
import { describe, expect, it } from "vitest";
import { makeWorkspace } from "./helpers";

const today = todayAR();

describe("Vida · perfil, oportunidades, equilibrio y privacidad", () => {
  it("espacio nuevo: nada inventado", async () => {
    const ws = await makeWorkspace();
    const p = await profileView(ws);
    expect(p.suggested).toEqual([]);
    const o = await opportunitiesView(ws);
    expect(o.items).toEqual([]);
    const b = await balanceView(ws);
    expect(b.total.score).toBeNull();
  });

  it("oportunidades con datos reales, descartar/posponer, módulos apagados y foto mensual", async () => {
    const ws = await makeWorkspace();
    await createItem(ws, { name: "Heladera", warrantyUntil: addDays(today, 20) });
    await createMaintenance(ws, { title: "Limpiar el filtro", everyMonths: "6", nextDue: addDays(today, -10) });
    const e = await createExperience(ws, { title: "Museo", kind: "culture" });
    await markExperienceDone(ws, e?.id as string, { doneOn: addDays(today, -40), rating: "4" });

    let o = await opportunitiesView(ws);
    const keys = o.items.map((x) => x.key);
    expect(keys).toEqual(expect.arrayContaining([expect.stringMatching(/^do\.warranty\./), expect.stringMatching(/^do\.maintenance\./), "rest.fun_gap"]));

    const fun = o.items.find((x) => x.key === "rest.fun_gap");
    expect(fun?.kind).toBe("rest");
    await opportunityFeedback(ws, { key: "rest.fun_gap", action: "snooze" });
    const w = o.items.find((x) => x.key.startsWith("do.warranty.")) as { key: string };
    await opportunityFeedback(ws, { key: w.key, action: "dismiss" });
    o = await opportunitiesView(ws);
    expect(o.items.map((x) => x.key)).not.toContain("rest.fun_gap");
    expect(o.items.map((x) => x.key)).not.toContain(w.key);
    expect(o.hiddenCount).toBe(2);
    await opportunityFeedback(ws, { key: "rest.fun_gap", action: "restore" });
    expect((await opportunitiesView(ws)).items.map((x) => x.key)).toContain("rest.fun_gap");

    // Apagar Hogar: desaparece de todo
    await saveLifeModules(ws, {
      plan: "on",
      habits: "on",
      goals: "on",
      people: "on",
      journal: "on",
      learning: "on",
      money: "on",
      health: "on",
      experiences: "on",
    });
    expect((await getLifeModules(ws)).home).toBe(false);
    const s = await lifeSnapshot(ws);
    expect(s.home).toBeNull();
    expect((await opportunitiesView(ws)).items.some((x) => x.domain === "home")).toBe(false);

    // Equilibrio: se guarda la foto del mes cuando hay alguna dimensión con dato
    const b = await balanceView(ws);
    expect(b.dims.find((d) => d.dim === "fun")?.score).not.toBeNull();
    const rows = await getDb().select().from(schema.lifeBalanceMonth);
    expect(rows.some((r) => r.workspaceId === ws.workspaceId && r.month === today.slice(0, 7))).toBe(true);
    await expect(saveBalancePrefs(ws, { w_rest: "5" })).rejects.toThrow(/0 a 3/);
    await saveBalancePrefs(ws, { w_fun: "0" });
    expect((await balanceView(ws)).prefs.hidden).toContain("fun");
  });

  it("perfil: lo derivado entra sugerido; validar, descartar y no revivir", async () => {
    const ws = await makeWorkspace();
    for (const [i, k] of ["outdoors", "outdoors", "culture"].entries()) {
      const e = await createExperience(ws, { title: `E${i}`, kind: k });
      await markExperienceDone(ws, e?.id as string, { rating: "5" });
    }
    let p = await profileView(ws);
    const liked = p.suggested.find((f) => f.key?.startsWith("fun.liked."));
    expect(liked?.status).toBe("suggested");
    expect(liked?.source).toBe("derived");
    expect(liked?.evidence).toBeTruthy();
    await setFactStatus(ws, liked?.id as string, "rejected");
    expect((await syncDerivedFacts(ws)).added).toBe(0);
    p = await profileView(ws);
    expect(p.suggested.find((f) => f.key === liked?.key)).toBeUndefined();
    expect(p.rejected.map((f) => f.key)).toContain(liked?.key);

    const mine = await addFact(ws, { statement: "Prefiero trabajar a la mañana", category: "preference", domain: "plan" });
    expect(mine).toMatchObject({ status: "validated", source: "manual", confidence: 100 });

    const out = await exportPersonal(ws);
    expect((out.perfil as unknown[]).length).toBe(2);
    expect((out.experiencias as unknown[]).length).toBe(3);
  });
});
