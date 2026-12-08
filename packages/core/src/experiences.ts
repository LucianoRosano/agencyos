import { addDays, dayOfWeek } from "./dates";

/**
 * Experiencias (docs/22 · fase 8): lugares y actividades que querés hacer, viajes y recuerdos. Funciones puras:
 * qué te gusta según lo que ya hiciste y puntuaste, presupuesto de un viaje y recomendaciones según tus días
 * livianos, la plata que separaste para salidas y tus gustos. Nunca inventa: sin datos, lo dice.
 */

export const EXP_KINDS = ["food", "outdoors", "culture", "show", "sport", "learning", "social", "getaway", "other"] as const;
export type ExpKind = (typeof EXP_KINDS)[number];
export const EXP_KIND_LABEL: Record<ExpKind, string> = {
  food: "Comer o tomar algo",
  outdoors: "Aire libre",
  culture: "Cultura (museo, muestra, cine)",
  show: "Show o evento",
  sport: "Deporte o aventura",
  learning: "Taller o curso corto",
  social: "Con amigos o familia",
  getaway: "Escapada de un día",
  other: "Otra",
};

export const EXP_STATUS = ["wish", "planned", "done", "dropped"] as const;
export type ExpStatus = (typeof EXP_STATUS)[number];
export const EXP_STATUS_LABEL: Record<ExpStatus, string> = { wish: "Quiero hacerlo", planned: "Con fecha", done: "Hecho", dropped: "Descartado" };

export const TRIP_STATUS = ["idea", "planning", "booked", "done", "cancelled"] as const;
export type TripStatus = (typeof TRIP_STATUS)[number];
export const TRIP_STATUS_LABEL: Record<TripStatus, string> = {
  idea: "Idea",
  planning: "Armándolo",
  booked: "Reservado",
  done: "Hecho",
  cancelled: "Cancelado",
};

export const TRIP_COST_KINDS = ["transport", "lodging", "food", "activities", "other"] as const;
export type TripCostKind = (typeof TRIP_COST_KINDS)[number];
export const TRIP_COST_LABEL: Record<TripCostKind, string> = {
  transport: "Traslados",
  lodging: "Alojamiento",
  food: "Comida",
  activities: "Actividades",
  other: "Otros",
};

/** Duración aproximada para saber si entra en un hueco. */
export const EXP_DURATIONS = [60, 120, 180, 240, 480] as const;
export const EXP_DURATION_LABEL: Record<number, string> = { 60: "1 hora", 120: "2 horas", 180: "3 horas", 240: "Medio día", 480: "Día entero" };

export type TripCost = { id: string; concept: string; kind: TripCostKind; amount: string; paid: boolean };
export type TripStop = { id: string; day: string | null; text: string };
export type TripCheck = { id: string; text: string; done: boolean };

// ---------------------------------------------------------------- gustos

export type DoneExp = { kind: string; rating: number | null; cost: number | null; doneOn: string | null };

/**
 * Qué te gusta, mirando solo lo que hiciste y puntuaste (1 a 5). Un tipo cuenta como «te gusta» con al menos
 * 2 puntuados y promedio ≥ 4; «no tanto» con al menos 2 y promedio ≤ 2,5. Con menos de 3 puntuados no se afirma nada.
 */
export function tasteProfile(done: DoneExp[]) {
  const rated = done.filter((d) => d.rating !== null);
  const byKind = new Map<string, number[]>();
  for (const d of rated) byKind.set(d.kind, [...(byKind.get(d.kind) ?? []), d.rating as number]);
  const kinds = [...byKind].map(([kind, rs]) => ({ kind, n: rs.length, avg: rs.reduce((s, r) => s + r, 0) / rs.length }));
  const enough = rated.length >= 3;
  return {
    rated: rated.length,
    enough,
    liked: enough ? kinds.filter((k) => k.n >= 2 && k.avg >= 4).sort((a, b) => b.avg - a.avg) : [],
    disliked: enough ? kinds.filter((k) => k.n >= 2 && k.avg <= 2.5) : [],
  };
}

// ---------------------------------------------------------------- tiempo libre

export type FreeDay = { day: string; freeMinutes: number; isRest: boolean; level: string };

/** Días que sirven para algo que disfrutes: livianos o de descanso, con al menos 2 h libres. */
export function goodDays(days: FreeDay[], today: string) {
  return days.filter((d) => d.day >= today && d.freeMinutes >= 120 && (d.isRest || d.level === "liviano" || d.level === "normal"));
}

// ---------------------------------------------------------------- recomendaciones

export type Wish = {
  id: string;
  title: string;
  kind: string;
  cost: number | null;
  durationMinutes: number | null;
  createdOn: string;
};

export type ExpRecommendation = { id: string; title: string; score: number; day: string | null; reasons: string[] };

/**
 * Qué hacer en los próximos días. Suma por: entra en un día libre (+3), entra en la plata para salidas (+2),
 * es de un tipo que te gusta (+2), lo venís postergando más de 60 días (+1); resta si es de un tipo que no te
 * gustó (−2). Lo que no entra en la plata disponible queda afuera. Sin días buenos, recomienda igual pero lo dice.
 */
export function recommendExperiences(
  wishes: Wish[],
  opts: { days: FreeDay[]; today: string; leisureLeft: number | null; taste: ReturnType<typeof tasteProfile> },
): ExpRecommendation[] {
  const good = goodDays(opts.days, opts.today);
  const liked = new Set(opts.taste.liked.map((k) => k.kind));
  const disliked = new Set(opts.taste.disliked.map((k) => k.kind));
  const out: ExpRecommendation[] = [];
  for (const w of wishes) {
    const reasons: string[] = [];
    let score = 0;
    if (opts.leisureLeft !== null && w.cost !== null && w.cost > opts.leisureLeft) continue;
    const need = w.durationMinutes ?? 120;
    const day = good.find((d) => d.freeMinutes >= need) ?? null;
    if (day) {
      score += 3;
      const when = day.day === opts.today ? "hoy" : `el ${dayName(day.day)}`;
      reasons.push(day.isRest ? `Entra en tu día de descanso (${when})` : `${when === "hoy" ? "Hoy" : `El ${dayName(day.day)}`} tenés un día liviano`);
    }
    if (opts.leisureLeft !== null && w.cost !== null) {
      score += 2;
      reasons.push(w.cost === 0 ? "Es gratis" : "Entra en lo que te queda para salidas este mes");
    } else if (w.cost === 0) {
      score += 1;
      reasons.push("Es gratis");
    }
    if (liked.has(w.kind)) {
      score += 2;
      reasons.push("Es del tipo de cosas que más disfrutaste");
    }
    if (disliked.has(w.kind)) score -= 2;
    const waiting = Math.round((Date.parse(opts.today) - Date.parse(w.createdOn)) / 86_400_000);
    if (waiting > 60) {
      score += 1;
      reasons.push(`Lo tenés anotado hace ${waiting} días`);
    }
    if (score <= 0) continue;
    out.push({ id: w.id, title: w.title, score, day: day?.day ?? null, reasons });
  }
  return out.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title)).slice(0, 3);
}

const DAY_NAMES = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
export const dayName = (day: string) => DAY_NAMES[dayOfWeek(day)] as string;

/** Cuánto hace que no hacés algo que disfrutes (solo con algo hecho anotado). */
export function sinceLastFun(done: DoneExp[], today: string): number | null {
  const last = done
    .map((d) => d.doneOn)
    .filter((d): d is string => !!d && d <= today)
    .sort()
    .at(-1);
  return last ? Math.round((Date.parse(today) - Date.parse(last)) / 86_400_000) : null;
}

// ---------------------------------------------------------------- viajes

/** Presupuesto del viaje: total por rubro, pagado y pendiente, desvío y costo por día. */
export function tripBudget(costs: TripCost[], budget: number | null, startOn: string | null, endOn: string | null) {
  const byKind = Object.fromEntries(TRIP_COST_KINDS.map((k) => [k, 0])) as Record<TripCostKind, number>;
  let total = 0;
  let paid = 0;
  for (const c of costs) {
    const v = Number(c.amount);
    if (!Number.isFinite(v)) continue;
    byKind[c.kind] = (byKind[c.kind] ?? 0) + v;
    total += v;
    if (c.paid) paid += v;
  }
  const days = startOn && endOn && endOn >= startOn ? Math.round((Date.parse(endOn) - Date.parse(startOn)) / 86_400_000) + 1 : null;
  const r = (v: number) => Math.round(v * 100) / 100;
  return {
    total: r(total),
    paid: r(paid),
    pending: r(total - paid),
    byKind,
    days,
    perDay: days ? r(total / days) : null,
    left: budget !== null ? r(budget - total) : null,
    over: budget !== null && total > budget ? r(total - budget) : 0,
  };
}

/** Días que faltan para el viaje (null si no tiene fecha o ya empezó). */
export function daysUntil(startOn: string | null, today: string): number | null {
  if (!startOn || startOn < today) return null;
  return Math.round((Date.parse(startOn) - Date.parse(today)) / 86_400_000);
}

/** Ahorro mensual necesario para cubrir lo pendiente antes de salir. */
export function monthlyToSave(pending: number, startOn: string | null, today: string): number | null {
  const d = daysUntil(startOn, today);
  if (d === null || pending <= 0) return null;
  const months = Math.max(1, Math.ceil(d / 30));
  return Math.round((pending / months) * 100) / 100;
}

/** Arma los días del viaje para el itinerario (máx. 60). */
export function tripDays(startOn: string | null, endOn: string | null): string[] {
  if (!startOn || !endOn || endOn < startOn) return [];
  const out: string[] = [];
  for (let d = startOn; d <= endOn && out.length < 60; d = addDays(d, 1)) out.push(d);
  return out;
}
