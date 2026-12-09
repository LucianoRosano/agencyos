import { systemCtx } from "@agencyos/core";
import { CATALOG } from "@agencyos/core/trading/catalog";
import { schema } from "@agencyos/db";
import { and, eq, isNull, sql } from "drizzle-orm";
import { getDb } from "../shared/db";
import { checkSeriesQuality, syncCot, syncEcb, syncFredChart, syncMacro, syncNews } from "./data";
import { evaluateAlerts } from "./service";
import { processAllPaper } from "./sim";

/**
 * Trabajos de Trading que corre el worker (ver apps/worker/src/registry.ts y docs/TRADING_ENGINE.md).
 * Todos son de lectura de fuentes públicas o de simulación: ninguno envía órdenes reales ni cambia límites de riesgo.
 */

/** Cierres diarios: tipos de referencia del BCE, series de FRED para gráficos y datos macro. */
export async function tradingDaily() {
  const out: Record<string, unknown> = {};
  try {
    out.ecb = await syncEcb();
  } catch (e) {
    out.ecb = e instanceof Error ? e.message : "error";
  }
  for (const item of CATALOG.filter((c) => c.provider === "fred")) {
    try {
      out[item.key] = await syncFredChart(item);
    } catch (e) {
      out[item.key] = e instanceof Error ? e.message : "error";
    }
  }
  out.macro = await syncMacro();
  return out;
}

/** Informe COT de la CFTC (se publica los viernes con datos del martes). */
export async function tradingCotWeekly() {
  return syncCot();
}

/** Noticias de fuentes oficiales (RSS). */
export async function tradingNews() {
  return syncNews();
}

const workspacesWith = async (table: typeof schema.tradingAlert | typeof schema.tradingAccount, extra = sql`true`) => {
  const rows = await getDb()
    .selectDistinct({ ws: table.workspaceId })
    .from(table)
    .where(and(isNull(table.deletedAt), extra));
  return rows.map((r) => r.ws).filter((w): w is string => !!w);
};

/** Alertas activas de cada espacio: se evalúan contra la última vela cerrada. */
export async function tradingAlerts() {
  const ws = await workspacesWith(schema.tradingAlert, eq(schema.tradingAlert.active, true));
  let fired = 0;
  for (const w of ws) {
    const r = await evaluateAlerts(w);
    fired += r.fired;
  }
  return { workspaces: ws.length, fired };
}

/** Órdenes pendientes y posiciones abiertas en papel: stops, objetivos y límites contra las velas nuevas. */
export async function tradingPaper() {
  const ws = await workspacesWith(schema.tradingAccount, eq(schema.tradingAccount.kind, "paper"));
  let filled = 0;
  let closed = 0;
  for (const w of ws) {
    const r = await processAllPaper(systemCtx(w));
    filled += r.filled;
    closed += r.closed;
  }
  return { workspaces: ws.length, filled, closed };
}

/** Control de calidad de todas las series guardadas (huecos, duplicados, saltos, velas inválidas). */
export async function tradingQuality() {
  const series = await getDb().select().from(schema.tradingSeries).where(isNull(schema.tradingSeries.deletedAt));
  let checked = 0;
  for (const s of series) {
    await checkSeriesQuality(s);
    checked++;
  }
  return { checked };
}
