/**
 * Lectura de velas desde CSV (exportaciones de plataformas o del broker). Detecta columnas por nombre, separador
 * (coma, punto y coma o tab) y formato de fecha (época en segundos o milisegundos, ISO, `aaaa-mm-dd hh:mm`, `dd/mm/aaaa`).
 * Nunca completa velas faltantes: lo que no viene, no existe.
 */
import { type Candle, normalizeCandles, TF_KEYS, TF_MS, type TfKey } from "./candles";
import { tzOffsetMinutes } from "./sessions";

export type CsvParse = { candles: Candle[]; tf: TfKey | null; errors: string[]; skipped: number; columns: Record<string, string> };

const ALIASES: Record<string, string[]> = {
  t: ["time", "timestamp", "date", "datetime", "fecha", "fecha_hora", "date_time", "gmt time", "local time", "<date>"],
  time2: ["hora", "<time>", "hour"],
  o: ["open", "apertura", "o", "<open>"],
  h: ["high", "maximo", "máximo", "max", "h", "<high>"],
  l: ["low", "minimo", "mínimo", "min", "l", "<low>"],
  c: ["close", "cierre", "c", "last", "price", "<close>"],
  v: ["volume", "volumen", "vol", "v", "<vol>", "<tickvol>", "tick volume"],
  bv: ["buy volume", "buy_volume", "taker_buy_volume", "volumen_compra", "askvolume", "ask volume"],
};

function splitLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (const ch of line) {
    if (ch === '"') q = !q;
    else if (ch === sep && !q) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

function num(raw: string | undefined, decimalComma: boolean): number | null {
  if (raw == null || raw === "") return null;
  let s = raw.replace(/\s/g, "");
  if (decimalComma) s = s.replace(/\./g, "").replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Convierte un texto de fecha a ms UTC. `tz` = zona de las fechas sin zona (por defecto UTC). */
export function parseTime(raw: string, tz = "UTC"): number | null {
  const s = raw.trim().replace(/^"|"$/g, "");
  if (/^\d{9,13}(\.\d+)?$/.test(s)) {
    const n = Number(s);
    return n < 1e11 ? Math.round(n * 1000) : Math.round(n);
  }
  let m = s.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/);
  let y: number;
  let mo: number;
  let d: number;
  let hh = 0;
  let mi = 0;
  let ss = 0;
  let zone: string | undefined;
  if (m) {
    y = Number(m[1]);
    mo = Number(m[2]);
    d = Number(m[3]);
    hh = Number(m[4] ?? 0);
    mi = Number(m[5] ?? 0);
    ss = Number(m[6] ?? 0);
    zone = m[7];
  } else {
    m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
    if (!m) return null;
    d = Number(m[1]);
    mo = Number(m[2]);
    y = Number(m[3]);
    hh = Number(m[4] ?? 0);
    mi = Number(m[5] ?? 0);
    ss = Number(m[6] ?? 0);
  }
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || hh > 23 || mi > 59 || ss > 59) return null;
  const base = Date.UTC(y, mo - 1, d, hh, mi, ss);
  if (zone) {
    if (zone === "Z") return base;
    const sign = zone.startsWith("-") ? -1 : 1;
    const z = zone.replace(/[+-:]/g, "");
    return base - sign * (Number(z.slice(0, 2)) * 60 + Number(z.slice(2, 4))) * 60_000;
  }
  if (tz === "UTC") return base;
  // Hora de pared en `tz`: se corrige con el desfase de esa zona en ese momento (contempla horario de verano).
  const off = tzOffsetMinutes(tz, base);
  const guess = base - off * 60_000;
  return base - tzOffsetMinutes(tz, guess) * 60_000;
}

/** Resolución más común entre velas consecutivas (si coincide con una conocida). */
export function detectTf(candles: Candle[]): TfKey | null {
  if (candles.length < 3) return null;
  const counts = new Map<number, number>();
  for (let i = 1; i < Math.min(candles.length, 2000); i++) {
    const d = (candles[i] as Candle).t - (candles[i - 1] as Candle).t;
    counts.set(d, (counts.get(d) ?? 0) + 1);
  }
  const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (best == null) return null;
  for (const k of TF_KEYS) if (TF_MS[k] === best) return k;
  if (best >= 28 * 86_400_000 && best <= 31 * 86_400_000) return "1M";
  // Diarias con fines de semana: el paso más común es 1 día.
  return null;
}

export function parseCandlesCsv(text: string, opts: { tz?: string; maxRows?: number } = {}): CsvParse {
  const errors: string[] = [];
  const lines = text
    .replace(/^﻿/, "")
    .split(/\r?\n/)
    .filter((l) => l.trim() !== "");
  if (lines.length < 2) return { candles: [], tf: null, errors: ["El archivo no tiene filas."], skipped: 0, columns: {} };
  const head = lines[0] as string;
  const sep = head.includes("\t") ? "\t" : (head.match(/;/g)?.length ?? 0) > (head.match(/,/g)?.length ?? 0) ? ";" : ",";
  const cols = splitLine(head, sep).map((c) => c.toLowerCase().replace(/^"|"$/g, ""));
  const idx: Record<string, number> = {};
  const columns: Record<string, string> = {};
  for (const [k, names] of Object.entries(ALIASES)) {
    const i = cols.findIndex((c) => names.includes(c));
    if (i >= 0) {
      idx[k] = i;
      columns[k] = cols[i] as string;
    }
  }
  for (const k of ["t", "o", "h", "l", "c"]) {
    if (idx[k] === undefined)
      errors.push(`Falta la columna ${k === "t" ? "de fecha" : k === "o" ? "open" : k === "h" ? "high" : k === "l" ? "low" : "close"}.`);
  }
  if (errors.length) return { candles: [], tf: null, errors, skipped: 0, columns };
  const decimalComma = sep === ";";
  const max = opts.maxRows ?? 500_000;
  const out: Candle[] = [];
  let skipped = 0;
  for (let r = 1; r < lines.length && out.length < max; r++) {
    const f = splitLine(lines[r] as string, sep);
    const tRaw = idx.time2 !== undefined ? `${f[idx.t as number]} ${f[idx.time2]}` : (f[idx.t as number] ?? "");
    const t = parseTime(tRaw, opts.tz);
    const o = num(f[idx.o as number], decimalComma);
    const h = num(f[idx.h as number], decimalComma);
    const l = num(f[idx.l as number], decimalComma);
    const c = num(f[idx.c as number], decimalComma);
    if (t === null || o === null || h === null || l === null || c === null || h < l || o <= 0 || c <= 0) {
      skipped++;
      if (errors.length < 5) errors.push(`Fila ${r + 1}: no se pudo leer (${(lines[r] as string).slice(0, 60)}).`);
      continue;
    }
    const v = idx.v !== undefined ? num(f[idx.v], decimalComma) : null;
    const bv = idx.bv !== undefined ? num(f[idx.bv], decimalComma) : null;
    out.push({ t, o, h, l, c, v, bv }); // se guardan tal cual; el control de calidad marca las inconsistentes
  }
  if (lines.length - 1 > max) errors.push(`Se leyeron las primeras ${max} filas.`);
  const candles = normalizeCandles(out);
  return { candles, tf: detectTf(candles), errors, skipped, columns };
}
