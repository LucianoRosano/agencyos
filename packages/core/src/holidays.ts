import { addDays, dayOfWeek } from "./dates";

/**
 * Feriados nacionales de Argentina (Ley 27.399), para contar días hábiles reales (ritmo de las metas, avisos).
 * - Inamovibles: fecha fija, más Carnaval (lunes y martes) y Viernes Santo según la Pascua.
 * - Trasladables (17/6, 17/8, 12/10, 20/11): si caen martes o miércoles pasan al lunes anterior; jueves o viernes,
 *   al lunes siguiente. Coincide con el calendario oficial 2026 (Güemes → 15/6, Soberanía → 23/11).
 * - Los «días no laborables» (Jueves Santo, puentes turísticos) son optativos para el sector privado: no se cuentan.
 * Si el Gobierno cambia una fecha por decreto, se corrige en EXCEPTIONS.
 * Pura y segura en el cliente.
 */

/** Domingo de Pascua (algoritmo gregoriano anónimo, Meeus/Jones/Butcher). */
export function easterSunday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

const FIXED: [string, string][] = [
  ["01-01", "Año Nuevo"],
  ["03-24", "Día Nacional de la Memoria por la Verdad y la Justicia"],
  ["04-02", "Día del Veterano y de los Caídos en la Guerra de Malvinas"],
  ["05-01", "Día del Trabajador"],
  ["05-25", "Día de la Revolución de Mayo"],
  ["06-20", "Paso a la Inmortalidad del General Manuel Belgrano"],
  ["07-09", "Día de la Independencia"],
  ["12-08", "Inmaculada Concepción de María"],
  ["12-25", "Navidad"],
];

const MOVABLE: [string, string][] = [
  ["06-17", "Paso a la Inmortalidad del General Martín Miguel de Güemes"],
  ["08-17", "Paso a la Inmortalidad del General José de San Martín"],
  ["10-12", "Día del Respeto a la Diversidad Cultural"],
  ["11-20", "Día de la Soberanía Nacional"],
];

/** Cambios por decreto respecto de la regla (fecha original → fecha observada). Vacío: 2026 coincide con la ley. */
const EXCEPTIONS: Record<string, string> = {};

/** Fecha observada de un feriado trasladable según la Ley 27.399. */
export function movedHoliday(iso: string): string {
  if (EXCEPTIONS[iso]) return EXCEPTIONS[iso];
  const dow = dayOfWeek(iso);
  if (dow === 2) return addDays(iso, -1);
  if (dow === 3) return addDays(iso, -2);
  if (dow === 4) return addDays(iso, 4);
  if (dow === 5) return addDays(iso, 3);
  return iso;
}

const cache = new Map<number, Map<string, string>>();

/** Feriados nacionales del año: fecha (AAAA-MM-DD) → nombre. */
export function holidaysAR(year: number): Map<string, string> {
  const hit = cache.get(year);
  if (hit) return hit;
  const out = new Map<string, string>();
  for (const [md, name] of FIXED) out.set(`${year}-${md}`, name);
  const easter = easterSunday(year);
  out.set(addDays(easter, -48), "Carnaval");
  out.set(addDays(easter, -47), "Carnaval");
  out.set(addDays(easter, -2), "Viernes Santo");
  for (const [md, name] of MOVABLE) out.set(movedHoliday(`${year}-${md}`), name);
  cache.set(year, out);
  return out;
}

/** Nombre del feriado nacional de esa fecha, o null. */
export function holidayAR(iso: string): string | null {
  return holidaysAR(Number(iso.slice(0, 4))).get(iso) ?? null;
}

/** Día hábil: de lunes a viernes y sin feriado nacional. */
export function isWorkdayAR(iso: string): boolean {
  const d = dayOfWeek(iso);
  return d !== 0 && d !== 6 && !holidayAR(iso);
}
