/**
 * Planificación personal (docs/22 · Fase 2): agenda del día, choques, huecos libres, carga, prioridades sugeridas,
 * plan de la semana y tareas que venís pateando. Funciones puras, sin base de datos, sin IA y sin costo.
 *
 * Principio: ayudar a vivir mejor, no a meter más cosas. Si el día o la semana no entran, la sugerencia es soltar,
 * mover o descansar; nunca «trabajá más».
 */
import { z } from "zod";
import { addDays, addMonths, dayOfWeek, diffDays } from "./dates";

// ---------------------------------------------------------------- horas

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
export const isHHMM = (s: string | null | undefined): s is string => typeof s === "string" && HHMM.test(s);
export const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
export const toHHMM = (min: number) => {
  const m = Math.max(0, Math.min(24 * 60 - 1, Math.round(min)));
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};
export const minutesText = (m: number) => {
  const h = Math.floor(m / 60);
  const r = Math.round(m % 60);
  if (!h) return `${r} min`;
  return r ? `${h} h ${r} min` : `${h} h`;
};

// ---------------------------------------------------------------- preferencias

export const LIFE_PREFS_KEY = "life_prefs";

const zTime = z.string().regex(HHMM, "Usá el formato HH:MM.");
export const lifePrefsSchema = z
  .object({
    /** Ventana del día en la que planificás (lo de afuera no cuenta como tiempo disponible). */
    dayStart: zTime.default("08:00"),
    dayEnd: zTime.default("22:00"),
    maxPriorities: z.coerce.number().int().min(1).max(5).default(3),
    /** Minutos de margen entre compromisos (traslados, imprevistos). */
    bufferMinutes: z.coerce.number().int().min(0).max(60).default(15),
    /** Lo que se supone que lleva una tarea sin estimación. */
    defaultTaskMinutes: z.coerce.number().int().min(5).max(240).default(30),
    /** Días que querés cuidar como descanso (0 = domingo). */
    restDays: z.array(z.coerce.number().int().min(0).max(6)).default([0]),
    /** Horas de sueño que te proponés (para el equilibrio y la salud; nunca para exigir). */
    sleepHours: z.coerce.number().min(5).max(11).default(8),
  })
  .refine((p) => toMin(p.dayEnd) - toMin(p.dayStart) >= 4 * 60, { message: "El día tiene que tener al menos 4 horas.", path: ["dayEnd"] });
export type LifePrefs = z.infer<typeof lifePrefsSchema>;
export const DEFAULT_LIFE_PREFS: LifePrefs = lifePrefsSchema.parse({});

/** Lee las preferencias guardadas sin romper si están viejas o incompletas. */
export function parseLifePrefs(raw: unknown): LifePrefs {
  const r = lifePrefsSchema.safeParse(raw && typeof raw === "object" ? raw : {});
  return r.success ? r.data : DEFAULT_LIFE_PREFS;
}

// ---------------------------------------------------------------- agenda

export type AgendaSource = "event" | "class" | "assessment" | "task" | "block" | "reminder";
export type AgendaItem = {
  id: string;
  title: string;
  day: string;
  start: string | null;
  end: string | null;
  kind: string;
  source: AgendaSource;
  href?: string;
  location?: string | null;
};

export type RecurringEvent = {
  id: string;
  title: string;
  day: string;
  startTime: string | null;
  endTime: string | null;
  kind: string;
  location?: string | null;
  repeat: string;
  repeatUntil: string | null;
};

/** Expande los compromisos (con sus repeticiones) que caen entre `from` y `to` (inclusive). Tope: 400 ocurrencias. */
export function expandEvents(events: RecurringEvent[], from: string, to: string): AgendaItem[] {
  const out: AgendaItem[] = [];
  for (const e of events) {
    const until = e.repeatUntil && e.repeatUntil < to ? e.repeatUntil : to;
    const push = (day: string) =>
      out.push({
        id: `${e.id}:${day}`,
        title: e.title,
        day,
        start: e.startTime,
        end: e.endTime,
        kind: e.kind,
        source: "event",
        location: e.location ?? null,
        href: `/vida/agenda?dia=${day}`,
      });
    if (e.repeat === "none") {
      if (e.day >= from && e.day <= to) push(e.day);
      continue;
    }
    let guard = 0;
    for (let i = 0, d = e.day; d <= until && guard < 400; i++, guard++) {
      if (d >= from) push(d);
      d = e.repeat === "weekly" ? addDays(e.day, 7 * (i + 1)) : e.repeat === "biweekly" ? addDays(e.day, 14 * (i + 1)) : addMonths(e.day, i + 1);
    }
  }
  return out.sort(compareItems);
}

function compareItems(a: AgendaItem, b: AgendaItem) {
  if (a.day !== b.day) return a.day < b.day ? -1 : 1;
  if (a.start === b.start) return a.title.localeCompare(b.title);
  if (a.start === null) return -1;
  if (b.start === null) return 1;
  return a.start < b.start ? -1 : 1;
}

/** Fin efectivo: si no hay hora de fin se asume una hora. */
const endOf = (i: AgendaItem) => (i.end && i.start && i.end > i.start ? toMin(i.end) : i.start ? toMin(i.start) + 60 : 0);

export type Conflict = { a: AgendaItem; b: AgendaItem; minutes: number };

/** Compromisos con horario que se pisan el mismo día (los «todo el día» no chocan). */
export function findConflicts(items: AgendaItem[]): Conflict[] {
  const timed = items.filter((i) => i.start).sort(compareItems);
  const out: Conflict[] = [];
  for (let x = 0; x < timed.length; x++) {
    const a = timed[x] as AgendaItem;
    for (let y = x + 1; y < timed.length; y++) {
      const b = timed[y] as AgendaItem;
      if (b.day !== a.day) break;
      const overlap = Math.min(endOf(a), endOf(b)) - Math.max(toMin(a.start as string), toMin(b.start as string));
      if (overlap > 0) out.push({ a, b, minutes: overlap });
    }
  }
  return out;
}

/** Minutos ocupados dentro de la ventana [start, end), uniendo los que se pisan. */
function busyIntervals(items: AgendaItem[], start: number, end: number, buffer: number) {
  const iv = items
    .filter((i) => i.start)
    .map((i) => [Math.max(start, toMin(i.start as string) - buffer), Math.min(end, endOf(i) + buffer)] as [number, number])
    .filter(([a, b]) => b > a)
    .sort((p, q) => p[0] - q[0]);
  const merged: [number, number][] = [];
  for (const [a, b] of iv) {
    const last = merged[merged.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else merged.push([a, b]);
  }
  return merged;
}

export type Slot = { start: string; end: string; minutes: number };

/** Huecos libres del día (de al menos `minMinutes`), respetando el margen entre compromisos. Desde `fromMin` si es hoy. */
export function freeSlots(items: AgendaItem[], prefs: LifePrefs, opts: { minMinutes?: number; fromMin?: number } = {}): Slot[] {
  const min = opts.minMinutes ?? 30;
  const start = Math.max(toMin(prefs.dayStart), opts.fromMin ?? 0);
  const end = toMin(prefs.dayEnd);
  const busy = busyIntervals(items, start, end, prefs.bufferMinutes);
  const out: Slot[] = [];
  let cur = start;
  for (const [a, b] of busy) {
    if (a - cur >= min) out.push({ start: toHHMM(cur), end: toHHMM(a), minutes: a - cur });
    cur = Math.max(cur, b);
  }
  if (end - cur >= min) out.push({ start: toHHMM(cur), end: toHHMM(end), minutes: end - cur });
  return out;
}

// ---------------------------------------------------------------- tareas y carga

export type PlanTask = {
  id: string;
  title: string;
  priority: number;
  dueDate: string | null;
  dueTime?: string | null;
  estimateMinutes: number | null;
  postponeCount: number;
  spaceKind: string;
  projectName?: string | null;
};

export type LoadLevel = "liviano" | "normal" | "lleno" | "sobrecargado";
export const LOAD_LABEL: Record<LoadLevel, string> = {
  liviano: "Liviano",
  normal: "Normal",
  lleno: "Lleno",
  sobrecargado: "No entra",
};

/**
 * Carga del día: compromisos con hora (unidos, con margen) + tareas del día (estimación o el valor por defecto)
 * contra la ventana del día. Se usa el 85 % de la ventana como capacidad real (comer, trasladarse, imprevistos).
 */
export function dayLoad(items: AgendaItem[], tasks: PlanTask[], prefs: LifePrefs) {
  const start = toMin(prefs.dayStart);
  const end = toMin(prefs.dayEnd);
  const window = end - start;
  const committed = busyIntervals(items, start, end, 0).reduce((s, [a, b]) => s + (b - a), 0);
  const taskMinutes = tasks.reduce((s, t) => s + (t.estimateMinutes ?? prefs.defaultTaskMinutes), 0);
  const capacity = Math.round(window * 0.85);
  const used = committed + taskMinutes;
  const ratio = capacity > 0 ? used / capacity : 0;
  const level: LoadLevel = ratio > 1 ? "sobrecargado" : ratio >= 0.8 ? "lleno" : ratio >= 0.35 ? "normal" : "liviano";
  return {
    windowMinutes: window,
    capacityMinutes: capacity,
    committedMinutes: committed,
    taskMinutes,
    freeMinutes: Math.max(0, capacity - used),
    ratio,
    level,
  };
}

export const REASON_KINDS = ["overdue", "due_today", "due_soon", "urgent", "postponed", "assessment"] as const;
export type ReasonKind = (typeof REASON_KINDS)[number];
export type SuggestionFeedback = Partial<Record<ReasonKind, { accepted: number; dismissed: number }>>;

/**
 * Cuánto pesa cada motivo según lo que aceptaste o descartaste antes: entre −30 % y +30 %, y con pocas respuestas casi
 * no cambia (suavizado con 4 respuestas «neutras»). Así aprende sin inventar.
 */
export function feedbackFactor(fb: SuggestionFeedback | undefined, kind: ReasonKind) {
  const f = fb?.[kind];
  if (!f) return 1;
  const n = f.accepted + f.dismissed;
  const lean = (f.accepted - f.dismissed) / (n + 4);
  return 1 + Math.max(-0.3, Math.min(0.3, lean * 0.6));
}

export type PrioritySuggestion = { taskId: string; title: string; score: number; reasons: { kind: ReasonKind; text: string }[]; projectName?: string | null };

/** Prioridades sugeridas para un día, con los motivos a la vista. `assessments`: evaluaciones de los próximos días. */
export function suggestPriorities(
  tasks: PlanTask[],
  day: string,
  opts: { max: number; feedback?: SuggestionFeedback; assessments?: { title: string; date: string }[] },
): PrioritySuggestion[] {
  const fb = opts.feedback;
  const soonExam = (opts.assessments ?? []).filter((a) => a.date >= day && diffDays(a.date, day) <= 7);
  const out: PrioritySuggestion[] = [];
  for (const t of tasks) {
    const reasons: { kind: ReasonKind; text: string; points: number }[] = [];
    if (t.dueDate && t.dueDate < day) {
      const late = diffDays(day, t.dueDate);
      reasons.push({ kind: "overdue", text: late === 1 ? "Venció ayer" : `Venció hace ${late} días`, points: 40 + Math.min(late, 10) * 2 });
    } else if (t.dueDate === day) reasons.push({ kind: "due_today", text: t.dueTime ? `Vence hoy a las ${t.dueTime}` : "Vence hoy", points: 35 });
    else if (t.dueDate && diffDays(t.dueDate, day) <= 2) reasons.push({ kind: "due_soon", text: "Vence en dos días o menos", points: 15 });
    if (t.priority <= 2) reasons.push({ kind: "urgent", text: t.priority === 1 ? "Es urgente (P1)" : "Prioridad alta (P2)", points: (5 - t.priority) * 8 });
    if (t.postponeCount >= 3) reasons.push({ kind: "postponed", text: `La pospusiste ${t.postponeCount} veces`, points: 10 });
    if (t.spaceKind === "study" && soonExam.length) {
      const e = soonExam[0] as { title: string; date: string };
      reasons.push({ kind: "assessment", text: `Tenés «${e.title}» en ${diffDays(e.date, day)} días`, points: 12 });
    }
    if (!reasons.length) continue;
    const base = (5 - t.priority) * 2;
    const score = Math.round(base + reasons.reduce((s, r) => s + r.points * feedbackFactor(fb, r.kind), 0));
    out.push({ taskId: t.id, title: t.title, score, projectName: t.projectName, reasons: reasons.map(({ kind, text }) => ({ kind, text })) });
  }
  return out.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title)).slice(0, opts.max);
}

/** Tareas que venís pateando (2 o más veces), con qué hacer: nunca «esforzate más». */
export function postponedReport(tasks: PlanTask[]) {
  return tasks
    .filter((t) => t.postponeCount >= 2)
    .sort((a, b) => b.postponeCount - a.postponeCount)
    .map((t) => ({
      ...t,
      advice:
        t.postponeCount >= 5
          ? "Ya la pateaste muchas veces: ¿la necesitás de verdad? Soltarla también es decidir."
          : t.estimateMinutes && t.estimateMinutes > 60
            ? "Parece grande: partila en un primer paso de 15 minutos."
            : t.priority >= 3
              ? "Es de prioridad normal o baja: decidí si la delegás, la agendás o la soltás."
              : "Reservale un hueco concreto en la agenda en vez de dejarla «para cuando pueda».",
    }));
}

// ---------------------------------------------------------------- semana

export type WeekDayInput = { day: string; items: AgendaItem[]; tasks: PlanTask[] };
export type TaskMove = { taskId: string; title: string; from: string; to: string; reason: string };

/** Lunes de la semana de `day`. */
export const mondayOf = (day: string) => addDays(day, -((dayOfWeek(day) + 6) % 7));

/**
 * Plan de la semana: carga por día, choques, días de descanso pisados y movimientos sugeridos de tareas sin horario
 * desde los días que no entran hacia los más livianos (antes de su vencimiento si se puede; después solo si es de
 * prioridad normal o baja). Nada se mueve solo: son sugerencias.
 */
export function planWeek(days: WeekDayInput[], prefs: LifePrefs, today: string) {
  const rest = new Set(prefs.restDays);
  const loads = new Map(days.map((d) => [d.day, dayLoad(d.items, d.tasks, prefs)]));
  const extra = new Map<string, number>();
  const used = (day: string) => {
    const l = loads.get(day);
    return l ? l.committedMinutes + l.taskMinutes + (extra.get(day) ?? 0) : 0;
  };
  const cap = (day: string) => loads.get(day)?.capacityMinutes ?? 0;
  const moves: TaskMove[] = [];
  for (const d of days) {
    if (d.day < today) continue;
    let over = used(d.day) - cap(d.day);
    if (over <= 0) continue;
    const movable = d.tasks
      .filter((t) => !t.dueTime && t.priority >= 2)
      .sort((a, b) => b.priority - a.priority || (b.estimateMinutes ?? 0) - (a.estimateMinutes ?? 0));
    for (const t of movable) {
      if (over <= 0) break;
      const mins = t.estimateMinutes ?? prefs.defaultTaskMinutes;
      const candidates = days
        .filter((x) => x.day !== d.day && x.day >= today && !rest.has(dayOfWeek(x.day)))
        .filter((x) => x.day < d.day || t.priority >= 3)
        .filter((x) => used(x.day) + mins <= cap(x.day) * 0.8)
        .sort((x, y) => used(x.day) - used(y.day));
      const to = candidates[0];
      if (!to) continue;
      moves.push({
        taskId: t.id,
        title: t.title,
        from: d.day,
        to: to.day,
        reason: to.day < d.day ? "Adelantarla a un día más liviano" : "Es de prioridad normal o baja: pasarla a un día con lugar",
      });
      extra.set(to.day, (extra.get(to.day) ?? 0) + mins);
      extra.set(d.day, (extra.get(d.day) ?? 0) - mins);
      over -= mins;
    }
  }
  const summary = days.map((d) => {
    const l = loads.get(d.day) as ReturnType<typeof dayLoad>;
    const isRest = rest.has(dayOfWeek(d.day));
    const restBroken = isRest && (d.tasks.length > 0 || d.items.some((i) => i.source !== "event" || ["work", "study", "errand"].includes(i.kind)));
    return { day: d.day, load: l, conflicts: findConflicts(d.items), isRest, restBroken, tasks: d.tasks.length, items: d.items.length };
  });
  const advice: string[] = [];
  const overloaded = summary.filter((s) => s.load.level === "sobrecargado" && s.day >= today);
  if (overloaded.length >= 3)
    advice.push("Tres días o más no entran: la semana tiene más de lo que se puede hacer bien. Elegí qué soltar o posponer, no qué apretar.");
  if (!summary.some((s) => s.load.level === "liviano"))
    advice.push("No hay ningún día liviano: reservate al menos medio día sin compromisos para descansar o hacer algo que disfrutes.");
  const broken = summary.filter((s) => s.restBroken && s.day >= today);
  if (broken.length) advice.push("Tu día de descanso tiene tareas o compromisos de trabajo: ¿se pueden mover?");
  if (summary.some((s) => s.conflicts.length && s.day >= today)) advice.push("Hay compromisos que se pisan: resolvelos antes de que llegue el día.");
  return { days: summary, moves, advice };
}

// ---------------------------------------------------------------- tiempo

export type TimeEntryLite = { date: string; minutes: number; spaceKind: string; label: string };

/** «¿En qué se me va el tiempo?»: reparto por espacio y lo que más tiempo llevó, últimas 4 semanas contra las 4 previas. */
export function timeBreakdown(entries: TimeEntryLite[], today: string) {
  const from = addDays(today, -27);
  const prevFrom = addDays(today, -55);
  const cur = entries.filter((e) => e.date >= from && e.date <= today);
  const prev = entries.filter((e) => e.date >= prevFrom && e.date < from);
  const sum = (xs: TimeEntryLite[]) => xs.reduce((s, e) => s + e.minutes, 0);
  const by = (xs: TimeEntryLite[], key: (e: TimeEntryLite) => string) => {
    const m = new Map<string, number>();
    for (const e of xs) m.set(key(e), (m.get(key(e)) ?? 0) + e.minutes);
    return m;
  };
  const total = sum(cur);
  const prevBy = by(prev, (e) => e.label);
  const top = [...by(cur, (e) => e.label)]
    .map(([label, minutes]) => ({ label, minutes, share: total ? minutes / total : 0, change: prevBy.has(label) ? minutes - (prevBy.get(label) ?? 0) : null }))
    .sort((a, b) => b.minutes - a.minutes)
    .slice(0, 6);
  const spaces = [...by(cur, (e) => e.spaceKind)]
    .map(([kind, minutes]) => ({ kind, minutes, share: total ? minutes / total : 0 }))
    .sort((a, b) => b.minutes - a.minutes);
  return { totalMinutes: total, previousMinutes: sum(prev), days: new Set(cur.map((e) => e.date)).size, top, spaces };
}
