import { addDays, diffDays } from "./dates";

/**
 * Salud y rendimiento (docs/22 fase 6). **No diagnostica.** Separa siempre:
 *  - dato: lo que anotaste o importaste;
 *  - tendencia: lo que muestran tus números (con cuántos días);
 *  - recomendación general: hábitos de bienestar comunes, nunca un consejo médico.
 * Trabaja con números simples (no plata).
 */

export const HEALTH_KINDS = ["sleep", "steps", "workout", "water", "weight", "meal"] as const;
export type HealthKind = (typeof HEALTH_KINDS)[number];
export const HEALTH_KIND_LABEL: Record<HealthKind, string> = {
  sleep: "Sueño",
  steps: "Pasos",
  workout: "Entrenamiento",
  water: "Agua",
  weight: "Peso",
  meal: "Comida",
};
/** Unidad del campo `value` de cada tipo. */
export const HEALTH_UNIT: Record<HealthKind, string> = { sleep: "h", steps: "pasos", workout: "km", water: "L", weight: "kg", meal: "" };
/** Los que se anotan una vez por día (si volvés a anotar, se reemplaza). */
export const DAILY_KINDS: HealthKind[] = ["sleep", "steps", "water", "weight"];

export const WORKOUT_TYPES = ["Caminar", "Correr", "Bici", "Gimnasio", "Natación", "Fútbol", "Yoga", "Otro"] as const;

export const CHECKUP_KINDS = ["appointment", "checkup", "test", "vaccine"] as const;
export type CheckupKind = (typeof CHECKUP_KINDS)[number];
export const CHECKUP_KIND_LABEL: Record<CheckupKind, string> = { appointment: "Turno", checkup: "Control", test: "Estudio", vaccine: "Vacuna" };

export const TARGET_KINDS = ["sleep", "steps", "workouts", "water"] as const;
export type TargetKind = (typeof TARGET_KINDS)[number];
export const TARGET_LABEL: Record<TargetKind, string> = {
  sleep: "Horas de sueño por noche",
  steps: "Pasos por día",
  workouts: "Entrenamientos por semana",
  water: "Litros de agua por día",
};

export const HEALTH_DISCLAIMER =
  "Esto ordena lo que anotás; no es un diagnóstico ni reemplaza a un profesional de la salud. Ante cualquier síntoma o duda, consultá a tu médico.";

export type HealthLogLite = { day: string; kind: string; value: number | null; minutes: number | null; quality: number | null; label?: string | null };

export type DayHealth = {
  day: string;
  sleep: number | null;
  sleepQ: number | null;
  steps: number | null;
  workoutMin: number;
  workouts: number;
  water: number | null;
  weight: number | null;
};

/** Un registro por día entre `from` y `to` (inclusive), con lo que haya. */
export function healthDays(logs: HealthLogLite[], from: string, to: string): DayHealth[] {
  const n = diffDays(to, from);
  const out: DayHealth[] = [];
  const byDay = new Map<string, HealthLogLite[]>();
  for (const l of logs) byDay.set(l.day, [...(byDay.get(l.day) ?? []), l]);
  for (let i = 0; i <= n; i++) {
    const day = addDays(from, i);
    const ls = byDay.get(day) ?? [];
    const last = (k: string) => ls.filter((l) => l.kind === k).at(-1);
    const ws = ls.filter((l) => l.kind === "workout");
    out.push({
      day,
      sleep: last("sleep")?.value ?? null,
      sleepQ: last("sleep")?.quality ?? null,
      steps: last("steps")?.value ?? null,
      workoutMin: ws.reduce((s, w) => s + (w.minutes ?? 0), 0),
      workouts: ws.length,
      water: last("water")?.value ?? null,
      weight: last("weight")?.value ?? null,
    });
  }
  return out;
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const r1 = (n: number) => Math.round(n * 10) / 10;

export type Trend = { last: number | null; prev: number | null; days: number; direction: "up" | "down" | "flat" | null };

/**
 * Promedio de los últimos 7 días contra los 21 anteriores, solo con días que tienen dato
 * (mínimo 3 en cada tramo; si no, no hay tendencia). Cambios de menos del 5 % cuentan como estable.
 */
export function trendOf(values: (number | null)[]): Trend {
  const recent = values.slice(-7).filter((v): v is number => v !== null);
  const before = values.slice(-28, -7).filter((v): v is number => v !== null);
  const last = avg(recent);
  const prev = avg(before);
  const days = recent.length + before.length;
  if (last === null || prev === null || recent.length < 3 || before.length < 3)
    return { last: last === null ? null : r1(last), prev: prev === null ? null : r1(prev), days, direction: null };
  const ch = prev === 0 ? (last > 0 ? 1 : 0) : (last - prev) / prev;
  return { last: r1(last), prev: r1(prev), days, direction: Math.abs(ch) < 0.05 ? "flat" : ch > 0 ? "up" : "down" };
}

/** Minutos de entrenamiento: total de los últimos 7 días contra el promedio semanal de los 21 anteriores. */
export function weeklyTrend(minutes: number[]): Trend {
  const last = minutes.slice(-7).reduce((a, b) => a + b, 0);
  const before = minutes.slice(-28, -7);
  const prev = before.length >= 21 ? Math.round(before.reduce((a, b) => a + b, 0) / 3) : null;
  const days = minutes.filter((m) => m > 0).length;
  if (!days) return { last: null, prev: null, days, direction: null };
  if (prev === null || !before.some((m) => m > 0)) return { last, prev, days, direction: null };
  const ch = (last - prev) / prev;
  return { last, prev, days, direction: Math.abs(ch) < 0.05 ? "flat" : ch > 0 ? "up" : "down" };
}

export type TargetLite = { kind: TargetKind; value: number };
export type TargetStatus = { kind: TargetKind; target: number; actual: number | null; daysWithData: number; met: boolean | null; text: string };

/** Cómo venís contra tus objetivos en los últimos 7 días (sin datos = sin evaluación). */
export function targetStatus(targets: TargetLite[], days: DayHealth[]): TargetStatus[] {
  const week = days.slice(-7);
  return targets.map((t) => {
    if (t.kind === "workouts") {
      const actual = week.reduce((s, d) => s + d.workouts, 0);
      const anyData = week.some((d) => d.workouts > 0);
      return {
        kind: t.kind,
        target: t.value,
        actual,
        daysWithData: week.length,
        met: actual >= t.value,
        text: anyData ? `${actual} de ${t.value} en los últimos 7 días` : `Ningún entrenamiento anotado en los últimos 7 días (objetivo: ${t.value})`,
      };
    }
    const field = t.kind === "sleep" ? "sleep" : t.kind === "steps" ? "steps" : "water";
    const vals = week.map((d) => d[field]).filter((v): v is number => v !== null);
    if (!vals.length) return { kind: t.kind, target: t.value, actual: null, daysWithData: 0, met: null, text: "Sin datos en los últimos 7 días" };
    const a = r1(avg(vals) as number);
    return {
      kind: t.kind,
      target: t.value,
      actual: a,
      daysWithData: vals.length,
      met: a >= t.value,
      text: `Promedio ${fmt(a, t.kind)} en ${vals.length} ${vals.length === 1 ? "día" : "días"} (objetivo: ${fmt(t.value, t.kind)})`,
    };
  });
}

const fmt = (v: number, k: TargetKind) =>
  k === "sleep"
    ? `${v.toLocaleString("es-AR", { maximumFractionDigits: 1 })} h`
    : k === "water"
      ? `${v.toLocaleString("es-AR", { maximumFractionDigits: 1 })} L`
      : Math.round(v).toLocaleString("es-AR");

export type Relation =
  | { ready: false; need: number; have: number }
  | { ready: true; text: string; better: number; worse: number; nBetter: number; nWorse: number; metric: string };

/**
 * Descanso y rendimiento: compara tu rendimiento (minutos de foco o la energía del diario) en los días después de
 * dormir bien (≥ `threshold` h) contra los demás. Necesita 5 días en cada grupo. Es una asociación en TUS datos, no una causa.
 */
export function sleepVsPerformance(days: DayHealth[], perf: Map<string, number>, metric: string, threshold = 7): Relation {
  const pairs = days.filter((d) => d.sleep !== null && perf.has(d.day)).map((d) => ({ sleep: d.sleep as number, p: perf.get(d.day) as number }));
  const good = pairs.filter((x) => x.sleep >= threshold).map((x) => x.p);
  const bad = pairs.filter((x) => x.sleep < threshold).map((x) => x.p);
  if (good.length < 5 || bad.length < 5) return { ready: false, need: 10, have: Math.min(good.length, 5) + Math.min(bad.length, 5) };
  const g = r1(avg(good) as number);
  const b = r1(avg(bad) as number);
  const diff = b === 0 ? null : Math.round(((g - b) / b) * 100);
  const text =
    diff === null || Math.abs(diff) < 10
      ? `Con tus datos no se ve diferencia en ${metric} entre dormir ${threshold} h o más y dormir menos.`
      : diff > 0
        ? `Los días que dormiste ${threshold} h o más tuviste un ${diff} % más de ${metric} (${g} contra ${b}).`
        : `Los días que dormiste ${threshold} h o más tuviste un ${-diff} % menos de ${metric} (${g} contra ${b}).`;
  return { ready: true, text, better: g, worse: b, nBetter: good.length, nWorse: bad.length, metric };
}

export type HealthTip = { kind: "data" | "trend" | "general"; text: string };

/**
 * Lo que se le puede decir con lo que hay. «general» son recomendaciones de bienestar comunes
 * (dormir regular, moverse, tomar agua), nunca médicas; si no hay datos, se pide anotar.
 */
export function healthTips(days: DayHealth[], targets: TargetStatus[]): HealthTip[] {
  const tips: HealthTip[] = [];
  const week = days.slice(-7);
  const loggedDays = week.filter((d) => d.sleep !== null || d.steps !== null || d.workouts > 0 || d.water !== null).length;
  if (loggedDays === 0) {
    tips.push({
      kind: "data",
      text: "No anotaste nada en los últimos 7 días. Con un minuto por día (cómo dormiste y si te moviste) ya se empiezan a ver tendencias.",
    });
    return tips;
  }
  for (const t of targets) {
    if (t.met !== false) continue;
    if (t.kind === "sleep")
      tips.push({
        kind: "general",
        text: `Dormiste menos que tu objetivo. Una recomendación general: acostarte y levantarte a la misma hora y dejar las pantallas un rato antes.`,
      });
    if (t.kind === "workouts" || t.kind === "steps")
      tips.push({ kind: "general", text: "Te moviste menos que tu objetivo. Una caminata de 20 minutos cuenta: buscá un hueco en tu semana." });
    if (t.kind === "water") tips.push({ kind: "general", text: "Tomaste menos agua que tu objetivo. Tener una botella a mano suele ayudar." });
  }
  const sleeps = week.map((d) => d.sleep).filter((v): v is number => v !== null);
  if (sleeps.length >= 4) {
    const spread = Math.max(...sleeps) - Math.min(...sleeps);
    if (spread >= 3)
      tips.push({ kind: "trend", text: `Tu sueño varió ${r1(spread)} h entre noches esta semana. Horarios más parejos suelen ayudar a descansar mejor.` });
  }
  const rest = week.filter((d) => d.workouts > 0).length;
  if (rest >= 7) tips.push({ kind: "trend", text: "Entrenaste los 7 días. El descanso también es parte del entrenamiento: considerá un día libre." });
  return tips;
}

// ---------------------------------------------------------------- importación CSV

export type ParsedHealthRow = {
  day: string;
  kind: HealthKind;
  value: number | null;
  minutes: number | null;
  quality: number | null;
  label: string | null;
  externalId: string;
};
export type ParsedHealth = { rows: ParsedHealthRow[]; skipped: number; format: "agencyos" | "activities" | "unknown" };

function splitCsv(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (q && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else q = !q;
    } else if (c === sep && !q) {
      out.push(cur);
      cur = "";
    } else cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

const MONTHS: Record<string, string> = {
  jan: "01",
  feb: "02",
  mar: "03",
  apr: "04",
  may: "05",
  jun: "06",
  jul: "07",
  aug: "08",
  sep: "09",
  oct: "10",
  nov: "11",
  dec: "12",
};

/** «2026-03-05», «05/03/2026», «2026-03-05 07:12:00», «Mar 5, 2026, 7:12:33 PM» → «2026-03-05». */
export function parseDay(s: string): string | null {
  const t = s.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(t);
  if (m) return `${m[3]}-${(m[2] as string).padStart(2, "0")}-${(m[1] as string).padStart(2, "0")}`;
  m = /^([A-Za-z]{3})[a-z]* (\d{1,2}), (\d{4})/.exec(t);
  if (m) {
    const mo = MONTHS[(m[1] as string).toLowerCase()];
    if (mo) return `${m[3]}-${mo}-${(m[2] as string).padStart(2, "0")}`;
  }
  return null;
}

/** «1:02:03» → 62 min; «45:10» → 45; «3600» (segundos, si `secs`) → 60; «45» → 45. */
export function parseMinutes(s: string, secs = false): number | null {
  const t = s.trim();
  if (!t) return null;
  if (t.includes(":")) {
    const p = t.split(":").map(Number);
    if (p.some((x) => !Number.isFinite(x))) return null;
    const [h, mi, se] = p.length === 3 ? (p as [number, number, number]) : [0, p[0] as number, p[1] as number];
    return Math.round(h * 60 + mi + se / 60);
  }
  const n = Number(t.replace(",", "."));
  if (!Number.isFinite(n)) return null;
  return Math.round(secs ? n / 60 : n);
}

const num = (s: string | undefined) => {
  if (s === undefined || s.trim() === "") return null;
  const n = Number(s.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
};

const KIND_ALIASES: Record<string, HealthKind> = {
  sueño: "sleep",
  sueno: "sleep",
  sleep: "sleep",
  pasos: "steps",
  steps: "steps",
  entrenamiento: "workout",
  workout: "workout",
  ejercicio: "workout",
  agua: "water",
  water: "water",
  peso: "weight",
  weight: "weight",
  comida: "meal",
  meal: "meal",
};

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();

/**
 * Lee un CSV de salud. Dos formatos:
 *  - el de AGENCYOS: `fecha,tipo,valor,minutos,calidad,detalle` (tipo: sueño, pasos, entrenamiento, agua, peso, comida);
 *  - actividades exportadas de Strava o Garmin Connect (fecha, tipo de actividad, tiempo, distancia).
 * Se trata como dato: nunca se ejecuta nada de lo que traiga. Máximo 5000 filas.
 */
export function parseHealthCsv(text: string): ParsedHealth {
  const lines = text
    .replace(/^﻿/, "")
    .split(/\r?\n/)
    .filter((l) => l.trim());
  if (lines.length < 2) return { rows: [], skipped: 0, format: "unknown" };
  const head = lines[0] as string;
  const sep = head.split(";").length > head.split(",").length ? ";" : ",";
  const cols = splitCsv(head, sep).map(norm);
  const idx = (...names: string[]) => cols.findIndex((c) => names.includes(c));
  const rows: ParsedHealthRow[] = [];
  let skipped = 0;
  const body = lines.slice(1, 5001);

  const iKind = idx("tipo", "kind", "type");
  const iDate = idx("fecha", "date", "dia", "day");
  if (iKind >= 0 && iDate >= 0 && idx("valor", "value") >= 0) {
    const iVal = idx("valor", "value");
    const iMin = idx("minutos", "minutes");
    const iQ = idx("calidad", "quality");
    const iLabel = idx("detalle", "label", "nota");
    for (const l of body) {
      const c = splitCsv(l, sep);
      const day = parseDay(c[iDate] ?? "");
      const kind = KIND_ALIASES[norm(c[iKind] ?? "")];
      if (!day || !kind) {
        skipped++;
        continue;
      }
      const q = iQ >= 0 ? num(c[iQ]) : null;
      const value = num(c[iVal]);
      const minutes = iMin >= 0 ? parseMinutes(c[iMin] ?? "") : null;
      if (value === null && minutes === null) {
        skipped++;
        continue;
      }
      const label = iLabel >= 0 ? (c[iLabel] ?? "").slice(0, 120) || null : null;
      rows.push({
        day,
        kind,
        value,
        minutes,
        quality: q !== null && q >= 1 && q <= 5 ? Math.round(q) : null,
        label,
        externalId: `csv:${day}:${kind}:${value ?? ""}:${minutes ?? ""}:${label ?? ""}`,
      });
    }
    return { rows, skipped, format: "agencyos" };
  }

  const iActType = idx("activity type", "tipo de actividad");
  const iActDate = idx("activity date", "date", "fecha");
  if (iActType >= 0 && iActDate >= 0) {
    const iElapsed = idx("elapsed time", "moving time");
    const iTime = idx("time", "tiempo");
    const iDist = idx("distance", "distancia");
    const iName = idx("activity name", "title", "titulo");
    const iId = idx("activity id");
    for (const l of body) {
      const c = splitCsv(l, sep);
      const day = parseDay(c[iActDate] ?? "");
      if (!day) {
        skipped++;
        continue;
      }
      const minutes = iElapsed >= 0 ? parseMinutes(c[iElapsed] ?? "", !(c[iElapsed] ?? "").includes(":")) : iTime >= 0 ? parseMinutes(c[iTime] ?? "") : null;
      const dist = iDist >= 0 ? num(c[iDist]) : null;
      const type = (c[iActType] ?? "").slice(0, 60);
      const name = iName >= 0 ? (c[iName] ?? "").slice(0, 60) : "";
      rows.push({
        day,
        kind: "workout",
        value: dist !== null && dist >= 0 && dist < 1000 ? dist : null,
        minutes,
        quality: null,
        label: [type, name].filter(Boolean).join(" · ") || "Actividad",
        externalId: iId >= 0 && c[iId] ? `act:${c[iId]}` : `act:${day}:${type}:${minutes ?? ""}`,
      });
    }
    return { rows, skipped, format: "activities" };
  }
  return { rows: [], skipped: body.length, format: "unknown" };
}

// ---------------------------------------------------------------- controles

/** Próxima fecha de un control periódico (cada N meses desde la última vez). */
export function nextCheckup(lastDone: string, everyMonths: number): string {
  const [y, m, d] = lastDone.split("-").map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(y, m - 1 + everyMonths, 1));
  const last = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
  dt.setUTCDate(Math.min(d, last));
  return dt.toISOString().slice(0, 10);
}
