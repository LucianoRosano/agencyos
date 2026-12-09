import { assertCan, type Ctx } from "@agencyos/core";
import { agentScore, type ComponentHealth, type DepItem, healthOf, healthSummary, median, OPEN_STATUSES } from "@agencyos/core/evolution";
import { schema } from "@agencyos/db";
import { and, desc, eq, isNull } from "drizzle-orm";
import { getDb } from "../shared/db";
import { latestDependencyReport } from "./deps";
import { collectMetrics } from "./metrics";

export type ImprovementRow = typeof schema.improvement.$inferSelect;

/** Todo lo del Centro de evolución en una lectura: salud, propuestas, agentes, costos, dependencias e historial. */
export async function evolutionView(ctx: Ctx, now = Date.now()) {
  assertCan(ctx, "read", "agency");
  const db = getDb();
  const [input, rows, dep, snapshots, radar] = await Promise.all([
    collectMetrics(ctx, now),
    db
      .select()
      .from(schema.improvement)
      .where(and(eq(schema.improvement.workspaceId, ctx.workspaceId), isNull(schema.improvement.deletedAt)))
      .orderBy(schema.improvement.priority, desc(schema.improvement.lastSeenAt)),
    latestDependencyReport(),
    db
      .select()
      .from(schema.evolutionSnapshot)
      .where(eq(schema.evolutionSnapshot.workspaceId, ctx.workspaceId))
      .orderBy(desc(schema.evolutionSnapshot.period))
      .limit(12),
    db
      .select({ ring: schema.techRadarItem.ring, origin: schema.techRadarItem.origin })
      .from(schema.techRadarItem)
      .where(and(eq(schema.techRadarItem.workspaceId, ctx.workspaceId), isNull(schema.techRadarItem.deletedAt))),
  ]);
  const health: ComponentHealth[] = healthOf(input);

  const aiMs = input.ai.agents.map((a) => a.avgMs).filter((x): x is number => x != null);
  const aiCost = input.ai.agents.filter((a) => a.runs).map((a) => a.costUsd / a.runs);
  const ref = { medianMs: median(aiMs), medianCost: median(aiCost) };
  const agents = [
    ...input.ai.agents.map((a) => ({
      key: a.key,
      kind: "ia" as const,
      runs: a.runs,
      failed: a.failed,
      needsHuman: a.needsHuman,
      avgMs: a.avgMs,
      costUsd: a.costUsd,
      monthCostUsd: a.monthCostUsd,
      monthlyBudgetUsd: a.monthlyBudgetUsd,
      model: a.model,
      tokens: a.tokensIn + a.tokensOut,
      score: agentScore({ runs: a.runs, failed: a.failed, needsHuman: a.needsHuman, avgMs: a.avgMs, costPerRun: a.runs ? a.costUsd / a.runs : null }, ref),
    })),
    ...input.engines.map((e) => ({
      key: e.name,
      kind: "motor" as const,
      runs: e.runs,
      failed: e.failed,
      needsHuman: 0,
      avgMs: e.avgMs,
      costUsd: 0,
      monthCostUsd: 0,
      monthlyBudgetUsd: null,
      model: null,
      tokens: 0,
      score: agentScore({ runs: e.runs, failed: e.failed, needsHuman: 0, avgMs: null, costPerRun: 0 }, { medianMs: null, medianCost: null }),
    })),
  ].sort((a, b) => (a.score.score ?? 101) - (b.score.score ?? 101) || b.runs - a.runs);

  const open = rows.filter((r) => OPEN_STATUSES.has(r.status) && !r.resolvedAt);
  const awaitingDecision = rows.filter((r) => r.status === "proposed" && !r.resolvedAt);
  const history = rows.filter((r) => !OPEN_STATUSES.has(r.status) || r.resolvedAt);
  const depItems = ((dep?.items ?? []) as (DepItem & { dev: boolean; licenseRisk: boolean })[]).filter(
    (d) => d.vulns.length || d.deprecated || d.licenseRisk || (d.installed && d.latest && d.installed !== d.latest),
  );

  return {
    now,
    health,
    healthState: healthSummary(health),
    worker: input.worker,
    jobs: input.jobs,
    aiConfigured: input.ai.configured,
    agents,
    costs: {
      monthUsd: input.ai.agents.reduce((t, a) => t + a.monthCostUsd, 0),
      tokens30d: input.ai.agents.reduce((t, a) => t + a.tokensIn + a.tokensOut, 0),
      runs30d: input.ai.agents.reduce((t, a) => t + a.runs, 0),
      byAgent: input.ai.agents
        .filter((a) => a.monthCostUsd > 0 || a.monthlyBudgetUsd != null)
        .map((a) => ({ key: a.key, month: a.monthCostUsd, budget: a.monthlyBudgetUsd })),
    },
    open,
    awaitingDecision,
    history: history.slice(0, 40),
    deps: dep
      ? {
          at: dep.createdAt,
          summary: dep.summary as Record<string, number>,
          errors: dep.errors,
          items: depItems.slice(0, 80),
          total: (dep.items as unknown[]).length,
        }
      : null,
    snapshots,
    radar: { total: radar.length, inUse: radar.filter((r) => r.origin === "en_uso").length, evaluating: radar.filter((r) => r.origin === "evaluando").length },
  };
}

export async function improvementById(ctx: Ctx, id: string) {
  assertCan(ctx, "read", "agency");
  const [r] = await getDb()
    .select()
    .from(schema.improvement)
    .where(and(eq(schema.improvement.id, id), eq(schema.improvement.workspaceId, ctx.workspaceId), isNull(schema.improvement.deletedAt)));
  return r ?? null;
}

export async function radarItems(ctx: Ctx) {
  assertCan(ctx, "read", "agency");
  return getDb()
    .select()
    .from(schema.techRadarItem)
    .where(and(eq(schema.techRadarItem.workspaceId, ctx.workspaceId), isNull(schema.techRadarItem.deletedAt)))
    .orderBy(schema.techRadarItem.ring, schema.techRadarItem.name);
}

export async function latestWeeklyReport(ctx: Ctx) {
  assertCan(ctx, "read", "agency");
  const [r] = await getDb()
    .select()
    .from(schema.evolutionSnapshot)
    .where(eq(schema.evolutionSnapshot.workspaceId, ctx.workspaceId))
    .orderBy(desc(schema.evolutionSnapshot.period))
    .limit(1);
  return r ?? null;
}
