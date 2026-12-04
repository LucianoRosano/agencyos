import { assertCan, type Ctx, normalizeArNumber, todayAR, validation } from "@agencyos/core";
import { recordEvent } from "@agencyos/core/events";
import { getDb, schema } from "@agencyos/db";
import { desc, sql } from "drizzle-orm";
import { z } from "zod";

/**
 * Cotización del dólar automática (gratis, sin cuenta): DolarAPI (https://dolarapi.com, datos públicos de Argentina).
 * El worker guarda las cotizaciones del día; la app las muestra y las ofrece para completar la cotización de un
 * movimiento o un presupuesto en dólares. Nunca se aplica sola: siempre la elige la persona.
 */
export const FX_SOURCES = ["oficial", "bolsa", "blue", "contadoconliqui", "tarjeta", "mayorista", "cripto"] as const;
export type FxSource = (typeof FX_SOURCES)[number];
export const FX_LABEL: Record<FxSource, string> = {
  oficial: "Oficial",
  bolsa: "MEP",
  blue: "Blue",
  contadoconliqui: "CCL",
  tarjeta: "Tarjeta",
  mayorista: "Mayorista",
  cripto: "Cripto",
};
/** Las que se muestran en la app (en este orden). */
export const FX_SHOWN: FxSource[] = ["oficial", "bolsa", "blue"];
/** Otras monedas en pesos (cotización de bancos, DolarAPI): euro, real, peso chileno y peso uruguayo. */
export const FX_OTHER = ["eur", "brl", "clp", "uyu"] as const;
export type FxOther = (typeof FX_OTHER)[number];

const apiRow = z.object({
  casa: z.string(),
  compra: z.number().nonnegative().nullable(),
  venta: z.number().nonnegative().nullable(),
  fechaActualizacion: z.string().nullable().optional(),
});

const fxUrl = () => process.env.FX_API_URL ?? "https://dolarapi.com/v1/dolares";
const fxOtherUrl = () => process.env.FX_API_OTHER_URL ?? "https://dolarapi.com/v1/cotizaciones";

/** Trae las cotizaciones y guarda las del día (una fila por tipo; si ya estaba, se actualiza). */
export async function refreshFxRates(fetchImpl: typeof fetch = fetch) {
  if (process.env.FX_DISABLED === "1") return { saved: 0, skipped: true };
  const res = await fetchImpl(fxUrl(), { signal: AbortSignal.timeout(10_000), headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`DolarAPI respondió ${res.status}`);
  const rows = z.array(apiRow).parse(await res.json());
  const day = todayAR();
  // Otras monedas (euro, real…): si falla, siguen las del dólar.
  let others: { casa: string; compra: number | null; venta: number | null; fechaActualizacion?: string | null }[] = [];
  try {
    const r2 = await fetchImpl(fxOtherUrl(), { signal: AbortSignal.timeout(10_000), headers: { accept: "application/json" } });
    if (r2.ok)
      others = z
        .array(apiRow.extend({ moneda: z.string() }))
        .parse(await r2.json())
        .map((r) => ({ ...r, casa: r.moneda.toLowerCase() }))
        .filter((r) => (FX_OTHER as readonly string[]).includes(r.casa));
  } catch {
    others = [];
  }
  const values = [...rows.filter((r): r is typeof r & { casa: FxSource } => (FX_SOURCES as readonly string[]).includes(r.casa)), ...others]
    .filter((r) => (r.venta ?? r.compra ?? 0) > 0)
    .map((r) => ({
      day,
      source: r.casa,
      buy: r.compra === null ? null : r.compra.toFixed(4),
      sell: r.venta === null ? null : r.venta.toFixed(4),
      quotedAt: r.fechaActualizacion ? new Date(r.fechaActualizacion) : null,
      fetchedAt: new Date(),
    }));
  if (!values.length) return { saved: 0, skipped: false };
  await getDb()
    .insert(schema.fxRate)
    .values(values)
    .onConflictDoUpdate({
      target: [schema.fxRate.day, schema.fxRate.source],
      set: { buy: sql`excluded.buy`, sell: sql`excluded.sell`, quotedAt: sql`excluded.quoted_at`, fetchedAt: sql`excluded.fetched_at` },
    });
  return { saved: values.length, skipped: false };
}

export type FxQuote = { source: FxSource; label: string; buy: string | null; sell: string | null; day: string; quotedAt: Date | null };

/** Última cotización guardada de cada tipo mostrado (puede ser de días anteriores si el worker no corrió). */
export async function latestFxRates(): Promise<FxQuote[]> {
  const rows = await getDb()
    .selectDistinctOn([schema.fxRate.source])
    .from(schema.fxRate)
    .where(
      sql`${schema.fxRate.source} in (${sql.join(
        FX_SHOWN.map((s) => sql`${s}`),
        sql`, `,
      )})`,
    )
    .orderBy(schema.fxRate.source, desc(schema.fxRate.day));
  const by = new Map(rows.map((r) => [r.source, r]));
  return FX_SHOWN.filter((s) => by.has(s)).map((s) => {
    const r = by.get(s);
    return { source: s, label: FX_LABEL[s], buy: r?.buy ?? null, sell: r?.sell ?? null, day: r?.day ?? "", quotedAt: r?.quotedAt ?? null };
  });
}

// --- Alertas de divisas (de cada persona) ---

const ALERT_SOURCES = [...FX_SOURCES, ...FX_OTHER] as const;
export const fxAlertInput = z
  .object({
    source: z.enum(ALERT_SOURCES, { message: "Elegí qué cotización mirar" }),
    kind: z.enum(["above", "below", "move", "gap"], { message: "Elegí cuándo avisarte" }),
    threshold: z.preprocess(
      normalizeArNumber,
      z.coerce.number({ message: "Poné un número" }).positive("Tiene que ser mayor que cero").max(100_000_000, "Es demasiado grande"),
    ),
    note: z
      .string()
      .trim()
      .max(200, "Máximo 200 caracteres")
      .optional()
      .transform((v) => v || null),
  })
  .superRefine((v, c) => {
    if ((v.kind === "move" || v.kind === "gap") && v.threshold > 100)
      c.addIssue({ code: "custom", path: ["threshold"], message: "Para un porcentaje, poné un número hasta 100" });
    if (v.kind === "gap" && v.source === "oficial")
      c.addIssue({ code: "custom", path: ["source"], message: "La brecha se mide contra el oficial: elegí otro dólar" });
  });

export async function createFxAlert(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "create", "fx");
  if (!ctx.userId) throw validation("Las alertas son de una persona");
  const v = fxAlertInput.parse(raw);
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.fxAlert)
      .values({ ...v, threshold: v.threshold.toFixed(4), userId: ctx.userId as string, workspaceId: ctx.workspaceId, createdBy: ctx.userId })
      .returning();
    if (!row) throw new Error("No se pudo crear");
    await recordEvent(t, ctx, {
      type: "divisas.alerta_creada",
      entityType: "fx_alert",
      entityId: row.id,
      summary: `Creó una alerta de ${FX_LABEL_ALL[v.source]}`,
    });
    return row;
  });
}

/** Nombre corto de cualquier cotización (dólares y otras monedas). */
export const FX_LABEL_ALL: Record<string, string> = { ...FX_LABEL, eur: "Euro", brl: "Real", clp: "Peso chileno", uyu: "Peso uruguayo" };
