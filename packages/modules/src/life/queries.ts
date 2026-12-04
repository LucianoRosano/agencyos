import {
  addDays,
  assertCan,
  type BirthdayInfo,
  type BudgetStatus,
  budgetStatus,
  type Ctx,
  contactDueIn,
  type GoalProgress,
  goalProgress,
  type HabitDef,
  type HabitStats,
  habitScheduleText,
  habitStats,
  nextBirthday,
  PERSONAL_REMINDER_KINDS,
  startOfMonth,
  todayAR,
} from "@agencyos/core";
import { schema } from "@agencyos/db";
import { and, asc, desc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { getDb, scoped } from "../shared/db";

type Habit = typeof schema.habit.$inferSelect;
type Goal = typeof schema.lifeGoal.$inferSelect;
type Person = typeof schema.person.$inferSelect;

export type HabitView = Habit & { def: HabitDef; stats: HabitStats; scheduleText: string; paused: boolean };
export type GoalView = Goal & { progress: GoalProgress; habits: { id: string; name: string }[] };
export type PersonView = Person & { birthday: BirthdayInfo | null; contactIn: number | null };
export type BudgetView = {
  id: string;
  categoryId: string;
  category: string;
  ledger: string;
  currency: string;
  amount: number;
  spent: number;
  status: BudgetStatus;
};

const defOf = (h: Habit): HabitDef => ({
  kind: h.kind,
  target: h.target === null ? null : Number(h.target),
  schedule: h.schedule,
  days: h.days,
  timesPerWeek: h.timesPerWeek,
  startDate: h.startDate,
  paused: !!h.pausedAt,
});

/** Hábitos con su racha, cumplimiento y mapa de las últimas 12 semanas. */
export async function listHabits(ctx: Ctx, today = todayAR()): Promise<HabitView[]> {
  assertCan(ctx, "read", "life");
  const db = getDb();
  const habits = await db.select().from(schema.habit).where(scoped(schema.habit, ctx)).orderBy(asc(schema.habit.sort), asc(schema.habit.createdAt));
  if (!habits.length) return [];
  const logs = await db
    .select({ habitId: schema.habitLog.habitId, day: schema.habitLog.day, value: schema.habitLog.value })
    .from(schema.habitLog)
    .where(
      and(
        eq(schema.habitLog.workspaceId, ctx.workspaceId),
        inArray(
          schema.habitLog.habitId,
          habits.map((h) => h.id),
        ),
        gte(schema.habitLog.day, addDays(today, -400)),
      ),
    );
  const byHabit = new Map<string, { day: string; value: number }[]>();
  for (const l of logs) {
    const arr = byHabit.get(l.habitId) ?? [];
    arr.push({ day: l.day, value: Number(l.value) });
    byHabit.set(l.habitId, arr);
  }
  return habits.map((h) => {
    const def = defOf(h);
    return { ...h, def, stats: habitStats(def, byHabit.get(h.id) ?? [], today), scheduleText: habitScheduleText(def), paused: !!h.pausedAt };
  });
}

/** Ficha de un hábito: lo mismo más los registros de los últimos 60 días (con notas). */
export async function getHabit(ctx: Ctx, id: string, today = todayAR()) {
  const all = await listHabits(ctx, today);
  const h = all.find((x) => x.id === id);
  if (!h) return null;
  const logs = await getDb()
    .select()
    .from(schema.habitLog)
    .where(and(eq(schema.habitLog.habitId, id), eq(schema.habitLog.workspaceId, ctx.workspaceId), gte(schema.habitLog.day, addDays(today, -60))))
    .orderBy(desc(schema.habitLog.day));
  const goal = h.goalId
    ? (
        await getDb()
          .select({ id: schema.lifeGoal.id, title: schema.lifeGoal.title })
          .from(schema.lifeGoal)
          .where(and(eq(schema.lifeGoal.id, h.goalId), scoped(schema.lifeGoal, ctx)))
      )[0]
    : undefined;
  return { habit: h, logs, goal: goal ?? null };
}

export async function listGoals(ctx: Ctx, today = todayAR()): Promise<GoalView[]> {
  assertCan(ctx, "read", "life");
  const db = getDb();
  const [goals, habits] = await Promise.all([
    db.select().from(schema.lifeGoal).where(scoped(schema.lifeGoal, ctx)).orderBy(asc(schema.lifeGoal.sort), asc(schema.lifeGoal.createdAt)),
    db.select({ id: schema.habit.id, name: schema.habit.name, goalId: schema.habit.goalId }).from(schema.habit).where(scoped(schema.habit, ctx)),
  ]);
  const rank = { active: 0, done: 1, dropped: 2 } as Record<string, number>;
  return goals
    .map((g) => ({
      ...g,
      progress: goalProgress(
        {
          startValue: g.startValue === null ? null : Number(g.startValue),
          targetValue: g.targetValue === null ? null : Number(g.targetValue),
          currentValue: g.currentValue === null ? null : Number(g.currentValue),
          steps: g.steps,
          dueDate: g.dueDate,
          startedOn: g.createdAt.toISOString().slice(0, 10),
          unit: g.unit,
        },
        today,
      ),
      habits: habits.filter((h) => h.goalId === g.id).map(({ id, name }) => ({ id, name })),
    }))
    .sort((a, b) => (rank[a.status] ?? 3) - (rank[b.status] ?? 3));
}

export async function listPeople(ctx: Ctx, today = todayAR()): Promise<PersonView[]> {
  assertCan(ctx, "read", "life");
  const rows = await getDb().select().from(schema.person).where(scoped(schema.person, ctx)).orderBy(asc(schema.person.name));
  return rows
    .map((p) => ({ ...p, birthday: nextBirthday(p, today), contactIn: contactDueIn(p, today) }))
    .sort((a, b) => (a.birthday?.inDays ?? 999) - (b.birthday?.inDays ?? 999) || a.name.localeCompare(b.name, "es"));
}

/** Papeles: vencimientos personales pendientes (y los últimos resueltos). */
export async function listPapers(ctx: Ctx) {
  assertCan(ctx, "read", "life");
  const db = getDb();
  const kinds = [...PERSONAL_REMINDER_KINDS] as string[];
  const [open, done] = await Promise.all([
    db
      .select()
      .from(schema.reminder)
      .where(and(scoped(schema.reminder, ctx), inArray(schema.reminder.kind, kinds), isNull(schema.reminder.doneAt)))
      .orderBy(asc(schema.reminder.dueDate)),
    db
      .select()
      .from(schema.reminder)
      .where(and(scoped(schema.reminder, ctx), inArray(schema.reminder.kind, kinds), sql`${schema.reminder.doneAt} is not null`))
      .orderBy(desc(schema.reminder.doneAt))
      .limit(8),
  ]);
  return { open, done };
}

export async function listLifeChecks(ctx: Ctx) {
  assertCan(ctx, "read", "life");
  return getDb().select().from(schema.lifeCheck).where(scoped(schema.lifeCheck, ctx)).orderBy(desc(schema.lifeCheck.month)).limit(12);
}

/** Categorías de gasto (para elegir a cuál ponerle tope), con el nombre del libro. */
export async function expenseCategories(ctx: Ctx) {
  assertCan(ctx, "read", "finance");
  const db = getDb();
  const [cats, ledgers] = await Promise.all([
    db
      .select({ id: schema.category.id, name: schema.category.name, ledgerId: schema.category.ledgerId, parentId: schema.category.parentId })
      .from(schema.category)
      .where(and(scoped(schema.category, ctx), eq(schema.category.kind, "expense")))
      .orderBy(asc(schema.category.name)),
    db.select({ id: schema.ledger.id, name: schema.ledger.name }).from(schema.ledger).where(scoped(schema.ledger, ctx)),
  ]);
  const ln = new Map(ledgers.map((l) => [l.id, l.name]));
  return cats.map((c) => ({ ...c, ledger: c.ledgerId ? (ln.get(c.ledgerId) ?? "") : "Todos los libros" }));
}

/** Presupuesto del mes: cuánto llevás gastado en cada categoría con tope (incluye sus subcategorías). */
export async function budgetMonth(ctx: Ctx, today = todayAR()) {
  assertCan(ctx, "read", "life");
  assertCan(ctx, "read", "finance");
  const db = getDb();
  const from = startOfMonth(today);
  const [budgets, cats, spentRows] = await Promise.all([
    db.select().from(schema.budget).where(scoped(schema.budget, ctx)),
    expenseCategories(ctx),
    db
      .select({ categoryId: schema.transaction.categoryId, currency: schema.transaction.currency, total: sql<string>`sum(${schema.transaction.amount})` })
      .from(schema.transaction)
      .where(
        and(scoped(schema.transaction, ctx), eq(schema.transaction.kind, "expense"), gte(schema.transaction.date, from), lte(schema.transaction.date, today)),
      )
      .groupBy(schema.transaction.categoryId, schema.transaction.currency),
  ]);
  const catById = new Map(cats.map((c) => [c.id, c]));
  /** Categoría «raíz» con presupuesto: la propia o su madre. */
  const spent = new Map<string, number>();
  for (const r of spentRows) {
    if (!r.categoryId) continue;
    const add = (id: string) => spent.set(`${id}:${r.currency}`, (spent.get(`${id}:${r.currency}`) ?? 0) + Number(r.total));
    add(r.categoryId);
    const parent = catById.get(r.categoryId)?.parentId;
    if (parent) add(parent);
  }
  const rows: BudgetView[] = budgets
    .map((b) => {
      const c = catById.get(b.categoryId);
      const s = spent.get(`${b.categoryId}:${b.currency}`) ?? 0;
      return {
        id: b.id,
        categoryId: b.categoryId,
        category: c?.name ?? "Categoría borrada",
        ledger: c?.ledger ?? "",
        currency: b.currency,
        amount: Number(b.amount),
        spent: s,
        status: budgetStatus(Number(b.amount), s, today),
      };
    })
    .sort((a, b) => b.status.pct - a.status.pct);
  const budgeted = new Set(budgets.map((b) => `${b.categoryId}:${b.currency}`));
  /** Lo que más gastaste este mes sin tope (para decidir si ponerle uno). */
  const unbudgeted = [...spent.entries()]
    .filter(([k]) => !budgeted.has(k) && !catById.get(k.split(":")[0] as string)?.parentId)
    .map(([k, v]) => {
      const [id, currency] = k.split(":") as [string, string];
      return { categoryId: id, category: catById.get(id)?.name ?? "Sin categoría", currency, spent: v };
    })
    .filter((x) => catById.has(x.categoryId))
    .sort((a, b) => b.spent - a.spent)
    .slice(0, 6);
  const totals = new Map<string, { amount: number; spent: number }>();
  for (const r of rows) {
    const t = totals.get(r.currency) ?? { amount: 0, spent: 0 };
    t.amount += r.amount;
    t.spent += r.spent;
    totals.set(r.currency, t);
  }
  return {
    month: from.slice(0, 7),
    rows,
    unbudgeted,
    totals: [...totals.entries()].map(([currency, t]) => ({ currency, ...t, status: budgetStatus(t.amount, t.spent, today) })),
  };
}

/** Todo junto para «Vida» y para el bloque de Hoy. */
export async function lifeOverview(ctx: Ctx, today = todayAR()) {
  assertCan(ctx, "read", "life");
  const [habits, goals, people, papers, checks] = await Promise.all([
    listHabits(ctx, today),
    listGoals(ctx, today),
    listPeople(ctx, today),
    listPapers(ctx),
    listLifeChecks(ctx),
  ]);
  const dueToday = habits.filter((h) => h.stats.dueToday && !h.paused);
  return {
    today,
    habits,
    dueToday,
    doneToday: dueToday.filter((h) => h.stats.doneToday).length,
    goals,
    activeGoals: goals.filter((g) => g.status === "active"),
    people,
    birthdaysSoon: people.filter((p) => p.birthday && p.birthday.inDays <= 30),
    contactsDue: people.filter((p) => p.contactIn !== null && p.contactIn <= 0).sort((a, b) => (a.contactIn ?? 0) - (b.contactIn ?? 0)),
    papersSoon: papers.open.filter((r) => r.dueDate <= addDays(today, 60)),
    papers,
    checks,
    thisMonthCheck: checks.find((c) => c.month === today.slice(0, 7)) ?? null,
    empty: !habits.length && !goals.length && !people.length && !papers.open.length && !papers.done.length && !checks.length,
  };
}

/** Bloque de Hoy: hábitos de hoy, cumpleaños de la semana y a quién llamar. Null si no hay nada cargado. */
export async function todayLife(ctx: Ctx, today = todayAR()) {
  const o = await lifeOverview(ctx, today);
  if (!o.habits.length && !o.people.length) return null;
  return {
    dueToday: o.dueToday,
    doneToday: o.doneToday,
    birthdays: o.birthdaysSoon.filter((p) => (p.birthday?.inDays ?? 99) <= 7),
    contacts: o.contactsDue.slice(0, 3),
  };
}
