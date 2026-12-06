import { assertCan, type Ctx } from "@agencyos/core";
import { schema } from "@agencyos/db";
import { and, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { loadProvider } from "../ai/provider";
import { getDb, scoped } from "../shared/db";

/**
 * Registro de herramientas e integraciones (docs/20 §3E): qué existe, qué habilita, si está configurada, si es pública
 * (sin clave) o si está pendiente, y cuándo funcionó por última vez (según el historial de trabajos del worker).
 * Nada de lo pendiente se simula: la UI lo muestra como «pendiente de configuración» con lo que hace falta.
 */
export type IntegrationStatus = "configurada" | "publica" | "pendiente" | "sin_api";
export type IntegrationDef = {
  key: string;
  name: string;
  category: "ia" | "datos" | "negocio" | "comunicacion" | "infraestructura" | "investigacion";
  enables: string;
  /** Cómo configurarla (si hace falta). */
  howTo?: string;
  href?: string;
  /** Trabajos del worker que la usan (para saber si anda). */
  jobs?: string[];
  docs?: string;
  cost: string;
};

export const INTEGRATIONS: IntegrationDef[] = [
  {
    key: "anthropic",
    name: "Anthropic (Claude)",
    category: "ia",
    enables: "Agentes de IA, síntesis de investigaciones, Strategic Advisor, Growth y Tutor.",
    howTo: "IA → Conectar Anthropic: pegá la API key y fijá un tope mensual.",
    href: "/ia",
    jobs: ["ai-agent-runs"],
    cost: "Pago por uso, con tope mensual",
  },
  {
    key: "mcp",
    name: "Servidor MCP de AGENCYOS",
    category: "ia",
    enables: "Claude Code o claude.ai usan tus datos con alcances limitados, sin costo extra.",
    howTo: "Configuración → Integraciones → crear un token.",
    href: "/configuracion/integraciones",
    cost: "Gratis (usa tu suscripción de Claude)",
  },
  {
    key: "openai",
    name: "OpenAI (GPT)",
    category: "ia",
    enables: "AI Benchmarking: comparar con Claude.",
    howTo: "Pendiente: requiere una cuenta de API de OpenAI. No está conectado.",
    cost: "Pago por uso",
  },
  {
    key: "google_ai",
    name: "Google AI (Gemini)",
    category: "ia",
    enables: "AI Benchmarking: comparar con Claude.",
    howTo: "Pendiente: requiere una API key de Google AI Studio. No está conectado.",
    cost: "Pago por uso (tiene nivel gratis)",
  },
  {
    key: "embeddings",
    name: "Búsqueda semántica (embeddings)",
    category: "ia",
    enables: "Encontrar por significado y no solo por palabras en el Cerebro y la memoria.",
    howTo: "Pendiente: hoy la búsqueda es de texto completo en español (gratis, en PostgreSQL).",
    cost: "Pago por uso",
  },
  {
    key: "woocommerce",
    name: "WooCommerce",
    category: "negocio",
    enables: "Ventas, pedidos, más vendidos y stock bajo de cada tienda, en Mis negocios.",
    howTo: "Mis negocios → ficha del negocio → Conectar WooCommerce (clave de consumidor de solo lectura).",
    href: "/negocios",
    jobs: ["ventures-woo-sync"],
    docs: "https://woocommerce.github.io/woocommerce-rest-api-docs/",
    cost: "Gratis",
  },
  {
    key: "arca",
    name: "ARCA (facturación electrónica)",
    category: "negocio",
    enables: "Investigar la automatización de facturas. Nunca factura sin tu OK.",
    howTo: "Pendiente: requiere certificado digital de ARCA y homologación. Ver Activos técnicos → certificados.",
    cost: "Gratis (trámite)",
  },
  {
    key: "alibaba",
    name: "Alibaba / 1688",
    category: "investigacion",
    enables: "Catálogos de fabricantes para Import Intelligence.",
    howTo: "Sin API pública para particulares: se cubre con noticias de importación y la calculadora «Importar un producto» de ¿Conviene?.",
    cost: "—",
  },
  {
    key: "n8n",
    name: "n8n y otras automatizaciones externas",
    category: "infraestructura",
    enables: "Conectar flujos externos con AGENCYOS.",
    howTo: "Usá los webhooks firmados de Automatizaciones (entrantes y salientes); n8n no está instalado.",
    href: "/automatizaciones",
    cost: "Gratis (autoalojado)",
  },
  {
    key: "brevo",
    name: "Brevo (email)",
    category: "comunicacion",
    enables: "Mails de avisos, informes, recuperación de contraseña e invitaciones.",
    howTo: "Variable BREVO_API_KEY en el servidor.",
    jobs: ["notify-digests"],
    cost: "Gratis hasta 300 mails por día",
  },
  {
    key: "webpush",
    name: "Notificaciones push",
    category: "comunicacion",
    enables: "Avisos en el celular y la PC.",
    href: "/configuracion/notificaciones",
    cost: "Gratis",
  },
  {
    key: "wordpress",
    name: "WordPress (Application Passwords)",
    category: "infraestructura",
    enables: "Versiones de WordPress, PHP y plugins de tus sitios (y cruce con vulnerabilidades).",
    href: "/activos/monitoreo",
    jobs: ["monitoring-daily"],
    cost: "Gratis",
  },
  {
    key: "dolarapi",
    name: "DolarAPI",
    category: "datos",
    enables: "Cotizaciones de los 7 dólares.",
    jobs: ["fx-rates"],
    cost: "Gratis, sin clave",
    docs: "https://dolarapi.com",
  },
  {
    key: "argentinadatos",
    name: "argentinadatos",
    category: "datos",
    enables: "Historia del dólar, inflación, riesgo país y plazo fijo.",
    jobs: ["fx-history"],
    cost: "Gratis, sin clave",
    docs: "https://argentinadatos.com",
  },
  {
    key: "data912",
    name: "data912",
    category: "datos",
    enables: "Acciones, CEDEARs y bonos argentinos y de EE. UU.",
    jobs: ["market-history", "invest-prices"],
    cost: "Gratis, sin clave",
  },
  {
    key: "yahoo",
    name: "Yahoo Finance",
    category: "datos",
    enables: "ETFs, VIX, tasa a 10 años y dividendos.",
    jobs: ["market-history"],
    cost: "Gratis, sin clave",
  },
  { key: "coingecko", name: "CoinGecko", category: "datos", enables: "Precios y datos de criptomonedas.", jobs: ["invest-prices"], cost: "Gratis, sin clave" },
  { key: "frankfurter", name: "Frankfurter (BCE)", category: "datos", enables: "Monedas del mundo.", jobs: ["fx-history"], cost: "Gratis, sin clave" },
  {
    key: "news",
    name: "Google Noticias (RSS)",
    category: "investigacion",
    enables: "Canales de inteligencia e investigaciones.",
    jobs: ["intel-refresh"],
    cost: "Gratis, sin clave",
  },
  {
    key: "hackernews",
    name: "Hacker News (Algolia)",
    category: "investigacion",
    enables: "Tecnología e IA.",
    jobs: ["intel-refresh"],
    cost: "Gratis, sin clave",
    docs: "https://hn.algolia.com/api",
  },
  {
    key: "arxiv",
    name: "arXiv",
    category: "investigacion",
    enables: "Papers de IA.",
    jobs: ["intel-refresh"],
    cost: "Gratis, sin clave",
    docs: "https://info.arxiv.org/help/api",
  },
  {
    key: "github_search",
    name: "GitHub (búsqueda pública)",
    category: "investigacion",
    enables: "Repositorios nuevos de MCP y agentes para el Tools Scout.",
    jobs: ["intel-refresh"],
    cost: "Gratis, sin clave (con límite por hora)",
  },
  {
    key: "cisa_kev",
    name: "CISA KEV",
    category: "investigacion",
    enables: "Vulnerabilidades explotadas, cruzadas con tus sitios.",
    jobs: ["intel-refresh"],
    cost: "Gratis, sin clave",
    docs: "https://www.cisa.gov/known-exploited-vulnerabilities-catalog",
  },
  { key: "wikipedia", name: "Wikipedia", category: "investigacion", enables: "Contexto general en investigaciones.", cost: "Gratis, sin clave" },
];

const PENDING_ALWAYS = new Set(["openai", "google_ai", "embeddings", "arca"]);
const NO_API = new Set(["alibaba", "n8n"]);
const PUBLIC = new Set([
  "dolarapi",
  "argentinadatos",
  "data912",
  "yahoo",
  "coingecko",
  "frankfurter",
  "news",
  "hackernews",
  "arxiv",
  "github_search",
  "cisa_kev",
  "wikipedia",
]);

export type IntegrationState = IntegrationDef & { status: IntegrationStatus; detail: string | null; lastOkAt: Date | null; lastError: string | null };

/** Estado de cada integración para este espacio. */
export async function integrationStates(ctx: Ctx): Promise<IntegrationState[]> {
  assertCan(ctx, "read", "agency");
  const db = getDb();
  const [provider, wooCount, wpCount, mcpCount, pushCount, jobs] = await Promise.all([
    loadProvider(db, ctx.workspaceId),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.venture)
      .where(and(scoped(schema.venture, ctx), isNotNull(schema.venture.wooIntegrationId))),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.integration)
      .where(and(eq(schema.integration.workspaceId, ctx.workspaceId), eq(schema.integration.provider, "wordpress"), isNull(schema.integration.deletedAt))),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.mcpToken)
      .where(and(eq(schema.mcpToken.workspaceId, ctx.workspaceId), isNull(schema.mcpToken.revokedAt))),
    db.select({ n: sql<number>`count(*)::int` }).from(schema.pushSubscription).where(eq(schema.pushSubscription.workspaceId, ctx.workspaceId)),
    db
      .select({
        name: schema.jobRun.name,
        lastOk: sql<Date | null>`max(${schema.jobRun.startedAt}) filter (where ${schema.jobRun.ok})`,
        lastFail: sql<Date | null>`max(${schema.jobRun.startedAt}) filter (where not ${schema.jobRun.ok})`,
      })
      .from(schema.jobRun)
      .where(
        inArray(
          schema.jobRun.name,
          INTEGRATIONS.flatMap((i) => i.jobs ?? []),
        ),
      )
      .groupBy(schema.jobRun.name),
  ]);
  const lastErr = await db
    .select({ name: schema.jobRun.name, error: schema.jobRun.error })
    .from(schema.jobRun)
    .where(eq(schema.jobRun.ok, false))
    .orderBy(desc(schema.jobRun.startedAt))
    .limit(50);
  const byJob = new Map(jobs.map((j) => [j.name, j]));
  const errByJob = new Map<string, string>();
  for (const e of lastErr) if (!errByJob.has(e.name) && e.error) errByJob.set(e.name, e.error);

  return INTEGRATIONS.map((i) => {
    let status: IntegrationStatus = "pendiente";
    let detail: string | null = null;
    if (PENDING_ALWAYS.has(i.key)) status = "pendiente";
    else if (NO_API.has(i.key)) status = "sin_api";
    else if (PUBLIC.has(i.key)) status = "publica";
    else if (i.key === "anthropic") {
      status = provider?.hasKey ? "configurada" : "pendiente";
      detail = provider?.hasKey ? `Modelo ${provider.model}` : null;
    } else if (i.key === "woocommerce") {
      const n = wooCount[0]?.n ?? 0;
      status = n ? "configurada" : "pendiente";
      detail = n ? `${n} ${n === 1 ? "tienda conectada" : "tiendas conectadas"}` : null;
    } else if (i.key === "wordpress") {
      const n = wpCount[0]?.n ?? 0;
      status = n ? "configurada" : "pendiente";
      detail = n ? `${n} ${n === 1 ? "sitio" : "sitios"}` : null;
    } else if (i.key === "mcp") {
      const n = mcpCount[0]?.n ?? 0;
      status = n ? "configurada" : "pendiente";
      detail = n ? `${n} ${n === 1 ? "token activo" : "tokens activos"}` : null;
    } else if (i.key === "brevo") status = process.env.BREVO_API_KEY ? "configurada" : "pendiente";
    else if (i.key === "webpush") {
      const n = pushCount[0]?.n ?? 0;
      status = n ? "configurada" : "pendiente";
      detail = n ? `${n} ${n === 1 ? "dispositivo" : "dispositivos"}` : null;
    }
    const runs = (i.jobs ?? []).map((j) => byJob.get(j)).filter(Boolean) as { name: string; lastOk: Date | null; lastFail: Date | null }[];
    const lastOkAt = runs.reduce<Date | null>((m, r) => (r.lastOk && (!m || new Date(r.lastOk) > m) ? new Date(r.lastOk) : m), null);
    const failing = runs.find((r) => r.lastFail && (!r.lastOk || new Date(r.lastFail) > new Date(r.lastOk)));
    const lastError = failing ? (errByJob.get(failing.name) ?? "Falló la última ejecución") : null;
    return { ...i, status, detail, lastOkAt, lastError };
  });
}

export const integrationConfigured = (states: IntegrationState[], key: string) => {
  const s = states.find((x) => x.key === key);
  return s ? s.status === "configurada" || s.status === "publica" : false;
};
