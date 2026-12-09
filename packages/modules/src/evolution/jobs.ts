import { systemCtx } from "@agencyos/core";
import { schema } from "@agencyos/db";
import { getDb } from "../shared/db";
import { dailyEvolution, weeklyEvolution } from "./service";

/**
 * Trabajos de mejora continua (docs/CONTINUOUS_IMPROVEMENT.md). Nivel 1 de autonomía: miden, detectan y proponen.
 * No cambian código, dependencias, permisos ni producción.
 */
async function workspaces() {
  const rows = await getDb().select({ id: schema.workspace.id }).from(schema.workspace);
  return rows.map((r) => r.id);
}

/** Revisión diaria de salud y propuestas; avisa si aparece algo de prioridad 1. */
export async function evolutionDaily() {
  const out: Record<string, unknown> = {};
  for (const ws of await workspaces()) out[ws] = await dailyEvolution(systemCtx(ws));
  return out;
}

/** Revisión semanal: dependencias y avisos de seguridad, radar, propuestas e informe. */
export async function evolutionWeekly() {
  const out: Record<string, unknown> = {};
  for (const ws of await workspaces()) out[ws] = await weeklyEvolution(systemCtx(ws));
  return out;
}
