import { addDays, addMonths, assertCan, type Ctx, notFound, systemCtx, todayAR } from "@agencyos/core";
import { recordEvent } from "@agencyos/core/events";
import { accuracyVsActual, detectAnomalies, FORECAST_METHOD_LABEL, type ForecastMethod, forecast, stockCoverage } from "@agencyos/core/forecast";
import { schema } from "@agencyos/db";
import { and, asc, desc, eq, gte, sql } from "drizzle-orm";
import { getDb, scoped } from "../shared/db";

/**
 * Predicciones (docs/21 §2) sobre datos reales: ventas y resultado de tus negocios (meses cargados) y reposición de stock
 * del comercio vinculado. Cada pronóstico guardado se compara con lo real cuando llega el mes, así la precisión se mide y
 * no se supone.
 */

export const FORECAST_SUBJECTS = ["venture_sales", "venture_net"] as const;
export type ForecastSubject = (typeof FORECAST_SUBJECTS)[number];
export const FORECAST_SUBJECT_LABEL: Record<ForecastSubject, string> = { venture_sales: "Ventas", venture_net: "Resultado neto" };

const ym = (iso: string) => iso.slice(0, 7);
const nextMonth = (m: string) => ym(addMonths(`${m}-01`, 1));

type MonthRow = { month: string; sales: number; cogs: number; expenses: number };

async function loadVenture(ctx: Ctx, ventureId: string) {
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

const subjectValue = (subject: ForecastSubject, r: MonthRow) => (subject === "venture_sales" ? r.sales : r.sales - r.cogs - r.expenses);

/**
 * Serie mensual usable: meses ya cerrados (el actual puede estar a medias) y el último tramo sin huecos (un mes sin
 * cargar no es «cero ventas»).
 */
export function usableSeries(rows: MonthRow[], today: string): { rows: MonthRow[]; warnings: string[] } {
  const warnings: string[] = [];
  const current = ym(today);
  let closed = rows.filter((r) => r.month < current);
  if (closed.length < rows.length) warnings.push("El mes en curso no se usa: puede estar incompleto.");
  let start = 0;
  for (let i = 1; i < closed.length; i++) if (nextMonth((closed[i - 1] as MonthRow).month) !== (closed[i] as MonthRow).month) start = i;
  if (start > 0) {
    warnings.push(`Hay meses sin cargar: se usan solo los ${closed.length - start} meses seguidos más recientes.`);
    closed = closed.slice(start);
  }
  return { rows: closed, warnings };
}

export type VentureForecast = Awaited<ReturnType<typeof forecastVenture>>;

/** Pronóstico de un negocio (sin guardar). */
export async function forecastVenture(
  ctx: Ctx,
  ventureId: string,
  subject: ForecastSubject = "venture_sales",
  opts: { horizon?: number; today?: string } = {},
) {
  assertCan(ctx, "read", "agency");
  const today = opts.today ?? todayAR();
  const { venture, rows } = await loadVenture(ctx, ventureId);
  const { rows: series, warnings } = usableSeries(rows, today);
  const values = series.map((r) => subjectValue(subject, r));
  const result = forecast(values, { horizon: opts.horizon ?? 3, season: 12, nonNegative: subject === "venture_sales" });
  const last = series.at(-1)?.month ?? null;
  const periods: string[] = [];
  let m = last;
  for (let h = 1; m && h <= (opts.horizon ?? 3); h++) {
    m = nextMonth(m);
    periods.push(m);
  }
  const anomalies = detectAnomalies(values).map((a) => ({ ...a, month: series[a.index]?.month ?? "" }));
  return {
    venture: { id: venture.id, name: venture.name, currency: venture.currency },
    subject,
    history: series.map((r) => ({ month: r.month, value: subjectValue(subject, r) })),
    result,
    periods,
    anomalies,
    warnings: result.ok ? [...warnings, ...result.warnings] : warnings,
  };
}

/** Guarda el pronóstico (uno por negocio, tema y mes de inicio: volver a guardarlo lo reemplaza). */
export async function saveVentureForecast(ctx: Ctx, ventureId: string, subject: ForecastSubject, opts: { horizon?: number; today?: string } = {}) {
  assertCan(ctx, "create", "agency");
  const f = await forecastVenture(ctx, ventureId, subject, opts);
  if (!f.result.ok || !f.periods[0]) return null;
  const r = f.result;
  const points = r.points.map((p, i) => ({ period: f.periods[i] ?? "", value: p.value, lo80: p.lo80, hi80: p.hi80, lo95: p.lo95, hi95: p.hi95 }));
  const values = {
    subjectName: f.venture.name,
    method: r.method,
    horizon: points.length,
    points,
    backtest: r.backtest as unknown as Record<string, unknown>[],
    n: r.n,
    warnings: f.warnings,
    createdAt: new Date(),
    createdBy: ctx.userId,
  };
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.forecastRun)
      .values({ ...values, workspaceId: ctx.workspaceId, subject, subjectId: ventureId, firstPeriod: f.periods[0] as string })
      .onConflictDoUpdate({
        target: [schema.forecastRun.workspaceId, schema.forecastRun.subject, schema.forecastRun.subjectId, schema.forecastRun.firstPeriod],
        set: values,
      })
      .returning();
    await recordEvent(t, ctx, {
      type: "pronostico.guardado",
      entityType: "venture",
      entityId: ventureId,
      summary: `Guardó el pronóstico de ${FORECAST_SUBJECT_LABEL[subject].toLowerCase()} de «${f.venture.name}» desde ${f.periods[0]}`,
    });
    return row;
  });
}

/** Pronósticos guardados contra lo que pasó: error y cuántas veces cayó dentro del rango del 80 %. */
export async function forecastAccuracy(ctx: Ctx, ventureId: string, subject: ForecastSubject = "venture_sales") {
  assertCan(ctx, "read", "agency");
  const { rows } = await loadVenture(ctx, ventureId);
  const actual = new Map(rows.map((r) => [r.month, subjectValue(subject, r)]));
  const runs = await getDb()
    .select()
    .from(schema.forecastRun)
    .where(and(eq(schema.forecastRun.workspaceId, ctx.workspaceId), eq(schema.forecastRun.subject, subject), eq(schema.forecastRun.subjectId, ventureId)))
    .orderBy(desc(schema.forecastRun.firstPeriod))
    .limit(36);
  const current = ym(todayAR());
  const compared: { period: string; pred: number; actual: number; lo80: number; hi80: number; inside: boolean; runId: string; method: string }[] = [];
  for (const run of runs) {
    for (const p of run.points) {
      const a = actual.get(p.period);
      if (a === undefined || p.period >= current) continue;
      compared.push({
        period: p.period,
        pred: p.value,
        actual: a,
        lo80: p.lo80,
        hi80: p.hi80,
        inside: a >= p.lo80 && a <= p.hi80,
        runId: run.id,
        method: run.method,
      });
    }
  }
  // Para cada mes, el pronóstico más cercano (el de horizonte más corto) es el que cuenta.
  const best = new Map<string, (typeof compared)[number]>();
  for (const c of compared) if (!best.has(c.period)) best.set(c.period, c);
  const rowsCmp = [...best.values()].sort((a, b) => a.period.localeCompare(b.period));
  return {
    runs: runs.map((r) => ({
      id: r.id,
      firstPeriod: r.firstPeriod,
      method: r.method as ForecastMethod,
      methodLabel: FORECAST_METHOD_LABEL[r.method as ForecastMethod] ?? r.method,
      points: r.points,
      createdAt: r.createdAt,
    })),
    compared: rowsCmp,
    stats: rowsCmp.length ? accuracyVsActual(rowsCmp) : null,
  };
}

/** Días de stock y reposición sugerida de los productos del comercio vinculado al negocio. */
export async function stockForecast(ctx: Ctx, ventureId: string, opts: { days?: number; leadTimeDays?: number; today?: string } = {}) {
  assertCan(ctx, "read", "agency");
  const today = opts.today ?? todayAR();
  const { venture } = await loadVenture(ctx, ventureId);
  if (!venture.shopId) return { linked: false as const, items: [], leadTimeDays: 0, leadFromSuppliers: false, days: 0 };
  const [shop] = await getDb()
    .select({ id: schema.shop.id })
    .from(schema.shop)
    .where(and(eq(schema.shop.id, venture.shopId), eq(schema.shop.workspaceId, ctx.workspaceId)));
  if (!shop) return { linked: false as const, items: [], leadTimeDays: 0, leadFromSuppliers: false, days: 0 };
  const days = Math.max(14, Math.min(180, opts.days ?? 60));
  const from = addDays(today, -days + 1);
  // Demora de reposición: la que dijiste o el promedio de tus proveedores cargados (si no, 15 días como supuesto).
  const [lead] = await getDb()
    .select({ avg: sql<string | null>`avg(${schema.ventureContact.leadDays})` })
    .from(schema.ventureContact)
    .where(and(eq(schema.ventureContact.ventureId, ventureId), eq(schema.ventureContact.kind, "supplier"), scoped(schema.ventureContact, ctx)));
  const leadFromSuppliers = opts.leadTimeDays === undefined && lead?.avg != null;
  const leadTimeDays = opts.leadTimeDays ?? (lead?.avg != null ? Math.round(Number(lead.avg)) : 15);
  const products = await getDb()
    .select({ id: schema.shopProduct.id, name: schema.shopProduct.name, stock: schema.shopProduct.stock, minStock: schema.shopProduct.minStock })
    .from(schema.shopProduct)
    .where(and(eq(schema.shopProduct.shopId, shop.id), eq(schema.shopProduct.active, true)));
  const sold = await getDb()
    .select({ productId: schema.shopSaleItem.productId, day: schema.shopSale.day, qty: sql<number>`sum(${schema.shopSaleItem.qty})::int` })
    .from(schema.shopSaleItem)
    .innerJoin(schema.shopSale, eq(schema.shopSale.id, schema.shopSaleItem.saleId))
    .where(and(eq(schema.shopSale.shopId, shop.id), eq(schema.shopSale.status, "completed"), gte(schema.shopSale.day, from)))
    .groupBy(schema.shopSaleItem.productId, schema.shopSale.day);
  const byProduct = new Map<string, Map<string, number>>();
  for (const s of sold) {
    if (!s.productId) continue;
    const m = byProduct.get(s.productId) ?? new Map<string, number>();
    m.set(String(s.day), (m.get(String(s.day)) ?? 0) + Number(s.qty));
    byProduct.set(s.productId, m);
  }
  const dayList = Array.from({ length: days }, (_, i) => addDays(from, i));
  const items = products
    .map((p) => {
      const m = byProduct.get(p.id);
      const daily = dayList.map((d) => m?.get(d) ?? 0);
      const c = stockCoverage({ stock: p.stock, dailySales: daily, leadTimeDays });
      return { id: p.id, name: p.name, stock: p.stock, minStock: p.minStock, soldInPeriod: daily.reduce((a, b) => a + b, 0), ...c };
    })
    .filter((x) => x.soldInPeriod > 0 || x.stock <= x.minStock)
    .sort((a, b) => Number(b.reorderNow) - Number(a.reorderNow) || (a.daysOfCover ?? 1e9) - (b.daysOfCover ?? 1e9));
  return { linked: true as const, items: items.slice(0, 50), leadTimeDays, leadFromSuppliers, days };
}

/** Resumen para la pantalla de Predicciones: cada negocio con su próximo mes estimado. */
export async function forecastOverview(ctx: Ctx, today = todayAR()) {
  assertCan(ctx, "read", "agency");
  const ventures = await getDb()
    .select({ id: schema.venture.id, name: schema.venture.name, currency: schema.venture.currency, shopId: schema.venture.shopId })
    .from(schema.venture)
    .where(and(scoped(schema.venture, ctx), sql`${schema.venture.status} in ('activo', 'pausado')`))
    .orderBy(asc(schema.venture.name));
  const out = [];
  for (const v of ventures) {
    const f = await forecastVenture(ctx, v.id, "venture_sales", { horizon: 1, today });
    out.push({
      ...v,
      months: f.history.length,
      next: f.result.ok ? { period: f.periods[0], ...f.result.points[0], method: f.result.method } : null,
      reason: f.result.ok ? null : f.result.reason,
      anomalies: f.anomalies.length,
    });
  }
  return out;
}

/** Trabajo mensual: guarda el pronóstico de cada negocio con datos suficientes (para medir precisión después). */
export async function saveMonthlyForecasts(today = todayAR()) {
  const db = getDb();
  const ventures = await db
    .select({ id: schema.venture.id, workspaceId: schema.venture.workspaceId })
    .from(schema.venture)
    .where(sql`${schema.venture.deletedAt} is null and ${schema.venture.archivedAt} is null and ${schema.venture.status} in ('activo', 'pausado')`);
  let saved = 0;
  for (const v of ventures) {
    const ctx = systemCtx(v.workspaceId);
    for (const subject of FORECAST_SUBJECTS) {
      const r = await saveVentureForecast(ctx, v.id, subject, { horizon: 3, today }).catch(() => null);
      if (r) saved++;
    }
  }
  return { ventures: ventures.length, saved };
}
