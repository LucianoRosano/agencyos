/**
 * Sesiones de mercado y estado de apertura (puro). Los horarios se definen en la hora **local de cada plaza** y se
 * convierten con la base de husos horarios del sistema (Intl), así que los cambios de horario de verano de Sídney,
 * Londres y Nueva York se respetan solos. Argentina (UTC−3) no tiene horario de verano.
 *
 * Convención de sesiones Forex (no hay un horario oficial único; es la más usada):
 * Sídney 7–16 (Australia/Sydney), Tokio 9–18 (Asia/Tokyo), Londres 8–17 (Europe/London), Nueva York 8–17
 * (America/New_York). La semana Forex abre el domingo 17:00 y cierra el viernes 17:00 de Nueva York.
 * No se contemplan feriados de cada plaza.
 */
import type { Candle } from "./candles";
import { FUTURE_BY_ROOT, type FutureSpec } from "./instruments";

export const AR_TZ = "America/Argentina/Buenos_Aires";

/** Desfase en minutos de `tz` respecto de UTC en el instante `t`. */
export function tzOffsetMinutes(tz: string, t: number): number {
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const p = Object.fromEntries(f.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  const asUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute), Number(p.second));
  return Math.round((asUtc - Math.floor(t / 1000) * 1000) / 60000);
}

/** Instante UTC de una fecha y hora de pared en `tz`. */
export function zonedTime(tz: string, y: number, m: number, d: number, hh: number, mm = 0): number {
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const off1 = tzOffsetMinutes(tz, guess);
  const t1 = guess - off1 * 60000;
  const off2 = tzOffsetMinutes(tz, t1);
  return off2 === off1 ? t1 : guess - off2 * 60000;
}

/** Partes de la fecha y hora de pared en `tz`. */
export function wallClock(tz: string, t: number) {
  const d = new Date(t + tzOffsetMinutes(tz, t) * 60000);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), dow: d.getUTCDay(), hh: d.getUTCHours(), mm: d.getUTCMinutes() };
}

/** «HH:MM» en hora de Argentina. */
export function hhmmAR(t: number): string {
  const w = wallClock(AR_TZ, t);
  return `${String(w.hh).padStart(2, "0")}:${String(w.mm).padStart(2, "0")}`;
}

export type FxSessionKey = "sydney" | "tokyo" | "london" | "newyork";
export const FX_SESSIONS: { key: FxSessionKey; label: string; tz: string; open: number; close: number; currencies: string[] }[] = [
  { key: "sydney", label: "Sídney", tz: "Australia/Sydney", open: 7, close: 16, currencies: ["AUD", "NZD"] },
  { key: "tokyo", label: "Tokio", tz: "Asia/Tokyo", open: 9, close: 18, currencies: ["JPY"] },
  { key: "london", label: "Londres", tz: "Europe/London", open: 8, close: 17, currencies: ["GBP", "EUR", "CHF"] },
  { key: "newyork", label: "Nueva York", tz: "America/New_York", open: 8, close: 17, currencies: ["USD", "CAD"] },
];

/** ¿Está abierto el mercado Forex (domingo 17:00 a viernes 17:00 de Nueva York)? */
export function fxWeekOpen(t: number): boolean {
  const w = wallClock("America/New_York", t);
  if (w.dow === 6) return false;
  if (w.dow === 0) return w.hh >= 17;
  if (w.dow === 5) return w.hh < 17;
  return true;
}

export type SessionWindow = { key: FxSessionKey; label: string; open: number; close: number };

/** Ventanas de cada sesión para el día local de `t` en cada plaza (y la del día siguiente para saber cuándo abre). */
function windowsAround(t: number): SessionWindow[] {
  const out: SessionWindow[] = [];
  for (const s of FX_SESSIONS) {
    for (const delta of [-1, 0, 1]) {
      const w = wallClock(s.tz, t + delta * 86_400_000);
      if (w.dow === 0 || w.dow === 6) continue; // las plazas no operan el fin de semana local
      out.push({ key: s.key, label: s.label, open: zonedTime(s.tz, w.y, w.m, w.d, s.open), close: zonedTime(s.tz, w.y, w.m, w.d, s.close) });
    }
  }
  return out;
}

export type SessionStatus = { key: FxSessionKey; label: string; open: boolean; opensAt: number | null; closesAt: number | null };

/** Estado de las 4 sesiones en el instante `t` (respeta el fin de semana Forex). */
export function fxSessionsAt(t: number): SessionStatus[] {
  const wins = windowsAround(t);
  const weekOpen = fxWeekOpen(t);
  return FX_SESSIONS.map((s) => {
    const mine = wins.filter((w) => w.key === s.key).sort((a, b) => a.open - b.open);
    const now = mine.find((w) => w.open <= t && t < w.close);
    const next = mine.find((w) => w.open > t);
    return { key: s.key, label: s.label, open: weekOpen && !!now, opensAt: next?.open ?? null, closesAt: now ? now.close : null };
  });
}

/** Solapamientos del día (en ms UTC) entre sesiones abiertas: típicamente Tokio–Londres y Londres–Nueva York. */
export function overlapsOfDay(t: number): { a: string; b: string; from: number; to: number }[] {
  const wins = windowsAround(t).filter((w) => Math.abs(w.open - t) < 36 * 3_600_000);
  const out: { a: string; b: string; from: number; to: number }[] = [];
  for (let i = 0; i < wins.length; i++)
    for (let j = i + 1; j < wins.length; j++) {
      const x = wins[i] as SessionWindow;
      const y = wins[j] as SessionWindow;
      if (x.key === y.key) continue;
      const from = Math.max(x.open, y.open);
      const to = Math.min(x.close, y.close);
      if (to > from) out.push({ a: x.label, b: y.label, from, to });
    }
  const seen = new Set<string>();
  return out
    .sort((a, b) => a.from - b.from)
    .filter((o) => {
      const k = `${o.a}-${o.b}-${o.from}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
}

/** Sesión (o sesiones) a la que pertenece un instante: para agrupar resultados por sesión. */
export function sessionsOf(t: number): FxSessionKey[] {
  return fxSessionsAt(t)
    .filter((s) => s.open)
    .map((s) => s.key);
}

/** Etiqueta única para estadísticas: la sesión más «occidental» abierta (NY > Londres > Tokio > Sídney) o «fuera». */
export function primarySession(t: number): FxSessionKey | "fuera" {
  const open = new Set(sessionsOf(t));
  for (const k of ["newyork", "london", "tokyo", "sydney"] as const) if (open.has(k)) return k;
  return "fuera";
}

export const SESSION_LABEL: Record<FxSessionKey | "fuera", string> = {
  sydney: "Sídney",
  tokyo: "Tokio",
  london: "Londres",
  newyork: "Nueva York",
  fuera: "Fuera de sesión",
};

/** Rango promedio de las velas por sesión (volatilidad histórica por sesión). */
export function sessionRanges(c: Candle[]): { key: FxSessionKey | "fuera"; bars: number; avgRange: number }[] {
  const acc = new Map<FxSessionKey | "fuera", { n: number; s: number }>();
  for (const k of c) {
    const key = primarySession(k.t);
    const a = acc.get(key) ?? { n: 0, s: 0 };
    a.n++;
    a.s += k.h - k.l;
    acc.set(key, a);
  }
  return [...acc.entries()].map(([key, a]) => ({ key, bars: a.n, avgRange: a.s / a.n }));
}

// --- Estado de mercados ---

export type MarketState = "abierto" | "cerrado" | "pausa";
export const MARKET_STATE_LABEL: Record<MarketState, string> = { abierto: "Abierto", cerrado: "Cerrado", pausa: "Pausa diaria" };

/**
 * Estado aproximado (sin feriados): cripto siempre; Forex de domingo 17 a viernes 17 (NY); futuros CME Globex de
 * domingo 18:00 a viernes 17:00 (NY) con pausa diaria 17–18; granos con su horario de Chicago.
 */
export function marketState(kind: "crypto" | "forex" | "future", t: number, spec?: FutureSpec): MarketState {
  if (kind === "crypto") return "abierto";
  if (kind === "forex") return fxWeekOpen(t) ? "abierto" : "cerrado";
  if (spec && spec.sector === "Agrícolas") {
    const w = wallClock("America/Chicago", t);
    const min = w.hh * 60 + w.mm;
    if (w.dow === 6 || (w.dow === 0 && min < 19 * 60) || (w.dow === 5 && min >= 13 * 60 + 20)) return "cerrado";
    return min >= 19 * 60 || min < 7 * 60 + 45 || (min >= 8 * 60 + 30 && min < 13 * 60 + 20) ? "abierto" : "pausa";
  }
  const w = wallClock("America/New_York", t);
  if (w.dow === 6) return "cerrado";
  if (w.dow === 0) return w.hh >= 18 ? "abierto" : "cerrado";
  if (w.dow === 5 && w.hh >= 17) return "cerrado";
  return w.hh === 17 ? "pausa" : "abierto";
}

export function futureState(root: string, t: number): MarketState {
  return marketState("future", t, FUTURE_BY_ROOT.get(root));
}

/** ¿El instante cae dentro de alguna ventana «HH:MM–HH:MM» de `tz`? (cruza medianoche si «desde» > «hasta»). */
export function inWindows(t: number, windows: { tz: string; from: string; to: string }[]): boolean {
  if (windows.length === 0) return true;
  return windows.some((w) => {
    const c = wallClock(w.tz, t);
    const min = c.hh * 60 + c.mm;
    const [fh, fm] = w.from.split(":").map(Number) as [number, number];
    const [th, tm] = w.to.split(":").map(Number) as [number, number];
    const a = fh * 60 + fm;
    const b = th * 60 + tm;
    return a <= b ? min >= a && min < b : min >= a || min < b;
  });
}
