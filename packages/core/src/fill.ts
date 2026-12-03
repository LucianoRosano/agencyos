/**
 * Variables entre llaves dobles para textos guardados (respuestas rápidas, plantillas): `{{nombre}}`, `{{ saldo }}`…
 * Seguro para el cliente: la ficha completa el texto en vivo al elegir otro contacto.
 */

/** Variables de las respuestas rápidas, con lo que significan (se muestran al escribir una). */
export const REPLY_VARIABLES = [
  { key: "nombre", hint: "nombre de pila del contacto (o el del cliente)" },
  { key: "contacto", hint: "nombre completo del contacto" },
  { key: "cliente", hint: "nombre del cliente" },
  { key: "proyecto", hint: "proyecto en curso más reciente" },
  { key: "saldo", hint: "lo que debe (pendiente y vencido)" },
  { key: "vence", hint: "fecha del cobro pendiente más antiguo" },
  { key: "fecha", hint: "fecha de hoy" },
  { key: "firma", hint: "tu nombre" },
] as const;

export type ReplyVariable = (typeof REPLY_VARIABLES)[number]["key"];
export type ReplyVars = Partial<Record<ReplyVariable, string>>;

const norm = (k: string) => k.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * Reemplaza `{{variable}}` (con o sin espacios, sin importar mayúsculas ni acentos) por su valor. Una variable conocida
 * sin dato queda vacía; una desconocida queda tal cual (así se nota el error de tipeo).
 */
export function fillVariables(text: string, vars: Record<string, string | null | undefined>, known: readonly string[] = REPLY_VARIABLES.map((v) => v.key)) {
  const values = new Map(Object.entries(vars).map(([k, v]) => [norm(k), v ?? ""]));
  const knownSet = new Set(known.map(norm));
  return text.replace(/\{\{\s*([\p{L}_][\p{L}\d_.]*)\s*\}\}/gu, (m, k: string) => {
    const key = norm(k);
    if (values.has(key)) return values.get(key) ?? "";
    return knownSet.has(key) ? "" : m;
  });
}

/** Variables que usa un texto (en orden, sin repetir), normalizadas. */
export function variablesIn(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/\{\{\s*([\p{L}_][\p{L}\d_.]*)\s*\}\}/gu)) {
    const k = norm(m[1] ?? "");
    if (k && !out.includes(k)) out.push(k);
  }
  return out;
}

/** Nombre de pila: "María José Pérez" → "María José" (nombre compuesto común), "Luciano Rosano" → "Luciano". */
export function firstName(full: string | null | undefined): string {
  const parts = (full ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "";
  const [a, b] = parts;
  if (b && parts.length >= 3 && /^(jos[eé]|mar[ií]a|luis|ana|juan|pablo|paula|manuel|ignacio|sol|laura|ines|inés)$/i.test(b)) return `${a} ${b}`;
  return a ?? "";
}
