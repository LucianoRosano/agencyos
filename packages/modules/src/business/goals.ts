import {
  assertCan,
  type Ctx,
  can,
  formatMoney,
  fromCents,
  type GoalStatus,
  goalStatus,
  type MonthPace,
  monthName,
  monthPace,
  progressPct,
  toCents,
  todayAR,
  zOptMoney,
} from "@agencyos/core";
import { recordEvent } from "@agencyos/core/events";
import { schema } from "@agencyos/db";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { assertFullAccess, getDb, scoped } from "../shared/db";

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const INT_MSG = "Tiene que ser un número entero";
const zGoalCount = z.preprocess(
  blank,
  z.coerce.number({ error: INT_MSG }).int(INT_MSG).min(0, "No puede ser negativo").max(9999, "Es demasiado alto").optional(),
);

export const monthGoalsInput = z.object({
  month: z.preprocess(blank, z.string().regex(MONTH, "Mes inválido").optional()),
  cashArs: zOptMoney,
  cashUsd: zOptMoney,
  newClients: zGoalCount,
  deliveredProjects: zGoalCount,
});

export type GoalKey = "cashArs" | "cashUsd" | "newClients" | "deliveredProjects";

export type GoalItem = {
  key: GoalKey;
  label: string;
  /** Valores numéricos (los montos, en pesos/dólares con decimales) para el cálculo y el gráfico. */
  target: number;
  actual: number;
  pct: number;
  status: GoalStatus;
  /** Textos listos para mostrar. */
  actualText: string;
  targetText: string;
  /** Qué falta y a qué ritmo (o null si ya se cumplió). */
  missingText: string | null;
  href: string;
};

export type MonthGoals = {
  month: string;
  pace: MonthPace;
  /** Hay al menos una meta cargada. */
  defined: boolean;
  values: { cashArs: string | null; cashUsd: string | null; newClients: number | null; deliveredProjects: number | null };
  items: GoalItem[];
  canEdit: boolean;
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Lo que falta para la meta, repartido en los días hábiles que quedan (contando hoy). */
function missing(key: GoalKey, target: string | number, actual: string | number, left: number): string | null {
  const quedan = left === 1 ? "queda 1 día hábil" : `quedan ${left} días hábiles`;
  if (key === "cashArs" || key === "cashUsd") {
    const cur = key === "cashArs" ? "ARS" : "USD";
    const rest = toCents(String(target)) - toCents(String(actual));
    if (rest <= 0n) return null;
    if (left <= 0) return `Faltaron ${formatMoney(fromCents(rest), cur)}`;
    // Por día, redondeado hacia arriba a unidades enteras (más fácil de leer y nunca se queda corto).
    const perDay = (rest + BigInt(left) * 100n - 1n) / (BigInt(left) * 100n);
    return `Faltan ${formatMoney(fromCents(rest), cur)}: ${formatMoney(String(perDay), cur)} por día hábil (${quedan})`;
  }
  const rest = Number(target) - Number(actual);
  if (rest <= 0) return null;
  const what = key === "newClients" ? plural(rest, "cliente", "clientes") : plural(rest, "proyecto", "proyectos");
  return left <= 0 ? `Faltaron ${what}` : `Faltan ${what} (${quedan})`;
}

/** Cobrado en el mes (ingresos registrados en Finanzas) por moneda. */
async function cashIn(ctx: Ctx, start: string, end: string) {
  const rows = await getDb()
    .select({ currency: schema.transaction.currency, total: sql<string>`coalesce(sum(${schema.transaction.amount}), 0)::text` })
    .from(schema.transaction)
    .where(and(scoped(schema.transaction, ctx), eq(schema.transaction.kind, "income"), sql`${schema.transaction.date} between ${start} and ${end}`))
    .groupBy(schema.transaction.currency);
  return { ARS: rows.find((r) => r.currency === "ARS")?.total ?? "0", USD: rows.find((r) => r.currency === "USD")?.total ?? "0" };
}

/**
 * Clientes nuevos del mes: los dados de alta ya como clientes (no prospectos) y los prospectos que pasaron a activos
 * (a mano o al ganar una oportunidad). Cada cliente cuenta una vez; los que están en la papelera no cuentan.
 */
async function newClients(ctx: Ctx, start: string, end: string): Promise<number> {
  const r = await getDb().execute<{ n: number }>(sql`
    select count(distinct c.id)::int as n
    from client c
    where c.workspace_id = ${ctx.workspaceId} and c.deleted_at is null and c.status <> 'prospect'
      and (
        ((c.created_at at time zone 'America/Argentina/Buenos_Aires')::date between ${start} and ${end}
          and not exists (
            select 1 from activity a
            where a.workspace_id = c.workspace_id and a.entity_id = c.id and a.verb = 'cliente.estado_cambiado'
              and a.meta->>'from' = 'prospect'
          ))
        or exists (
          select 1 from activity a
          where a.workspace_id = c.workspace_id and a.entity_id = c.id and a.verb = 'cliente.estado_cambiado'
            and a.meta->>'from' = 'prospect' and a.meta->>'to' = 'active'
            and (a.occurred_at at time zone 'America/Argentina/Buenos_Aires')::date between ${start} and ${end}
        )
      )`);
  return r.rows[0]?.n ?? 0;
}

/** Proyectos entregados en el mes (fecha de entrega cargada). */
async function delivered(ctx: Ctx, start: string, end: string): Promise<number> {
  const [r] = await getDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.project)
    .where(and(scoped(schema.project, ctx, { withArchived: true }), sql`${schema.project.deliveredDate} between ${start} and ${end}`));
  return r?.n ?? 0;
}

async function goalRow(ctx: Ctx, month: string) {
  const [row] = await getDb()
    .select()
    .from(schema.monthGoal)
    .where(and(scoped(schema.monthGoal, ctx), eq(schema.monthGoal.month, month)))
    .limit(1);
  return row ?? null;
}

/**
 * Metas del mes con su avance real y el ritmo esperado en días hábiles (feriados nacionales incluidos).
 * Cada meta se muestra solo si está cargada y si quien mira puede ver ese dato (cobros = finanzas; clientes = CRM).
 */
export async function getMonthGoals(ctx: Ctx, opts: { today?: string } = {}): Promise<MonthGoals> {
  assertFullAccess(ctx);
  const today = opts.today ?? todayAR();
  const pace = monthPace(today);
  const row = await goalRow(ctx, pace.month);
  const values = {
    cashArs: row?.cashArs ?? null,
    cashUsd: row?.cashUsd ?? null,
    newClients: row?.newClients ?? null,
    deliveredProjects: row?.deliveredProjects ?? null,
  };
  const canFinance = can(ctx, "read", "finance");
  const canCrm = can(ctx, "read", "crm");
  const wantsCash = canFinance && (values.cashArs !== null || values.cashUsd !== null);
  const [cash, clients, projects] = await Promise.all([
    wantsCash ? cashIn(ctx, pace.start, pace.end) : Promise.resolve(null),
    canCrm && values.newClients !== null ? newClients(ctx, pace.start, pace.end) : Promise.resolve(0),
    values.deliveredProjects !== null ? delivered(ctx, pace.start, pace.end) : Promise.resolve(0),
  ]);

  const items: GoalItem[] = [];
  const push = (key: GoalKey, label: string, target: string | number, actual: string | number, fmt: (v: string | number) => string, href: string) => {
    const t = Number(target);
    const a = Number(actual);
    const pct = progressPct(a, t);
    items.push({
      key,
      label,
      target: t,
      actual: a,
      pct,
      status: goalStatus(pct, pace.expectedPct),
      actualText: fmt(actual),
      targetText: fmt(target),
      missingText: missing(key, target, actual, pace.left),
      href,
    });
  };
  if (cash && values.cashArs !== null && toCents(values.cashArs) > 0n)
    push("cashArs", "Cobros en ARS", values.cashArs, cash.ARS, (v) => formatMoney(String(v), "ARS"), "/finanzas/movimientos");
  if (cash && values.cashUsd !== null && toCents(values.cashUsd) > 0n)
    push("cashUsd", "Cobros en USD", values.cashUsd, cash.USD, (v) => formatMoney(String(v), "USD"), "/finanzas/movimientos");
  if (canCrm && values.newClients) push("newClients", "Clientes nuevos", values.newClients, clients, (v) => String(v), "/crm/clientes");
  if (values.deliveredProjects) push("deliveredProjects", "Proyectos entregados", values.deliveredProjects, projects, (v) => String(v), "/proyectos");

  return {
    month: pace.month,
    pace,
    defined: Object.values(values).some((v) => v !== null),
    values,
    items,
    canEdit: can(ctx, "update", "settings"),
  };
}

/** Guarda (o borra, dejando vacío) las metas del mes. Una meta vacía deja de mostrarse. */
export async function setMonthGoals(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "settings");
  const input = monthGoalsInput.parse(raw);
  const month = input.month ?? todayAR().slice(0, 7);
  const patch = {
    cashArs: input.cashArs ?? null,
    cashUsd: input.cashUsd ?? null,
    newClients: input.newClients ?? null,
    deliveredProjects: input.deliveredProjects ?? null,
  };
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.monthGoal)
      .values({ workspaceId: ctx.workspaceId, month, createdBy: ctx.userId ?? null, ...patch })
      .onConflictDoUpdate({ target: [schema.monthGoal.workspaceId, schema.monthGoal.month], set: { ...patch, updatedAt: new Date() } })
      .returning();
    if (!row) throw new Error("No se pudieron guardar las metas");
    const parts = [
      patch.cashArs ? `cobros ${formatMoney(patch.cashArs, "ARS")}` : null,
      patch.cashUsd ? `cobros ${formatMoney(patch.cashUsd, "USD")}` : null,
      patch.newClients ? plural(patch.newClients, "cliente nuevo", "clientes nuevos") : null,
      patch.deliveredProjects ? plural(patch.deliveredProjects, "proyecto entregado", "proyectos entregados") : null,
    ].filter(Boolean);
    const monthText = `${monthName(Number(month.slice(5, 7))).toLowerCase()} ${month.slice(0, 4)}`;
    await recordEvent(t, ctx, {
      type: "metas.definidas",
      entityType: "month_goal",
      entityId: row.id,
      summary: parts.length ? `Definió las metas de ${monthText}: ${parts.join(", ")}` : `Borró las metas de ${monthText}`,
      payload: { month, ...patch },
    });
    return row;
  });
}
