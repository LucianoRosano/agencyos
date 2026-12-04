import {
  addDays,
  assertCan,
  type Ctx,
  HABIT_MOMENTS,
  isPersonalReminder,
  LIFE_AREAS,
  notFound,
  todayAR,
  validation,
  zBool,
  zCurrency,
  zDate,
  zEmail,
  zOptDate,
  zOptText,
  zOptUuid,
  zPhone,
  zPositiveMoney,
  zRequired,
} from "@agencyos/core";
import { recordEvent } from "@agencyos/core/events";
import { schema } from "@agencyos/db";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { assertOwned, getDb, scoped } from "../shared/db";

/**
 * Vida (personal, solo el dueño): hábitos y rutinas, metas por área, personas (cumpleaños y contacto),
 * rueda de la vida, papeles (vencimientos personales) y presupuesto mensual por categoría.
 */

const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

/** Número escrito como se escribe acá: «8», «2,5», «1.250», «3.000,50». */
const parseNum = (v: unknown) => {
  if (typeof v === "number") return v;
  if (typeof v !== "string") return v;
  let s = v.trim().replace(/\s/g, "");
  if (!s) return undefined;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  const n = Number(s);
  return Number.isFinite(n) ? n : "invalid";
};
const zNum = (label: string, min = 0, max = 1e9) =>
  z.preprocess(
    parseNum,
    z
      .number({ error: `${label}: escribí un número` })
      .min(min, `${label}: mínimo ${min}`)
      .max(max, `${label}: demasiado grande`),
  );
const zOptNum = (label: string, min = 0, max = 1e9) => z.preprocess((v) => (blank(v) === undefined ? undefined : v), zNum(label, min, max).optional());
const dec = (n: number | undefined | null) => (n === undefined || n === null ? null : n.toFixed(2));

// --- Hábitos ---

const zDays = z.preprocess(
  (v) => {
    if (Array.isArray(v)) return v.map(Number);
    if (typeof v === "string") return v.trim() ? v.split(",").map((x) => Number(x)) : [];
    return [];
  },
  z.array(z.number().int().min(0).max(6)).max(7),
);

export const habitInput = z
  .object({
    name: zRequired(80, "El nombre"),
    area: z.enum(LIFE_AREAS, { error: "Elegí un área" }).default("health"),
    kind: z.enum(["check", "count"]).default("check"),
    target: zOptNum("La meta del día", 0.01, 100000),
    unit: zOptText(20),
    schedule: z.enum(["daily", "days", "weekly"]).default("daily"),
    days: zDays.default([]),
    timesPerWeek: z.preprocess(blank, z.coerce.number().int().min(1, "Al menos 1 vez").max(7, "Hasta 7 veces").optional()),
    moment: z.enum(HABIT_MOMENTS).default("any"),
    why: zOptText(300),
    goalId: zOptUuid,
    startDate: zOptDate,
  })
  .superRefine((v, c) => {
    if (v.kind === "count" && !v.target) c.addIssue({ code: "custom", path: ["target"], message: "Poné la meta del día (por ejemplo 8 vasos)" });
    if (v.schedule === "days" && !v.days.length) c.addIssue({ code: "custom", path: ["days"], message: "Elegí al menos un día" });
    if (v.schedule === "weekly" && !v.timesPerWeek) c.addIssue({ code: "custom", path: ["timesPerWeek"], message: "¿Cuántas veces por semana?" });
  });

const habitValues = (v: z.infer<typeof habitInput>) => ({
  name: v.name,
  area: v.area,
  kind: v.kind,
  target: v.kind === "count" ? dec(v.target) : null,
  unit: v.kind === "count" ? (v.unit ?? null) : null,
  schedule: v.schedule,
  days: v.schedule === "days" ? [...new Set(v.days)].sort() : [],
  timesPerWeek: v.schedule === "weekly" ? (v.timesPerWeek ?? 1) : null,
  moment: v.moment,
  why: v.why ?? null,
  goalId: v.goalId ?? null,
});

export async function createHabit(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "create", "life");
  const v = habitInput.parse(raw);
  return getDb().transaction(async (t) => {
    if (v.goalId) await assertOwned(t, ctx, schema.lifeGoal, v.goalId, "La meta");
    const [row] = await t
      .insert(schema.habit)
      .values({ ...habitValues(v), startDate: v.startDate ?? todayAR(), workspaceId: ctx.workspaceId, createdBy: ctx.userId })
      .returning();
    if (!row) throw new Error("No se pudo crear");
    await recordEvent(t, ctx, { type: "habito.creado", entityType: "habit", entityId: row.id, summary: `Empezó el hábito «${row.name}»` });
    return row;
  });
}

export async function updateHabit(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = habitInput.parse(raw);
  return getDb().transaction(async (t) => {
    if (v.goalId) await assertOwned(t, ctx, schema.lifeGoal, v.goalId, "La meta");
    const [row] = await t
      .update(schema.habit)
      .set({ ...habitValues(v), ...(v.startDate ? { startDate: v.startDate } : {}) })
      .where(and(eq(schema.habit.id, id), scoped(schema.habit, ctx)))
      .returning();
    if (!row) throw notFound("El hábito");
    await recordEvent(t, ctx, { type: "habito.editado", entityType: "habit", entityId: id, summary: `Editó el hábito «${row.name}»` });
    return row;
  });
}

/** Pausar (vacaciones, enfermedad) sin perder la historia; no corta la racha mientras está en pausa. */
export async function setHabitPaused(ctx: Ctx, id: string, paused: boolean) {
  assertCan(ctx, "update", "life");
  const [row] = await getDb()
    .update(schema.habit)
    .set({ pausedAt: paused ? new Date() : null })
    .where(and(eq(schema.habit.id, id), scoped(schema.habit, ctx)))
    .returning();
  if (!row) throw notFound("El hábito");
  return row;
}

export const habitLogInput = z.object({
  day: zOptDate,
  /** Vacío = alternar tilde; un número = cantidad del día (0 borra). */
  value: zOptNum("La cantidad", 0, 100000),
  note: zOptText(300),
});

/** Registra el día: tilde (alterna) o cantidad. Hasta 7 días atrás (para lo que te olvidaste de marcar). */
export async function logHabit(ctx: Ctx, habitId: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = habitLogInput.parse(raw ?? {});
  const today = todayAR();
  const day = v.day ?? today;
  if (day > today) throw validation("No se puede marcar un día que todavía no llegó");
  if (day < addDays(today, -7)) throw validation("Solo se pueden marcar los últimos 7 días");
  return getDb().transaction(async (t) => {
    const [h] = await t
      .select()
      .from(schema.habit)
      .where(and(eq(schema.habit.id, habitId), scoped(schema.habit, ctx)));
    if (!h) throw notFound("El hábito");
    const [prev] = await t
      .select()
      .from(schema.habitLog)
      .where(and(eq(schema.habitLog.habitId, habitId), eq(schema.habitLog.day, day)));
    let value: number;
    if (v.value === undefined) value = prev ? 0 : h.kind === "count" ? Number(h.target ?? 1) : 1;
    else value = v.value;
    if (value <= 0) {
      if (prev) await t.delete(schema.habitLog).where(eq(schema.habitLog.id, prev.id));
    } else if (prev) {
      await t
        .update(schema.habitLog)
        .set({ value: value.toFixed(2), note: v.note ?? prev.note })
        .where(eq(schema.habitLog.id, prev.id));
    } else {
      await t.insert(schema.habitLog).values({ workspaceId: ctx.workspaceId, habitId, day, value: value.toFixed(2), note: v.note ?? null });
    }
    // Marcar un día anterior al inicio (lo empezaste antes de cargarlo) corre el inicio: así cuenta para la racha.
    if (value > 0 && day < h.startDate) await t.update(schema.habit).set({ startDate: day, updatedAt: new Date() }).where(eq(schema.habit.id, habitId));
    if (value > 0 && !prev) await recordEvent(t, ctx, { type: "habito.registrado", entityType: "habit", entityId: habitId, summary: `Cumplió «${h.name}»` });
    return { habitId, day, value };
  });
}

// --- Metas ---

const zSteps = z.preprocess(
  (v) => {
    if (typeof v !== "string") return v ?? [];
    return v
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
  },
  z.array(z.string().max(160, "Cada paso: hasta 160 caracteres")).max(20, "Hasta 20 pasos"),
);

export const goalInput = z
  .object({
    title: zRequired(120, "La meta"),
    area: z.enum(LIFE_AREAS, { error: "Elegí un área" }).default("health"),
    why: zOptText(500),
    horizon: z.enum(["quarter", "year", "long"]).default("year"),
    dueDate: zOptDate,
    unit: zOptText(20),
    startValue: zOptNum("El valor de hoy", -1e9),
    targetValue: zOptNum("El objetivo", -1e9),
    steps: zSteps.default([]),
    reviewOn: zOptDate,
  })
  .superRefine((v, c) => {
    if (v.targetValue !== undefined && v.startValue !== undefined && v.targetValue === v.startValue)
      c.addIssue({ code: "custom", path: ["targetValue"], message: "El objetivo tiene que ser distinto del valor de hoy" });
    if (v.dueDate && v.dueDate < todayAR()) c.addIssue({ code: "custom", path: ["dueDate"], message: "La fecha ya pasó" });
  });

const stepId = () => Math.random().toString(36).slice(2, 10);

export async function createGoal(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "create", "life");
  const v = goalInput.parse(raw);
  const today = todayAR();
  return getDb().transaction(async (t) => {
    const start = v.targetValue !== undefined ? (v.startValue ?? 0) : null;
    const [row] = await t
      .insert(schema.lifeGoal)
      .values({
        workspaceId: ctx.workspaceId,
        createdBy: ctx.userId,
        title: v.title,
        area: v.area,
        why: v.why ?? null,
        horizon: v.horizon,
        dueDate: v.dueDate ?? null,
        unit: v.unit ?? null,
        startValue: dec(start),
        targetValue: dec(v.targetValue),
        currentValue: dec(start),
        history: start !== null ? [{ day: today, value: start }] : [],
        steps: v.steps.map((text) => ({ id: stepId(), text, done: false })),
        reviewOn: v.reviewOn ?? null,
      })
      .returning();
    if (!row) throw new Error("No se pudo crear");
    await recordEvent(t, ctx, { type: "meta_personal.creada", entityType: "life_goal", entityId: row.id, summary: `Se propuso «${row.title}»` });
    return row;
  });
}

export async function updateGoal(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = goalInput.parse(raw);
  return getDb().transaction(async (t) => {
    const [g] = await t
      .select()
      .from(schema.lifeGoal)
      .where(and(eq(schema.lifeGoal.id, id), scoped(schema.lifeGoal, ctx)));
    if (!g) throw notFound("La meta");
    // Conserva los pasos ya tildados que siguen en la lista.
    const old = new Map(g.steps.map((s) => [s.text, s]));
    const steps = v.steps.map((text) => old.get(text) ?? { id: stepId(), text, done: false });
    const start = v.targetValue !== undefined ? (v.startValue ?? Number(g.startValue ?? 0)) : null;
    const [row] = await t
      .update(schema.lifeGoal)
      .set({
        title: v.title,
        area: v.area,
        why: v.why ?? null,
        horizon: v.horizon,
        dueDate: v.dueDate ?? null,
        unit: v.unit ?? null,
        startValue: dec(start),
        targetValue: dec(v.targetValue),
        currentValue: start === null ? null : (g.currentValue ?? dec(start)),
        steps,
        reviewOn: v.reviewOn ?? null,
      })
      .where(eq(schema.lifeGoal.id, id))
      .returning();
    await recordEvent(t, ctx, { type: "meta_personal.editada", entityType: "life_goal", entityId: id, summary: `Editó la meta «${v.title}»` });
    return row;
  });
}

/** Anota el valor de hoy (por ejemplo, cuánto ahorraste o cuánto pesás). Si llega al objetivo, la marca lograda. */
export async function logGoalProgress(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const { value } = z.object({ value: zNum("El valor", -1e9) }).parse(raw);
  const today = todayAR();
  return getDb().transaction(async (t) => {
    const [g] = await t
      .select()
      .from(schema.lifeGoal)
      .where(and(eq(schema.lifeGoal.id, id), scoped(schema.lifeGoal, ctx)));
    if (!g) throw notFound("La meta");
    if (g.targetValue === null) throw validation("Esta meta no tiene un número para seguir: avanzá con sus pasos");
    const history = [...g.history.filter((h) => h.day !== today), { day: today, value }].sort((a, b) => a.day.localeCompare(b.day)).slice(-200);
    const start = Number(g.startValue ?? 0);
    const target = Number(g.targetValue);
    const reached = target >= start ? value >= target : value <= target;
    const [row] = await t
      .update(schema.lifeGoal)
      .set({ currentValue: value.toFixed(2), history, ...(reached && g.status === "active" ? { status: "done", doneAt: new Date() } : {}) })
      .where(eq(schema.lifeGoal.id, id))
      .returning();
    await recordEvent(t, ctx, {
      type: reached ? "meta_personal.lograda" : "meta_personal.avance",
      entityType: "life_goal",
      entityId: id,
      summary: reached ? `¡Logró «${g.title}»!` : `Anotó avance en «${g.title}»`,
    });
    return row;
  });
}

export async function toggleGoalStep(ctx: Ctx, id: string, step: string) {
  assertCan(ctx, "update", "life");
  return getDb().transaction(async (t) => {
    const [g] = await t
      .select()
      .from(schema.lifeGoal)
      .where(and(eq(schema.lifeGoal.id, id), scoped(schema.lifeGoal, ctx)));
    if (!g) throw notFound("La meta");
    if (!g.steps.some((s) => s.id === step)) throw notFound("El paso");
    const steps = g.steps.map((s) => (s.id === step ? { ...s, done: !s.done } : s));
    const all = g.targetValue === null && steps.length > 0 && steps.every((s) => s.done);
    const [row] = await t
      .update(schema.lifeGoal)
      .set({ steps, ...(all && g.status === "active" ? { status: "done", doneAt: new Date() } : {}) })
      .where(eq(schema.lifeGoal.id, id))
      .returning();
    return row;
  });
}

export async function setGoalStatus(ctx: Ctx, id: string, status: "active" | "done" | "dropped") {
  assertCan(ctx, "update", "life");
  const s = z.enum(["active", "done", "dropped"]).parse(status);
  return getDb().transaction(async (t) => {
    const [row] = await t
      .update(schema.lifeGoal)
      .set({ status: s, doneAt: s === "done" ? new Date() : null })
      .where(and(eq(schema.lifeGoal.id, id), scoped(schema.lifeGoal, ctx)))
      .returning();
    if (!row) throw notFound("La meta");
    await recordEvent(t, ctx, {
      type: `meta_personal.${s === "done" ? "lograda" : s === "dropped" ? "abandonada" : "reabierta"}`,
      entityType: "life_goal",
      entityId: id,
      summary: s === "done" ? `¡Logró «${row.title}»!` : s === "dropped" ? `Dejó «${row.title}»` : `Retomó «${row.title}»`,
    });
    return row;
  });
}

// --- Personas ---

const zBirthday = z.preprocess(
  blank,
  z
    .string()
    .regex(/^(\d{4}|-{2})-\d{2}-\d{2}$|^\d{1,2}\/\d{1,2}(\/\d{4})?$/, "Escribí el cumpleaños como dd/mm o dd/mm/aaaa")
    .optional(),
);

/** «25/03», «25/03/1990» o «1990-03-25» → día, mes y año (opcional). */
export function parseBirthday(s: string | undefined): { birthDay: number | null; birthMonth: number | null; birthYear: number | null } {
  if (!s) return { birthDay: null, birthMonth: null, birthYear: null };
  let d: number;
  let m: number;
  let y: number | null = null;
  const iso = /^(\d{4}|--)-(\d{2})-(\d{2})$/.exec(s);
  if (iso) {
    y = iso[1] === "--" ? null : Number(iso[1]);
    m = Number(iso[2]);
    d = Number(iso[3]);
  } else {
    const [dd, mm, yy] = s.split("/");
    d = Number(dd);
    m = Number(mm);
    y = yy ? Number(yy) : null;
  }
  const max = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1] ?? 0;
  const thisYear = Number(todayAR().slice(0, 4));
  if (m < 1 || m > 12 || d < 1 || d > max || (y !== null && (y < 1900 || y > thisYear))) throw validation("Ese cumpleaños no es una fecha válida");
  return { birthDay: d, birthMonth: m, birthYear: y };
}

export const personInput = z.object({
  name: zRequired(80, "El nombre"),
  relation: z.enum(["family", "partner", "friend", "work", "other"]).default("friend"),
  birthday: zBirthday,
  contactEveryDays: z.preprocess(blank, z.coerce.number().int().min(1).max(730).optional()),
  phone: zPhone,
  email: zEmail,
  giftIdeas: zOptText(1000),
  notesMd: zOptText(3000),
});

const personValues = (v: z.infer<typeof personInput>) => {
  let bd: ReturnType<typeof parseBirthday>;
  try {
    bd = parseBirthday(v.birthday);
  } catch (e) {
    throw validation((e as Error).message, { birthday: (e as Error).message });
  }
  return {
    name: v.name,
    relation: v.relation,
    ...bd,
    contactEveryDays: v.contactEveryDays ?? null,
    phone: v.phone ?? null,
    email: v.email ?? null,
    giftIdeas: v.giftIdeas ?? null,
    notesMd: v.notesMd ?? null,
  };
};

export async function createPerson(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "create", "life");
  const values = personValues(personInput.parse(raw));
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.person)
      .values({ ...values, workspaceId: ctx.workspaceId, createdBy: ctx.userId })
      .returning();
    if (!row) throw new Error("No se pudo crear");
    await recordEvent(t, ctx, { type: "persona.creada", entityType: "person", entityId: row.id, summary: `Agregó a ${row.name}` });
    return row;
  });
}

export async function updatePerson(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const values = personValues(personInput.parse(raw));
  const [row] = await getDb()
    .update(schema.person)
    .set(values)
    .where(and(eq(schema.person.id, id), scoped(schema.person, ctx)))
    .returning();
  if (!row) throw notFound("La persona");
  return row;
}

/** «Hablamos hoy»: reinicia la cuenta de cada cuánto querés hablar. */
export async function markContacted(ctx: Ctx, id: string, day?: string) {
  assertCan(ctx, "update", "life");
  const d = zOptDate.parse(day) ?? todayAR();
  const [row] = await getDb()
    .update(schema.person)
    .set({ lastContactOn: d })
    .where(and(eq(schema.person.id, id), scoped(schema.person, ctx)))
    .returning();
  if (!row) throw notFound("La persona");
  return row;
}

// --- Rueda de la vida ---

export const lifeCheckInput = z.object({
  month: z.preprocess(
    blank,
    z
      .string()
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Mes inválido")
      .optional(),
  ),
  note: zOptText(1000),
  ...Object.fromEntries(LIFE_AREAS.map((a) => [a, z.coerce.number({ error: "Puntuá de 1 a 10" }).int().min(1, "De 1 a 10").max(10, "De 1 a 10")])),
});

/** Guarda (o corrige) cómo te sentís este mes en cada área, de 1 a 10. */
export async function saveLifeCheck(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = lifeCheckInput.parse(raw) as Record<string, unknown> & { month?: string; note?: string };
  const month = v.month ?? todayAR().slice(0, 7);
  const scores = Object.fromEntries(LIFE_AREAS.map((a) => [a, Number(v[a])]));
  return getDb().transaction(async (t) => {
    const [prev] = await t
      .select()
      .from(schema.lifeCheck)
      .where(and(scoped(schema.lifeCheck, ctx), eq(schema.lifeCheck.month, month)));
    const [row] = prev
      ? await t
          .update(schema.lifeCheck)
          .set({ scores, note: v.note ?? null })
          .where(eq(schema.lifeCheck.id, prev.id))
          .returning()
      : await t
          .insert(schema.lifeCheck)
          .values({ workspaceId: ctx.workspaceId, createdBy: ctx.userId, month, scores, note: v.note ?? null })
          .returning();
    await recordEvent(t, ctx, {
      type: "rueda.guardada",
      entityType: "life_check",
      entityId: row?.id ?? null,
      summary: `Puntuó su rueda de la vida (${month})`,
    });
    return row;
  });
}

// --- Papeles (vencimientos personales, sobre la tabla de recordatorios) ---

export const paperRenewInput = z.object({ dueDate: zDate });

/** «Lo renové»: cierra el vencimiento actual y agenda el próximo con la nueva fecha (mantiene aviso y notas). */
export async function renewPaper(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const { dueDate } = paperRenewInput.parse(raw);
  if (dueDate <= todayAR()) throw validation("La nueva fecha de vencimiento tiene que ser futura", { dueDate: "Tiene que ser una fecha futura" });
  return getDb().transaction(async (t) => {
    const [r] = await t
      .select()
      .from(schema.reminder)
      .where(and(eq(schema.reminder.id, id), scoped(schema.reminder, ctx), isNull(schema.reminder.doneAt)));
    if (!r || !isPersonalReminder(r.kind)) throw notFound("El papel");
    await t.update(schema.reminder).set({ doneAt: new Date() }).where(eq(schema.reminder.id, id));
    const [next] = await t
      .insert(schema.reminder)
      .values({ ...r, id: undefined, doneAt: null, dueDate, createdAt: undefined, updatedAt: undefined })
      .returning();
    await recordEvent(t, ctx, { type: "recordatorio.hecho", entityType: "reminder", entityId: id, summary: `Renovó «${r.title}»` });
    return next;
  });
}

// --- Presupuesto mensual ---

export const budgetInput = z.object({
  categoryId: z.string({ error: "Elegí una categoría" }).uuid("Elegí una categoría"),
  amount: zPositiveMoney,
  currency: zCurrency.default("ARS"),
  notify: zBool.default(true),
});

/** Fija (o cambia) el tope mensual de una categoría de gasto. */
export async function setBudget(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "life");
  assertCan(ctx, "read", "finance");
  const v = budgetInput.parse(raw);
  return getDb().transaction(async (t) => {
    const [cat] = await t
      .select()
      .from(schema.category)
      .where(and(eq(schema.category.id, v.categoryId), scoped(schema.category, ctx)));
    if (!cat) throw notFound("La categoría");
    if (cat.kind !== "expense") throw validation("Elegí una categoría de gastos", { categoryId: "Tiene que ser de gastos" });
    let ledgerId = cat.ledgerId;
    if (!ledgerId) {
      const [l] = await t.select({ id: schema.ledger.id }).from(schema.ledger).where(scoped(schema.ledger, ctx)).limit(1);
      if (!l) throw validation("Primero creá un libro en Finanzas");
      ledgerId = l.id;
    }
    const [prev] = await t
      .select()
      .from(schema.budget)
      .where(and(scoped(schema.budget, ctx), eq(schema.budget.categoryId, v.categoryId), eq(schema.budget.currency, v.currency)));
    const [row] = prev
      ? await t.update(schema.budget).set({ amount: v.amount, alertedKey: null }).where(eq(schema.budget.id, prev.id)).returning()
      : await t
          .insert(schema.budget)
          .values({ workspaceId: ctx.workspaceId, createdBy: ctx.userId, ledgerId, categoryId: v.categoryId, amount: v.amount, currency: v.currency })
          .returning();
    await recordEvent(t, ctx, { type: "presupuesto.fijado", entityType: "budget", entityId: row?.id ?? null, summary: `Fijó presupuesto para «${cat.name}»` });
    return row;
  });
}
