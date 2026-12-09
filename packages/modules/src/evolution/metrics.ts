import type { Ctx } from "@agencyos/core";
import type { AiAgentStat, DepItem, EngineAgentStat, EvolutionInput, IntegrationStat, JobStat, SeriesStat } from "@agencyos/core/evolution";
import { schema } from "@agencyos/db";
import { and, desc, eq, gte, isNull, sql } from "drizzle-orm";
import { integrationStates } from "../agency/integrations";
import { AGENCY_AGENTS } from "../agency/registry";
import { MODEL_PRICES } from "../ai/pricing";
import { loadProvider } from "../ai/provider";
import { getDb } from "../shared/db";
import { latestDependencyReport } from "./deps";

const DAY = 86_400_000;

/** Métricas observadas del sistema para un espacio (todas medidas, ninguna estimada). */
export async function collectMetrics(ctx: Ctx, now = Date.now()): Promise<EvolutionInput> {
  const db = getDb();
  const t0 = Date.now();
  let dbOk = true;
  try {
    await db.execute(sql`select 1`);
  } catch {
    dbOk = false;
  }
  const dbMs = Date.now() - t0;

  const [hb] = await db
    .select({
      last: sql<Date | null>`max(${schema.workerHeartbeat.lastSeenAt})`,
      n: sql<number>`count(*) filter (where ${schema.workerHeartbeat.lastSeenAt} > now() - interval '15 minutes')::int`,
    })
    .from(schema.workerHeartbeat);

  const since7 = new Date(now - 7 * DAY);
  const jobRows = await db.execute<{
    name: string;
    runs: number;
    failed: number;
    avg_ms: number;
    max_ms: number;
    last_at: Date | null;
    last_ok_at: Date | null;
    median_gap_ms: number | null;
  }>(sql`
    with r as (
      select name, started_at, ms, ok,
        extract(epoch from started_at - lag(started_at) over (partition by name order by started_at)) * 1000 as gap
      from job_run where started_at >= ${since7}
    )
    select name, count(*)::int as runs, count(*) filter (where not ok)::int as failed,
      coalesce(avg(ms), 0)::float as avg_ms, coalesce(max(ms), 0)::int as max_ms,
      max(started_at) as last_at, max(started_at) filter (where ok) as last_ok_at,
      percentile_cont(0.5) within group (order by gap)::float as median_gap_ms
    from r group by name order by name`);
  const errRows = await db
    .select({ name: schema.jobRun.name, error: schema.jobRun.error })
    .from(schema.jobRun)
    .where(and(eq(schema.jobRun.ok, false), gte(schema.jobRun.startedAt, since7)))
    .orderBy(desc(schema.jobRun.startedAt))
    .limit(200);
  const lastErr = new Map<string, string>();
  for (const e of errRows) if (e.error && !lastErr.has(e.name)) lastErr.set(e.name, e.error);
  const jobs: JobStat[] = jobRows.rows.map((j) => ({
    name: j.name,
    runs: Number(j.runs),
    failed: Number(j.failed),
    avgMs: Number(j.avg_ms),
    maxMs: Number(j.max_ms),
    lastAt: j.last_at ? new Date(j.last_at).getTime() : null,
    lastOkAt: j.last_ok_at ? new Date(j.last_ok_at).getTime() : null,
    medianGapMs: j.median_gap_ms == null ? null : Number(j.median_gap_ms),
    lastError: lastErr.get(j.name) ?? null,
  }));

  const provider = await loadProvider(db, ctx.workspaceId);
  const since30 = new Date(now - 30 * DAY);
  const monthStart = new Date(new Date(now).toISOString().slice(0, 8).concat("01T00:00:00Z"));
  const R = schema.agentRun;
  const runs = await db
    .select({
      key: R.agentKey,
      runs: sql<number>`count(*)::int`,
      failed: sql<number>`count(*) filter (where ${R.status} = 'failed')::int`,
      needsHuman: sql<number>`count(*) filter (where ${R.status} in ('cancelled', 'budget_exceeded'))::int`,
      cost: sql<string>`coalesce(sum(${R.costUsd}), 0)::text`,
      monthCost: sql<string>`coalesce(sum(${R.costUsd}) filter (where ${R.startedAt} >= ${monthStart}), 0)::text`,
      tokensIn: sql<number>`coalesce(sum(${R.tokensIn}), 0)::int`,
      tokensOut: sql<number>`coalesce(sum(${R.tokensOut}), 0)::int`,
      avgMs: sql<number | null>`avg(extract(epoch from ${R.finishedAt} - ${R.startedAt}) * 1000) filter (where ${R.finishedAt} is not null)`,
      model: sql<string | null>`(array_agg(${R.modelUsed} order by ${R.startedAt} desc) filter (where ${R.modelUsed} is not null))[1]`,
    })
    .from(R)
    .where(and(eq(R.workspaceId, ctx.workspaceId), gte(R.startedAt, since30)))
    .groupBy(R.agentKey);
  const budgets = await db
    .select({ key: schema.agent.key, budget: schema.agent.monthlyBudgetUsd })
    .from(schema.agent)
    .where(and(eq(schema.agent.workspaceId, ctx.workspaceId), isNull(schema.agent.deletedAt)));
  const budgetOf = new Map(budgets.map((b) => [b.key, Number(b.budget)]));
  const aiAgents: AiAgentStat[] = runs.map((r) => ({
    key: r.key,
    runs: r.runs,
    failed: r.failed,
    needsHuman: r.needsHuman,
    costUsd: Number(r.cost),
    monthCostUsd: Number(r.monthCost),
    monthlyBudgetUsd: budgetOf.get(r.key) ?? null,
    tokensIn: r.tokensIn,
    tokensOut: r.tokensOut,
    avgMs: r.avgMs == null ? null : Number(r.avgMs),
    model: r.model,
  }));

  const T = schema.agencyMissionTask;
  const tasks = await db
    .select({
      key: T.agentKey,
      runs: sql<number>`count(*) filter (where ${T.status} in ('done','failed'))::int`,
      failed: sql<number>`count(*) filter (where ${T.status} = 'failed')::int`,
      avgMs: sql<number | null>`avg(${T.ms})`,
    })
    .from(T)
    .where(and(eq(T.workspaceId, ctx.workspaceId), gte(T.createdAt, since30)))
    .groupBy(T.agentKey);
  const taskOf = new Map(tasks.map((t) => [t.key, t]));
  const engines: EngineAgentStat[] = AGENCY_AGENTS.filter((a) => a.engine.kind === "engine").map((a) => {
    const t = taskOf.get(a.key);
    return { key: a.key, name: a.name, runs: t?.runs ?? 0, failed: t?.failed ?? 0, avgMs: t?.avgMs == null ? null : Number(t.avgMs) };
  });

  const ints = await integrationStates(ctx);
  const integrations: IntegrationStat[] = ints.map((i) => ({
    key: i.key,
    name: i.name,
    status: i.status,
    lastError: i.lastError,
    neededBy: AGENCY_AGENTS.filter((a) => (a.needs ?? []).includes(i.key)).map((a) => a.name),
  }));

  const rep = await latestDependencyReport();
  const deps = rep ? { checkedAt: rep.createdAt.getTime(), items: rep.items as unknown as DepItem[] } : null;

  const S = schema.tradingSeries;
  const seriesRows = await db
    .select({ label: S.label, tf: S.tf, provider: S.provider, lastError: S.lastError, fetchedAt: S.fetchedAt, quality: S.quality })
    .from(S)
    .where(and(isNull(S.deletedAt), sql`(${S.workspaceId} is null or ${S.workspaceId} = ${ctx.workspaceId})`, sql`${S.provider} <> 'csv'`));
  const expected: Record<string, number> = { binance: 2, frankfurter: 80, fred: 80 };
  const series: SeriesStat[] = seriesRows
    .filter((s) => s.fetchedAt)
    .map((s) => ({
      label: `${s.label} ${s.tf}`,
      provider: s.provider,
      lastError: s.lastError,
      issues: Object.values(((s.quality ?? {}) as { counts?: Record<string, number> }).counts ?? {}).reduce((a, b) => a + b, 0),
      staleHours: s.fetchedAt ? (now - s.fetchedAt.getTime()) / 3600_000 : null,
      expectedHours: expected[s.provider] ?? null,
    }));

  const B = schema.backupCopy;
  const [bk] = await db
    .select({
      ok: sql<Date | null>`max(${B.createdAt}) filter (where ${B.status} = 'ok')`,
      fail: sql<Date | null>`max(${B.createdAt}) filter (where ${B.status} = 'failed')`,
    })
    .from(B)
    .where(eq(B.workspaceId, ctx.workspaceId));

  return {
    now,
    worker: { lastSeenAt: hb?.last ? new Date(hb.last).getTime() : null, instances: hb?.n ?? 0 },
    jobs,
    ai: {
      configured: !!provider?.hasKey,
      agents: aiAgents,
      prices: Object.entries(MODEL_PRICES).map(([id, p]) => ({ id, label: p.label, outPerM: Number(p.outputPerM) })),
    },
    engines,
    integrations,
    deps,
    series,
    backups: { lastOkAt: bk?.ok ? new Date(bk.ok).getTime() : null, lastFailAt: bk?.fail ? new Date(bk.fail).getTime() : null },
    db: { ok: dbOk, ms: dbMs },
  };
}
