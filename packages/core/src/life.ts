import { addDays, dayOfWeek, diffDays, endOfMonth } from "./dates";

/**
 * Vida: cálculos puros de hábitos (rachas, cumplimiento, mapa de calor), cumpleaños, contacto con personas,
 * avance de metas, presupuesto del mes y rueda de la vida. Sin base de datos: se usan en servidor y en pruebas.
 */

export const LIFE_AREAS = ["health", "mind", "money", "work", "relationships", "learning", "home", "fun"] as const;
export type LifeArea = (typeof LIFE_AREAS)[number];

/** Color por área (siempre acompañado del nombre). */
export const LIFE_AREA_COLORS: Record<LifeArea, string> = {
  health: "#4F7A52",
  mind: "#5F7FA0",
  money: "#B7791F",
  work: "#A9471F",
  relationships: "#B5566B",
  learning: "#7A4E7E",
  home: "#8C6A4F",
  fun: "#2F6F6A",
};

/** Tipos de vencimiento personales («Papeles»): se ven en Vida y solo los ve el dueño. */
export const PERSONAL_REMINDER_KINDS = ["id_doc", "vehicle", "health", "home", "tax", "warranty"] as const;
export const isPersonalReminder = (kind: string) => (PERSONAL_REMINDER_KINDS as readonly string[]).includes(kind);

export const HABIT_MOMENTS = ["morning", "afternoon", "evening", "any"] as const;
export type HabitMoment = (typeof HABIT_MOMENTS)[number];

export type HabitDef = {
  kind: "check" | "count" | string;
  target: number | null;
  schedule: "daily" | "days" | "weekly" | string;
  days: number[];
  timesPerWeek: number | null;
  startDate: string;
  paused?: boolean;
};
export type HabitLogPoint = { day: string; value: number };

/** ¿Toca este día? (los semanales cuentan cualquier día). */
export function habitDueOn(h: HabitDef, day: string): boolean {
  if (h.paused || day < h.startDate) return false;
  if (h.schedule === "days") return h.days.includes(dayOfWeek(day));
  return true;
}

/** ¿El valor registrado cumple? (tilde: 1; cantidad: llegar a la meta del día). */
export function habitMet(h: Pick<HabitDef, "kind" | "target">, value: number | null | undefined): boolean {
  if (value === null || value === undefined) return false;
  if (h.kind === "count") return value >= (h.target && h.target > 0 ? h.target : 1);
  return value >= 1;
}

/** Lunes de la semana del día (las semanas empiezan el lunes). */
export function weekStart(day: string): string {
  const dow = dayOfWeek(day);
  return addDays(day, -((dow + 6) % 7));
}

export type HabitStats = {
  /** Valor de hoy (0 si no hay). */
  todayValue: number;
  doneToday: boolean;
  dueToday: boolean;
  /** Racha actual y mejor racha, en días (o semanas para los de N veces por semana). */
  streak: number;
  best: number;
  unit: "días" | "semanas";
  /** Cumplimiento de los últimos 30 días (0 a 1), null si todavía no tocó ninguno. */
  rate30: number | null;
  /** Veces que lo hiciste esta semana (lunes a hoy). */
  weekCount: number;
  /** Últimas 12 semanas (84 días) para el mapa de calor. */
  heat: { day: string; value: number; done: boolean; due: boolean }[];
};

/** Rachas y cumplimiento de un hábito a partir de sus registros. */
export function habitStats(h: HabitDef, logs: HabitLogPoint[], today: string): HabitStats {
  const byDay = new Map(logs.map((l) => [l.day, l.value]));
  const met = (d: string) => habitMet(h, byDay.get(d));
  const todayValue = byDay.get(today) ?? 0;
  const from = h.startDate > addDays(today, -400) ? h.startDate : addDays(today, -400);
  const heat = Array.from({ length: 84 }, (_, i) => {
    const day = addDays(today, i - 83);
    return { day, value: byDay.get(day) ?? 0, done: met(day), due: habitDueOn(h, day) };
  });
  const thisWeek = weekStart(today);
  const weekCount = logs.filter((l) => l.day >= thisWeek && l.day <= today && habitMet(h, l.value)).length;

  if (h.schedule === "weekly") {
    const need = Math.max(1, h.timesPerWeek ?? 1);
    const weeks: { start: string; ok: boolean }[] = [];
    for (let w = weekStart(from); w <= thisWeek; w = addDays(w, 7)) {
      const end = addDays(w, 6);
      const n = logs.filter((l) => l.day >= w && l.day <= end && l.day <= today && habitMet(h, l.value)).length;
      weeks.push({ start: w, ok: n >= need });
    }
    let streak = 0;
    for (let i = weeks.length - 1; i >= 0; i--) {
      const wk = weeks[i] as { start: string; ok: boolean };
      if (wk.ok) streak++;
      else if (wk.start === thisWeek) continue;
      else break;
    }
    let best = 0;
    let run = 0;
    for (const wk of weeks) {
      run = wk.ok ? run + 1 : 0;
      best = Math.max(best, run);
    }
    const since = addDays(today, -27);
    const done28 = logs.filter((l) => l.day >= since && l.day <= today && l.day >= h.startDate && habitMet(h, l.value)).length;
    const weeksActive = Math.min(4, Math.max(1, Math.ceil((diffDays(today, h.startDate > since ? h.startDate : since) + 1) / 7)));
    return {
      todayValue,
      doneToday: met(today),
      dueToday: !h.paused && today >= h.startDate,
      streak,
      best: Math.max(best, streak),
      unit: "semanas",
      rate30: h.startDate > today ? null : Math.min(1, done28 / (need * weeksActive)),
      weekCount,
      heat,
    };
  }

  // Diarios o ciertos días: la racha no se corta por hoy si todavía no lo hiciste.
  let streak = 0;
  for (let d = today; d >= from; d = addDays(d, -1)) {
    if (!habitDueOn(h, d)) continue;
    if (met(d)) streak++;
    else if (d === today) continue;
    else break;
  }
  let best = 0;
  let run = 0;
  for (let d = from; d <= today; d = addDays(d, 1)) {
    if (!habitDueOn(h, d)) continue;
    if (met(d)) run++;
    else if (d !== today) run = 0;
    best = Math.max(best, run);
  }
  let due = 0;
  let done = 0;
  for (let i = 29; i >= 0; i--) {
    const d = addDays(today, -i);
    if (!habitDueOn(h, d)) continue;
    if (d === today && !met(d)) continue;
    due++;
    if (met(d)) done++;
  }
  return {
    todayValue,
    doneToday: met(today),
    dueToday: habitDueOn(h, today),
    streak,
    best,
    unit: "días",
    rate30: due ? done / due : null,
    weekCount,
    heat,
  };
}

/** Texto de cada cuánto se hace. */
export function habitScheduleText(h: Pick<HabitDef, "schedule" | "days" | "timesPerWeek">): string {
  if (h.schedule === "weekly") return `${h.timesPerWeek ?? 1} ${h.timesPerWeek === 1 ? "vez" : "veces"} por semana`;
  if (h.schedule === "days") {
    const names = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
    const order = [1, 2, 3, 4, 5, 6, 0];
    const picked = order.filter((d) => h.days.includes(d));
    if (picked.length === 5 && !h.days.includes(0) && !h.days.includes(6)) return "De lunes a viernes";
    if (picked.length === 2 && h.days.includes(0) && h.days.includes(6)) return "Fines de semana";
    return picked.map((d) => names[d]).join(", ") || "Ningún día";
  }
  return "Todos los días";
}

// --- Personas ---

export type BirthdayInfo = { date: string; inDays: number; turning: number | null };

/** Próximo cumpleaños (el 29/2 se festeja el 28/2 los años no bisiestos). */
export function nextBirthday(p: { birthDay: number | null; birthMonth: number | null; birthYear?: number | null }, today: string): BirthdayInfo | null {
  if (!p.birthDay || !p.birthMonth) return null;
  const at = (year: number) => {
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    const day = p.birthMonth === 2 && p.birthDay === 29 && !leap ? 28 : (p.birthDay as number);
    return `${year}-${String(p.birthMonth).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  };
  const y = Number(today.slice(0, 4));
  let date = at(y);
  if (date < today) date = at(y + 1);
  const turning = p.birthYear ? Number(date.slice(0, 4)) - p.birthYear : null;
  return { date, inDays: diffDays(date, today), turning };
}

/** Contacto: días que faltan para «tocaría hablar» (negativo = atrasado). Null si no hay frecuencia. */
export function contactDueIn(p: { contactEveryDays: number | null; lastContactOn: string | null }, today: string): number | null {
  if (!p.contactEveryDays) return null;
  if (!p.lastContactOn) return 0;
  return p.contactEveryDays - diffDays(today, p.lastContactOn);
}

// --- Metas ---

export type GoalProgress = { pct: number | null; expected: number | null; onTrack: boolean | null; text: string };

/** Avance de una meta: por número (desde el inicio hasta el objetivo) o por pasos; y si va al ritmo de su fecha. */
export function goalProgress(
  g: {
    startValue: number | null;
    targetValue: number | null;
    currentValue: number | null;
    steps: { done: boolean }[];
    dueDate: string | null;
    startedOn: string;
    unit?: string | null;
  },
  today: string,
): GoalProgress {
  let pct: number | null = null;
  let text = "";
  const fmt = (n: number) => new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 }).format(n);
  if (g.targetValue !== null && g.targetValue !== undefined) {
    const start = g.startValue ?? 0;
    const cur = g.currentValue ?? start;
    const span = g.targetValue - start;
    pct = span === 0 ? 1 : Math.max(0, Math.min(1, (cur - start) / span));
    const unit = g.unit ? ` ${g.unit}` : "";
    text = `${fmt(cur)}${unit} de ${fmt(g.targetValue)}${unit}`;
  } else if (g.steps.length) {
    const done = g.steps.filter((s) => s.done).length;
    pct = done / g.steps.length;
    text = `${done} de ${g.steps.length} pasos`;
  }
  let expected: number | null = null;
  if (g.dueDate && g.dueDate > g.startedOn) {
    expected = Math.max(0, Math.min(1, diffDays(today, g.startedOn) / diffDays(g.dueDate, g.startedOn)));
  }
  const onTrack = pct === null || expected === null ? null : pct >= expected - 0.1;
  return { pct, expected, onTrack, text };
}

// --- Presupuesto del mes ---

export type BudgetStatus = {
  pct: number;
  /** Parte del mes que ya pasó (0 a 1). */
  expected: number;
  /** Lo que vas a gastar si seguís a este ritmo. */
  projected: number;
  left: number;
  tone: "ok" | "warning" | "danger";
  text: string;
};

export function budgetStatus(amount: number, spent: number, today: string): BudgetStatus {
  const days = Number(endOfMonth(today).slice(8, 10));
  const day = Number(today.slice(8, 10));
  const expected = day / days;
  const pct = amount > 0 ? spent / amount : 0;
  const projected = expected > 0 ? spent / expected : spent;
  const left = amount - spent;
  let tone: BudgetStatus["tone"] = "ok";
  let text = "Vas bien.";
  if (pct >= 1) {
    tone = "danger";
    text = "Ya te pasaste del presupuesto de este mes.";
  } else if (pct >= 0.8 || (pct > expected + 0.15 && projected > amount)) {
    tone = "warning";
    text = projected > amount ? "A este ritmo te pasás antes de fin de mes." : "Queda poco para el resto del mes.";
  }
  return { pct, expected, projected, left, tone, text };
}

// --- Rueda de la vida ---

/** Promedio y áreas más bajas (para enfocar el mes). */
export function wheelSummary(scores: Record<string, number>): { avg: number | null; lowest: string[]; highest: string[] } {
  const entries = LIFE_AREAS.map((a) => [a, scores[a]] as const).filter((e): e is readonly [LifeArea, number] => typeof e[1] === "number");
  if (!entries.length) return { avg: null, lowest: [], highest: [] };
  const avg = entries.reduce((s, [, v]) => s + v, 0) / entries.length;
  const min = Math.min(...entries.map(([, v]) => v));
  const max = Math.max(...entries.map(([, v]) => v));
  return { avg, lowest: entries.filter(([, v]) => v === min).map(([a]) => a), highest: entries.filter(([, v]) => v === max).map(([a]) => a) };
}
