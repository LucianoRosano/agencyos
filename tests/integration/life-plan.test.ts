import { addDays, dayOfWeek, todayAR } from "@agencyos/core";
import { getDb, schema } from "@agencyos/db";
import {
  addBig,
  addBlock,
  addPriority,
  agenda,
  closeDay,
  createEvent,
  dayView,
  dismissSuggestion,
  getFeedback,
  getLifePrefs,
  mondayOfWeekKey,
  moveTaskTo,
  removePriority,
  saveDayHeader,
  saveLifePrefs,
  saveWeek,
  saveWeekReview,
  togglePriority,
  updateEvent,
  weekView,
} from "@agencyos/modules/life/plan";
import { weekKey } from "@agencyos/modules/review/service";
import { createCourse } from "@agencyos/modules/study/service";
import { createTask, snoozeTask } from "@agencyos/modules/tasks/service";
import { moveToTrash } from "@agencyos/modules/trash/service";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { agentCtx, makeWorkspace } from "./helpers";

const today = todayAR();
const personal = (ws: Awaited<ReturnType<typeof makeWorkspace>>) => ws.spaces.find((s) => s.kind === "personal")?.id as string;
const study = (ws: Awaited<ReturnType<typeof makeWorkspace>>) => ws.spaces.find((s) => s.kind === "study")?.id as string;

describe("Vida · Life OS", () => {
  it("compromisos: validaciones, repeticiones, clases y choques en el día", async () => {
    const ws = await makeWorkspace();
    await expect(createEvent(ws, { title: "Dentista", day: today, startTime: "11:00", endTime: "10:00" })).rejects.toMatchObject({ name: "ZodError" });
    await expect(createEvent(ws, { title: "Dentista", day: today, endTime: "10:00" })).rejects.toMatchObject({ name: "ZodError" });
    await expect(createEvent(ws, { title: "Dentista", day: today, startTime: "9:5" })).rejects.toMatchObject({ name: "ZodError" });

    const dentist = await createEvent(ws, { title: "Dentista", day: today, startTime: "10:00", endTime: "11:00", kind: "health" });
    await createEvent(ws, { title: "Café con Ana", day: today, startTime: "10:30", endTime: "11:30", kind: "leisure" });
    const english = await createEvent(ws, { title: "Inglés", day: addDays(today, -7), startTime: "19:00", endTime: "20:00", kind: "study", repeat: "weekly" });
    await createCourse(ws, { name: "Álgebra", schedule: JSON.stringify([{ day: dayOfWeek(today), from: "08:00", to: "09:30" }]) });

    const items = await agenda(ws, today, today);
    expect(items.map((i) => i.title)).toEqual(expect.arrayContaining(["Álgebra", "Dentista", "Café con Ana", "Inglés"]));
    expect(items.find((i) => i.title === "Álgebra")).toMatchObject({ source: "class", start: "08:00", end: "09:30" });
    const v = await dayView(ws, today);
    expect(v.conflicts).toHaveLength(1);
    expect(v.conflicts[0]?.minutes).toBe(30);

    await updateEvent(ws, dentist.id, { title: "Dentista", day: today, startTime: "15:00", endTime: "16:00", kind: "health" });
    expect((await dayView(ws, today)).conflicts).toHaveLength(0);
    // Una repetición vista en la semana siguiente; al mandarla a la papelera desaparece.
    expect((await agenda(ws, addDays(today, 7), addDays(today, 7))).some((i) => i.title === "Inglés")).toBe(true);
    await moveToTrash(ws, "life_event", english.id);
    expect((await agenda(ws, addDays(today, 7), addDays(today, 7))).some((i) => i.title === "Inglés")).toBe(false);
  });

  it("mi día: prioridades con tope, sugerencias que aprenden, bloques, completar y cerrar el día", async () => {
    const ws = await makeWorkspace();
    await saveLifePrefs(ws, { maxPriorities: "2", dayStart: "08:00", dayEnd: "20:00", restDays: "0" });
    expect((await getLifePrefs(ws)).maxPriorities).toBe(2);
    await expect(saveLifePrefs(ws, { dayStart: "19:00", dayEnd: "20:00" })).rejects.toMatchObject({ name: "ZodError" });

    const late = await createTask(ws, { title: "Pagar el seguro", spaceId: personal(ws), dueDate: addDays(today, -2) });
    const urgent = await createTask(ws, { title: "Llamar al médico", spaceId: personal(ws), priority: "1" });
    const lazy = await createTask(ws, { title: "Ordenar el placard", spaceId: personal(ws), dueDate: today, priority: "4" });
    await createTask(ws, { title: "Algún día", spaceId: personal(ws) });

    let v = await dayView(ws, today);
    const ids = v.suggestions.map((s) => s.taskId);
    expect(ids[0]).toBe(late.id);
    expect(ids).toEqual(expect.arrayContaining([urgent.id, lazy.id]));
    expect(ids).toHaveLength(3);

    // Aceptar una sugerencia la vuelve prioridad y suma a lo aprendido; descartar la saca por hoy.
    const lateReasons = v.suggestions[0]?.reasons.map((r) => r.kind).join(",");
    await addPriority(ws, today, { taskId: late.id, reasons: lateReasons });
    await dismissSuggestion(ws, today, lazy.id, ["due_today"]);
    expect(await getFeedback(ws)).toMatchObject({ overdue: { accepted: 1, dismissed: 0 }, due_today: { accepted: 0, dismissed: 1 } });
    v = await dayView(ws, today);
    expect(v.suggestions.map((s) => s.taskId)).not.toContain(lazy.id);
    expect(v.plan?.priorities.map((p) => p.title)).toEqual(["Pagar el seguro"]);

    await addPriority(ws, today, { title: "Caminar 30 minutos" });
    await expect(addPriority(ws, today, { taskId: urgent.id })).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(addPriority(ws, today, {})).rejects.toMatchObject({ code: "VALIDATION" });

    // Completar la prioridad completa la tarea.
    const p = (await dayView(ws, today)).plan?.priorities.find((x) => x.taskId === late.id);
    await togglePriority(ws, today, p?.id as string);
    const [t] = await getDb().select().from(schema.task).where(eq(schema.task.id, late.id));
    expect(t?.status).toBe("done");
    expect((await dayView(ws, today)).plan?.priorities.find((x) => x.taskId === late.id)?.done).toBe(true);

    await addBlock(ws, today, { title: "Estudiar", start: "18:00", end: "19:30", kind: "study" });
    await expect(addBlock(ws, today, { title: "Otro", start: "19:00", end: "20:00" })).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(addBlock(ws, today, { title: "Mal", start: "20:00", end: "19:00" })).rejects.toMatchObject({ name: "ZodError" });
    v = await dayView(ws, today);
    expect(v.blocks).toHaveLength(1);
    expect(v.load.committedMinutes).toBeGreaterThanOrEqual(90);

    await saveDayHeader(ws, today, { intention: "Un día tranquilo", energy: "3" });
    const free = (await dayView(ws, today)).plan?.priorities.find((x) => x.kind === "free");
    await removePriority(ws, today, free?.id as string);

    // Cerrar el día pasando a mañana la prioridad pendiente (cuenta como posponer).
    await addPriority(ws, today, { taskId: urgent.id });
    const closed = await closeDay(ws, today, { rating: "4", closingNote: "Bien", carry: "on" });
    expect(closed.carried).toBe(1);
    const [u] = await getDb().select().from(schema.task).where(eq(schema.task.id, urgent.id));
    expect(u?.postponeCount).toBe(1);
    expect(u?.dueDate).toBe(addDays(today, 1));
    await expect(closeDay(ws, today, { rating: "9" })).rejects.toMatchObject({ name: "ZodError" });
  });

  it("postergadas: el contador sube al posponer y aparecen con un consejo", async () => {
    const ws = await makeWorkspace();
    const t = await createTask(ws, { title: "Hacer la declaración", spaceId: personal(ws), dueDate: today, estimateMinutes: "180" });
    for (let i = 0; i < 3; i++) await snoozeTask(ws, t.id, 1);
    const v = await dayView(ws, today);
    expect(v.postponed[0]).toMatchObject({ id: t.id, postponeCount: 3 });
    expect(v.postponed[0]?.advice).toContain("15 minutos");
  });

  it("semana: carga, descanso pisado, mover tareas, las 3 grandes y la revisión", async () => {
    const ws = await makeWorkspace();
    const week = weekKey(today);
    const monday = mondayOfWeekKey(week) as string;
    expect(dayOfWeek(monday)).toBe(1);
    const sunday = addDays(monday, 6);
    await saveWeek(ws, week, { focus: "Cerrar el cuatrimestre sin quemarme", restDays: "0" });
    await createTask(ws, { title: "Trabajo en domingo", spaceId: study(ws), dueDate: sunday });
    let w = await weekView(ws, week, monday);
    expect(w.plan?.focus).toBe("Cerrar el cuatrimestre sin quemarme");
    expect(w.days.find((d) => d.day === sunday)?.restBroken).toBe(true);
    expect(w.advice.join(" ")).toContain("descanso");

    for (const title of ["Uno", "Dos", "Tres"]) await addBig(ws, week, { title });
    await expect(addBig(ws, week, { title: "Cuatro" })).rejects.toMatchObject({ code: "VALIDATION" });

    const t = await createTask(ws, { title: "Mover", spaceId: personal(ws), dueDate: monday });
    await moveTaskTo(ws, t.id, addDays(monday, 2));
    w = await weekView(ws, week, monday);
    expect(w.dayTasks[addDays(monday, 2)]?.map((x) => x.title)).toContain("Mover");
    const [row] = await getDb().select().from(schema.task).where(eq(schema.task.id, t.id));
    expect(row?.postponeCount).toBe(0);

    await expect(saveWeekReview(ws, week, {})).rejects.toMatchObject({ name: "ZodError" });
    await saveWeekReview(ws, week, { wentWell: "Dormí mejor", letGo: "Revisar el mail de noche", energy: "4" });
    w = await weekView(ws, week, monday);
    expect(w.plan?.review).toMatchObject({ wentWell: "Dormí mejor", energy: 4 });
  });

  it("privacidad: un admin no ve la agenda personal; un token necesita read:life", async () => {
    const ws = await makeWorkspace();
    await createEvent(ws, { title: "Turno", day: today, startTime: "10:00" });
    const admin = { ...ws, role: "admin" as const };
    await expect(dayView(admin, today)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(createEvent(admin, { title: "X", day: today })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(dayView(agentCtx(ws, ["read:all"]), today)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect((await dayView(agentCtx(ws, ["read:life"]), today)).items.map((i) => i.title)).toContain("Turno");
    // Aislamiento entre espacios de trabajo
    const other = await makeWorkspace("Otro");
    expect((await agenda(other, today, today)).map((i) => i.title)).not.toContain("Turno");
  });
});
