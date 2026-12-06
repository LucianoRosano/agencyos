import { type Ctx, can, type Resource } from "@agencyos/core";
import { schema } from "@agencyos/db";
import { getTableColumns, getTableName, is } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";

/**
 * Qué tablas entran en la exportación y en las copias de seguridad de la app: TODO lo del espacio de trabajo, salvo
 * secretos (tokens, claves cifradas, suscripciones push), colas internas y datos que se regeneran solos (índices del
 * Cerebro, texto extraído de documentos, chequeos de uptime). Las de comercios cuelgan del comercio (`shop_id`).
 */
const EXCLUDED = new Set([
  "integration",
  "webhook_endpoint",
  "webhook_delivery",
  "mcp_token",
  "invitation",
  "push_subscription",
  "sync_mutation",
  "domain_event",
  "knowledge_chunk",
  "doc_text",
  "uptime_check",
  "shop_invitation",
  "backup_copy",
]);

/** Lo personal solo sale para quien lo puede ver (el dueño). */
const PERSONAL: Record<string, Resource> = {
  habit: "life",
  habit_log: "life",
  life_goal: "life",
  person: "life",
  life_check: "life",
  budget: "life",
  invest_asset: "investment",
  invest_tx: "investment",
  invest_price: "investment",
  invest_plan: "investment",
  invest_snapshot: "investment",
  strategy: "investment",
  strategy_search: "investment",
  strategy_signal: "investment",
  fx_alert: "fx",
  decision_eval: "evaluation",
  invest_committee: "investment",
  // La memoria puede tener notas personales: solo la exporta el dueño.
  agency_memory: "life",
};

export type BackupTable = { name: string; table: PgTable; scope: "workspace" | "shop" };

let cache: BackupTable[] | null = null;

/** Todas las tablas que se copian (orden alfabético, estable). */
export function backupTables(): BackupTable[] {
  if (cache) return cache;
  const out: BackupTable[] = [];
  for (const v of Object.values(schema)) {
    if (!is(v, PgTable)) continue;
    const name = getTableName(v);
    if (EXCLUDED.has(name)) continue;
    const cols = getTableColumns(v) as Record<string, unknown>;
    if ("workspaceId" in cols) out.push({ name, table: v, scope: "workspace" });
    else if ("shopId" in cols && name.startsWith("shop_")) out.push({ name, table: v, scope: "shop" });
  }
  cache = out.sort((a, b) => a.name.localeCompare(b.name));
  return cache;
}

/** ¿Esta persona puede llevarse esta tabla? */
export function canExportTable(ctx: Ctx, name: string): boolean {
  const r = PERSONAL[name];
  return r ? can(ctx, "read", r) : true;
}

export const isPersonalTable = (name: string) => name in PERSONAL;
