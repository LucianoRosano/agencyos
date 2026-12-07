import { assertCan, type Ctx, normalizeArNumber, notFound, validation, zOptText, zOptUuid, zRequired } from "@agencyos/core";
import { recordEvent } from "@agencyos/core/events";
import {
  baselineFromMonths,
  DEFAULT_CONTEXT,
  describeAssumptions,
  NO_CHANGES,
  runScenarios,
  sensitivity,
  type TwinBaseline,
  type TwinContext,
  type TwinLevers,
  type TwinScenarios,
} from "@agencyos/core/twin";
import { schema } from "@agencyos/db";
import { and, asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, scoped } from "../shared/db";

/**
 * Gemelo digital y planificación de escenarios (docs/21 §2). La línea base sale de los meses reales cargados en
 * Negocios; lo que no hay se completa a mano y queda marcado como supuesto. Calcular no escribe nada; guardar deja la
 * simulación en el historial para comparar.
 */

const blank = (v: unknown) => (v === "" || v === null || v === undefined ? undefined : v);
/** Números escritos a la argentina: «1.500.000», «12,5», «-3». */
export const arNum = (v: unknown): unknown => {
  if (typeof v !== "string") return v;
  const neg = v.trim().startsWith("-");
  const n = normalizeArNumber(v.trim().replace(/^-/, ""));
  if (n === "") return undefined;
  return (neg ? -1 : 1) * Number(n);
};
const num = (min: number, max: number, label: string) =>
  z.preprocess(
    (v) => arNum(blank(v)),
    z
      .number({ error: `${label}: escribí un número` })
      .min(min, `${label}: mínimo ${min.toLocaleString("es-AR")}`)
      .max(max, `${label}: máximo ${max.toLocaleString("es-AR")}`)
      .optional(),
  );

export const simulationInput = z.object({
  name: z.preprocess(blank, z.string().trim().max(120).optional()),
  ventureId: zOptUuid,
  notes: zOptText(2000),
  // Línea base: vacío = dato real de Negocios (si hay).
  sales: num(0, 1e13, "Ventas por mes"),
  cogsPct: num(0, 100, "Costo de lo vendido"),
  fixedCosts: num(0, 1e13, "Gastos fijos"),
  realMonths: num(1, 12, "Meses a promediar"),
  // Contexto
  horizonMonths: num(1, 36, "Horizonte"),
  monthlyGrowthPct: num(-20, 50, "Crecimiento mensual"),
  inflationMonthlyPct: num(0, 50, "Inflación mensual"),
  passThroughPct: num(0, 100, "Traslado a precios"),
  spreadPct: num(0, 60, "Amplitud de escenarios"),
  // Palancas
  priceChangePct: num(-90, 500, "Cambio de precio"),
  elasticity: num(-5, 0, "Elasticidad"),
  demandChangePct: num(-90, 500, "Cambio de demanda"),
  cogsChangePct: num(-90, 500, "Cambio del costo"),
  fixedCostsChangePct: num(-90, 500, "Cambio de gastos fijos"),
  adSpend: num(0, 1e12, "Publicidad"),
  adReturn: num(0, 100, "Retorno de la publicidad"),
  newProducts: num(0, 10_000, "Productos nuevos"),
  salesPerNewProduct: num(0, 1e12, "Venta por producto nuevo"),
  stockPerNewProduct: num(0, 1e12, "Stock por producto nuevo"),
  branchSales: num(0, 1e13, "Ventas de la sucursal"),
  branchRampMonths: num(0, 36, "Meses hasta madurar"),
  branchFixedCosts: num(0, 1e13, "Gastos fijos de la sucursal"),
  branchInvestment: num(0, 1e13, "Inversión de la sucursal"),
  newStaff: num(0, 1000, "Personal nuevo"),
  staffMonthlyCost: num(0, 1e12, "Costo por persona"),
  fxChangePct: num(-90, 1000, "Cambio del dólar"),
  importedCostSharePct: num(0, 100, "Parte dolarizada del costo"),
});
export type SimulationInput = z.infer<typeof simulationInput>;

export type SimulationModel = {
  baseline: TwinBaseline;
  context: TwinContext;
  levers: TwinLevers;
  currency: string;
  ventureName: string | null;
  monthsUsed: string[];
};

async function ventureMonths(ctx: Ctx, ventureId: string) {
  const [v] = await getDb()
    .select()
    .from(schema.venture)
    .where(and(eq(schema.venture.id, ventureId), scoped(schema.venture, ctx)));
  if (!v) throw notFound("El negocio");
  const rows = await getDb()
    .select({ month: schema.ventureMonth.month, sales: schema.ventureMonth.sales, cogs: schema.ventureMonth.cogs, expenses: schema.ventureMonth.expenses })
    .from(schema.ventureMonth)
    .where(and(eq(schema.ventureMonth.ventureId, ventureId), eq(schema.ventureMonth.workspaceId, ctx.workspaceId)))
    .orderBy(asc(schema.ventureMonth.month));
  return { venture: v, rows: rows.map((r) => ({ month: r.month, sales: Number(r.sales), cogs: Number(r.cogs), expenses: Number(r.expenses) })) };
}

/** Arma el modelo (línea base real + supuestos) a partir de lo cargado en el formulario. */
export async function buildModel(ctx: Ctx, v: SimulationInput): Promise<SimulationModel> {
  let baseline: TwinBaseline;
  let currency = "ARS";
  let ventureName: string | null = null;
  let monthsUsed: string[] = [];
  const fallback = { sales: v.sales, cogsPct: v.cogsPct, fixedCosts: v.fixedCosts };
  for (const k of Object.keys(fallback) as (keyof typeof fallback)[]) if (fallback[k] === undefined) delete fallback[k];
  if (v.ventureId) {
    const { venture, rows } = await ventureMonths(ctx, v.ventureId);
    const n = v.realMonths ?? 3;
    baseline = baselineFromMonths(rows, n, fallback);
    currency = venture.currency;
    ventureName = venture.name;
    monthsUsed = baseline.realMonths ? rows.slice(-n).map((r) => r.month) : [];
  } else baseline = baselineFromMonths([], 3, fallback);
  const context: TwinContext = {
    horizonMonths: v.horizonMonths ?? DEFAULT_CONTEXT.horizonMonths,
    monthlyGrowthPct: v.monthlyGrowthPct ?? DEFAULT_CONTEXT.monthlyGrowthPct,
    inflationMonthlyPct: v.inflationMonthlyPct ?? DEFAULT_CONTEXT.inflationMonthlyPct,
    passThroughPct: v.passThroughPct ?? DEFAULT_CONTEXT.passThroughPct,
    spreadPct: v.spreadPct ?? DEFAULT_CONTEXT.spreadPct,
  };
  const levers = { ...NO_CHANGES };
  for (const k of Object.keys(NO_CHANGES) as (keyof TwinLevers)[]) {
    const val = v[k];
    if (typeof val === "number") levers[k] = val;
  }
  return { baseline, context, levers, currency, ventureName, monthsUsed };
}

export type SimulationResult = {
  model: SimulationModel;
  scenarios: TwinScenarios;
  sensitivity: ReturnType<typeof sensitivity>;
  assumptions: { real: string[]; supuestos: string[] };
  /** Sin ventas en la línea base no hay nada que simular. */
  empty: boolean;
};

export function computeSimulation(model: SimulationModel): SimulationResult {
  return {
    model,
    scenarios: runScenarios(model.baseline, model.context, model.levers),
    sensitivity: sensitivity(model.baseline, model.context, model.levers).slice(0, 8),
    assumptions: describeAssumptions(model.baseline, model.context, model.levers),
    empty: model.baseline.sales <= 0,
  };
}

/** Calcular sin guardar. */
export async function previewSimulation(ctx: Ctx, raw: unknown): Promise<SimulationResult> {
  assertCan(ctx, "read", "agency");
  const v = simulationInput.parse(raw);
  return computeSimulation(await buildModel(ctx, v));
}

const summaryOf = (r: SimulationResult) => ({
  base: r.scenarios.base.totalNet,
  pesimista: r.scenarios.pesimista.totalNet,
  optimista: r.scenarios.optimista.totalNet,
  sinCambios: r.scenarios.sinCambios.totalNet,
  diff: r.scenarios.base.totalNet - r.scenarios.sinCambios.totalNet,
  investment: r.scenarios.base.investment,
  payback: r.scenarios.base.paybackMonth,
  horizon: r.model.context.horizonMonths,
  realMonths: r.model.baseline.realMonths,
});
export type SimulationSummary = ReturnType<typeof summaryOf>;

export async function saveSimulation(ctx: Ctx, raw: unknown, opts: { objectiveId?: string } = {}) {
  assertCan(ctx, "create", "agency");
  const v = simulationInput.extend({ name: zRequired(120, "El nombre") }).parse(raw);
  const r = computeSimulation(await buildModel(ctx, v));
  if (r.empty) throw validation("Sin ventas en la línea base no hay nada que simular.", { sales: "Cargá meses en Negocios o escribí las ventas por mes" });
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.simulation)
      .values({
        workspaceId: ctx.workspaceId,
        createdBy: ctx.userId,
        name: v.name,
        ventureId: v.ventureId ?? null,
        objectiveId: opts.objectiveId ?? null,
        currency: r.model.currency,
        baseline: r.model.baseline as unknown as Record<string, unknown>,
        context: r.model.context as unknown as Record<string, unknown>,
        levers: r.model.levers as unknown as Record<string, unknown>,
        summary: summaryOf(r),
        notes: v.notes ?? null,
      })
      .returning();
    if (!row) throw new Error("No se pudo guardar la simulación");
    await recordEvent(t, ctx, { type: "simulacion.guardada", entityType: "simulation", entityId: row.id, summary: `Guardó la simulación «${row.name}»` });
    return row;
  });
}

export async function listSimulations(ctx: Ctx, opts: { ventureId?: string; limit?: number } = {}) {
  assertCan(ctx, "read", "agency");
  const S = schema.simulation;
  const rows = await getDb()
    .select({
      id: S.id,
      name: S.name,
      ventureId: S.ventureId,
      currency: S.currency,
      summary: S.summary,
      createdAt: S.createdAt,
      ventureName: schema.venture.name,
    })
    .from(S)
    .leftJoin(schema.venture, eq(schema.venture.id, S.ventureId))
    .where(and(scoped(S, ctx), opts.ventureId ? eq(S.ventureId, opts.ventureId) : undefined))
    .orderBy(desc(S.createdAt))
    .limit(opts.limit ?? 100);
  return rows.map((r) => ({ ...r, summary: r.summary as SimulationSummary }));
}

/** Una simulación guardada, recalculada con sus mismos supuestos (el resultado no cambia aunque cambien los meses). */
export async function getSimulation(ctx: Ctx, id: string) {
  assertCan(ctx, "read", "agency");
  const [s] = await getDb()
    .select()
    .from(schema.simulation)
    .where(and(eq(schema.simulation.id, id), scoped(schema.simulation, ctx)));
  if (!s) return null;
  let ventureName: string | null = null;
  if (s.ventureId) {
    const [v] = await getDb().select({ name: schema.venture.name }).from(schema.venture).where(eq(schema.venture.id, s.ventureId));
    ventureName = v?.name ?? null;
  }
  const model: SimulationModel = {
    baseline: s.baseline as unknown as TwinBaseline,
    context: s.context as unknown as TwinContext,
    levers: { ...NO_CHANGES, ...(s.levers as unknown as Partial<TwinLevers>) },
    currency: s.currency,
    ventureName,
    monthsUsed: [],
  };
  return { simulation: s, result: computeSimulation(model) };
}

/** Comparar variantes guardadas lado a lado (hasta 4). */
export async function compareSimulations(ctx: Ctx, ids: string[]) {
  assertCan(ctx, "read", "agency");
  const out = [];
  for (const id of [...new Set(ids)].slice(0, 4)) {
    const s = await getSimulation(ctx, id);
    if (s) out.push(s);
  }
  return out;
}
