/**
 * Velas OHLC, timeframes y remuestreo (puro, seguro para el cliente).
 *
 * Reglas que no se rompen:
 * - Un timeframe solo existe si se puede **agregar** desde la resolución real de los datos (5 velas de 1 m → 1 vela de
 *   5 m). Nunca se interpola ni se inventa una vela: si la base es diaria, no hay 1 h.
 * - Una serie sin OHLC real (por ejemplo, el tipo de referencia diario del BCE, un valor por día) se marca `ohlc: false`
 *   y solo se dibuja como línea o área.
 * - Los tiempos son milisegundos UTC del **comienzo** de la vela.
 */

export type Candle = {
  /** Comienzo de la vela, ms UTC. */
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  /** Volumen negociado (unidades del activo). `null` si la fuente no lo da. */
  v: number | null;
  /** Volumen comprador agresor (taker buy). Solo algunas fuentes (Binance) lo dan: permite delta por vela. */
  bv?: number | null;
};

export const TF_KEYS = ["1s", "5s", "15s", "30s", "1m", "3m", "5m", "15m", "30m", "45m", "1h", "2h", "4h", "1D", "1W", "1M"] as const;
export type TfKey = (typeof TF_KEYS)[number];

const S = 1000;
const M = 60 * S;
const H = 60 * M;
const D = 24 * H;

/** Duración fija en ms (el mes es calendario: `null`). */
export const TF_MS: Record<TfKey, number | null> = {
  "1s": S,
  "5s": 5 * S,
  "15s": 15 * S,
  "30s": 30 * S,
  "1m": M,
  "3m": 3 * M,
  "5m": 5 * M,
  "15m": 15 * M,
  "30m": 30 * M,
  "45m": 45 * M,
  "1h": H,
  "2h": 2 * H,
  "4h": 4 * H,
  "1D": D,
  "1W": 7 * D,
  "1M": null,
};

export const TF_LABEL: Record<TfKey, string> = {
  "1s": "1 s",
  "5s": "5 s",
  "15s": "15 s",
  "30s": "30 s",
  "1m": "1 m",
  "3m": "3 m",
  "5m": "5 m",
  "15m": "15 m",
  "30m": "30 m",
  "45m": "45 m",
  "1h": "1 h",
  "2h": "2 h",
  "4h": "4 h",
  "1D": "Diario",
  "1W": "Semanal",
  "1M": "Mensual",
};

export const isTf = (x: unknown): x is TfKey => typeof x === "string" && (TF_KEYS as readonly string[]).includes(x);

/** Orden aproximado (para comparar resoluciones). */
export const tfApproxMs = (tf: TfKey) => TF_MS[tf] ?? 30 * D;

/** Lunes 00:00 UTC de la semana de `t` (las velas semanales empiezan el lunes, como Binance). */
function weekStart(t: number): number {
  const d = new Date(t);
  const day0 = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const dow = (d.getUTCDay() + 6) % 7; // lunes = 0
  return day0 - dow * D;
}

/** Comienzo de la vela de `tf` que contiene `t` (UTC). */
export function bucketStart(t: number, tf: TfKey): number {
  if (tf === "1M") {
    const d = new Date(t);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
  }
  if (tf === "1W") return weekStart(t);
  const ms = TF_MS[tf] as number;
  return Math.floor(t / ms) * ms;
}

/** ¿Se puede armar `target` agregando velas de `base` sin inventar nada? */
export function canDerive(base: TfKey, target: TfKey): boolean {
  if (base === target) return true;
  const b = TF_MS[base];
  if (b === null) return false; // desde mensual no sale nada más chico ni distinto
  if (target === "1M" || target === "1W") return b <= D && D % b === 0;
  const t = TF_MS[target] as number;
  if (t <= b) return false;
  // Las velas diarias o más chicas alinean con el día UTC; 45 m necesita base que divida 45 m.
  return t % b === 0;
}

/** Timeframes disponibles para una serie cuya resolución real es `base`. */
export const availableTimeframes = (base: TfKey): TfKey[] => TF_KEYS.filter((k) => canDerive(base, k));

/**
 * Agrega velas de `base` a `target`. Apertura = primera, máximo = el mayor, mínimo = el menor, cierre = último,
 * volumen = suma (o `null` si alguna vela no lo trae). La última vela puede estar en formación.
 */
export function resample(candles: Candle[], base: TfKey, target: TfKey): Candle[] {
  if (base === target) return candles;
  if (!canDerive(base, target)) throw new Error(`No se puede armar ${target} desde ${base} sin inventar velas.`);
  const out: Candle[] = [];
  let cur: Candle | null = null;
  for (const k of candles) {
    const b = bucketStart(k.t, target);
    if (!cur || cur.t !== b) {
      if (cur) out.push(cur);
      cur = { t: b, o: k.o, h: k.h, l: k.l, c: k.c, v: k.v, bv: k.bv ?? null };
      continue;
    }
    cur.h = Math.max(cur.h, k.h);
    cur.l = Math.min(cur.l, k.l);
    cur.c = k.c;
    cur.v = cur.v === null || k.v === null ? null : cur.v + k.v;
    cur.bv = cur.bv == null || k.bv == null ? null : cur.bv + k.bv;
  }
  if (cur) out.push(cur);
  return out;
}

/** Heikin Ashi (cálculo estándar). Son velas derivadas: no son precios negociados. */
export function heikinAshi(candles: Candle[]): Candle[] {
  const out: Candle[] = [];
  for (let i = 0; i < candles.length; i++) {
    const k = candles[i] as Candle;
    const c = (k.o + k.h + k.l + k.c) / 4;
    const prev = out[i - 1];
    const o = prev ? (prev.o + prev.c) / 2 : (k.o + k.c) / 2;
    out.push({ t: k.t, o, h: Math.max(k.h, o, c), l: Math.min(k.l, o, c), c, v: k.v, bv: k.bv ?? null });
  }
  return out;
}

// --- Calidad de datos ---

export type QualityIssue =
  | { kind: "duplicada"; t: number }
  | { kind: "desordenada"; t: number }
  | { kind: "inconsistente"; t: number; detail: string }
  | { kind: "hueco"; from: number; to: number; missing: number }
  | { kind: "atipica"; t: number; detail: string };

export const QUALITY_LABEL: Record<QualityIssue["kind"], string> = {
  duplicada: "Vela duplicada",
  desordenada: "Vela fuera de orden",
  inconsistente: "Vela inconsistente",
  hueco: "Velas faltantes",
  atipica: "Precio atípico",
};

/**
 * Revisa una serie: duplicadas, fuera de orden, OHLC imposible (máximo menor que apertura o cierre, precios ≤ 0),
 * huecos (solo si el mercado no cierra: `continuous`) y saltos atípicos (más de `k` veces la mediana de los rangos).
 */
export function qualityIssues(candles: Candle[], tf: TfKey, opts: { continuous: boolean; k?: number } = { continuous: false }): QualityIssue[] {
  const issues: QualityIssue[] = [];
  const ms = TF_MS[tf];
  const ranges = candles
    .map((x) => x.h - x.l)
    .filter((x) => x > 0)
    .sort((a, b) => a - b);
  const medRange = ranges.length ? (ranges[Math.floor(ranges.length / 2)] as number) : 0;
  const k = opts.k ?? 20;
  for (let i = 0; i < candles.length; i++) {
    const x = candles[i] as Candle;
    const p = candles[i - 1];
    if (p && x.t === p.t) issues.push({ kind: "duplicada", t: x.t });
    else if (p && x.t < p.t) issues.push({ kind: "desordenada", t: x.t });
    if (!(x.o > 0 && x.h > 0 && x.l > 0 && x.c > 0)) issues.push({ kind: "inconsistente", t: x.t, detail: "precio cero o negativo" });
    else if (x.h < Math.max(x.o, x.c) - 1e-12 || x.l > Math.min(x.o, x.c) + 1e-12)
      issues.push({ kind: "inconsistente", t: x.t, detail: "el máximo o el mínimo no contienen apertura y cierre" });
    if (p && opts.continuous && ms !== null && x.t - p.t > ms) {
      issues.push({ kind: "hueco", from: p.t + ms, to: x.t - ms, missing: Math.round((x.t - p.t) / ms) - 1 });
    }
    if (p && medRange > 0 && Math.abs(x.o - p.c) > k * medRange) {
      issues.push({
        kind: "atipica",
        t: x.t,
        detail: `salto de apertura ${Math.abs(x.o - p.c).toPrecision(4)} (mediana de rangos ${medRange.toPrecision(4)})`,
      });
    }
  }
  return issues;
}

/** Ordena y saca duplicadas (se queda con la última versión de cada vela). */
export function normalizeCandles(candles: Candle[]): Candle[] {
  const m = new Map<number, Candle>();
  for (const k of candles) m.set(k.t, k);
  return [...m.values()].sort((a, b) => a.t - b.t);
}

/** Fecha UTC «AAAA-MM-DD» de un ms. */
export const utcDay = (t: number) => new Date(t).toISOString().slice(0, 10);
