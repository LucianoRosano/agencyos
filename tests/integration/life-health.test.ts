import { addDays, can, todayAR } from "@agencyos/core";
import { getDb, schema } from "@agencyos/db";
import { addWorkout, createCheckup, healthOverview, healthToday, importHealthCsv, logDay, setCheckupDone, setTargets } from "@agencyos/modules/life/health";
import { listTrash, moveToTrash } from "@agencyos/modules/trash/service";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { agentCtx, makeWorkspace } from "./helpers";

const today = todayAR();

describe("Vida · Salud", () => {
  it("registro del día, entrenamientos, objetivos, controles e importación sin duplicar", async () => {
    const ws = await makeWorkspace();
    await logDay(ws, { sleep: "6", sleepQuality: "3", steps: "8.000" });
    await logDay(ws, { sleep: "7,5" }); // reemplaza el sueño de hoy, no los pasos
    await expect(logDay(ws, {})).rejects.toThrow(/al menos un dato/);
    await expect(logDay(ws, { day: addDays(today, 1), sleep: "7" })).rejects.toThrow(/todavía no pasó/);
    const w = await addWorkout(ws, { label: "Correr", minutes: "40", distance: "6,5", intensity: "4", note: "Rodilla bien" });
    await expect(addWorkout(ws, { label: "Correr", minutes: "0" })).rejects.toThrow();
    await setTargets(ws, { sleep: "8", workouts: "3", steps: "" });

    let o = await healthOverview(ws);
    expect(o.todayLog).toMatchObject({ sleep: 7.5, steps: 8000 });
    expect(o.workouts[0]).toMatchObject({ label: "Correr", minutes: 40, distance: 6.5, note: "Rodilla bien" });
    expect(o.targets).toEqual({ sleep: 8, workouts: 3 });
    expect(o.status.find((s) => s.kind === "sleep")).toMatchObject({ met: false, actual: 7.5 });
    expect(o.relation.focus.ready).toBe(false);

    // La nota queda cifrada en la base.
    const [raw] = await getDb()
      .select()
      .from(schema.healthLog)
      .where(eq(schema.healthLog.id, w?.id as string));
    expect(raw?.noteEnc?.toString("utf8")).not.toContain("Rodilla");

    // Controles periódicos: al hacerlo, se agenda el próximo; deshacer lo saca.
    const c = await createCheckup(ws, { title: "Control clínico", kind: "checkup", dueOn: addDays(today, 3), everyMonths: "12" });
    expect((await healthToday(ws))?.checkups.map((x) => x.title)).toContain("Control clínico");
    const done = await setCheckupDone(ws, c?.id as string, true);
    expect(done.next).toBeTruthy();
    o = await healthOverview(ws);
    expect(o.checkups.filter((x) => x.title === "Control clínico")).toHaveLength(2);
    await setCheckupDone(ws, c?.id as string, false, done.next as string);
    o = await healthOverview(ws);
    expect(o.checkups.filter((x) => x.title === "Control clínico")).toHaveLength(1);

    // Importar dos veces no duplica.
    const csv = `fecha,tipo,valor,minutos,calidad,detalle\n${addDays(today, -1)},pasos,9000,,,\n${addDays(today, -1)},entrenamiento,,30,,Bici\n${addDays(today, 5)},pasos,1,,,`;
    const a = await importHealthCsv(ws, csv);
    expect(a).toMatchObject({ inserted: 2, skipped: 1, format: "agencyos" });
    const b = await importHealthCsv(ws, csv);
    expect(b).toMatchObject({ inserted: 0, duplicates: 2 });
    await expect(importHealthCsv(ws, "x,y\n1,2")).rejects.toThrow(/formato/);

    // Papelera.
    await moveToTrash(ws, "health_log", w?.id as string);
    expect((await healthOverview(ws)).workouts.some((x) => x.id === w?.id)).toBe(false);
    expect((await listTrash(ws)).some((t) => t.id === w?.id)).toBe(true);
  });

  it("salud es solo del dueño y no entra en read:all ni read:life", async () => {
    const ws = await makeWorkspace();
    const admin = { ...ws, role: "admin" as const };
    expect(can(admin, "read", "health")).toBe(false);
    await expect(healthOverview(admin)).rejects.toThrow();
    expect(await healthToday(admin)).toBeNull();
    expect(can(agentCtx(ws, ["read:all", "read:life"]), "read", "health")).toBe(false);
    expect(can(agentCtx(ws, ["read:health"]), "read", "health")).toBe(true);
    expect(can(agentCtx(ws, ["read:health"]), "update", "health")).toBe(false);
  });
});
