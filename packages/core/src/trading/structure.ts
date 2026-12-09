/**
 * Estructura de mercado y price action (puro). Todo con reglas explícitas y configurables: cada detección trae
 * `why` (cómo se detectó) y el índice desde el que se **conoce** (`knownAt`), para no usar el futuro en backtests.
 * Conceptos como order blocks o zonas de oferta y demanda son **interpretaciones**: se marcan como tales.
 */
import type { Candle } from "./candles";
import { atr } from "./indicators";

export type Swing = { i: number; t: number; price: number; kind: "high" | "low"; knownAt: number; label: "HH" | "HL" | "LH" | "LL" | null };

/** Máximo/mínimo «fractal»: mayor (menor) que las `left` velas anteriores y las `right` siguientes. Se conoce en i+right. */
export function swings(c: Candle[], left = 3, right = 3): Swing[] {
  const out: Swing[] = [];
  for (let i = left; i < c.length - right; i++) {
    const x = c[i] as Candle;
    let hi = true;
    let lo = true;
    for (let j = i - left; j <= i + right; j++) {
      if (j === i) continue;
      const y = c[j] as Candle;
      if (j < i ? y.h >= x.h : y.h > x.h) hi = false;
      if (j < i ? y.l <= x.l : y.l < x.l) lo = false;
    }
    if (hi) out.push({ i, t: x.t, price: x.h, kind: "high", knownAt: i + right, label: null });
    if (lo) out.push({ i, t: x.t, price: x.l, kind: "low", knownAt: i + right, label: null });
  }
  let lastHigh: number | null = null;
  let lastLow: number | null = null;
  for (const s of out) {
    if (s.kind === "high") {
      if (lastHigh !== null) s.label = s.price > lastHigh ? "HH" : "LH";
      lastHigh = s.price;
    } else {
      if (lastLow !== null) s.label = s.price > lastLow ? "HL" : "LL";
      lastLow = s.price;
    }
  }
  return out;
}

export type StructureEvent = { i: number; t: number; kind: "BOS" | "CHoCH"; dir: "up" | "down"; level: number; why: string };

/**
 * Ruptura de estructura: un cierre más allá del último swing confirmado. Si va a favor de la tendencia vigente es
 * BOS (continuación); si va en contra, CHoCH (cambio de carácter). La tendencia vigente es la de la última ruptura.
 */
export function structureEvents(c: Candle[], left = 3, right = 3): StructureEvent[] {
  const sw = swings(c, left, right);
  const out: StructureEvent[] = [];
  let trend: "up" | "down" | null = null;
  let hi: Swing | null = null;
  let lo: Swing | null = null;
  let k = 0;
  for (let i = 0; i < c.length; i++) {
    while (k < sw.length && (sw[k] as Swing).knownAt <= i) {
      const s = sw[k] as Swing;
      if (s.kind === "high") hi = s;
      else lo = s;
      k++;
    }
    const x = c[i] as Candle;
    if (hi && x.c > hi.price) {
      const kind = trend === "down" ? "CHoCH" : "BOS";
      out.push({
        i,
        t: x.t,
        kind,
        dir: "up",
        level: hi.price,
        why: `Cierre ${x.c} por encima del último máximo confirmado ${hi.price} (${kind === "CHoCH" ? "venía bajista" : "continúa"}).`,
      });
      trend = "up";
      hi = null;
    } else if (lo && x.c < lo.price) {
      const kind = trend === "up" ? "CHoCH" : "BOS";
      out.push({
        i,
        t: x.t,
        kind,
        dir: "down",
        level: lo.price,
        why: `Cierre ${x.c} por debajo del último mínimo confirmado ${lo.price} (${kind === "CHoCH" ? "venía alcista" : "continúa"}).`,
      });
      trend = "down";
      lo = null;
    }
  }
  return out;
}

export type Gap = { i: number; t: number; dir: "up" | "down"; top: number; bottom: number; filledAt: number | null; why: string };

/** Fair Value Gap de 3 velas: mínimo de la vela i > máximo de i−2 (alcista) o al revés. Se marca cuándo se llena. */
export function fairValueGaps(c: Candle[], minSize = 0): Gap[] {
  const out: Gap[] = [];
  for (let i = 2; i < c.length; i++) {
    const a = c[i - 2] as Candle;
    const x = c[i] as Candle;
    if (x.l > a.h && x.l - a.h > minSize)
      out.push({
        i,
        t: (c[i - 1] as Candle).t,
        dir: "up",
        top: x.l,
        bottom: a.h,
        filledAt: null,
        why: `El mínimo de la vela 3 (${x.l}) quedó por encima del máximo de la vela 1 (${a.h}).`,
      });
    else if (x.h < a.l && a.l - x.h > minSize)
      out.push({
        i,
        t: (c[i - 1] as Candle).t,
        dir: "down",
        top: a.l,
        bottom: x.h,
        filledAt: null,
        why: `El máximo de la vela 3 (${x.h}) quedó por debajo del mínimo de la vela 1 (${a.l}).`,
      });
  }
  for (const g of out) {
    for (let j = g.i + 1; j < c.length; j++) {
      const y = c[j] as Candle;
      if ((g.dir === "up" && y.l <= g.bottom) || (g.dir === "down" && y.h >= g.top)) {
        g.filledAt = j;
        break;
      }
    }
  }
  return out;
}

export type Level = { price: number; kind: "equal_highs" | "equal_lows" | "sweep_high" | "sweep_low"; i: number; t: number; why: string };

/** Máximos/mínimos iguales (dentro de `tol` × ATR) y barridas de liquidez (mecha más allá del swing con cierre adentro). */
export function liquidityLevels(c: Candle[], tolAtr = 0.1, left = 3, right = 3): Level[] {
  const sw = swings(c, left, right);
  const a = atr(c, 14);
  const out: Level[] = [];
  const highs = sw.filter((s) => s.kind === "high");
  const lows = sw.filter((s) => s.kind === "low");
  const pairs = (list: Swing[], kind: "equal_highs" | "equal_lows") => {
    for (let i = 1; i < list.length; i++) {
      const p = list[i - 1] as Swing;
      const s = list[i] as Swing;
      const tol = (a[s.i] ?? 0) * tolAtr;
      if (tol > 0 && Math.abs(s.price - p.price) <= tol)
        out.push({
          price: (s.price + p.price) / 2,
          kind,
          i: s.knownAt,
          t: s.t,
          why: `Dos ${kind === "equal_highs" ? "máximos" : "mínimos"} a menos de ${tolAtr} ATR (${p.price} y ${s.price}).`,
        });
    }
  };
  pairs(highs, "equal_highs");
  pairs(lows, "equal_lows");
  for (const s of sw) {
    for (let j = s.knownAt + 1; j < Math.min(c.length, s.knownAt + 50); j++) {
      const y = c[j] as Candle;
      if (s.kind === "high" && y.h > s.price && y.c < s.price) {
        out.push({ price: s.price, kind: "sweep_high", i: j, t: y.t, why: `La mecha superó el máximo ${s.price} (llegó a ${y.h}) y cerró abajo (${y.c}).` });
        break;
      }
      if (s.kind === "low" && y.l < s.price && y.c > s.price) {
        out.push({ price: s.price, kind: "sweep_low", i: j, t: y.t, why: `La mecha perforó el mínimo ${s.price} (llegó a ${y.l}) y cerró arriba (${y.c}).` });
        break;
      }
      if ((s.kind === "high" && y.c > s.price) || (s.kind === "low" && y.c < s.price)) break;
    }
  }
  return out.sort((x, y) => x.i - y.i);
}

export type Zone = { top: number; bottom: number; touches: number; lastT: number; kind: "soporte" | "resistencia"; why: string };

/** Zonas de soporte y resistencia: agrupa swings a menos de `tolAtr` ATR; más toques = zona más relevante. */
export function srZones(c: Candle[], tolAtr = 0.5, minTouches = 2): Zone[] {
  const sw = swings(c, 3, 3);
  const a = atr(c, 14);
  const tol = (a.at(-1) ?? 0) * tolAtr;
  if (!tol || c.length === 0) return [];
  const sorted = [...sw].sort((x, y) => x.price - y.price);
  const groups: Swing[][] = [];
  for (const s of sorted) {
    const g = groups.at(-1);
    if (g && s.price - (g[0] as Swing).price <= tol) g.push(s);
    else groups.push([s]);
  }
  const last = (c.at(-1) as Candle).c;
  return groups
    .filter((g) => g.length >= minTouches)
    .map((g) => {
      const top = Math.max(...g.map((s) => s.price));
      const bottom = Math.min(...g.map((s) => s.price));
      return {
        top,
        bottom,
        touches: g.length,
        lastT: Math.max(...g.map((s) => s.t)),
        kind: (bottom > last ? "resistencia" : "soporte") as Zone["kind"],
        why: `${g.length} giros entre ${bottom} y ${top} (tolerancia ${tolAtr} ATR).`,
      };
    })
    .sort((x, y) => y.touches - x.touches);
}

/**
 * Order blocks (interpretación, no un hecho): la última vela contraria antes de un BOS. Se muestran solo como zona
 * candidata para estudiar.
 */
export function orderBlocks(c: Candle[]): { i: number; t: number; dir: "up" | "down"; top: number; bottom: number; why: string }[] {
  const ev = structureEvents(c).filter((e) => e.kind === "BOS");
  const out: { i: number; t: number; dir: "up" | "down"; top: number; bottom: number; why: string }[] = [];
  for (const e of ev) {
    for (let j = e.i - 1; j >= Math.max(0, e.i - 20); j--) {
      const y = c[j] as Candle;
      const bearish = y.c < y.o;
      if ((e.dir === "up" && bearish) || (e.dir === "down" && !bearish && y.c > y.o)) {
        out.push({
          i: j,
          t: y.t,
          dir: e.dir,
          top: y.h,
          bottom: y.l,
          why: `Última vela ${bearish ? "bajista" : "alcista"} antes de la ruptura ${e.dir === "up" ? "alcista" : "bajista"} de ${e.level}. Es una interpretación, no un nivel garantizado.`,
        });
        break;
      }
    }
  }
  return out;
}

// --- Patrones de velas ---

export type PatternKey =
  | "engulfing_alcista"
  | "engulfing_bajista"
  | "pin_bar_alcista"
  | "pin_bar_bajista"
  | "inside_bar"
  | "outside_bar"
  | "doji"
  | "martillo"
  | "estrella_fugaz"
  | "estrella_manana"
  | "estrella_tarde"
  | "ruptura_alcista"
  | "ruptura_bajista"
  | "falsa_ruptura_alcista"
  | "falsa_ruptura_bajista";

export const PATTERN_RULES: Record<PatternKey, string> = {
  engulfing_alcista: "Vela anterior bajista y vela actual alcista cuyo cuerpo cubre todo el cuerpo anterior.",
  engulfing_bajista: "Vela anterior alcista y vela actual bajista cuyo cuerpo cubre todo el cuerpo anterior.",
  pin_bar_alcista: "Mecha inferior ≥ 2/3 del rango y cuerpo en el tercio superior.",
  pin_bar_bajista: "Mecha superior ≥ 2/3 del rango y cuerpo en el tercio inferior.",
  inside_bar: "Máximo y mínimo dentro de los de la vela anterior.",
  outside_bar: "Máximo más alto y mínimo más bajo que la vela anterior.",
  doji: "Cuerpo ≤ 10 % del rango.",
  martillo: "Mecha inferior ≥ 2 × cuerpo, mecha superior ≤ cuerpo, después de 3 cierres en baja.",
  estrella_fugaz: "Mecha superior ≥ 2 × cuerpo, mecha inferior ≤ cuerpo, después de 3 cierres en alza.",
  estrella_manana: "Vela bajista grande, vela chica (cuerpo < 1/3 de la primera) y vela alcista que cierra arriba de la mitad de la primera.",
  estrella_tarde: "Vela alcista grande, vela chica (cuerpo < 1/3 de la primera) y vela bajista que cierra debajo de la mitad de la primera.",
  ruptura_alcista: "Cierre por encima del máximo de las N velas anteriores.",
  ruptura_bajista: "Cierre por debajo del mínimo de las N velas anteriores.",
  falsa_ruptura_alcista: "La mecha superó el máximo de las N velas anteriores pero el cierre quedó adentro.",
  falsa_ruptura_bajista: "La mecha perforó el mínimo de las N velas anteriores pero el cierre quedó adentro.",
};

export const PATTERN_LABEL: Record<PatternKey, string> = {
  engulfing_alcista: "Envolvente alcista",
  engulfing_bajista: "Envolvente bajista",
  pin_bar_alcista: "Pin bar alcista",
  pin_bar_bajista: "Pin bar bajista",
  inside_bar: "Inside bar",
  outside_bar: "Outside bar",
  doji: "Doji",
  martillo: "Martillo",
  estrella_fugaz: "Estrella fugaz",
  estrella_manana: "Estrella de la mañana",
  estrella_tarde: "Estrella de la tarde",
  ruptura_alcista: "Ruptura alcista",
  ruptura_bajista: "Ruptura bajista",
  falsa_ruptura_alcista: "Falsa ruptura alcista",
  falsa_ruptura_bajista: "Falsa ruptura bajista",
};

/** Patrones que terminan en la vela `i` (solo mira velas ≤ i). */
export function patternsAt(c: Candle[], i: number, n = 20): PatternKey[] {
  const x = c[i];
  const p = c[i - 1];
  if (!x) return [];
  const out: PatternKey[] = [];
  const range = x.h - x.l;
  const body = Math.abs(x.c - x.o);
  const upper = x.h - Math.max(x.o, x.c);
  const lower = Math.min(x.o, x.c) - x.l;
  if (range > 0 && body <= 0.1 * range) out.push("doji");
  if (range > 0 && lower >= (2 / 3) * range && Math.min(x.o, x.c) >= x.l + (2 / 3) * range) out.push("pin_bar_alcista");
  if (range > 0 && upper >= (2 / 3) * range && Math.max(x.o, x.c) <= x.l + range / 3) out.push("pin_bar_bajista");
  if (p) {
    const pb = Math.abs(p.c - p.o);
    if (p.c < p.o && x.c > x.o && x.c >= p.o && x.o <= p.c && body > pb) out.push("engulfing_alcista");
    if (p.c > p.o && x.c < x.o && x.o >= p.c && x.c <= p.o && body > pb) out.push("engulfing_bajista");
    if (x.h < p.h && x.l > p.l) out.push("inside_bar");
    if (x.h > p.h && x.l < p.l) out.push("outside_bar");
  }
  if (i >= 3 && body > 0) {
    const down = [1, 2, 3].every((k) => (c[i - k] as Candle).c < (c[i - k - 1] ?? (c[i - k] as Candle)).c);
    const up = [1, 2, 3].every((k) => (c[i - k] as Candle).c > (c[i - k - 1] ?? (c[i - k] as Candle)).c);
    if (lower >= 2 * body && upper <= body && down) out.push("martillo");
    if (upper >= 2 * body && lower <= body && up) out.push("estrella_fugaz");
  }
  if (i >= 2) {
    const a = c[i - 2] as Candle;
    const b = c[i - 1] as Candle;
    const ab = Math.abs(a.c - a.o);
    const bb = Math.abs(b.c - b.o);
    const mid = (a.o + a.c) / 2;
    if (a.c < a.o && bb < ab / 3 && x.c > x.o && x.c > mid) out.push("estrella_manana");
    if (a.c > a.o && bb < ab / 3 && x.c < x.o && x.c < mid) out.push("estrella_tarde");
  }
  if (i >= n) {
    let hh = -Infinity;
    let ll = Infinity;
    for (let j = i - n; j < i; j++) {
      hh = Math.max(hh, (c[j] as Candle).h);
      ll = Math.min(ll, (c[j] as Candle).l);
    }
    if (x.c > hh) out.push("ruptura_alcista");
    else if (x.h > hh) out.push("falsa_ruptura_alcista");
    if (x.c < ll) out.push("ruptura_bajista");
    else if (x.l < ll) out.push("falsa_ruptura_bajista");
  }
  return out;
}

/** Todos los patrones de la serie (las últimas `last` velas). */
export function scanPatterns(c: Candle[], last = 100, n = 20): { i: number; t: number; key: PatternKey }[] {
  const out: { i: number; t: number; key: PatternKey }[] = [];
  for (let i = Math.max(0, c.length - last); i < c.length; i++) for (const key of patternsAt(c, i, n)) out.push({ i, t: (c[i] as Candle).t, key });
  return out;
}
