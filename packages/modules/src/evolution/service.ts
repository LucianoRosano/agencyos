import { assertCan, type Ctx, forbidden, notFound, validation } from "@agencyos/core";
import { todayAR } from "@agencyos/core/dates";
import { recordEvent } from "@agencyos/core/events";
import {
  detectImprovements,
  evidenceHash,
  HUMAN_ONLY_STATUSES,
  healthOf,
  healthSummary,
  IMPROVEMENT_STATUS_LABEL,
  OPEN_STATUSES,
  RADAR_RINGS,
} from "@agencyos/core/evolution";
import { schema } from "@agencyos/db";
import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { notify, onlyOwnersOf } from "../notifications/notify";
import { getDb } from "../shared/db";
import { buildDependencyReport, latestDependencyReport } from "./deps";
import { collectMetrics } from "./metrics";

const DAY = 86_400_000;

/** Lo decide solo una persona desde la app (nivel 3): ningún agente ni proceso se aprueba ni sube su propia autonomía. */
function assertHuman(ctx: Ctx, what: string) {
  if (ctx.actor.type !== "user") throw forbidden(`${what} solo lo puede decidir una persona desde la app.`);
}

/**
 * Revisión: mide el sistema, detecta propuestas y las guarda sin duplicar (por huella).
 * - Una propuesta abierta que se vuelve a ver suma ocurrencias y actualiza su evidencia.
 * - Una rechazada no vuelve salvo que cambie la evidencia y pasaron 30 días, o que el problema empeoró (prioridad mayor).
 * - Una postergada vuelve cuando llega su fecha de revisión.
 * - Una abierta que ya no aparece queda marcada como resuelta (el problema desapareció), sin borrarse.
 */
export async function scanImprovements(ctx: Ctx, now = Date.now()) {
  assertCan(ctx, "update", "agency");
  const input = await collectMetrics(ctx, now);
  const drafts = detectImprovements(input);
  const db = getDb();
  const existing = await db.select().from(schema.improvement).where(eq(schema.improvement.workspaceId, ctx.workspaceId));
  const byFp = new Map(existing.map((r) => [r.fingerprint, r]));
  const seen = new Set<string>();
  const created: string[] = [];
  let updated = 0;
  let reopened = 0;
  const today = todayAR();

  await db.transaction(async (tx) => {
    for (const d of drafts) {
      seen.add(d.fingerprint);
      const hash = evidenceHash(d.evidence);
      const prev = byFp.get(d.fingerprint);
      const fields = {
        source: d.source,
        area: d.area,
        title: d.title,
        problem: d.problem,
        current: d.current,
        proposal: d.proposal,
        rationale: d.rationale,
        benefit: d.benefit,
        cost: d.cost,
        complexity: d.complexity,
        risks: d.risks,
        dependencies: d.dependencies,
        priority: d.priority,
        plan: d.plan,
        verification: d.verification,
        autonomyLevel: d.autonomyLevel,
        evidence: d.evidence,
        evidenceHash: hash,
      };
      if (!prev) {
        const [row] = await tx
          .insert(schema.improvement)
          .values({ workspaceId: ctx.workspaceId, fingerprint: d.fingerprint, status: "proposed", baseline: d.evidence, ...fields })
          .returning({ id: schema.improvement.id });
        if (row) created.push(row.id);
        continue;
      }
      if (prev.deletedAt) continue;
      if (prev.status === "rejected") {
        const decided = prev.decidedAt?.getTime() ?? 0;
        const changed = prev.evidenceHash !== hash && now - decided > 30 * DAY;
        const worse = d.priority < prev.priority;
        if (!changed && !worse) continue;
        await tx
          .update(schema.improvement)
          .set({ ...fields, status: "proposed", occurrences: prev.occurrences + 1, lastSeenAt: new Date(now), resolvedAt: null, updatedAt: new Date() })
          .where(eq(schema.improvement.id, prev.id));
        reopened++;
        continue;
      }
      if (prev.status === "deferred") {
        if (prev.reviewAt && prev.reviewAt > today) continue;
        await tx
          .update(schema.improvement)
          .set({ ...fields, status: "proposed", occurrences: prev.occurrences + 1, lastSeenAt: new Date(now), resolvedAt: null, updatedAt: new Date() })
          .where(eq(schema.improvement.id, prev.id));
        reopened++;
        continue;
      }
      if (prev.status === "deployed") {
        // Se aplicó pero el problema sigue: se registra como resultado y vuelve a estar propuesta.
        await tx
          .update(schema.improvement)
          .set({
            ...fields,
            status: "proposed",
            outcome: { despues: d.evidence, nota: "El problema siguió apareciendo después de desplegar la mejora." },
            occurrences: prev.occurrences + 1,
            lastSeenAt: new Date(now),
            resolvedAt: null,
            updatedAt: new Date(),
          })
          .where(eq(schema.improvement.id, prev.id));
        reopened++;
        continue;
      }
      await tx
        .update(schema.improvement)
        .set({ ...fields, occurrences: prev.occurrences + 1, lastSeenAt: new Date(now), resolvedAt: null, updatedAt: new Date() })
        .where(eq(schema.improvement.id, prev.id));
      updated++;
    }

    let resolved = 0;
    for (const r of existing) {
      if (seen.has(r.fingerprint) || r.deletedAt || r.resolvedAt || r.source === "manual") continue;
      if (!OPEN_STATUSES.has(r.status) && r.status !== "deployed") continue;
      await tx
        .update(schema.improvement)
        .set({
          resolvedAt: new Date(now),
          outcome: r.status === "deployed" ? { nota: "Después de desplegar, el problema dejó de detectarse." } : r.outcome,
          updatedAt: new Date(),
        })
        .where(eq(schema.improvement.id, r.id));
      resolved++;
    }

    await recordEvent(tx, ctx, {
      type: "evolucion.revision",
      entityType: "improvement",
      entityId: null,
      summary: `Revisión del sistema: ${created.length} propuestas nuevas, ${updated} actualizadas, ${reopened} reabiertas, ${resolved} resueltas`,
      payload: { created: created.length, updated, reopened, resolved },
    });
  });

  const health = healthOf(input);
  return { created: created.length, updated, reopened, health: healthSummary(health), components: health.length };
}

const statusSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(schema.IMPROVEMENT_STATUSES, { message: "Estado no válido" }),
  note: z
    .string()
    .trim()
    .max(2000)
    .optional()
    .transform((v) => v || null),
  learnings: z
    .string()
    .trim()
    .max(4000)
    .optional()
    .transform((v) => v || null),
  reviewAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha no válida")
    .optional()
    .or(z.literal(""))
    .transform((v) => v || null),
});

/** Cambia el estado de una propuesta. Aprobar, rechazar, postergar o marcar como desplegada es solo de una persona. */
export async function setImprovementStatus(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "agency");
  const v = statusSchema.parse(raw);
  if (HUMAN_ONLY_STATUSES.has(v.status)) assertHuman(ctx, `Pasarla a «${IMPROVEMENT_STATUS_LABEL[v.status]}»`);
  if (v.status === "rejected" && !v.note)
    throw validation("Contá por qué la rechazás.", { note: "Contá por qué la rechazás: evita que se vuelva a proponer sin datos nuevos." });
  if (v.status === "deferred" && !v.reviewAt) throw validation("Elegí cuándo revisarla de nuevo.", { reviewAt: "Elegí cuándo revisarla de nuevo." });
  const db = getDb();
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(schema.improvement)
      .where(and(eq(schema.improvement.id, v.id), eq(schema.improvement.workspaceId, ctx.workspaceId), isNull(schema.improvement.deletedAt)));
    if (!row) throw notFound();
    const human = HUMAN_ONLY_STATUSES.has(v.status);
    const [out] = await tx
      .update(schema.improvement)
      .set({
        status: v.status,
        decisionNote: v.note ?? row.decisionNote,
        learnings: v.learnings ?? row.learnings,
        reviewAt: v.status === "deferred" ? v.reviewAt : row.reviewAt,
        decidedBy: human ? ctx.userId : row.decidedBy,
        decidedAt: human ? new Date() : row.decidedAt,
        updatedAt: new Date(),
      })
      .where(eq(schema.improvement.id, row.id))
      .returning();
    await recordEvent(tx, ctx, {
      type: "evolucion.estado",
      entityType: "improvement",
      entityId: row.id,
      summary: `«${row.title}»: ${IMPROVEMENT_STATUS_LABEL[row.status]} → ${IMPROVEMENT_STATUS_LABEL[v.status]}`,
      payload: { antes: row.status, despues: v.status, nota: v.note },
    });
    return out;
  });
}

const txt = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Máximo ${max} caracteres`)
    .optional()
    .transform((v) => v || null);
const url = z
  .string()
  .trim()
  .max(500)
  .optional()
  .transform((v) => v || null)
  .refine((v) => v == null || /^https?:\/\//.test(v), "Tiene que empezar con http:// o https://");

const manualSchema = z.object({
  title: z.string({ message: "Poné un título" }).trim().min(3, "Poné un título").max(200),
  area: z.string().trim().min(2, "Poné el área").max(80),
  problem: z.string({ message: "Contá el problema" }).trim().min(5, "Contá el problema").max(4000),
  proposal: z.string({ message: "Contá la mejora" }).trim().min(5, "Contá la mejora").max(4000),
  benefit: txt(1000),
  cost: txt(500),
  verification: txt(1000),
  priority: z.coerce.number().int().min(1).max(5).default(3),
  complexity: z.enum(["baja", "media", "alta"]).default("media"),
});

/** Propuesta cargada por una persona (idea, pedido, algo que notaste). Sigue el mismo ciclo que las detectadas. */
export async function addManualImprovement(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "create", "agency");
  const v = manualSchema.parse(raw);
  return getDb().transaction(async (tx) => {
    const [row] = await tx
      .insert(schema.improvement)
      .values({
        workspaceId: ctx.workspaceId,
        fingerprint: `manual:${crypto.randomUUID()}`,
        source: "manual",
        area: v.area,
        title: v.title,
        problem: v.problem,
        current: "Contado por una persona.",
        proposal: v.proposal,
        rationale: "Pedido o idea propia.",
        benefit: v.benefit ?? "A definir.",
        cost: v.cost ?? "A estimar.",
        complexity: v.complexity,
        risks: "A evaluar.",
        priority: v.priority,
        plan: "A definir.",
        verification: v.verification ?? "A definir.",
        autonomyLevel: 3,
        status: "proposed",
        createdBy: ctx.userId,
      })
      .returning();
    if (!row) throw validation("No se pudo guardar.");
    await recordEvent(tx, ctx, { type: "evolucion.propuesta", entityType: "improvement", entityId: row.id, summary: `Propuso «${row.title}»` });
    return row;
  });
}

// ───────────────────────── Radar tecnológico ─────────────────────────

const radarSchema = z.object({
  name: z.string({ message: "Poné el nombre" }).trim().min(2, "Poné el nombre").max(120),
  category: z.string({ message: "Poné la categoría" }).trim().min(2, "Poné la categoría").max(80),
  ring: z.enum(RADAR_RINGS, { message: "Elegí una recomendación" }),
  description: z
    .string()
    .trim()
    .max(2000)
    .optional()
    .transform((v) => v ?? ""),
  url,
  docsUrl: url,
  repoUrl: url,
  license: txt(120),
  price: txt(200),
  maintenance: txt(300),
  compatibility: txt(1000),
  benefits: txt(2000),
  limitations: txt(2000),
  risks: txt(2000),
  alternatives: txt(1000),
  recommendation: txt(2000),
});

export async function upsertRadarItem(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "agency");
  const { id, ...rest } = (raw ?? {}) as Record<string, unknown>;
  const v = radarSchema.parse(rest);
  return getDb().transaction(async (tx) => {
    let row: typeof schema.techRadarItem.$inferSelect | undefined;
    if (typeof id === "string" && id) {
      const [prev] = await tx
        .select()
        .from(schema.techRadarItem)
        .where(and(eq(schema.techRadarItem.id, id), eq(schema.techRadarItem.workspaceId, ctx.workspaceId)));
      if (!prev) throw notFound();
      [row] = await tx
        .update(schema.techRadarItem)
        .set({ ...v, reviewedAt: new Date(), updatedAt: new Date() })
        .where(eq(schema.techRadarItem.id, prev.id))
        .returning();
    } else {
      const [dup] = await tx
        .select({ id: schema.techRadarItem.id })
        .from(schema.techRadarItem)
        .where(
          and(
            eq(schema.techRadarItem.workspaceId, ctx.workspaceId),
            sql`lower(${schema.techRadarItem.name}) = lower(${v.name})`,
            isNull(schema.techRadarItem.deletedAt),
          ),
        );
      if (dup) throw validation("Ya está en el radar.", { name: "Ya está en el radar." });
      [row] = await tx
        .insert(schema.techRadarItem)
        .values({ workspaceId: ctx.workspaceId, ...v, origin: "evaluando", reviewedAt: new Date(), createdBy: ctx.userId })
        .returning();
    }
    if (!row) throw validation("No se pudo guardar.");
    await recordEvent(tx, ctx, {
      type: "evolucion.radar",
      entityType: "tech_radar_item",
      entityId: row.id,
      summary: `Radar: «${row.name}» en ${row.ring}`,
    });
    return row;
  });
}

/**
 * Lleva al radar lo que el proyecto ya usa (dependencias directas con versión y licencia reales del informe).
 * Solo crea o actualiza datos medidos (versión, última versión, licencia, mantenimiento); la recomendación la pone una persona.
 */
export async function syncRadarFromDependencies(ctx: Ctx) {
  assertCan(ctx, "update", "agency");
  const report = await latestDependencyReport();
  if (!report) return { created: 0, updated: 0 };
  const items = report.items as {
    name: string;
    installed: string | null;
    latest: string | null;
    license: string | null;
    deprecated: string | null;
    vulns: unknown[];
    usedBy: string[];
    dev: boolean;
  }[];
  const db = getDb();
  const existing = await db.select().from(schema.techRadarItem).where(eq(schema.techRadarItem.workspaceId, ctx.workspaceId));
  const byName = new Map(existing.map((r) => [r.name.toLowerCase(), r]));
  let created = 0;
  let updated = 0;
  for (const d of items) {
    if (d.dev) continue;
    const maintenance = d.deprecated
      ? `Discontinuada: ${d.deprecated}`
      : d.vulns.length
        ? `${d.vulns.length} aviso(s) de seguridad en la versión instalada`
        : "Sin avisos en la versión instalada";
    const prev = byName.get(d.name.toLowerCase());
    if (prev) {
      if (prev.deletedAt) continue;
      await db
        .update(schema.techRadarItem)
        .set({ version: d.installed, latestVersion: d.latest, license: d.license ?? prev.license, maintenance, updatedAt: new Date() })
        .where(eq(schema.techRadarItem.id, prev.id));
      updated++;
    } else {
      await db.insert(schema.techRadarItem).values({
        workspaceId: ctx.workspaceId,
        name: d.name,
        category: "Dependencia del proyecto",
        ring: "adopt",
        origin: "en_uso",
        description: `Usada en ${d.usedBy.join(", ")}.`,
        url: `https://www.npmjs.com/package/${d.name}`,
        version: d.installed,
        latestVersion: d.latest,
        license: d.license,
        maintenance,
      });
      created++;
    }
  }
  return { created, updated };
}

// ───────────────────────── Informe semanal ─────────────────────────

const mondayOf = (ymd: string) => {
  const d = new Date(`${ymd}T12:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7;
  return new Date(d.getTime() - dow * DAY).toISOString().slice(0, 10);
};

export type WeeklyEvolutionReport = {
  period: string;
  generatedAt: string;
  health: { state: string; components: { name: string; group: string; state: string; detail: string }[] };
  done: { title: string; status: string; at: string | null }[];
  resolved: { title: string; at: string | null }[];
  discovered: { title: string; priority: number; area: string }[];
  open: { title: string; priority: number; status: string; area: string; cost: string; benefit: string }[];
  security: { withVulns: number; critical: number; deprecated: number; outdated: number; licenseRisk: number; checkedAt: string | null };
  efficiency: { aiCostMonthUsd: number; aiRuns: number; jobFailRate: number | null; avgJobMs: number | null };
  next: string[];
  notes: string[];
};

/**
 * Informe semanal: separa lo realizado (decidido por una persona o resuelto según las métricas) de lo recomendado.
 * Guarda una foto de métricas por semana para comparar el antes y el después.
 */
export async function buildWeeklyReport(ctx: Ctx, now = Date.now()) {
  assertCan(ctx, "update", "agency");
  const input = await collectMetrics(ctx, now);
  const health = healthOf(input);
  const db = getDb();
  const since = new Date(now - 7 * DAY);
  const rows = await db
    .select()
    .from(schema.improvement)
    .where(and(eq(schema.improvement.workspaceId, ctx.workspaceId), isNull(schema.improvement.deletedAt)));
  const dep = await latestDependencyReport();
  const depSummary = (dep?.summary ?? {}) as Record<string, number>;
  const runs = input.jobs.reduce((t, j) => t + j.runs, 0);
  const failed = input.jobs.reduce((t, j) => t + j.failed, 0);
  const avgJobMs = runs ? Math.round(input.jobs.reduce((t, j) => t + j.avgMs * j.runs, 0) / runs) : null;
  const aiCost = input.ai.agents.reduce((t, a) => t + a.monthCostUsd, 0);
  const aiRuns = input.ai.agents.reduce((t, a) => t + a.runs, 0);
  const open = rows.filter((r) => OPEN_STATUSES.has(r.status) && !r.resolvedAt).sort((a, b) => a.priority - b.priority);
  const period = mondayOf(new Date(now - 3 * 3_600_000).toISOString().slice(0, 10));

  const report: WeeklyEvolutionReport = {
    period,
    generatedAt: new Date(now).toISOString(),
    health: { state: healthSummary(health), components: health.map((c) => ({ name: c.name, group: c.group, state: c.state, detail: c.detail })) },
    done: rows
      .filter((r) => r.decidedAt && r.decidedAt >= since && ["deployed", "approved", "in_development", "testing", "ready"].includes(r.status))
      .map((r) => ({ title: r.title, status: r.status, at: r.decidedAt?.toISOString() ?? null })),
    resolved: rows.filter((r) => r.resolvedAt && r.resolvedAt >= since).map((r) => ({ title: r.title, at: r.resolvedAt?.toISOString() ?? null })),
    discovered: rows.filter((r) => r.createdAt >= since && r.source !== "manual").map((r) => ({ title: r.title, priority: r.priority, area: r.area })),
    open: open.slice(0, 15).map((r) => ({ title: r.title, priority: r.priority, status: r.status, area: r.area, cost: r.cost, benefit: r.benefit })),
    security: {
      withVulns: depSummary.withVulns ?? 0,
      critical: depSummary.critical ?? 0,
      deprecated: depSummary.deprecated ?? 0,
      outdated: depSummary.outdated ?? 0,
      licenseRisk: depSummary.licenseRisk ?? 0,
      checkedAt: dep?.createdAt.toISOString() ?? null,
    },
    efficiency: { aiCostMonthUsd: Math.round(aiCost * 100) / 100, aiRuns, jobFailRate: runs ? failed / runs : null, avgJobMs },
    next: open.slice(0, 3).map((r) => `${r.title} (prioridad ${r.priority})`),
    notes: [
      input.worker.lastSeenAt == null ? "El worker no está corriendo: la revisión automática no se ejecuta sola hasta desplegarlo." : "",
      dep ? "" : "Todavía no se revisaron las dependencias.",
      !input.ai.configured ? "No hay proveedor de IA configurado: no hay costos ni rendimiento de agentes de IA para medir." : "",
    ].filter(Boolean),
  };

  const metrics = {
    componentsWithProblems: health.filter((c) => c.state !== "operational").length,
    jobRuns: runs,
    jobFailRate: report.efficiency.jobFailRate,
    avgJobMs,
    aiCostMonthUsd: report.efficiency.aiCostMonthUsd,
    aiRuns,
    tokens: input.ai.agents.reduce((t, a) => t + a.tokensIn + a.tokensOut, 0),
    openProposals: open.length,
    vulnerable: report.security.withVulns,
  };
  await db.transaction(async (tx) => {
    await tx
      .insert(schema.evolutionSnapshot)
      .values({ workspaceId: ctx.workspaceId, period, metrics, report })
      .onConflictDoUpdate({ target: [schema.evolutionSnapshot.workspaceId, schema.evolutionSnapshot.period], set: { metrics, report, createdAt: new Date() } });
    await recordEvent(tx, ctx, { type: "evolucion.informe", entityType: "improvement", entityId: null, summary: `Informe semanal de evolución (${period})` });
  });
  return report;
}

/** Proceso semanal del worker: dependencias, radar, revisión e informe, con aviso al dueño. */
export async function weeklyEvolution(ctx: Ctx, opts: { fetchImpl?: typeof fetch; now?: number } = {}) {
  const now = opts.now ?? Date.now();
  let depError: string | null = null;
  try {
    await buildDependencyReport({ fetchImpl: opts.fetchImpl });
    await syncRadarFromDependencies(ctx);
  } catch (e) {
    depError = e instanceof Error ? e.message : String(e);
  }
  const scan = await scanImprovements(ctx, now);
  const report = await buildWeeklyReport(ctx, now);
  await notify({
    workspaceId: ctx.workspaceId,
    userIds: await onlyOwnersOf(ctx.workspaceId),
    type: "evolucion.informe",
    title: `Evolución de la semana: ${report.open.length} mejoras abiertas, ${report.resolved.length} resueltas`,
    body: report.next.length ? `Siguiente: ${report.next[0]}` : "Sin propuestas abiertas.",
    url: "/central/evolucion",
    dedupeKey: `evolucion:${report.period}`,
    priority: "low",
  });
  return { scan, period: report.period, depError };
}

/** Aviso al dueño si aparece algo de prioridad 1 (no repite el mismo aviso). */
export async function dailyEvolution(ctx: Ctx, now = Date.now()) {
  const scan = await scanImprovements(ctx, now);
  const urgent = await getDb()
    .select({ id: schema.improvement.id, title: schema.improvement.title, fp: schema.improvement.fingerprint })
    .from(schema.improvement)
    .where(
      and(
        eq(schema.improvement.workspaceId, ctx.workspaceId),
        eq(schema.improvement.priority, 1),
        eq(schema.improvement.status, "proposed"),
        isNull(schema.improvement.resolvedAt),
        isNull(schema.improvement.deletedAt),
      ),
    );
  for (const u of urgent)
    await notify({
      workspaceId: ctx.workspaceId,
      userIds: await onlyOwnersOf(ctx.workspaceId),
      type: "evolucion.urgente",
      title: `Mejora urgente: ${u.title}`,
      url: "/central/evolucion",
      entityType: "improvement",
      entityId: u.id,
      dedupeKey: `evolucion-urgente:${u.fp}`,
      priority: "normal",
    });
  return { ...scan, urgent: urgent.length };
}
