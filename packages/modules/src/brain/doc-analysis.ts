import { formatCuit, formatDate, formatMoney, isValidCuit } from "@agencyos/core";
import type { schema } from "@agencyos/db";
import { normText, STOP } from "./text";

/**
 * Lectura de documentos del Cerebro, sin servicios externos ni IA paga:
 * - `summarize`: resumen extractivo (las oraciones con más contenido característico del documento, en su orden).
 * - `extractFacts`: datos útiles detectados en el texto (fechas, montos, CUIT válidos, emails, teléfonos y webs).
 * Funciones puras: se prueban sin base.
 */

export type DocFact = schema.DocFact;

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const MAX_PER_KIND = 12;

/** Palabras (letras con acentos, números pegados) de un texto. */
export function countWords(text: string): number {
  return text.match(/\p{L}[\p{L}\p{N}'’-]*/gu)?.length ?? 0;
}

/** Oraciones legibles del texto (sin encabezados sueltos, numeraciones ni líneas de puros números). */
export function sentencesOf(text: string): string[] {
  return text
    .replace(/[ \t]+/g, " ")
    .replace(/-\n(?=\p{Ll})/gu, "")
    .split(/(?<=[.!?…])\s+|\n{2,}|\n(?=[\p{Lu}•·\-–\d])/u)
    .map((s) => s.replace(/\s*\n\s*/g, " ").trim())
    .filter((s) => s.length >= 40 && s.length <= 600 && (s.match(/\p{L}/gu)?.length ?? 0) > s.length * 0.55);
}

/**
 * Resumen extractivo: puntúa cada oración por la frecuencia de sus términos característicos (sin palabras vacías),
 * normalizada por largo, con un plus para las primeras del documento. Devuelve hasta `max` en el orden original.
 */
export function summarize(text: string, max = 4): string[] {
  const sentences = sentencesOf(text);
  if (!sentences.length) {
    const t = text.replace(/\s+/g, " ").trim();
    return t ? [t.length > 320 ? `${t.slice(0, 317)}…` : t] : [];
  }
  if (sentences.length <= max) return sentences.map((s) => (s.length > 320 ? `${s.slice(0, 317)}…` : s));
  const freq = new Map<string, number>();
  const termsOf = (s: string) => (normText(s).match(/[a-z0-9ñ]{4,}/g) ?? []).filter((w) => !STOP.has(w));
  for (const s of sentences) for (const w of new Set(termsOf(s))) freq.set(w, (freq.get(w) ?? 0) + 1);
  const scored = sentences.map((s, i) => {
    const terms = termsOf(s);
    const uniq = new Set(terms);
    let score = 0;
    // términos que se repiten en el documento (pero no en todas las oraciones) pesan más
    for (const w of uniq) {
      const f = freq.get(w) ?? 0;
      if (f > 1 && f < sentences.length * 0.6) score += Math.log(1 + f);
    }
    score /= Math.sqrt(Math.max(8, terms.length));
    const pos = i / sentences.length;
    if (i === 0) score *= 1.35;
    else if (pos < 0.15) score *= 1.15;
    return { s, i, score };
  });
  return scored
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, max)
    .sort((a, b) => a.i - b.i)
    .map((x) => (x.s.length > 320 ? `${x.s.slice(0, 317)}…` : x.s));
}

const pad = (n: number) => String(n).padStart(2, "0");
function validDate(y: number, m: number, d: number): string | null {
  if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** "1.234.567,89" / "1234,5" / "1,234.56" → "1234567.89" (o null si no es un número razonable). */
export function parseAmount(raw: string): string | null {
  let s = raw.replace(/\s/g, "");
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s) || /^\d+(,\d{1,2})?$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(s)) s = s.replace(/,/g, "");
  else if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n <= 0 || n >= 1e13) return null;
  return n.toFixed(2);
}

const CURRENCY: [RegExp, string][] = [
  [/^(u\$s|us\$|usd|u\$d|dólares|dolares)$/i, "USD"],
  [/^(eur|€|euros)$/i, "EUR"],
  [/^(\$|ars|ar\$|pesos)$/i, "ARS"],
];
const currencyOf = (sym: string) => CURRENCY.find(([re]) => re.test(sym.trim()))?.[1] ?? "ARS";

/** Datos detectados en el texto, sin repetir, en orden de aparición y agrupados por tipo. */
export function extractFacts(text: string): DocFact[] {
  const src = text.slice(0, 400_000);
  const out: DocFact[] = [];
  const seen = new Set<string>();
  const count: Record<string, number> = {};
  const push = (f: DocFact, key = `${f.kind}:${f.value}`) => {
    if (seen.has(key) || (count[f.kind] ?? 0) >= MAX_PER_KIND) return;
    seen.add(key);
    count[f.kind] = (count[f.kind] ?? 0) + 1;
    out.push(f);
  };
  const found: { at: number; f: DocFact; key?: string }[] = [];

  // Fechas: 15/03/2027, 15-3-27, 15.03.2027 y «15 de marzo de 2027» (sin año no se toma: sería ambigua)
  for (const m of src.matchAll(/(?<!\d|\d[/.-])(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d|[/.-]\d)/g)) {
    const y = Number(m[3]?.length === 2 ? `20${m[3]}` : m[3]);
    const iso = validDate(y, Number(m[2]), Number(m[1]));
    if (iso) found.push({ at: m.index ?? 0, f: { kind: "date", value: iso, iso, label: formatDate(iso) } });
  }
  const monthRe = new RegExp(`\\b(\\d{1,2})(?:º|°)?\\s+de\\s+(${MONTHS.join("|")}|setiembre)\\s+(?:de|del)\\s+(\\d{4})\\b`, "giu");
  for (const m of src.matchAll(monthRe)) {
    const name = (m[2] ?? "").toLowerCase();
    const mo = name === "setiembre" ? 9 : MONTHS.indexOf(name) + 1;
    const iso = validDate(Number(m[3]), mo, Number(m[1]));
    if (iso) found.push({ at: m.index ?? 0, f: { kind: "date", value: iso, iso, label: formatDate(iso) } });
  }

  // Montos con moneda: $ 1.234.567,89 · USD 1.500 · U$S 300 · 45.000 pesos
  for (const m of src.matchAll(/(u\$s|us\$|u\$d|usd|ar\$|ars|eur|€|\$)\s?(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)/giu)) {
    const value = parseAmount(m[2] ?? "");
    if (!value) continue;
    const cur = currencyOf(m[1] ?? "$");
    found.push({ at: m.index ?? 0, f: { kind: "money", value, label: formatMoney(value, cur), iso: cur }, key: `money:${cur}:${value}` });
  }
  for (const m of src.matchAll(/(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?)\s?(pesos|dólares|dolares|euros)\b/giu)) {
    const value = parseAmount(m[1] ?? "");
    if (!value) continue;
    const cur = currencyOf(m[2] ?? "pesos");
    found.push({ at: m.index ?? 0, f: { kind: "money", value, label: formatMoney(value, cur), iso: cur }, key: `money:${cur}:${value}` });
  }

  // CUIT/CUIL con dígito verificador válido
  for (const m of src.matchAll(/(?<!\d)(\d{2})[-\s.]?(\d{8})[-\s.]?(\d)(?!\d)/g)) {
    const raw = `${m[1]}${m[2]}${m[3]}`;
    if (/^(20|23|24|25|26|27|30|33|34)/.test(raw) && isValidCuit(raw))
      found.push({ at: m.index ?? 0, f: { kind: "cuit", value: raw, label: formatCuit(raw) } });
  }

  // Emails
  for (const m of src.matchAll(/[\p{L}\d._%+-]+@[\p{L}\d.-]+\.[a-z]{2,}/giu)) {
    const value = (m[0] ?? "").toLowerCase().replace(/\.+$/, "");
    found.push({ at: m.index ?? 0, f: { kind: "email", value, label: value } });
  }

  // Teléfonos: con +54 o con una palabra que lo anuncie (tel., cel., WhatsApp…); así no se confunden con otros números
  const phoneBody = String.raw`(\+?54[\s-]?9?[\s-]?)?(\(?0?\d{2,4}\)?[\s-]?)?(15[\s-]?)?\d{3,4}[\s-]?\d{4}`;
  const phoneRes = [
    new RegExp(String.raw`(?:tel(?:éfono|efono)?s?|cel(?:ular)?|m[oó]vil|whats?app|wsp|wa)\.?:?\s*(${phoneBody})`, "giu"),
    /(?<![\d+])(\+54[\s-]?9?[\s-]?\(?\d{2,4}\)?[\s-]?\d{3,4}[\s-]?\d{4})(?!\d)/gu,
  ];
  for (const re of phoneRes) {
    for (const m of src.matchAll(re)) {
      const label = (m[1] ?? "").trim();
      const digits = label.replace(/\D/g, "");
      if (digits.length < 8 || digits.length > 13) continue;
      found.push({ at: m.index ?? 0, f: { kind: "phone", value: digits, label }, key: `phone:${digits.slice(-8)}` });
    }
  }

  // Webs
  for (const m of src.matchAll(/\b(?:https?:\/\/|www\.)[^\s<>()"'«»]+/giu)) {
    const value = (m[0] ?? "").replace(/[.,;:!?)\]]+$/, "");
    if (value.length < 8) continue;
    found.push({ at: m.index ?? 0, f: { kind: "url", value, label: value.replace(/^https?:\/\//, "").replace(/\/$/, "") } });
  }

  const ORDER: DocFact["kind"][] = ["date", "money", "cuit", "email", "phone", "url"];
  found.sort((a, b) => ORDER.indexOf(a.f.kind) - ORDER.indexOf(b.f.kind) || a.at - b.at);
  for (const x of found) push(x.f, x.key);
  return out;
}

export const FACT_LABEL: Record<DocFact["kind"], string> = {
  date: "Fechas",
  money: "Montos",
  cuit: "CUIT",
  email: "Emails",
  phone: "Teléfonos",
  url: "Webs",
};

/** Lectura completa: palabras, resumen y datos. */
export function analyzeText(text: string) {
  return { words: countWords(text), summary: summarize(text), facts: extractFacts(text) };
}
