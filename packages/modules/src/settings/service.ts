import { assertCan, type Ctx, notFound, zEmail, zInt, zOptText, zPhone, zUrl } from "@agencyos/core";
import { audit } from "@agencyos/core/events";
import { schema } from "@agencyos/db";
import { and, desc, eq, gte, type SQL, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../shared/db";
import { cursorColumn, orderByKeys, paginate, type SortKey } from "../shared/pagination";

/** Áreas en las que se agrupan los módulos (Configuración → Módulos y la bienvenida). */
export const MODULE_GROUPS = [
  { key: "trabajo", label: "Trabajo de todos los días" },
  { key: "numeros", label: "Números y decisiones" },
  { key: "web", label: "Producción web" },
  { key: "conocimiento", label: "Conocimiento" },
  { key: "ia", label: "IA y automatización" },
  { key: "personal", label: "Personal (solo lo ve el dueño)" },
] as const;

/**
 * Módulos que se prenden y apagan. Lo apagado desaparece del menú y deja de calcularse, pero no se borra nada.
 * Las descripciones están escritas para cualquier persona, sin jerga.
 */
export const OPTIONAL_MODULES = [
  { key: "inbox", group: "trabajo", label: "Bandeja", description: "Anotá cualquier cosa al vuelo y después la ordenás de a una." },
  { key: "crm", group: "trabajo", label: "Clientes", description: "Tus clientes, sus contactos, lo que hablaron y las ventas en curso." },
  { key: "projects", group: "trabajo", label: "Proyectos y tareas", description: "Cada trabajo con sus etapas, tareas, fechas y quién hace qué." },
  {
    key: "quotes",
    group: "trabajo",
    label: "Presupuestos",
    description: "Presupuestos prolijos en PDF que el cliente acepta y firma en línea.",
  },
  { key: "finance", group: "trabajo", label: "Finanzas", description: "Lo que entra y sale, lo que te deben y lo que debés, por moneda." },
  { key: "calendar", group: "trabajo", label: "Calendario", description: "Todas las fechas (tareas, cobros, vencimientos) en un solo lugar." },
  { key: "review", group: "trabajo", label: "Revisión semanal", description: "Una guía corta para cerrar la semana y planear la próxima." },
  { key: "business", group: "numeros", label: "Negocio", description: "Tus indicadores (ventas, cobros, margen) calculados con tus datos reales." },
  { key: "reports", group: "numeros", label: "Informes", description: "Todo para imprimir o mandar en PDF: elegís el período y lo bajás." },
  {
    key: "decide",
    group: "numeros",
    label: "¿Conviene?",
    description: "Antes de vender, comprar o pagar en cuotas, cargás los números y te dice si conviene y por qué.",
  },
  { key: "ventures", group: "numeros", label: "Mis negocios", description: "Tus negocios propios e ideas: resultados por mes, competencia y viabilidad." },
  { key: "shops", group: "numeros", label: "Comercios", description: "Un sistema de ventas y stock para darles a tus clientes que tienen local." },
  { key: "sites", group: "web", label: "Sitios web", description: "Producción de sitios paso a paso: briefing, contenidos, revisiones y publicación." },
  { key: "assets", group: "web", label: "Activos técnicos", description: "Dominios, hosting y certificados, con aviso antes de que venzan." },
  { key: "seo", group: "web", label: "SEO", description: "Cómo aparece un sitio en Google, con datos reales y comparación en el tiempo." },
  { key: "repos", group: "web", label: "Repositorios", description: "Tu código en GitHub ordenado, con chequeos y cambios que aprobás vos." },
  { key: "library", group: "web", label: "Biblioteca", description: "Archivos, versiones y kits de marca de cada cliente." },
  { key: "notes", group: "conocimiento", label: "Notas", description: "Notas enlazadas entre sí, como un cuaderno que se ordena solo." },
  { key: "brain", group: "conocimiento", label: "Cerebro", description: "Buscá en todo lo que guardaste y mirá cómo se conecta." },
  { key: "intel", group: "conocimiento", label: "Inteligencia", description: "Noticias y señales del mercado de las fuentes que elegís." },
  { key: "study", group: "conocimiento", label: "Facultad", description: "Materias, exámenes y apuntes, si estudiás." },
  { key: "ai", group: "ia", label: "IA", description: "Conectá Claude para que te ayude con tus datos, siempre con tu aprobación." },
  {
    key: "central",
    group: "ia",
    label: "Central de agentes",
    description: "Un equipo de asistentes de IA que reparte un pedido, junta los resultados y te marca las dudas.",
  },
  { key: "control", group: "ia", label: "Centro de control", description: "Objetivos, agentes, skills y herramientas en un solo tablero." },
  {
    key: "automations",
    group: "ia",
    label: "Automatizaciones",
    description: "Reglas del tipo «cuando pase esto, hacé aquello»; lo que sale hacia afuera pide tu OK.",
  },
  { key: "invest", group: "personal", label: "Inversiones", description: "Tu cartera con precios reales, análisis y simulador." },
  { key: "trading", group: "personal", label: "Trading", description: "Gráficos, estrategias y operaciones de práctica, sin dinero real." },
  { key: "fx", group: "personal", label: "Divisas", description: "Dólares, inflación y cómo te afecta que suban o bajen." },
  { key: "life", group: "personal", label: "Vida", description: "Hábitos, metas, salud, casa y experiencias." },
] as const;

export type ModuleKey = (typeof OPTIONAL_MODULES)[number]["key"];

export const workspaceInput = z.object({
  agencyName: zOptText(120),
  agencyTagline: zOptText(80),
  contactName: zOptText(80),
  agencyEmail: zEmail,
  agencyPhone: zPhone,
  agencyWebsite: zUrl,
  agencyCity: zOptText(120),
  quoteFooter: zOptText(500),
  stalledDays: zInt(3, 90).default(14),
  maxActiveProjects: zInt(1, 50).default(8),
  /** Cuota de la Biblioteca en MB (por defecto 5000). Bajarla no borra nada: solo frena subidas nuevas. */
  storageQuotaMb: zInt(100, 1_000_000).default(5000),
  /** Horas de trabajo por día hábil para la «Carga de la semana» de Tareas. */
  dailyCapacityHours: zInt(1, 16).default(6),
});

export async function updateWorkspaceSettings(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "manage", "settings");
  const input = workspaceInput.parse(raw);
  return getDb().transaction(async (t) => {
    const [before] = await t.select().from(schema.workspace).where(eq(schema.workspace.id, ctx.workspaceId));
    if (!before) throw notFound("El workspace");
    const settings = { ...before.settings, ...input };
    const [row] = await t.update(schema.workspace).set({ settings, updatedAt: new Date() }).where(eq(schema.workspace.id, ctx.workspaceId)).returning();
    await audit(t, ctx, { action: "workspace.settings_updated", targetType: "workspace", targetId: ctx.workspaceId, before: before.settings, after: settings });
    return row;
  });
}

export async function setModules(ctx: Ctx, modules: string[]) {
  assertCan(ctx, "manage", "settings");
  const valid = modules.filter((m) => OPTIONAL_MODULES.some((o) => o.key === m));
  return getDb().transaction(async (t) => {
    const [row] = await t
      .update(schema.workspace)
      .set({ enabledModules: valid, updatedAt: new Date() })
      .where(eq(schema.workspace.id, ctx.workspaceId))
      .returning();
    await audit(t, ctx, { action: "workspace.modules_updated", targetType: "workspace", targetId: ctx.workspaceId, after: { modules: valid } });
    return row;
  });
}

export async function updateProfileName(ctx: Ctx, name: string) {
  if (!ctx.userId) throw notFound("El usuario");
  const n = z.string().trim().min(2, "Ingresá tu nombre").max(80).parse(name);
  const [row] = await getDb().update(schema.user).set({ name: n, updatedAt: new Date() }).where(eq(schema.user.id, ctx.userId)).returning();
  return row;
}

const AUDIT_KEYS: SortKey[] = [
  { col: schema.auditLog.at, dir: "desc" },
  { col: schema.auditLog.id, dir: "desc" },
];

function auditQuery(ctx: Ctx, opts: { action?: string }, extra: SQL | undefined, limit: number) {
  const where: SQL[] = [eq(schema.auditLog.workspaceId, ctx.workspaceId)];
  if (opts.action) where.push(sql`${schema.auditLog.action} like ${`${opts.action}%`}`);
  if (extra) where.push(extra);
  const { id, workspaceId, actorType, actorId, action, targetType, targetId, ip, userAgent, before, after, at } = schema.auditLog;
  return getDb()
    .select({ id, workspaceId, actorType, actorId, action, targetType, targetId, ip, userAgent, before, after, at, _cursor: cursorColumn(AUDIT_KEYS) })
    .from(schema.auditLog)
    .where(and(...where))
    .orderBy(...orderByKeys(AUDIT_KEYS))
    .limit(limit);
}

export async function listAudit(ctx: Ctx, opts: { action?: string; limit?: number } = {}) {
  assertCan(ctx, "read", "audit");
  return auditQuery(ctx, opts, undefined, opts.limit ?? 200);
}

/** Auditoría paginada por cursor ("Cargar más" con `?hasta=`). */
export async function listAuditPage(ctx: Ctx, opts: { action?: string; hasta?: string | null; pageSize?: number } = {}) {
  assertCan(ctx, "read", "audit");
  return paginate(AUDIT_KEYS, (extra, limit) => auditQuery(ctx, opts, extra, limit), { hasta: opts.hasta, pageSize: opts.pageSize });
}

/** Estado del sistema: versión, base, cola, outbox pendiente, último backup (marcado por el worker). */
export async function systemStatus(ctx: Ctx) {
  assertCan(ctx, "read", "settings");
  const db = getDb();
  const [dbSize] = (
    await db.execute<{ size: string; version: string }>(
      sql`select pg_size_pretty(pg_database_size(current_database())) as size, current_setting('server_version') as version`,
    )
  ).rows;
  const [outbox] = (
    await db.execute<{ pending: number; oldest: string | null }>(
      sql`select count(*)::int as pending, min(occurred_at)::text as oldest from domain_event where dispatched_at is null`,
    )
  ).rows;
  let queue: { state: string; n: number }[] = [];
  let failedJobs: { name: string; n: number }[] = [];
  try {
    queue = (await db.execute<{ state: string; n: number }>(sql`select state::text, count(*)::int as n from pgboss.job group by 1 order by 1`)).rows;
    failedJobs = (
      await db.execute<{ name: string; n: number }>(
        sql`select name, count(*)::int as n from pgboss.job where state = 'failed' and created_on > now() - interval '7 days' group by 1`,
      )
    ).rows;
  } catch {
    // el worker todavía no creó el esquema de pg-boss
  }
  const [lastBackup] = await db
    .select()
    .from(schema.auditLog)
    .where(and(eq(schema.auditLog.action, "backup.completed"), gte(schema.auditLog.at, new Date(Date.now() - 40 * 86_400_000))))
    .orderBy(desc(schema.auditLog.at))
    .limit(1);
  let workerSeenAt: Date | null = null;
  try {
    // Latido por instancia (worker_heartbeat, cada 30 s); el job 'heartbeat' de pg-boss queda como respaldo.
    const [hb] = (
      await db.execute<{ at: Date | null }>(
        sql`select greatest((select max(last_seen_at) from worker_heartbeat), (select max(completed_on) from pgboss.job where name = 'heartbeat' and state = 'completed')) as at`,
      )
    ).rows;
    workerSeenAt = hb?.at ? new Date(hb.at) : null;
  } catch {
    workerSeenAt = null;
  }
  return {
    version: process.env.APP_VERSION ?? "dev",
    node: process.version,
    db: { size: dbSize?.size ?? "—", version: dbSize?.version ?? "—" },
    outbox: { pending: outbox?.pending ?? 0, oldest: outbox?.oldest ?? null },
    queue,
    failedJobs,
    lastBackupAt: lastBackup?.at ?? null,
    workerSeenAt,
    integrations: { brevo: Boolean(process.env.BREVO_API_KEY) },
  };
}
