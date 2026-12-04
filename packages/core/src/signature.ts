/**
 * Firma dibujada (aceptación de presupuestos): trazos normalizados a un lienzo de 1000 × 400.
 * Puro y seguro en el cliente: lo usan el lienzo (navegador), la validación (servidor) y el PDF (SVG).
 */
export const SIGNATURE_W = 1000;
export const SIGNATURE_H = 400;
export const SIGNATURE_MAX_STROKES = 60;
export const SIGNATURE_MAX_POINTS = 5000;
/** Largo mínimo de tinta (en unidades del lienzo) para que cuente como firma y no como un punto o una raya al pasar. */
export const SIGNATURE_MIN_INK = 150;

export type SignaturePoint = [number, number];
export type SignatureStrokes = SignaturePoint[][];

/**
 * Valida trazos que llegan de un formulario (JSON). Devuelve null si está vacío; lanza si es inválido.
 * Redondea, recorta al lienzo y descarta trazos vacíos.
 */
export function parseSignature(raw: unknown): SignatureStrokes | null {
  if (raw === null || raw === undefined || raw === "") return null;
  let data: unknown = raw;
  if (typeof raw === "string") {
    if (raw.length > 200_000) throw new Error("La firma es demasiado grande");
    try {
      data = JSON.parse(raw);
    } catch {
      throw new Error("La firma no se pudo leer");
    }
  }
  if (!Array.isArray(data)) throw new Error("La firma no se pudo leer");
  if (data.length > SIGNATURE_MAX_STROKES) throw new Error("La firma tiene demasiados trazos");
  let total = 0;
  const out: SignatureStrokes = [];
  for (const s of data) {
    if (!Array.isArray(s)) throw new Error("La firma no se pudo leer");
    const stroke: SignaturePoint[] = [];
    for (const p of s) {
      if (!Array.isArray(p) || p.length !== 2 || typeof p[0] !== "number" || typeof p[1] !== "number" || !Number.isFinite(p[0]) || !Number.isFinite(p[1]))
        throw new Error("La firma no se pudo leer");
      stroke.push([Math.round(Math.min(SIGNATURE_W, Math.max(0, p[0]))), Math.round(Math.min(SIGNATURE_H, Math.max(0, p[1])))]);
    }
    total += stroke.length;
    if (total > SIGNATURE_MAX_POINTS) throw new Error("La firma es demasiado grande");
    if (stroke.length) out.push(stroke);
  }
  return out.length ? out : null;
}

/** Largo total de la tinta (suma de los segmentos). */
export function signatureInk(strokes: SignatureStrokes | null | undefined): number {
  let n = 0;
  for (const s of strokes ?? [])
    for (let i = 1; i < s.length; i++) n += Math.hypot((s[i]?.[0] ?? 0) - (s[i - 1]?.[0] ?? 0), (s[i]?.[1] ?? 0) - (s[i - 1]?.[1] ?? 0));
  return Math.round(n);
}

const mid = (a: SignaturePoint, b: SignaturePoint): SignaturePoint => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const f = (n: number) => String(Math.round(n * 10) / 10);

/** Atributo `d` de un `<path>` SVG con los trazos suavizados (mismas curvas que el lienzo). */
export function signaturePath(strokes: SignatureStrokes): string {
  const parts: string[] = [];
  for (const s of strokes) {
    const first = s[0];
    if (!first) continue;
    parts.push(`M${f(first[0])} ${f(first[1])}`);
    if (s.length === 1) {
      parts.push(`l0.1 0`);
      continue;
    }
    for (let i = 1; i < s.length - 1; i++) {
      const p = s[i] as SignaturePoint;
      const m = mid(p, s[i + 1] as SignaturePoint);
      parts.push(`Q${f(p[0])} ${f(p[1])} ${f(m[0])} ${f(m[1])}`);
    }
    const last = s[s.length - 1] as SignaturePoint;
    parts.push(`L${f(last[0])} ${f(last[1])}`);
  }
  return parts.join("");
}

/** SVG completo (para el PDF y la constancia). `color` admite cualquier color CSS. */
export function signatureSvg(strokes: SignatureStrokes, opts: { color?: string; label?: string } = {}): string {
  const label = (opts.label ?? "Firma").replace(/[&<>"']/g, "");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIGNATURE_W} ${SIGNATURE_H}" role="img" aria-label="${label}"><path d="${signaturePath(strokes)}" fill="none" stroke="${opts.color ?? "currentColor"}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

/** Huella corta para mostrar («a1b2 c3d4 e5f6 a7b8»): los primeros 16 caracteres del hash en grupos de 4. */
export function shortHash(hex: string | null | undefined): string {
  return (hex ?? "")
    .slice(0, 16)
    .replace(/(.{4})(?=.)/g, "$1 ")
    .trim();
}
