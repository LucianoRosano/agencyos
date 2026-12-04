import { addDays, endOfMonth, startOfMonth } from "./dates";
import { isWorkdayAR } from "./holidays";

/** Días hábiles (lunes a viernes, sin feriados nacionales) entre dos fechas, ambas incluidas. */
export function workdaysAR(from: string, to: string): number {
  let n = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) if (isWorkdayAR(d)) n++;
  return n;
}

export type MonthPace = {
  /** «AAAA-MM» */
  month: string;
  start: string;
  end: string;
  /** Días hábiles del mes. */
  workdays: number;
  /** Días hábiles que ya pasaron, contando hoy. */
  elapsed: number;
  /** Días hábiles que quedan, contando hoy. */
  left: number;
  /** Porcentaje de una meta mensual que «se esperaba» tener hoy avanzando parejo (0–100). */
  expectedPct: number;
};

/**
 * Ritmo del mes contado en días hábiles reales (Argentina): sirve para saber si una meta mensual va al día.
 * Ej.: diciembre 2026 tiene 21 días hábiles (8 y 25 son feriados); el jueves 3 van 3 (14 %) y quedan 19 con hoy.
 */
export function monthPace(today: string): MonthPace {
  const start = startOfMonth(today);
  const end = endOfMonth(today);
  const workdays = workdaysAR(start, end);
  const elapsed = workdaysAR(start, today);
  const left = workdays - workdaysAR(start, addDays(today, -1));
  const expectedPct = workdays ? Math.round((elapsed / workdays) * 100) : 100;
  return { month: today.slice(0, 7), start, end, workdays, elapsed, left, expectedPct };
}

export type GoalStatus = "done" | "ahead" | "on_track" | "behind";

/** Estado de una meta según el avance real y el esperado a esta altura del mes (margen de ±10 puntos). */
export function goalStatus(pct: number, expectedPct: number): GoalStatus {
  if (pct >= 100) return "done";
  if (pct >= expectedPct + 10) return "ahead";
  if (pct >= expectedPct - 10) return "on_track";
  return "behind";
}

/** Porcentaje entero de avance (0 si la meta es 0 o no hay meta). */
export function progressPct(actual: number, target: number): number {
  if (!(target > 0)) return 0;
  return Math.max(0, Math.floor((actual / target) * 100));
}
