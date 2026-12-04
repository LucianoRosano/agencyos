import { addDays, dayOfWeek, todayAR } from "@agencyos/core";
import { getDb, schema } from "@agencyos/db";
import { createAccount, createCategory, createTransaction } from "@agencyos/modules/finance/service";
import { lifeEvening, lifeMorning } from "@agencyos/modules/life/jobs";
import { budgetMonth, getHabit, lifeOverview, listGoals, listHabits, listPapers, listPeople, todayLife } from "@agencyos/modules/life/queries";
import {
  createGoal,
  createHabit,
  createPerson,
  logGoalProgress,
  logHabit,
  markContacted,
  renewPaper,
  saveLifeCheck,
  setBudget,
  setHabitPaused,
  toggleGoalStep,
} from "@agencyos/modules/life/service";
import { getToday } from "@agencyos/modules/today/queries";
import { createReminder } from "@agencyos/modules/today/service";
import { moveToTrash } from "@agencyos/modules/trash/service";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { makeWorkspace } from "./helpers";

const today = todayAR();

describe("Vida", () => {
  it("hábitos: crear, tildar hoy y días anteriores, cantidad con meta, pausa y validaciones", async () => {
    const ws = await makeWorkspace();
    const meditate = await createHabit(ws, { name: "Meditar 10 minutos", area: "mind", moment: "morning", startDate: addDays(today, -10) });
    const water = await createHabit(ws, { name: "Agua", area: "health", kind: "count", target: "8", unit: "vasos" });
    await expect(createHabit(ws, { name: "Gimnasio", schedule: "weekly" })).rejects.toMatchObject({ name: "ZodError" });
    await expect(createHabit(ws, { name: "Correr", schedule: "days", days: "" })).rejects.toMatchObject({ name: "ZodError" });
    await expect(createHabit(ws, { name: "Leer", kind: "count" })).rejects.toMatchObject({ name: "ZodError" });

    for (const d of [0, 1, 2]) await logHabit(ws, meditate.id, { day: addDays(today, -d) });
    await logHabit(ws, water.id, { value: "5" });
    let list = await listHabits(ws);
    const m = list.find((h) => h.id === meditate.id);
    expect(m?.stats).toMatchObject({ doneToday: true, streak: 3 });
    expect(list.find((h) => h.id === water.id)?.stats).toMatchObject({ doneToday: false, todayValue: 5 });

    // Tildar de nuevo destilda; cantidad al llegar a la meta cuenta
    await logHabit(ws, meditate.id, {});
    await logHabit(ws, water.id, { value: "8" });
    list = await listHabits(ws);
    expect(list.find((h) => h.id === meditate.id)?.stats).toMatchObject({ doneToday: false, streak: 2 });
    expect(list.find((h) => h.id === water.id)?.stats.doneToday).toBe(true);

    await expect(logHabit(ws, meditate.id, { day: addDays(today, 1) })).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(logHabit(ws, meditate.id, { day: addDays(today, -8) })).rejects.toMatchObject({ code: "VALIDATION" });

    await setHabitPaused(ws, water.id, true);
    const life = await todayLife(ws);
    expect(life?.dueToday.map((h) => h.name)).toEqual(["Meditar 10 minutos"]);

    const detail = await getHabit(ws, meditate.id);
    expect(detail?.logs).toHaveLength(2);

    // Cargado hoy pero empezado antes: marcar ayer corre el inicio y suma a la racha
    const fresh = await createHabit(ws, { name: "Caminar", area: "health" });
    await logHabit(ws, fresh.id, {});
    await logHabit(ws, fresh.id, { day: addDays(today, -1) });
    const walked = (await listHabits(ws)).find((h) => h.id === fresh.id);
    expect(walked?.startDate).toBe(addDays(today, -1));
    expect(walked?.stats.streak).toBe(2);

    // Aislamiento: otro espacio no lo ve ni lo puede marcar
    const other = await makeWorkspace();
    await expect(logHabit(other, meditate.id, {})).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await listHabits(other)).toEqual([]);
  });

  it("metas: número con historia y logro automático; pasos; hábitos vinculados", async () => {
    const ws = await makeWorkspace();
    const save = await createGoal(ws, { title: "Ahorrar para el viaje", area: "money", unit: "US$", startValue: "0", targetValue: "3.000" });
    await createHabit(ws, { name: "Anotar gastos", area: "money", goalId: save.id });
    await logGoalProgress(ws, save.id, { value: "1.200" });
    let goals = await listGoals(ws);
    expect(goals[0]?.progress.pct).toBeCloseTo(0.4);
    expect(goals[0]?.habits.map((h) => h.name)).toEqual(["Anotar gastos"]);
    await logGoalProgress(ws, save.id, { value: "3000" });
    goals = await listGoals(ws);
    expect(goals.find((g) => g.id === save.id)?.status).toBe("done");

    const course = await createGoal(ws, { title: "Terminar el curso de inglés", area: "learning", steps: "Anotarme\nTerminar el nivel 1" });
    expect(course.steps).toHaveLength(2);
    for (const s of course.steps) await toggleGoalStep(ws, course.id, s.id);
    goals = await listGoals(ws);
    expect(goals.find((g) => g.id === course.id)?.status).toBe("done");
    await expect(logGoalProgress(ws, course.id, { value: "1" })).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("personas: cumpleaños, a quién llamar y validación de fecha", async () => {
    const ws = await makeWorkspace();
    const [, m, d] = addDays(today, 3).split("-");
    const mama = await createPerson(ws, { name: "Mamá", relation: "family", birthday: `${d}/${m}/1965`, contactEveryDays: "7" });
    await createPerson(ws, { name: "Juan", relation: "friend" });
    await expect(createPerson(ws, { name: "X", birthday: "31/02" })).rejects.toMatchObject({ code: "VALIDATION" });
    let people = await listPeople(ws);
    expect(people[0]).toMatchObject({ name: "Mamá", contactIn: 0 });
    expect(people[0]?.birthday?.inDays).toBe(3);
    const life = await todayLife(ws);
    expect(life?.birthdays.map((p) => p.name)).toEqual(["Mamá"]);
    expect(life?.contacts.map((p) => p.name)).toEqual(["Mamá"]);
    await markContacted(ws, mama.id);
    people = await listPeople(ws);
    expect(people[0]?.contactIn).toBe(7);
  });

  it("papeles: personales solo para el dueño (Hoy) y «Lo renové» agenda el próximo", async () => {
    const ws = await makeWorkspace();
    const dni = await createReminder(ws, { title: "Renovar el DNI", kind: "id_doc", dueDate: addDays(today, 20), notifyDaysBefore: "30" });
    await createReminder(ws, { title: "Dominio cliente.com", kind: "domain", dueDate: addDays(today, 10) });
    expect((await listPapers(ws)).open.map((r) => r.title)).toEqual(["Renovar el DNI"]);
    await expect(renewPaper(ws, dni.id, { dueDate: addDays(today, -1) })).rejects.toMatchObject({ code: "VALIDATION" });
    const next = await renewPaper(ws, dni.id, { dueDate: addDays(today, 365 * 15) });
    const papers = await listPapers(ws);
    expect(papers.open.map((r) => r.id)).toEqual([next?.id]);
    expect(papers.done.map((r) => r.id)).toEqual([dni.id]);

    // Un administrador ve el dominio en Hoy, pero no el papel personal
    await createReminder(ws, { title: "VTV", kind: "vehicle", dueDate: addDays(today, 5) });
    const admin = { ...ws, role: "admin" as const };
    const items = (await getToday(admin, { userId: admin.userId as string })).catchUp.map((i) => i.title).join(" | ");
    expect(items).toMatch(/Dominio cliente\.com/);
    expect(items).not.toMatch(/VTV/);
    await expect(listPapers(admin)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("presupuesto: gasto del mes por categoría (con subcategorías), lo que no tiene tope y rueda de la vida", async () => {
    const ws = await makeWorkspace();
    const ledger = ws.ledgers[0]?.id as string;
    const acc = await createAccount(ws, { name: "Billetera", ledgerId: ledger, currency: "ARS" });
    const food = await createCategory(ws, { name: "Comida", kind: "expense" });
    const delivery = await createCategory(ws, { name: "Delivery", kind: "expense", parentId: food.id });
    const fun = await createCategory(ws, { name: "Salidas", kind: "expense" });
    const income = await createCategory(ws, { name: "Sueldo", kind: "income" });
    await createTransaction(ws, { kind: "expense", date: today, amount: "30.000", accountId: acc.id, categoryId: food.id });
    await createTransaction(ws, { kind: "expense", date: today, amount: "15.000", accountId: acc.id, categoryId: delivery.id });
    await createTransaction(ws, { kind: "expense", date: today, amount: "8.000", accountId: acc.id, categoryId: fun.id });
    await expect(setBudget(ws, { categoryId: income.id, amount: "1000" })).rejects.toMatchObject({ code: "VALIDATION" });
    await setBudget(ws, { categoryId: food.id, amount: "100.000" });
    await setBudget(ws, { categoryId: food.id, amount: "50.000" });
    const b = await budgetMonth(ws);
    expect(b.rows).toHaveLength(1);
    expect(b.rows[0]).toMatchObject({ category: "Comida", amount: 50000, spent: 45000 });
    expect(b.unbudgeted.map((u) => u.category)).toEqual(["Salidas"]);
    await moveToTrash(ws, "budget", b.rows[0]?.id as string);
    expect((await budgetMonth(ws)).rows).toHaveLength(0);

    await expect(saveLifeCheck(ws, { health: "11" })).rejects.toMatchObject({ name: "ZodError" });
    const scores = { health: "6", mind: "7", money: "4", work: "8", relationships: "9", learning: "5", home: "6", fun: "3" };
    await saveLifeCheck(ws, scores);
    await saveLifeCheck(ws, { ...scores, fun: "5", note: "Mejor" });
    const o = await lifeOverview(ws);
    expect(o.checks).toHaveLength(1);
    expect(o.thisMonthCheck?.scores.fun).toBe(5);

    // Solo el dueño
    for (const role of ["admin", "member"] as const) {
      await expect(lifeOverview({ ...ws, role })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(createHabit({ ...ws, role }, { name: "X" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
  });

  it("avisos: cumpleaños, a quién llamar (lunes), meta para revisar, presupuesto 80 % y 100 % y hábitos que faltan, sin duplicar", async () => {
    const ws = await makeWorkspace();
    const of = (type: string) =>
      getDb()
        .select()
        .from(schema.notification)
        .where(and(eq(schema.notification.workspaceId, ws.workspaceId), eq(schema.notification.type, type)));
    const [, m, d] = addDays(today, 1).split("-");
    await createPerson(ws, { name: "Sofi", birthday: `${d}/${m}/1990`, contactEveryDays: "7", giftIdeas: "Un libro" });
    await createGoal(ws, { title: "Correr 10 km", area: "health", targetValue: "10", unit: "km", reviewOn: today });
    const ledger = ws.ledgers[0]?.id as string;
    const acc = await createAccount(ws, { name: "Billetera", ledgerId: ledger, currency: "ARS" });
    const food = await createCategory(ws, { name: "Comida", kind: "expense" });
    await createTransaction(ws, { kind: "expense", date: today, amount: "85.000", accountId: acc.id, categoryId: food.id });
    await setBudget(ws, { categoryId: food.id, amount: "100.000" });
    const h = await createHabit(ws, { name: "Leer", area: "learning" });

    await lifeMorning(today);
    const bday = await of("vida.cumpleanos");
    expect(bday).toHaveLength(1);
    expect(bday[0]?.title).toMatch(/^Mañana cumple Sofi \(\d+ años\)/);
    expect(bday[0]?.url).toBe("/vida/personas");
    expect(await of("vida.meta_revisar")).toHaveLength(1);
    const budget = await of("vida.presupuesto");
    expect(budget).toHaveLength(1);
    expect(budget[0]?.title).toBe("Comida: ya usaste el 85 % del mes");
    // Mismo día otra vez: no duplica; al pasarse del tope, avisa de nuevo (una vez)
    await lifeMorning(today);
    expect(await of("vida.presupuesto")).toHaveLength(1);
    await createTransaction(ws, { kind: "expense", date: today, amount: "20.000", accountId: acc.id, categoryId: food.id });
    await lifeMorning(today);
    await lifeMorning(today);
    const over = await of("vida.presupuesto");
    expect(over).toHaveLength(2);
    expect(over.map((n) => n.title)).toContain("Te pasaste en Comida: $ 105.000 de $ 100.000");

    // A quién llamar: solo los lunes
    let monday = today;
    while (dayOfWeek(monday) !== 1) monday = addDays(monday, 1);
    await lifeMorning(monday);
    expect((await of("vida.contacto"))[0]?.title).toBe("Hace rato que no hablás con Sofi");

    // A la noche: el hábito que falta; si ya lo hiciste, no avisa
    await lifeEvening(today);
    expect((await of("vida.habitos_pendientes"))[0]?.title).toBe("Te falta: Leer");
    const ws2 = await makeWorkspace();
    const h2 = await createHabit(ws2, { name: "Meditar", area: "mind" });
    await logHabit(ws2, h2.id, {});
    await lifeEvening(today);
    const quiet = await getDb()
      .select()
      .from(schema.notification)
      .where(and(eq(schema.notification.workspaceId, ws2.workspaceId), eq(schema.notification.type, "vida.habitos_pendientes")));
    expect(quiet).toHaveLength(0);
    expect(h.id).toBeTruthy();
  });
});
