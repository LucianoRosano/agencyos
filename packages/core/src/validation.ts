import { z } from "zod";
import { isValidCuit } from "./cuit";
import { toCents } from "./money";

const emptyToUndef = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

export const zText = (max = 500) => z.preprocess(emptyToUndef, z.string().trim().max(max, `Máximo ${max} caracteres`));
export const zRequired = (max = 200, label = "Este campo") =>
  z
    .string({ error: `${label} es obligatorio` })
    .trim()
    .min(1, `${label} es obligatorio`)
    .max(max, `Máximo ${max} caracteres`);
// El `.optional()` va adentro del preprocess: si no, "" → undefined falla contra z.string() (zod 4).
export const zOptText = (max = 2000) => z.preprocess(emptyToUndef, z.string().trim().max(max, `Máximo ${max} caracteres`).optional());
export const zUuid = z.string().uuid("Identificador inválido");
export const zOptUuid = z.preprocess(emptyToUndef, z.string().uuid("Identificador inválido").optional());
export const zDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida");
export const zOptDate = z.preprocess(emptyToUndef, zDate.optional());
export const zOptTime = z.preprocess(
  emptyToUndef,
  z
    .string()
    .regex(/^\d{2}:\d{2}$/, "Hora inválida")
    .optional(),
);
export const zCurrency = z.enum(["ARS", "USD"], { error: "Moneda inválida" });
export const zEmail = z.preprocess(emptyToUndef, z.string().trim().email("Email inválido").optional());
export const zPhone = z.preprocess(
  emptyToUndef,
  z
    .string()
    .trim()
    .regex(/^[+\d][\d\s\-()]{5,24}$/, "Teléfono inválido")
    .optional(),
);
export const zCuit = z.preprocess(emptyToUndef, z.string().trim().refine(isValidCuit, "CUIT inválido (revisá el dígito verificador)").optional());
export const zUrl = z.preprocess((v) => {
  const s = emptyToUndef(v);
  if (typeof s === "string" && !/^https?:\/\//i.test(s)) return `https://${s}`;
  return s;
}, z.string().url("URL inválida").optional());

/**
 * Monto decimal ≥ 0 como string normalizado ("1234.50"). Acepta coma decimal y punto de miles es-AR:
 * «1.234,56», «45.000», «1.250.000», «$ 12.500», «1234.5».
 */
/** Número escrito en formato argentino → string normalizado: «1.700» → "1700", «1.250,5» → "1250.5", «1234.5» → "1234.5". */
export function normalizeArNumber(v: unknown): unknown {
  if (typeof v !== "string") return v;
  const s = v
    .trim()
    .replace(/^\$\s*/, "")
    .replace(/\s|%/g, "");
  if (s.includes(",")) return s.replace(/\./g, "").replace(",", ".");
  // Sin coma: «45.000» o «1.250.000» son miles (formato argentino); «1234.5» es decimal.
  if (/^\d{1,3}(\.\d{3})+$/.test(s)) return s.replace(/\./g, "");
  return s;
}

export const zMoney = z.preprocess(
  normalizeArNumber,
  z
    .union([z.string(), z.number()])
    .transform((v) => String(v))
    .refine((v) => /^\d+(\.\d{1,2})?$/.test(v), "Monto inválido")
    .transform((v) => {
      const c = toCents(v);
      return `${c / 100n}.${(c % 100n).toString().padStart(2, "0")}`;
    }),
);
export const zOptMoney = z.preprocess(emptyToUndef, zMoney.optional());
export const zPositiveMoney = zMoney.refine((v) => toCents(v) > 0n, "El monto debe ser mayor a cero");
export const zInt = (min: number, max: number) => z.coerce.number().int().min(min).max(max);
export const zBool = z.preprocess((v) => v === "on" || v === "true" || v === true || v === "1", z.boolean());

/** FormData → objeto plano (arrays para claves repetidas terminadas en []). */
export function formToObject(fd: FormData): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of fd.entries()) {
    if (k.startsWith("$ACTION")) continue;
    const val = typeof v === "string" ? v : v;
    if (k.endsWith("[]")) {
      const key = k.slice(0, -2);
      const prev = out[key] as unknown[] | undefined;
      if (prev) prev.push(val);
      else out[key] = [val];
    } else out[k] = val;
  }
  return out;
}
