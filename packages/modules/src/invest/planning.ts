import { assertCan, type Ctx, notFound } from "@agencyos/core";
import { recordEvent } from "@agencyos/core/events";
import { schema } from "@agencyos/db";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../shared/db";

/**
 * Tus reglas de riesgo y de retiro (en `workspace.settings.investPlanning`): cuánto arriesgás por operación, el tope por
 * posición, cuánto gastás por mes (en dólares) para «Vivir de rentas», la tasa de retiro y los años que tiene que durar.
 */
export type InvestPlanning = {
  riskPct: number;
  maxPositionPct: number;
  monthlyExpenseUsd: number | null;
  withdrawalPct: number;
  horizonYears: number;
  /** Inflación en dólares que se asume para el retiro (%). */
  usdInflationPct: number;
};

export const PLANNING_DEFAULTS: InvestPlanning = {
  riskPct: 1,
  maxPositionPct: 20,
  monthlyExpenseUsd: null,
  withdrawalPct: 3.5,
  horizonYears: 40,
  usdInflationPct: 2.5,
};

const num = (min: number, max: number, msg: string) =>
  z.preprocess(
    (v) => (typeof v === "string" ? (v.trim() === "" ? undefined : Number(v.replace(/\./g, "").replace(",", "."))) : v),
    z.number({ error: msg }).min(min, msg).max(max, msg),
  );

export const planningInput = z.object({
  riskPct: num(0.1, 10, "Entre 0,1 y 10 %").optional(),
  maxPositionPct: num(1, 100, "Entre 1 y 100 %").optional(),
  monthlyExpenseUsd: z.preprocess((v) => (v === "" ? null : v), num(0, 1_000_000, "Escribí un monto en dólares").nullable()).optional(),
  withdrawalPct: num(1, 10, "Entre 1 y 10 %").optional(),
  horizonYears: num(5, 70, "Entre 5 y 70 años").optional(),
  usdInflationPct: num(0, 15, "Entre 0 y 15 %").optional(),
});

export async function getPlanning(ctx: Ctx): Promise<InvestPlanning> {
  assertCan(ctx, "read", "investment");
  const [ws] = await getDb().select({ settings: schema.workspace.settings }).from(schema.workspace).where(eq(schema.workspace.id, ctx.workspaceId));
  const saved = (ws?.settings as { investPlanning?: Partial<InvestPlanning> } | undefined)?.investPlanning ?? {};
  return { ...PLANNING_DEFAULTS, ...saved };
}

export async function setPlanning(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "investment");
  const input = planningInput.parse(raw);
  return getDb().transaction(async (t) => {
    const [w] = await t.select().from(schema.workspace).where(eq(schema.workspace.id, ctx.workspaceId)).for("update");
    if (!w) throw notFound("El espacio de trabajo");
    const prev = (w.settings as { investPlanning?: Partial<InvestPlanning> }).investPlanning ?? {};
    const next = { ...PLANNING_DEFAULTS, ...prev, ...Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined)) } as InvestPlanning;
    await t
      .update(schema.workspace)
      .set({ settings: { ...w.settings, investPlanning: next } as typeof w.settings })
      .where(eq(schema.workspace.id, ctx.workspaceId));
    await recordEvent(t, ctx, {
      type: "inversion.reglas",
      entityType: "workspace",
      entityId: ctx.workspaceId,
      summary: `Cambió sus reglas: arriesgar ${next.riskPct} % por operación, tope ${next.maxPositionPct} % por posición${next.monthlyExpenseUsd ? `, gasto de US$ ${next.monthlyExpenseUsd} por mes` : ""}`,
    });
    return next;
  });
}
