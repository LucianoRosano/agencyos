import { addDays, diffDays } from "./dates";

/**
 * Aprender (docs/22 fase 4): repaso espaciado (SM-2, como Anki), simulacros con tus propias preguntas, errores que se
 * repiten y qué repasar. Puro, sin IA y sin costo.
 */

export const GRADES = ["again", "hard", "good", "easy"] as const;
export type Grade = (typeof GRADES)[number];
export const GRADE_LABEL: Record<Grade, string> = { again: "No me salió", hard: "Me costó", good: "Bien", easy: "Fácil" };

export const MIN_EASE = 1.3;
export const MAX_INTERVAL = 365;

export type CardState = { ease: number; intervalDays: number; reps: number; lapses: number };
export type CardNext = CardState & { dueOn: string };

/**
 * Próximo repaso según la respuesta (SM-2 con cuatro botones):
 * - «No me salió»: vuelve mañana, cuenta como olvido y baja la facilidad.
 * - «Me costó»: un poco más de tiempo que la vez anterior.
 * - «Bien»: 1 día, 3 días y después el intervalo por la facilidad.
 * - «Fácil»: salta más lejos y sube la facilidad.
 * Si hay un examen cerca (`before`), el repaso nunca queda después del día anterior al examen.
 */
export function scheduleCard(card: CardState, grade: Grade, today: string, before?: string | null): CardNext {
  let { ease, intervalDays, reps, lapses } = card;
  if (grade === "again") {
    reps = 0;
    lapses += 1;
    ease = Math.max(MIN_EASE, ease - 0.2);
    intervalDays = 1;
  } else if (grade === "hard") {
    ease = Math.max(MIN_EASE, ease - 0.15);
    intervalDays = Math.max(1, Math.round(Math.max(1, intervalDays) * 1.2));
    reps += 1;
  } else if (grade === "good") {
    intervalDays = reps === 0 ? 1 : reps === 1 ? 3 : Math.round(Math.max(1, intervalDays) * ease);
    reps += 1;
  } else {
    intervalDays = reps === 0 ? 4 : Math.round(Math.max(1, intervalDays) * ease * 1.3);
    ease += 0.15;
    reps += 1;
  }
  intervalDays = Math.min(MAX_INTERVAL, Math.max(1, intervalDays));
  let dueOn = addDays(today, intervalDays);
  if (before && before > addDays(today, 1) && dueOn >= before) dueOn = addDays(before, -1);
  return { ease: Math.round(ease * 100) / 100, intervalDays, reps, lapses, dueOn };
}

/** Una tarjeta «cuesta» si la olvidaste 3 veces o más, o su facilidad tocó el piso. */
export const isWeak = (c: Pick<CardState, "lapses" | "ease">) => c.lapses >= 3 || c.ease <= MIN_EASE;

/** PRNG determinístico (mulberry32) para que un simulacro elegido no cambie al recargar. */
function rng(seed: string) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Preguntas de un simulacro: la mitad (redondeando hacia arriba) entre las que más te cuestan, el resto al azar,
 * todo mezclado. Con la misma semilla, siempre las mismas.
 */
export function pickExam<T extends { id: string; lapses: number; ease: number }>(cards: T[], n: number, seed: string): T[] {
  const r = rng(seed);
  const size = Math.min(n, cards.length);
  const hardest = [...cards].sort((a, b) => b.lapses - a.lapses || a.ease - b.ease).filter((c) => c.lapses > 0 || c.ease < 2.5);
  const chosen = hardest.slice(0, Math.ceil(size / 2));
  const rest = cards.filter((c) => !chosen.includes(c));
  while (chosen.length < size && rest.length) chosen.push(rest.splice(Math.floor(r() * rest.length), 1)[0] as T);
  for (let i = chosen.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [chosen[i], chosen[j]] = [chosen[j] as T, chosen[i] as T];
  }
  return chosen;
}

export const examScore = (answers: { correct: boolean }[]) =>
  answers.length ? Math.round((answers.filter((a) => a.correct).length / answers.length) * 100) : null;

// --- Errores ---
export const MISTAKE_CAUSES = ["concepto", "memoria", "calculo", "consigna", "distraccion", "tiempo", "otro"] as const;
export type MistakeCause = (typeof MISTAKE_CAUSES)[number];
export const MISTAKE_CAUSE_LABEL: Record<MistakeCause, string> = {
  concepto: "No entendía el tema",
  memoria: "Me lo olvidé",
  calculo: "Error de cuentas",
  consigna: "Leí mal la consigna",
  distraccion: "Distracción",
  tiempo: "Me faltó tiempo",
  otro: "Otro",
};
/** Qué hacer cuando un mismo tipo de error se repite (consejo general, no una receta). */
export const MISTAKE_ADVICE: Record<MistakeCause, string> = {
  concepto: "Volvé a la teoría de esa unidad antes de seguir con ejercicios.",
  memoria: "Pasalo a tarjetas: repasarlo seguido es lo que lo fija.",
  calculo: "Revisá cada cuenta al terminar y anotá los pasos intermedios.",
  consigna: "Subrayá qué te piden antes de empezar y releelo al final.",
  distraccion: "Hacé las prácticas sin el celular cerca y en bloques cortos de foco.",
  tiempo: "Practicá con tiempo medido (simulacros) para conocer tu ritmo.",
  otro: "Mirá juntos los errores de esta lista: suele haber algo en común.",
};

export type MistakeLite = { unitId: string | null; unitTitle?: string | null; cause: MistakeCause; occurredOn: string; resolved: boolean };
export type RepeatedMistake = { cause: MistakeCause; unitId: string | null; unitTitle: string | null; count: number; last: string; advice: string };

/** Errores que se repiten: 2 o más sin resolver con la misma causa (y en la misma unidad, si tienen). */
export function repeatedMistakes(list: MistakeLite[]): RepeatedMistake[] {
  const groups = new Map<string, RepeatedMistake>();
  for (const m of list) {
    if (m.resolved) continue;
    const key = `${m.cause}|${m.unitId ?? ""}`;
    const g = groups.get(key);
    if (g) {
      g.count += 1;
      if (m.occurredOn > g.last) g.last = m.occurredOn;
    } else groups.set(key, { cause: m.cause, unitId: m.unitId, unitTitle: m.unitTitle ?? null, count: 1, last: m.occurredOn, advice: MISTAKE_ADVICE[m.cause] });
  }
  return [...groups.values()].filter((g) => g.count >= 2).sort((a, b) => b.count - a.count || b.last.localeCompare(a.last));
}

// --- Qué repasar ---
export type UnitLite = { id: string; title: string; status: "pending" | "studying" | "done" };
export type CardLite = { unitId: string | null; dueOn: string; reps: number; lapses: number; ease: number; suspended: boolean };
export type ReviewLite = { unitId: string | null; correct: boolean; day: string };
export type StudyTip = { kind: "due" | "weak" | "unit" | "exam" | "mistake" | "new"; text: string; unitId?: string | null };

/** Retención de los últimos 30 días: % de respuestas correctas. Hace falta un mínimo de 10 para mostrarla. */
export const RETENTION_MIN = 10;
export function retention(reviews: ReviewLite[], today: string, days = 30) {
  const recent = reviews.filter((r) => diffDays(today, r.day) < days);
  return { n: recent.length, pct: recent.length >= RETENTION_MIN ? Math.round((recent.filter((r) => r.correct).length / recent.length) * 100) : null };
}

/**
 * Qué repasar, en orden: lo vencido, lo que más cuesta, la unidad con peor retención (con 5 respuestas o más),
 * lo que todavía no estudiaste si se acerca el examen y los errores que se repiten.
 */
export function studyTips(input: {
  today: string;
  units: UnitLite[];
  cards: CardLite[];
  reviews: ReviewLite[];
  repeated: RepeatedMistake[];
  nextExam?: { date: string; title: string } | null;
}): StudyTip[] {
  const { today, units, cards, reviews, repeated, nextExam } = input;
  const tips: StudyTip[] = [];
  const active = cards.filter((c) => !c.suspended);
  const due = active.filter((c) => c.dueOn <= today);
  const fresh = due.filter((c) => c.reps === 0 && c.lapses === 0).length;
  if (due.length) {
    const old = due.length - fresh;
    tips.push({
      kind: "due",
      text: `${due.length} ${due.length === 1 ? "tarjeta para repasar hoy" : "tarjetas para repasar hoy"}${fresh && old ? ` (${fresh} nuevas)` : fresh ? " (nuevas)" : ""}.`,
    });
  }
  const weak = active.filter(isWeak).length;
  if (weak)
    tips.push({
      kind: "weak",
      text: `${weak} ${weak === 1 ? "tarjeta te cuesta" : "tarjetas te cuestan"} (las olvidaste 3 veces o más): conviene reescribirlas o partirlas.`,
    });
  const byUnit = new Map<string, { ok: number; n: number }>();
  for (const r of reviews) {
    if (!r.unitId || diffDays(today, r.day) >= 30) continue;
    const s = byUnit.get(r.unitId) ?? { ok: 0, n: 0 };
    s.n += 1;
    if (r.correct) s.ok += 1;
    byUnit.set(r.unitId, s);
  }
  const worst = [...byUnit.entries()].filter(([, s]) => s.n >= 5).sort((a, b) => a[1].ok / a[1].n - b[1].ok / b[1].n)[0];
  if (worst && worst[1].ok / worst[1].n < 0.7) {
    const u = units.find((x) => x.id === worst[0]);
    if (u)
      tips.push({
        kind: "unit",
        unitId: u.id,
        text: `«${u.title}»: acertás ${Math.round((worst[1].ok / worst[1].n) * 100)} % (${worst[1].n} respuestas). Es la unidad más floja.`,
      });
  }
  if (nextExam && nextExam.date >= today) {
    const left = diffDays(nextExam.date, today);
    const pending = units.filter((u) => u.status === "pending");
    if (left <= 21 && pending.length)
      tips.push({
        kind: "exam",
        text: `${nextExam.title} en ${left === 0 ? "hoy" : left === 1 ? "1 día" : `${left} días`} y ${pending.length === 1 ? "queda 1 unidad sin empezar" : `quedan ${pending.length} unidades sin empezar`}: ${pending
          .slice(0, 3)
          .map((u) => `«${u.title}»`)
          .join(", ")}.`,
      });
  }
  for (const r of repeated.slice(0, 2))
    tips.push({
      kind: "mistake",
      unitId: r.unitId,
      text: `${MISTAKE_CAUSE_LABEL[r.cause]} ×${r.count}${r.unitTitle ? ` en «${r.unitTitle}»` : ""}. ${r.advice}`,
    });
  if (!cards.length && units.length) tips.push({ kind: "new", text: "Todavía no hay tarjetas: sumá preguntas de cada unidad para repasarlas con tiempo." });
  return tips;
}

// --- Habilidades ---
export const SKILL_LEVELS = ["Sin empezar", "Principiante", "Básico", "Intermedio", "Avanzado", "Experto"] as const;
export const RESOURCE_KINDS = ["curso", "libro", "video", "articulo", "practica", "otro"] as const;
export type ResourceKind = (typeof RESOURCE_KINDS)[number];
export const RESOURCE_KIND_LABEL: Record<ResourceKind, string> = {
  curso: "Curso",
  libro: "Libro",
  video: "Video",
  articulo: "Artículo",
  practica: "Práctica",
  otro: "Otro",
};
export const SKILL_STATUS_LABEL = { active: "Aprendiendo", paused: "En pausa", done: "Lograda" } as const;
export const UNIT_STATUS_LABEL = { pending: "Sin empezar", studying: "Estudiando", done: "Lista" } as const;

/** Avance de un plan: pasos hechos sobre el total (null sin pasos). */
export const planProgress = (steps: { done: boolean }[]) => (steps.length ? Math.round((steps.filter((s) => s.done).length / steps.length) * 100) : null);

/** Días sin practicar (desde la última práctica o repaso); null si nunca. */
export const daysSince = (day: string | null | undefined, today: string) => (day ? Math.max(0, diffDays(today, day)) : null);
