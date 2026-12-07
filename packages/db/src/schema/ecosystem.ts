import { sql } from "drizzle-orm";
import { check, date, index, integer, jsonb, numeric, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { baseColumns, pk, tz } from "./_common";

/**
 * Ecosistema 3.0 (docs/21): objetivos con plan y ejecución controlada, simulaciones, pronósticos, riesgos e incidentes,
 * cotizaciones, órdenes de compra y estimaciones de importación. Migración 0031 (solo agrega).
 */

const money = (n: string) => numeric(n, { precision: 14, scale: 2 });

export type ObjectiveKpi = {
  key: string;
  label: string;
  /** venture_sales | venture_net | venture_margin | manual */
  metric: string;
  unit: string;
  baseline: number | null;
  target: number;
  current: number | null;
  measuredAt: string | null;
};

/**
 * Objetivo de negocio o personal (Objective-Driven Intelligence). Distinto de `goal` (objetivos de código que ejecuta un
 * agente externo por MCP): acá la Central arma el plan con motores propios y deja lo humano como tareas y aprobaciones.
 */
export const objective = pgTable(
  "objective",
  {
    ...baseColumns(),
    title: text("title").notNull(),
    descriptionMd: text("description_md").notNull().default(""),
    kind: text("kind").notNull().default("otro"),
    parentId: uuid("parent_id"),
    ventureId: uuid("venture_id"),
    projectId: uuid("project_id"),
    owner: text("owner"),
    status: text("status").notNull().default("draft"),
    /** Hasta qué nivel puede avanzar sola la Central (1–5, ver core/autonomy). */
    autonomyLevel: integer("autonomy_level").notNull().default(2),
    startOn: date("start_on", { mode: "string" }),
    dueOn: date("due_on", { mode: "string" }),
    currency: text("currency").notNull().default("ARS"),
    budget: money("budget"),
    spent: money("spent").notNull().default("0"),
    kpis: jsonb("kpis").$type<ObjectiveKpi[]>().notNull().default([]),
    /** Pasos ejecutados en total (tope en core/autonomy EXECUTION_LIMITS). */
    iterations: integer("iterations").notNull().default(0),
    replans: integer("replans").notNull().default(0),
    pausedReason: text("paused_reason"),
    resultMd: text("result_md"),
    lastRunAt: tz("last_run_at"),
    finishedAt: tz("finished_at"),
  },
  (t) => [
    index("objective_ws").on(t.workspaceId, t.status),
    index("objective_parent").on(t.parentId),
    check("objective_status", sql`${t.status} in ('draft', 'active', 'paused', 'done', 'cancelled', 'failed')`),
    check(
      "objective_kind",
      sql`${t.kind} in ('crecer_ventas', 'mejorar_margen', 'reducir_costos', 'lanzar_producto', 'abrir_sucursal', 'importar', 'personal', 'otro')`,
    ),
    check("objective_autonomy", sql`${t.autonomyLevel} between 1 and 5`),
    check("objective_currency", sql`${t.currency} in ('ARS', 'USD')`),
  ],
);

export const objectiveStep = pgTable(
  "objective_step",
  {
    id: pk(),
    workspaceId: uuid("workspace_id").notNull(),
    objectiveId: uuid("objective_id").notNull(),
    idx: integer("idx").notNull(),
    title: text("title").notNull(),
    /** engine | simulate | forecast | risk | task | approval | measure */
    kind: text("kind").notNull(),
    /** Motor de la Central (si kind = engine). */
    engine: text("engine"),
    /** Acción de core/autonomy que decide si corre solo, espera aprobación o no se hace. */
    action: text("action").notNull().default("analyze"),
    dependsOn: integer("depends_on").array().notNull().default(sql`ARRAY[]::integer[]`),
    status: text("status").notNull().default("pending"),
    owner: text("owner"),
    dueOn: date("due_on", { mode: "string" }),
    detailMd: text("detail_md"),
    resultMd: text("result_md"),
    data: jsonb("data").$type<Record<string, unknown>>(),
    taskId: uuid("task_id"),
    attempts: integer("attempts").notNull().default(0),
    startedAt: tz("started_at"),
    finishedAt: tz("finished_at"),
  },
  (t) => [
    uniqueIndex("objective_step_idx").on(t.objectiveId, t.idx),
    check("objective_step_kind", sql`${t.kind} in ('engine', 'simulate', 'forecast', 'risk', 'task', 'approval', 'measure')`),
    check("objective_step_status", sql`${t.status} in ('pending', 'running', 'done', 'failed', 'skipped', 'waiting_approval', 'waiting_human')`),
  ],
);

export const objectiveEvent = pgTable(
  "objective_event",
  {
    id: pk(),
    workspaceId: uuid("workspace_id").notNull(),
    objectiveId: uuid("objective_id").notNull(),
    at: tz("at").notNull().defaultNow(),
    actorType: text("actor_type").notNull(),
    actorName: text("actor_name"),
    kind: text("kind").notNull(),
    message: text("message").notNull(),
    data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
  },
  (t) => [index("objective_event_obj").on(t.objectiveId, t.at)],
);

/** Simulación guardada del gemelo digital (historial y comparación). */
export const simulation = pgTable(
  "simulation",
  {
    ...baseColumns(),
    name: text("name").notNull(),
    ventureId: uuid("venture_id"),
    objectiveId: uuid("objective_id"),
    currency: text("currency").notNull().default("ARS"),
    baseline: jsonb("baseline").$type<Record<string, unknown>>().notNull(),
    context: jsonb("context").$type<Record<string, unknown>>().notNull(),
    levers: jsonb("levers").$type<Record<string, unknown>>().notNull(),
    /** Resumen de los escenarios al guardar (para listar y comparar sin recalcular). */
    summary: jsonb("summary").$type<Record<string, unknown>>().notNull(),
    notes: text("notes"),
  },
  (t) => [index("simulation_ws").on(t.workspaceId, t.createdAt), check("simulation_currency", sql`${t.currency} in ('ARS', 'USD')`)],
);

/** Pronóstico guardado: se compara con lo real cuando llegan los meses. */
export const forecastRun = pgTable(
  "forecast_run",
  {
    id: pk(),
    workspaceId: uuid("workspace_id").notNull(),
    /** venture_sales | venture_net */
    subject: text("subject").notNull(),
    subjectId: uuid("subject_id").notNull(),
    subjectName: text("subject_name").notNull(),
    /** Primer período pronosticado (YYYY-MM). */
    firstPeriod: text("first_period").notNull(),
    method: text("method").notNull(),
    horizon: integer("horizon").notNull(),
    points: jsonb("points").$type<{ period: string; value: number; lo80: number; hi80: number; lo95: number; hi95: number }[]>().notNull(),
    backtest: jsonb("backtest").$type<Record<string, unknown>[]>().notNull().default([]),
    n: integer("n").notNull(),
    warnings: jsonb("warnings").$type<string[]>().notNull().default([]),
    createdAt: tz("created_at").notNull().defaultNow(),
    createdBy: text("created_by"),
  },
  (t) => [
    uniqueIndex("forecast_run_origin").on(t.workspaceId, t.subject, t.subjectId, t.firstPeriod),
    check("forecast_run_subject_chk", sql`${t.subject} in ('venture_sales', 'venture_net')`),
  ],
);

export const risk = pgTable(
  "risk",
  {
    ...baseColumns(),
    title: text("title").notNull(),
    description: text("description"),
    category: text("category").notNull(),
    probability: integer("probability").notNull(),
    impact: integer("impact").notNull(),
    status: text("status").notNull().default("abierto"),
    ventureId: uuid("venture_id"),
    objectiveId: uuid("objective_id"),
    owner: text("owner"),
    mitigation: text("mitigation"),
    contingency: text("contingency"),
    reviewOn: date("review_on", { mode: "string" }),
    lastReviewedAt: tz("last_reviewed_at"),
  },
  (t) => [
    index("risk_ws").on(t.workspaceId, t.status),
    check("risk_category", sql`${t.category} in ('financiero', 'operativo', 'legal', 'tecnologico', 'comercial', 'reputacional', 'personal')`),
    check("risk_status", sql`${t.status} in ('abierto', 'mitigando', 'aceptado', 'cerrado')`),
    check("risk_probability", sql`${t.probability} between 1 and 5`),
    check("risk_impact", sql`${t.impact} between 1 and 5`),
  ],
);

export type IncidentNote = { at: string; text: string; by: string | null };

export const incident = pgTable(
  "incident",
  {
    ...baseColumns(),
    title: text("title").notNull(),
    description: text("description"),
    severity: text("severity").notNull(),
    status: text("status").notNull().default("abierto"),
    /** manual | monitor (abierto desde el centro de monitoreo). */
    source: text("source").notNull().default("manual"),
    /** Señal que lo originó (no abrir dos incidentes por lo mismo mientras siga abierto). */
    sourceKey: text("source_key"),
    riskId: uuid("risk_id"),
    ventureId: uuid("venture_id"),
    impact: text("impact"),
    rootCause: text("root_cause"),
    lessons: text("lessons"),
    timeline: jsonb("timeline").$type<IncidentNote[]>().notNull().default([]),
    openedAt: tz("opened_at").notNull().defaultNow(),
    mitigatedAt: tz("mitigated_at"),
    resolvedAt: tz("resolved_at"),
  },
  (t) => [
    index("incident_ws").on(t.workspaceId, t.status, t.openedAt),
    uniqueIndex("incident_open_key").on(t.workspaceId, t.sourceKey).where(sql`${t.sourceKey} is not null and ${t.resolvedAt} is null`),
    check("incident_severity", sql`${t.severity} in ('baja', 'media', 'alta', 'critica')`),
    check("incident_status", sql`${t.status} in ('abierto', 'investigando', 'mitigado', 'resuelto')`),
    check("incident_source", sql`${t.source} in ('manual', 'monitor')`),
  ],
);

/** Cotización de un proveedor para comparar con criterios explícitos. */
export const supplierQuote = pgTable(
  "supplier_quote",
  {
    ...baseColumns(),
    ventureId: uuid("venture_id"),
    /** Proveedor de Negocios (venture_contact de tipo supplier), si está cargado. */
    supplierId: uuid("supplier_id"),
    supplierName: text("supplier_name").notNull(),
    product: text("product").notNull(),
    currency: text("currency").notNull().default("ARS"),
    unitPrice: money("unit_price").notNull(),
    minQty: integer("min_qty"),
    leadTimeDays: integer("lead_time_days"),
    paymentTermsDays: integer("payment_terms_days"),
    validUntil: date("valid_until", { mode: "string" }),
    /** manual | alibaba | 1688 | otro (las plataformas, cargadas a mano hasta tener integración). */
    origin: text("origin").notNull().default("manual"),
    url: text("url"),
    notes: text("notes"),
  },
  (t) => [
    index("supplier_quote_ws").on(t.workspaceId, t.product),
    check("supplier_quote_currency", sql`${t.currency} in ('ARS', 'USD', 'CNY', 'EUR')`),
    check("supplier_quote_origin", sql`${t.origin} in ('manual', 'alibaba', '1688', 'otro')`),
  ],
);

/** Orden de compra: registro interno. AGENCYOS nunca la envía ni paga. */
export const purchaseOrder = pgTable(
  "purchase_order",
  {
    ...baseColumns(),
    number: integer("number").notNull(),
    ventureId: uuid("venture_id"),
    supplierId: uuid("supplier_id"),
    supplierName: text("supplier_name").notNull(),
    quoteId: uuid("quote_id"),
    currency: text("currency").notNull().default("ARS"),
    status: text("status").notNull().default("borrador"),
    expectedOn: date("expected_on", { mode: "string" }),
    total: money("total").notNull().default("0"),
    notes: text("notes"),
    approvedAt: tz("approved_at"),
    approvedBy: text("approved_by"),
  },
  (t) => [
    uniqueIndex("purchase_order_number").on(t.workspaceId, t.number),
    check("purchase_order_status", sql`${t.status} in ('borrador', 'aprobada', 'enviada', 'recibida_parcial', 'recibida', 'cancelada')`),
    check("purchase_order_currency", sql`${t.currency} in ('ARS', 'USD', 'CNY', 'EUR')`),
  ],
);

export const purchaseOrderItem = pgTable(
  "purchase_order_item",
  {
    id: pk(),
    workspaceId: uuid("workspace_id").notNull(),
    orderId: uuid("order_id").notNull(),
    idx: integer("idx").notNull(),
    description: text("description").notNull(),
    qty: integer("qty").notNull(),
    unitPrice: money("unit_price").notNull(),
    receivedQty: integer("received_qty").notNull().default(0),
  },
  (t) => [uniqueIndex("purchase_order_item_idx").on(t.orderId, t.idx), check("purchase_order_item_qty", sql`${t.qty} > 0 and ${t.receivedQty} >= 0`)],
);

/** Estimación de costo de importación guardada (supuestos incluidos). */
export const importEstimate = pgTable(
  "import_estimate",
  {
    ...baseColumns(),
    name: text("name").notNull(),
    ventureId: uuid("venture_id"),
    quoteId: uuid("quote_id"),
    input: jsonb("input").$type<Record<string, unknown>>().notNull(),
    result: jsonb("result").$type<Record<string, unknown>>().notNull(),
  },
  (t) => [index("import_estimate_ws").on(t.workspaceId, t.createdAt)],
);
