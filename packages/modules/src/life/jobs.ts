import { dayOfWeek, formatMoney, systemCtx, todayAR } from "@agencyos/core";
import { getDb, schema } from "@agencyos/db";
import { and, eq, isNull } from "drizzle-orm";
import { notify, onlyOwnersOf } from "../notifications/notify";
import { budgetMonth, listGoals, listHabits, listPeople } from "./queries";

/** Workspaces que tienen algo cargado en una tabla de Vida (para no recorrer todos). */
async function workspacesWith(table: typeof schema.habit | typeof schema.person | typeof schema.lifeGoal | typeof schema.budget) {
  const rows = await getDb().selectDistinct({ id: table.workspaceId }).from(table).where(isNull(table.deletedAt));
  return rows.map((r) => r.id);
}

/**
 * Vida, a la mañana (9:15): cumpleaños de hoy y mañana, a quién llamar (los lunes), metas para revisar hoy
 * y presupuesto al 80 % y al pasarse. Todo personal: solo le llega al dueño.
 */
export async function lifeMorning(today = todayAR()) {
  let n = 0;
  const month = today.slice(0, 7);
  const monday = dayOfWeek(today) === 1;

  for (const ws of await workspacesWith(schema.person)) {
    const users = await onlyOwnersOf(ws);
    if (!users.length) continue;
    const ctx = systemCtx(ws);
    const people = await listPeople(ctx, today);
    for (const p of people) {
      const b = p.birthday;
      if (!b || b.inDays > 1) continue;
      const age = b.turning ? ` (${b.turning} años)` : "";
      n += await notify({
        workspaceId: ws,
        userIds: users,
        type: "vida.cumpleanos",
        title: b.inDays === 0 ? `Hoy cumple ${p.name}${age} 🎂` : `Mañana cumple ${p.name}${age}`,
        body: p.giftIdeas ? `Ideas de regalo: ${p.giftIdeas.slice(0, 160)}` : null,
        url: "/vida/personas",
        dedupeKey: `vida:bday:${p.id}:${b.date}:${b.inDays}`,
        priority: b.inDays === 0 ? "normal" : "low",
      });
    }
    if (monday) {
      const due = people.filter((p) => p.contactIn !== null && p.contactIn <= 0);
      if (due.length)
        n += await notify({
          workspaceId: ws,
          userIds: users,
          type: "vida.contacto",
          title: due.length === 1 ? `Hace rato que no hablás con ${due[0]?.name}` : `Esta semana, llamá a: ${due.map((p) => p.name).join(", ")}`.slice(0, 200),
          body: "Cuando hablen, tocá «Hablamos hoy» y te volvemos a avisar a su tiempo.",
          url: "/vida/personas",
          dedupeKey: `vida:contact:${ws}:${today}`,
        });
    }
  }

  for (const ws of await workspacesWith(schema.lifeGoal)) {
    const users = await onlyOwnersOf(ws);
    if (!users.length) continue;
    for (const g of await listGoals(systemCtx(ws), today)) {
      if (g.status !== "active" || g.reviewOn !== today) continue;
      n += await notify({
        workspaceId: ws,
        userIds: users,
        type: "vida.meta_revisar",
        title: `Revisá tu meta: ${g.title}`,
        body: `${g.progress.text}${g.progress.onTrack === false ? " · va atrasada" : ""}. ¿Sigue igual, la ajustás o la dejás?`,
        url: "/vida/metas",
        dedupeKey: `vida:goal:${g.id}:${today}`,
      });
    }
  }

  const db = getDb();
  for (const ws of await workspacesWith(schema.budget)) {
    const users = await onlyOwnersOf(ws);
    if (!users.length) continue;
    const { rows } = await budgetMonth(systemCtx(ws), today);
    for (const r of rows) {
      const level = r.status.pct >= 1 ? "100" : r.status.pct >= 0.8 ? "80" : null;
      if (!level) continue;
      const key = `${month}:${level}`;
      const [b] = await db.select({ alertedKey: schema.budget.alertedKey }).from(schema.budget).where(eq(schema.budget.id, r.id));
      // Ya avisado este mes en este nivel (o en uno mayor).
      if (b?.alertedKey === key || (level === "80" && b?.alertedKey === `${month}:100`)) continue;
      const money = (v: number) => formatMoney(Math.round(v), r.currency, { decimals: false });
      n += await notify({
        workspaceId: ws,
        userIds: users,
        type: "vida.presupuesto",
        title:
          level === "100"
            ? `Te pasaste en ${r.category}: ${money(r.spent)} de ${money(r.amount)}`
            : `${r.category}: ya usaste el ${Math.round(r.status.pct * 100)} % del mes`,
        body: level === "100" ? "Lo que sigue suma arriba del tope." : `Te quedan ${money(r.status.left)} hasta fin de mes.`,
        url: "/vida/presupuesto",
        dedupeKey: `vida:budget:${r.id}:${key}`,
      });
      await db
        .update(schema.budget)
        .set({ alertedKey: key })
        .where(and(eq(schema.budget.id, r.id), eq(schema.budget.workspaceId, ws)));
    }
  }
  return n;
}

/** Vida, a la noche (20:30): los hábitos de hoy que faltan marcar (uno solo por día, sin sonar si ya hiciste todo). */
export async function lifeEvening(today = todayAR()) {
  let n = 0;
  for (const ws of await workspacesWith(schema.habit)) {
    const users = await onlyOwnersOf(ws);
    if (!users.length) continue;
    const habits = await listHabits(systemCtx(ws), today);
    const pending = habits.filter((h) => !h.paused && h.stats.dueToday && !h.stats.doneToday);
    if (!pending.length) continue;
    const names = pending.map((h) => h.name);
    const streaks = pending.filter((h) => h.stats.streak >= 3);
    n += await notify({
      workspaceId: ws,
      userIds: users,
      type: "vida.habitos_pendientes",
      title: (names.length === 1 ? `Te falta: ${names[0]}` : `Te faltan ${names.length} hábitos: ${names.join(", ")}`).slice(0, 200),
      body: streaks.length
        ? `No cortes la racha de ${streaks.map((h) => `${h.name} (${h.stats.streak})`).join(", ")}.`
        : "Si ya los hiciste, marcalos para no perder la racha.",
      url: "/vida/habitos",
      dedupeKey: `vida:habits:${ws}:${today}`,
    });
  }
  return n;
}
