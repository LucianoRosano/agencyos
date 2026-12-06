import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, jsonb, numeric, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { baseColumns, pk, tz } from "./_common";

/**
 * Central de inteligencia (docs/20): misiones del orquestador, memoria compartida, oportunidades, informes guardados,
 * tus negocios, canales de inteligencia, investigaciones y comité de inversión. Migración 0030 (solo agrega).
 */

/** Un pedido a la Central: se divide en subtareas por departamento y termina en un informe. */
export const agencyMission = pgTable(
  "agency_mission",
  {
    ...baseColumns(),
    request: text("request").notNull(),
    title: text("title").notNull(),
    /** planned (plan armado, sin ejecutar) | done | partial (algo quedó pendiente) | failed. */
    status: text("status").notNull().default("planned"),
    reportMd: text("report_md"),
    /** Contradicciones detectadas entre subtareas. */
    conflicts: jsonb("conflicts").$type<{ a: string; b: string; detail: string }[]>().notNull().default([]),
    executedAt: tz("executed_at"),
  },
  (t) => [
    index("agency_mission_ws").on(t.workspaceId, t.createdAt),
    check("agency_mission_status", sql`${t.status} in ('planned', 'done', 'partial', 'failed')`),
  ],
);

export const agencyMissionTask = pgTable(
  "agency_mission_task",
  {
    id: pk(),
    workspaceId: uuid("workspace_id").notNull(),
    missionId: uuid("mission_id").notNull(),
    index: integer("index").notNull(),
    department: text("department").notNull(),
    agentKey: text("agent_key").notNull(),
    instruction: text("instruction").notNull(),
    /** pending | done | failed | queued (agente de IA en cola) | needs_key | task_created | skipped. */
    status: text("status").notNull().default("pending"),
    resultMd: text("result_md"),
    /** Señal del resultado para detectar contradicciones: positive | negative | neutral. */
    signal: text("signal"),
    data: jsonb("data").$type<Record<string, unknown>>(),
    runId: uuid("run_id"),
    taskId: uuid("task_id"),
    error: text("error"),
    ms: integer("ms"),
    createdAt: tz("created_at").notNull().defaultNow(),
    finishedAt: tz("finished_at"),
  },
  (t) => [
    index("agency_mission_task_mission").on(t.missionId, t.index),
    index("agency_mission_task_agent").on(t.workspaceId, t.agentKey, t.createdAt),
    check(
      "agency_mission_task_status",
      sql`${t.status} in ('pending', 'done', 'failed', 'queued', 'needs_key', 'task_created', 'skipped')`,
    ),
  ],
);

/** Memoria compartida con alcance. Se indexa en el Cerebro (fuente «memory»). */
export const agencyMemory = pgTable(
  "agency_memory",
  {
    ...baseColumns(),
    /** personal | business | project | department | task. */
    scope: text("scope").notNull(),
    /** A qué pertenece: id del negocio o proyecto, clave del departamento o id de la misión. */
    scopeRef: text("scope_ref"),
    title: text("title").notNull(),
    body: text("body").notNull(),
    /** user | agent | mission. */
    source: text("source").notNull().default("user"),
    pinned: boolean("pinned").notNull().default(false),
    /** La memoria temporal de tareas vence (se purga sola). */
    expiresOn: date("expires_on", { mode: "string" }),
  },
  (t) => [
    index("agency_memory_ws").on(t.workspaceId, t.scope),
    check("agency_memory_scope", sql`${t.scope} in ('personal', 'business', 'project', 'department', 'task')`),
    check("agency_memory_source", sql`${t.source} in ('user', 'agent', 'mission')`),
  ],
);

/** Oportunidad detectada (escáner, noticias, investigaciones o a mano). */
export const agencyOpportunity = pgTable(
  "agency_opportunity",
  {
    ...baseColumns(),
    /** negocio | producto | mercado | startup | herramienta | cliente | inversion | tendencia. */
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    rationale: text("rationale"),
    /** 1 (chico) a 5 (muy grande). */
    potential: integer("potential").notNull().default(3),
    risks: text("risks"),
    costEstimate: text("cost_estimate"),
    nextSteps: text("next_steps"),
    /** nueva | evaluando | en_marcha | hecha | descartada. */
    status: text("status").notNull().default("nueva"),
    /** manual | scanner | intel | research | mission. */
    source: text("source").notNull().default("manual"),
    /** Clave del detector (no repetir la misma oportunidad del escáner). */
    sourceKey: text("source_key"),
    sourceUrl: text("source_url"),
    ventureId: uuid("venture_id"),
  },
  (t) => [
    index("agency_opportunity_ws").on(t.workspaceId, t.status),
    uniqueIndex("agency_opportunity_key").on(t.workspaceId, t.sourceKey),
    check(
      "agency_opportunity_kind",
      sql`${t.kind} in ('negocio', 'producto', 'mercado', 'startup', 'herramienta', 'cliente', 'inversion', 'tendencia')`,
    ),
    check("agency_opportunity_status", sql`${t.status} in ('nueva', 'evaluando', 'en_marcha', 'hecha', 'descartada')`),
    check("agency_opportunity_source", sql`${t.source} in ('manual', 'scanner', 'intel', 'research', 'mission')`),
    check("agency_opportunity_potential", sql`${t.potential} between 1 and 5`),
  ],
);

/** Informe generado (diario, semanal ejecutivo o mensual) con sus datos al momento de generarse. */
export const agencyReport = pgTable(
  "agency_report",
  {
    id: pk(),
    workspaceId: uuid("workspace_id").notNull(),
    kind: text("kind").notNull(),
    /** 2026-12-06 | 2026-12-07 (lunes de la semana) | 2026-12. */
    period: text("period").notNull(),
    title: text("title").notNull(),
    data: jsonb("data").$type<Record<string, unknown>>().notNull(),
    createdAt: tz("created_at").notNull().defaultNow(),
    createdBy: text("created_by"),
  },
  (t) => [
    uniqueIndex("agency_report_period").on(t.workspaceId, t.kind, t.period),
    check("agency_report_kind", sql`${t.kind} in ('daily', 'weekly', 'monthly')`),
  ],
);

/** Un negocio propio (Librería Uno, Sofía Casa Editorial, Bellezatecnia…) o una idea en estudio. */
export const venture = pgTable(
  "venture",
  {
    ...baseColumns(),
    name: text("name").notNull(),
    /** libreria | editorial | mayorista | tienda | servicios | otro. */
    kind: text("kind").notNull(),
    /** activo | idea | pausado | cerrado. */
    status: text("status").notNull().default("activo"),
    description: text("description"),
    website: text("website"),
    currency: text("currency").notNull().default("ARS"),
    /** Comercio (SaaS) que usa como punto de venta, si lo hay. */
    shopId: uuid("shop_id"),
    /** WooCommerce: URL de la tienda; la clave de solo lectura va cifrada en `integration` (provider woocommerce). */
    wooUrl: text("woo_url"),
    wooIntegrationId: uuid("woo_integration_id"),
    wooSyncedAt: tz("woo_synced_at"),
    wooError: text("woo_error"),
    /** Más vendidos y stock bajo de la última sincronización. */
    wooSnapshot: jsonb("woo_snapshot").$type<Record<string, unknown>>(),
    /** Estudio de viabilidad (ideas): puntajes 1–5 y textos. */
    viability: jsonb("viability").$type<Record<string, string>>().notNull().default({}),
  },
  (t) => [
    index("venture_ws").on(t.workspaceId),
    check("venture_kind", sql`${t.kind} in ('libreria', 'editorial', 'mayorista', 'tienda', 'servicios', 'otro')`),
    check("venture_status", sql`${t.status} in ('activo', 'idea', 'pausado', 'cerrado')`),
    check("venture_currency", sql`${t.currency} in ('ARS', 'USD')`),
  ],
);

/** Resultado de un mes de un negocio (cargado a mano o traído de WooCommerce). */
export const ventureMonth = pgTable(
  "venture_month",
  {
    id: pk(),
    workspaceId: uuid("workspace_id").notNull(),
    ventureId: uuid("venture_id").notNull(),
    /** YYYY-MM */
    month: text("month").notNull(),
    sales: numeric("sales", { precision: 14, scale: 2 }).notNull().default("0"),
    /** Costo de la mercadería vendida. */
    cogs: numeric("cogs", { precision: 14, scale: 2 }).notNull().default("0"),
    /** Gastos operativos (alquiler, sueldos, publicidad, comisiones…). */
    expenses: numeric("expenses", { precision: 14, scale: 2 }).notNull().default("0"),
    orders: integer("orders"),
    newCustomers: integer("new_customers"),
    /** manual | woo. */
    source: text("source").notNull().default("manual"),
    notes: text("notes"),
    updatedAt: tz("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("venture_month_uq").on(t.ventureId, t.month),
    index("venture_month_ws").on(t.workspaceId),
    check("venture_month_source", sql`${t.source} in ('manual', 'woo')`),
  ],
);

/** Competidor o proveedor de un negocio. */
export const ventureContact = pgTable(
  "venture_contact",
  {
    ...baseColumns(),
    ventureId: uuid("venture_id").notNull(),
    /** competitor | supplier. */
    kind: text("kind").notNull(),
    name: text("name").notNull(),
    url: text("url"),
    notes: text("notes"),
    /** 1 a 5 (calidad, cumplimiento). */
    rating: integer("rating"),
    leadDays: integer("lead_days"),
    minOrder: text("min_order"),
  },
  (t) => [
    index("venture_contact_venture").on(t.ventureId),
    check("venture_contact_kind", sql`${t.kind} in ('competitor', 'supplier')`),
  ],
);

/** Un precio relevado: lo que cobra un competidor (contra tu precio) o lo que cuesta en un proveedor. */
export const venturePrice = pgTable(
  "venture_price",
  {
    ...baseColumns(),
    ventureId: uuid("venture_id").notNull(),
    contactId: uuid("contact_id").notNull(),
    product: text("product").notNull(),
    price: numeric("price", { precision: 14, scale: 2 }).notNull(),
    /** Tu precio de venta (solo para competidores). */
    ourPrice: numeric("our_price", { precision: 14, scale: 2 }),
    checkedOn: date("checked_on", { mode: "string" }).notNull(),
    notes: text("notes"),
  },
  (t) => [index("venture_price_venture").on(t.ventureId, t.product)],
);

/** Noticia o alerta de un canal de inteligencia (fuentes públicas). */
export const intelItem = pgTable(
  "intel_item",
  {
    id: pk(),
    workspaceId: uuid("workspace_id").notNull(),
    channel: text("channel").notNull(),
    title: text("title").notNull(),
    url: text("url").notNull(),
    urlHash: text("url_hash").notNull(),
    /** Quién lo publica (medio, organismo, repositorio). */
    publisher: text("publisher"),
    publishedAt: tz("published_at"),
    summary: text("summary"),
    /** alta | media | baja (por el tipo de fuente). */
    reliability: text("reliability").notNull().default("media"),
    /** 0–100: tus temas, confiabilidad y frescura. */
    score: integer("score").notNull().default(0),
    matched: text("matched").array().notNull().default(sql`ARRAY[]::text[]`),
    /** Te afecta directamente (p. ej., vulnerabilidad en un plugin que usás). */
    affectsYou: text("affects_you"),
    savedAt: tz("saved_at"),
    dismissedAt: tz("dismissed_at"),
    fetchedAt: tz("fetched_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("intel_item_uq").on(t.workspaceId, t.urlHash),
    index("intel_item_channel").on(t.workspaceId, t.channel, t.publishedAt),
    check("intel_item_reliability", sql`${t.reliability} in ('alta', 'media', 'baja')`),
  ],
);

/** Investigación (Research Factory): tema → áreas → fuentes → síntesis. */
export const research = pgTable(
  "research",
  {
    ...baseColumns(),
    topic: text("topic").notNull(),
    /** general | financiera | empresarial | tecnologica | academica. */
    kind: text("kind").notNull(),
    areas: jsonb("areas").$type<{ key: string; title: string; query: string }[]>().notNull().default([]),
    conclusionsMd: text("conclusions_md"),
    /** Ejecución del agente Research que hizo la síntesis (si hay API key). */
    synthesisRunId: uuid("synthesis_run_id"),
    collectedAt: tz("collected_at"),
    collectErrors: jsonb("collect_errors").$type<string[]>().notNull().default([]),
  },
  (t) => [
    index("research_ws").on(t.workspaceId, t.createdAt),
    check("research_kind", sql`${t.kind} in ('general', 'financiera', 'empresarial', 'tecnologica', 'academica')`),
  ],
);

export const researchSource = pgTable(
  "research_source",
  {
    id: pk(),
    workspaceId: uuid("workspace_id").notNull(),
    researchId: uuid("research_id").notNull(),
    area: text("area").notNull(),
    title: text("title").notNull(),
    url: text("url").notNull(),
    publisher: text("publisher"),
    publishedAt: tz("published_at"),
    excerpt: text("excerpt"),
    reliability: text("reliability").notNull().default("media"),
    /** cerebro | noticias | hackernews | arxiv | wikipedia | manual. */
    origin: text("origin").notNull(),
    createdAt: tz("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("research_source_uq").on(t.researchId, t.url),
    check("research_source_reliability", sql`${t.reliability} in ('alta', 'media', 'baja')`),
  ],
);

/** Informe del comité de inversión sobre un activo (nunca opera). */
export const investCommittee = pgTable(
  "invest_committee",
  {
    ...baseColumns(),
    symbol: text("symbol").notNull(),
    name: text("name"),
    /** favorable | neutral | desfavorable. */
    verdict: text("verdict").notNull(),
    /** 0–100 (50 = neutral). */
    score: integer("score").notNull(),
    report: jsonb("report").$type<Record<string, unknown>>().notNull(),
  },
  (t) => [
    index("invest_committee_ws").on(t.workspaceId, t.createdAt),
    check("invest_committee_verdict", sql`${t.verdict} in ('favorable', 'neutral', 'desfavorable')`),
  ],
);
