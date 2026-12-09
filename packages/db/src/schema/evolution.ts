import { sql } from "drizzle-orm";
import { check, date, index, integer, jsonb, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { baseColumns, pk, tz } from "./_common";

/**
 * Mejora continua (docs/CONTINUOUS_IMPROVEMENT.md). Propuestas detectadas con evidencia, su decisión y lo aprendido,
 * radar tecnológico, informes de dependencias y fotos semanales de métricas para comparar antes y después.
 * Nada de esto cambia código ni producción: el sistema detecta y propone; las decisiones las toma una persona.
 */

export const IMPROVEMENT_STATUSES = [
  "discovered",
  "researching",
  "proposed",
  "approved",
  "in_development",
  "testing",
  "ready",
  "deployed",
  "rejected",
  "deferred",
] as const;

/** Una propuesta de mejora: problema, evidencia, plan, cómo verificar y su ciclo de vida (memoria de la evolución). */
export const improvement = pgTable(
  "improvement",
  {
    ...baseColumns(),
    /** Detector + sujeto: evita repetir la misma propuesta (y re-proponer lo rechazado sin datos nuevos). */
    fingerprint: text("fingerprint").notNull(),
    /** manual | job_failures | job_slow | worker | ai_failures | ai_budget | ai_model | integration | dependency | data_quality | backups | agent_idle */
    source: text("source").notNull(),
    area: text("area").notNull(),
    title: text("title").notNull(),
    problem: text("problem").notNull(),
    current: text("current").notNull(),
    proposal: text("proposal").notNull(),
    rationale: text("rationale").notNull(),
    benefit: text("benefit").notNull(),
    cost: text("cost").notNull(),
    /** baja | media | alta */
    complexity: text("complexity").notNull().default("media"),
    risks: text("risks").notNull(),
    dependencies: text("dependencies").notNull().default(""),
    /** 1 (máxima) a 5. */
    priority: integer("priority").notNull().default(3),
    plan: text("plan").notNull(),
    verification: text("verification").notNull(),
    /** Nivel de autonomía que exige aplicarla (1 análisis, 2 desarrollo aislado, 3 aprobación humana). */
    autonomyLevel: integer("autonomy_level").notNull().default(3),
    status: text("status").notNull().default("discovered"),
    evidence: jsonb("evidence").$type<Record<string, unknown>>().notNull().default({}),
    evidenceHash: text("evidence_hash").notNull().default(""),
    occurrences: integer("occurrences").notNull().default(1),
    lastSeenAt: tz("last_seen_at").notNull().defaultNow(),
    /** Si dejó de detectarse (el problema desapareció). */
    resolvedAt: tz("resolved_at"),
    decidedBy: text("decided_by"),
    decidedAt: tz("decided_at"),
    decisionNote: text("decision_note"),
    learnings: text("learnings"),
    reviewAt: date("review_at", { mode: "string" }),
    /** Métricas antes/después para medir si mejoró. */
    baseline: jsonb("baseline").$type<Record<string, unknown>>(),
    outcome: jsonb("outcome").$type<Record<string, unknown>>(),
  },
  (t) => [
    uniqueIndex("improvement_fp").on(t.workspaceId, t.fingerprint),
    index("improvement_status").on(t.workspaceId, t.status),
    check(
      "improvement_status_chk",
      sql`${t.status} in ('discovered','researching','proposed','approved','in_development','testing','ready','deployed','rejected','deferred')`,
    ),
    check("improvement_complexity_chk", sql`${t.complexity} in ('baja','media','alta')`),
    check("improvement_level_chk", sql`${t.autonomyLevel} between 1 and 3`),
  ],
);

/** Radar tecnológico: lo que usamos (con versión y licencia reales) y lo que se evalúa, con recomendación. */
export const techRadarItem = pgTable(
  "tech_radar_item",
  {
    ...baseColumns(),
    name: text("name").notNull(),
    category: text("category").notNull(),
    /** adopt | trial | assess | hold | reject */
    ring: text("ring").notNull().default("assess"),
    /** en_uso (sale del proyecto) | evaluando (agregada por una persona). */
    origin: text("origin").notNull().default("evaluando"),
    description: text("description").notNull().default(""),
    url: text("url"),
    docsUrl: text("docs_url"),
    repoUrl: text("repo_url"),
    version: text("version"),
    latestVersion: text("latest_version"),
    license: text("license"),
    price: text("price"),
    maintenance: text("maintenance"),
    compatibility: text("compatibility"),
    benefits: text("benefits"),
    limitations: text("limitations"),
    risks: text("risks"),
    alternatives: text("alternatives"),
    recommendation: text("recommendation"),
    reviewedAt: tz("reviewed_at"),
  },
  (t) => [uniqueIndex("tech_radar_name").on(t.workspaceId, t.name), check("tech_radar_ring_chk", sql`${t.ring} in ('adopt','trial','assess','hold','reject')`)],
);

/** Informe de dependencias del proyecto (global: es del código, no de un espacio). */
export const dependencyReport = pgTable(
  "dependency_report",
  {
    id: pk(),
    createdAt: tz("created_at").notNull().defaultNow(),
    /** Fuente del análisis: registro de npm (últimas versiones) y avisos de seguridad del registro. */
    items: jsonb("items").$type<Record<string, unknown>[]>().notNull(),
    summary: jsonb("summary").$type<Record<string, unknown>>().notNull(),
    errors: jsonb("errors").$type<string[]>().notNull().default([]),
  },
  (t) => [index("dependency_report_at").on(t.createdAt)],
);

/** Foto periódica de métricas del sistema (para ver si mejora con el tiempo). */
export const evolutionSnapshot = pgTable(
  "evolution_snapshot",
  {
    id: pk(),
    workspaceId: uuid("workspace_id").notNull(),
    /** Lunes de la semana (AAAA-MM-DD). */
    period: text("period").notNull(),
    metrics: jsonb("metrics").$type<Record<string, number | null>>().notNull(),
    report: jsonb("report").$type<Record<string, unknown>>(),
    createdAt: tz("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("evolution_snapshot_period").on(t.workspaceId, t.period)],
);
