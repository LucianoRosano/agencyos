/**
 * Desarrollo personal (docs/22 · Fase 3): preguntas para reflexionar, patrones entre ánimo, energía, hábitos y
 * días, y calibración de tus decisiones. Funciones puras, sin IA y sin costo.
 *
 * Honestidad: los patrones son asociaciones, no causas. Con pocos datos no se muestra nada (mínimo 14 días con
 * ánimo anotado y al menos 5 días en cada lado de una comparación).
 */
import { addDays, dayOfWeek, diffDays } from "./dates";

// ---------------------------------------------------------------- preguntas

export const JOURNAL_KINDS = ["free", "reflection", "gratitude", "lesson"] as const;
export type JournalKind = (typeof JOURNAL_KINDS)[number];
export const JOURNAL_KIND_LABEL: Record<JournalKind, string> = {
  free: "Libre",
  reflection: "Reflexión",
  gratitude: "Gratitud",
  lesson: "Aprendizaje",
};

/** Preguntas para reflexionar. Una por día, siempre la misma ese día (no cambia al recargar). */
export const REFLECTION_PROMPTS = [
  "¿Qué te dio energía hoy y qué te la sacó?",
  "¿Qué hiciste hoy que tu yo de dentro de un año te agradecería?",
  "¿Qué estás postergando y qué es lo que realmente te frena?",
  "¿Con quién te gustaría pasar más tiempo y qué lo impide?",
  "¿Qué te preocupa? ¿Qué parte depende de vos?",
  "¿Qué dijiste que sí y en realidad querías decir que no?",
  "¿Qué aprendiste de un error reciente?",
  "¿Qué cosa chica te hizo bien esta semana?",
  "Si mañana fuera un día ideal pero posible, ¿cómo sería?",
  "¿Qué hábito te está ayudando y cuál te está costando más de lo que da?",
  "¿En qué gastaste tiempo que no volverías a gastar?",
  "¿Qué conversación pendiente tenés?",
  "¿Qué te gustaría aprender si no hubiera apuro?",
  "¿Cuándo te sentiste vos mismo esta semana?",
  "¿Qué estás cargando que podrías soltar o pedir ayuda?",
  "¿Qué te enorgullece de cómo manejaste algo difícil?",
  "¿Cómo está tu cuerpo hoy? ¿Qué te pide?",
  "¿Qué decisión estás evitando? ¿Qué pasaría si la tomaras?",
  "¿Qué te hizo reír o disfrutar últimamente?",
  "¿A quién podrías agradecerle algo esta semana?",
  "¿Qué expectativa sobre vos mismo podrías aflojar?",
  "¿Qué te gustaría que fuera distinto dentro de tres meses? ¿Cuál es el primer paso chico?",
  "¿Qué te sacó de foco hoy y cómo podrías protegerte de eso?",
  "¿Qué parte de tu rutina disfrutás de verdad?",
  "¿Qué consejo te darías si fueras un amigo mirando tu semana?",
  "¿Qué es suficiente para vos hoy?",
  "¿Qué te dio miedo y lo hiciste igual?",
  "¿Qué cosa nueva probaste o querés probar?",
] as const;

export const GRATITUDE_PROMPT = "Tres cosas, por chicas que sean, que hoy agradecés.";
export const LESSON_PROMPT = "¿Qué aprendiste hoy (de algo que salió bien o mal)?";

/** Pregunta del día: determinista por fecha. */
export function promptFor(day: string): string {
  const n = Math.abs(diffDays(day, "2024-01-01"));
  return REFLECTION_PROMPTS[n % REFLECTION_PROMPTS.length] as string;
}

/** «trabajo, Familia , trabajo» → ["trabajo", "familia"]: minúsculas, sin repetidos, máximo 8. */
export function parseTags(raw: string | string[] | null | undefined): string[] {
  const parts = Array.isArray(raw) ? raw : String(raw ?? "").split(/[,#\n]/);
  const out: string[] = [];
  for (const p of parts) {
    const t = p.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 30);
    if (t && !out.includes(t)) out.push(t);
    if (out.length >= 8) break;
  }
  return out;
}

// ---------------------------------------------------------------- patrones

/** Un día con lo que se sabe de él. `mood` = ánimo del diario (promedio del día) o, si no hay, cómo calificaste el día. */
export type DaySignal = {
  day: string;
  mood: number | null;
  energy: number | null;
  /** Nombres de los hábitos cumplidos ese día. */
  habitsDone: string[];
  /** Hábitos que tocaban ese día (para comparar solo días en que el hábito estaba programado). */
  habitsDue: string[];
  /** Proporción de prioridades hechas (0–1) si hubo plan del día. */
  prioritiesDone: number | null;
  /** Minutos de foco o de horas registradas ese día. */
  focusMinutes: number;
  tags: string[];
};

export const PATTERN_MIN_DAYS = 14;
export const PATTERN_MIN_GROUP = 5;
const WEEKDAY = ["domingos", "lunes", "martes", "miércoles", "jueves", "viernes", "sábados"];

const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
const r1 = (x: number) => Math.round(x * 10) / 10;
const fmt = (x: number) => String(r1(x)).replace(".", ",");

export type Comparison = { label: string; withAvg: number; withoutAvg: number; nWith: number; nWithout: number; diff: number };
export type PatternReport = {
  /** Días con ánimo anotado en la ventana. */
  n: number;
  needed: number;
  enough: boolean;
  moodAvg: number | null;
  energyAvg: number | null;
  /** Ánimo de los últimos 14 días frente a los 14 anteriores (si hay ≥ 5 en cada uno). */
  trend: { recent: number; previous: number; diff: number } | null;
  /** Ánimo promedio por día de la semana (solo los que tienen ≥ 3 días). */
  byWeekday: { weekday: number; avg: number; n: number }[];
  habits: Comparison[];
  tags: Comparison[];
  priorities: Comparison | null;
  focus: Comparison | null;
  energyMood: Comparison | null;
  insights: string[];
};

function compare<T extends { mood: number }>(label: string, days: T[], pred: (d: T) => boolean | null): Comparison | null {
  const yes: number[] = [];
  const no: number[] = [];
  for (const d of days) {
    const p = pred(d);
    if (p === null) continue;
    (p ? yes : no).push(d.mood);
  }
  if (yes.length < PATTERN_MIN_GROUP || no.length < PATTERN_MIN_GROUP) return null;
  const w = avg(yes) as number;
  const wo = avg(no) as number;
  return { label, withAvg: r1(w), withoutAvg: r1(wo), nWith: yes.length, nWithout: no.length, diff: r1(w - wo) };
}

/**
 * Patrones de los últimos `windowDays` días hasta `today`. Diferencias menores a medio punto (en escala 1–5) no se
 * informan: son ruido.
 */
export function moodPatterns(signals: DaySignal[], today: string, windowDays = 90): PatternReport {
  const from = addDays(today, -(windowDays - 1));
  const inWin = signals.filter((s) => s.day >= from && s.day <= today);
  const withMood = inWin.filter((s): s is DaySignal & { mood: number } => s.mood !== null);
  const n = withMood.length;
  const enough = n >= PATTERN_MIN_DAYS;
  const energies = inWin.map((s) => s.energy).filter((e): e is number => e !== null);
  const base: PatternReport = {
    n,
    needed: PATTERN_MIN_DAYS,
    enough,
    moodAvg: n ? r1(avg(withMood.map((s) => s.mood)) as number) : null,
    energyAvg: energies.length ? r1(avg(energies) as number) : null,
    trend: null,
    byWeekday: [],
    habits: [],
    tags: [],
    priorities: null,
    focus: null,
    energyMood: null,
    insights: [],
  };
  if (!enough) return base;

  const recent = withMood.filter((s) => s.day > addDays(today, -14)).map((s) => s.mood);
  const previous = withMood.filter((s) => s.day <= addDays(today, -14) && s.day > addDays(today, -28)).map((s) => s.mood);
  if (recent.length >= PATTERN_MIN_GROUP && previous.length >= PATTERN_MIN_GROUP) {
    const a = avg(recent) as number;
    const b = avg(previous) as number;
    base.trend = { recent: r1(a), previous: r1(b), diff: r1(a - b) };
  }

  const wd = new Map<number, number[]>();
  for (const s of withMood) {
    const k = dayOfWeek(s.day);
    wd.set(k, [...(wd.get(k) ?? []), s.mood]);
  }
  base.byWeekday = [...wd]
    .filter(([, xs]) => xs.length >= 3)
    .map(([weekday, xs]) => ({ weekday, avg: r1(avg(xs) as number), n: xs.length }))
    .sort((a, b) => ((a.weekday + 6) % 7) - ((b.weekday + 6) % 7));

  const habitNames = [...new Set(withMood.flatMap((s) => s.habitsDue))];
  base.habits = habitNames
    .map((h) => compare(h, withMood, (d) => (d.habitsDue.includes(h) ? d.habitsDone.includes(h) : null)))
    .filter((c): c is Comparison => c !== null && Math.abs(c.diff) >= 0.5)
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))
    .slice(0, 5);

  const tagNames = [...new Set(withMood.flatMap((s) => s.tags))];
  base.tags = tagNames
    .map((t) => compare(t, withMood, (d) => d.tags.includes(t)))
    .filter((c): c is Comparison => c !== null && Math.abs(c.diff) >= 0.5)
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))
    .slice(0, 5);

  const pri = compare("prioridades", withMood, (d) => (d.prioritiesDone === null ? null : d.prioritiesDone >= 0.67));
  base.priorities = pri && Math.abs(pri.diff) >= 0.5 ? pri : null;
  const foc = compare("foco", withMood, (d) => d.focusMinutes >= 60);
  base.focus = foc && Math.abs(foc.diff) >= 0.5 ? foc : null;
  const en = compare("energía", withMood, (d) => (d.energy === null ? null : d.energy >= 4));
  base.energyMood = en && Math.abs(en.diff) >= 0.5 ? en : null;

  const ins: string[] = [];
  if (base.trend && Math.abs(base.trend.diff) >= 0.5)
    ins.push(
      base.trend.diff > 0
        ? `Las últimas dos semanas tu ánimo subió (${fmt(base.trend.previous)} → ${fmt(base.trend.recent)}). Vale la pena mirar qué cambió.`
        : `Las últimas dos semanas tu ánimo bajó (${fmt(base.trend.previous)} → ${fmt(base.trend.recent)}). No es para alarmarse, pero sí para mirar qué cambió y cuidarte.`,
    );
  for (const h of base.habits.slice(0, 3))
    ins.push(`Los días que hiciste «${h.label}» tu ánimo promedio fue ${fmt(h.withAvg)}; los que no, ${fmt(h.withoutAvg)} (${h.nWith} y ${h.nWithout} días).`);
  for (const t of base.tags.slice(0, 2)) ins.push(`Los días con la etiqueta «${t.label}» tu ánimo fue ${fmt(t.withAvg)} contra ${fmt(t.withoutAvg)} el resto.`);
  if (base.priorities)
    ins.push(
      `Cuando cumplís tus prioridades tu ánimo es ${fmt(base.priorities.withAvg)}; cuando no, ${fmt(base.priorities.withoutAvg)}. Puede ser que pocas y alcanzables te sienten mejor.`,
    );
  if (base.byWeekday.length >= 4) {
    const lo = base.byWeekday.reduce((a, b) => (b.avg < a.avg ? b : a));
    const hi = base.byWeekday.reduce((a, b) => (b.avg > a.avg ? b : a));
    if (hi.avg - lo.avg >= 0.7)
      ins.push(`Los ${WEEKDAY[lo.weekday]} suelen ser tus días más flojos (${fmt(lo.avg)}); los ${WEEKDAY[hi.weekday]}, los mejores (${fmt(hi.avg)}).`);
  }
  if (!ins.length) ins.push("Con lo anotado no aparece ninguna diferencia clara. Eso también es información: seguí anotando y en unas semanas se ve más.");
  base.insights = ins;
  return base;
}

// ---------------------------------------------------------------- decisiones

export const DECISION_STATUS_LABEL = { open: "Pensándola", decided: "Decidida", reviewed: "Revisada" } as const;
export const OUTCOME_LABEL: Record<number, string> = {
  1: "Mucho peor de lo que esperaba",
  2: "Peor de lo que esperaba",
  3: "Como esperaba",
  4: "Mejor de lo que esperaba",
  5: "Mucho mejor de lo que esperaba",
};
export const CONFIDENCE_LABEL: Record<number, string> = {
  1: "Nada seguro",
  2: "Poco seguro",
  3: "Más o menos",
  4: "Bastante seguro",
  5: "Muy seguro",
};

export type ReviewedDecision = { confidence: number | null; outcomeRating: number | null };

/**
 * ¿Tu seguridad al decidir se corresponde con cómo salen las cosas? Necesita al menos 5 decisiones revisadas.
 */
export function decisionCalibration(ds: ReviewedDecision[]) {
  const rows = ds.filter((d): d is { confidence: number; outcomeRating: number } => d.confidence !== null && d.outcomeRating !== null);
  const n = rows.length;
  if (n < 5) return { n, needed: 5, enough: false as const };
  const sure = rows.filter((r) => r.confidence >= 4);
  const unsure = rows.filter((r) => r.confidence <= 2);
  const asExpected = rows.filter((r) => r.outcomeRating >= 3).length;
  const sureAvg = sure.length ? r1(avg(sure.map((r) => r.outcomeRating)) as number) : null;
  const unsureAvg = unsure.length ? r1(avg(unsure.map((r) => r.outcomeRating)) as number) : null;
  let insight: string;
  if (sureAvg !== null && sure.length >= 3 && sureAvg < 3)
    insight = "Cuando estás muy seguro, las cosas suelen salir peor de lo que esperabas. Antes de decidir rápido, buscá una opinión que te contradiga.";
  else if (unsureAvg !== null && unsure.length >= 3 && unsureAvg >= 3.5)
    insight = "Aun cuando dudás, te suele ir bien: quizás podés confiar un poco más en tu criterio y decidir antes.";
  else if (asExpected / n >= 0.7) insight = "La mayoría de tus decisiones salieron como esperabas o mejor.";
  else insight = "Varias decisiones salieron peor de lo esperado. Mirá las lecciones que anotaste: suele haber un patrón.";
  return { n, needed: 5, enough: true as const, asExpected, sure: sure.length, sureAvg, unsure: unsure.length, unsureAvg, insight };
}
