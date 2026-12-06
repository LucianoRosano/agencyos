import { assertCan, type Ctx, forbidden } from "@agencyos/core";
import { schema } from "@agencyos/db";
import { and, desc, eq, sql } from "drizzle-orm";
import { providerState } from "../ai/queries";
import { getDb } from "../shared/db";
import { integrationStates } from "./integrations";
import { listMemory } from "./memory";
import { agentActivity, listMissions } from "./missions";
import { listOpportunities } from "./opportunities";
import { AGENCY_AGENTS, DEPARTMENTS } from "./registry";
import { latestReport } from "./reports";

/**
 * Lecturas de la Central: estado de los departamentos y agentes, lo último que pasó y la observabilidad
 * (trabajos programados, agentes de IA y subtareas de misiones).
 */
export async function centralOverview(ctx: Ctx) {
  assertCan(ctx, "read", "agency");
  const [ai, activity, integrations, missions, opps, memory, daily, intel] = await Promise.all([
    providerState(ctx),
    agentActivity(ctx),
    integrationStates(ctx),
    listMissions(ctx, { limit: 6 }),
    listOpportunities(ctx, { limit: 5 }),
    listMemory(ctx, { limit: 1 }),
    latestReport(ctx, "daily"),
    getDb()
      .select({ n: sql<number>`count(*)::int`, affects: sql<number>`count(${schema.intelItem.affectsYou})::int` })
      .from(schema.intelItem)
      .where(
        and(
          eq(schema.intelItem.workspaceId, ctx.workspaceId),
          sql`${schema.intelItem.fetchedAt} >= now() - interval '7 days'`,
          sql`${schema.intelItem.dismissedAt} is null`,
        ),
      ),
  ]);
  const agents = AGENCY_AGENTS.map((a) => {
    const act = activity.get(a.key);
    const ready = a.engine.kind === "ai" ? ai.configured : (a.needs ?? []).every((n) => integrations.find((i) => i.key === n)?.status !== "pendiente");
    return { ...a, ready, runs30: act?.runs ?? 0, failed30: act?.failed ?? 0, lastRun: act?.last ?? null };
  });
  const departments = DEPARTMENTS.map((d) => {
    const list = agents.filter((a) => a.department === d.key);
    return {
      ...d,
      agents: list.length,
      ready: list.filter((a) => a.ready).length,
      engines: list.filter((a) => a.engine.kind === "engine").length,
      ai: list.filter((a) => a.engine.kind === "ai").length,
    };
  });
  return {
    ai: { configured: ai.configured, model: ai.model },
    agents,
    departments,
    integrations: {
      configured: integrations.filter((i) => i.status === "configurada").length,
      public: integrations.filter((i) => i.status === "publica").length,
      pending: integrations.filter((i) => i.status === "pendiente").length,
      withError: integrations.filter((i) => i.lastError).length,
    },
    missions,
    opportunities: { open: opps.rows.length, rows: opps.rows, counts: opps.counts },
    memory: memory.counts,
    daily,
    intel: intel[0] ?? { n: 0, affects: 0 },
  };
}

export type CentralOverview = Awaited<ReturnType<typeof centralOverview>>;

/** Observabilidad: solo dueño o administrador (son datos del sistema). */
export async function observability(ctx: Ctx) {
  assertCan(ctx, "read", "agency");
  if (ctx.role !== "owner" && ctx.role !== "admin") throw forbidden("La observabilidad es para el dueño o un administrador.");
  const db = getDb();
  const J = schema.jobRun;
  const R = schema.agentRun;
  const T = schema.agencyMissionTask;
  const [jobs, jobErrors, runs, tasks, taskErrors] = await Promise.all([
    db
      .select({
        name: J.name,
        runs: sql<number>`count(*)::int`,
        failed: sql<number>`count(*) filter (where not ${J.ok})::int`,
        avgMs: sql<number>`coalesce(avg(${J.ms}), 0)::int`,
        lastAt: sql<Date>`max(${J.startedAt})`,
        lastOkAt: sql<Date | null>`max(${J.startedAt}) filter (where ${J.ok})`,
      })
      .from(J)
      .where(sql`${J.startedAt} >= now() - interval '7 days'`)
      .groupBy(J.name)
      .orderBy(sql`count(*) filter (where not ${J.ok}) desc`, J.name),
    db
      .select({ name: J.name, at: J.startedAt, error: J.error })
      .from(J)
      .where(and(eq(J.ok, false), sql`${J.startedAt} >= now() - interval '7 days'`))
      .orderBy(desc(J.startedAt))
      .limit(15),
    db
      .select({
        agentKey: R.agentKey,
        runs: sql<number>`count(*)::int`,
        failed: sql<number>`count(*) filter (where ${R.status} in ('failed', 'budget_exceeded'))::int`,
        cost: sql<string>`coalesce(sum(${R.costUsd}), 0)::text`,
        tokensIn: sql<number>`coalesce(sum(${R.tokensIn}), 0)::int`,
        tokensOut: sql<number>`coalesce(sum(${R.tokensOut}), 0)::int`,
      })
      .from(R)
      .where(and(eq(R.workspaceId, ctx.workspaceId), sql`${R.startedAt} >= now() - interval '30 days'`))
      .groupBy(R.agentKey),
    db
      .select({
        status: T.status,
        n: sql<number>`count(*)::int`,
        avgMs: sql<number>`coalesce(avg(${T.ms}), 0)::int`,
      })
      .from(T)
      .where(and(eq(T.workspaceId, ctx.workspaceId), sql`${T.createdAt} >= now() - interval '30 days'`))
      .groupBy(T.status),
    db
      .select({ agentKey: T.agentKey, error: T.error, at: T.createdAt, missionId: T.missionId })
      .from(T)
      .where(and(eq(T.workspaceId, ctx.workspaceId), eq(T.status, "failed"), sql`${T.createdAt} >= now() - interval '30 days'`))
      .orderBy(desc(T.createdAt))
      .limit(10),
  ]);
  return { jobs, jobErrors, runs, tasks, taskErrors };
}

export type Observability = Awaited<ReturnType<typeof observability>>;

/** Job diario: el registro de trabajos se guarda 30 días. */
export async function purgeJobRuns() {
  const res = await getDb().delete(schema.jobRun).where(sql`${schema.jobRun.startedAt} < now() - interval '30 days'`).returning({ id: schema.jobRun.id });
  return { deleted: res.length };
}
