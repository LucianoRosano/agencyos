import { systemCtx, todayAR } from "@agencyos/core";
import { getDb, schema } from "@agencyos/db";
import { and, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { saveMonthlyForecasts } from "../forecast/service";
import { notify, ownersOf } from "../notifications/notify";
import { monitorSignals } from "../risk/service";
import { advanceScheduledObjectives } from "./service";

/**
 * Trabajos del ecosistema 3.0 (docs/21). Topes: un aviso por causa y día (deduplicado), como mucho
 * MAX_SIGNAL_ALERTS por espacio de trabajo y corrida (el resto va en un resumen), y los objetivos avanzan solos
 * solo con nivel 4 o más y de a pocos pasos (core/autonomy EXECUTION_LIMITS).
 */
export const MAX_SIGNAL_ALERTS = 5;

/** Avisos del centro de monitoreo: solo gravedad alta o crítica. */
export async function monitoringAlerts(now = new Date(), opts: { workspaceIds?: string[] } = {}) {
  const today = todayAR(now);
  const spaces = opts.workspaceIds ? opts.workspaceIds.map((id) => ({ id })) : await getDb().select({ id: schema.workspace.id }).from(schema.workspace);
  let sent = 0;
  for (const w of spaces) {
    const users = await ownersOf(w.id);
    if (!users.length) continue;
    const signals = (await monitorSignals(systemCtx(w.id), now)).filter((s) => (s.severity === "alta" || s.severity === "critica") && !s.incidentId);
    for (const s of signals.slice(0, MAX_SIGNAL_ALERTS)) {
      sent += await notify({
        workspaceId: w.id,
        userIds: users,
        type: "monitoreo.senal",
        title: s.title,
        body: `${s.detail}${s.count > 1 ? ` (${s.count} veces)` : ""}`,
        url: "/central/monitoreo",
        dedupeKey: `monitor:${s.key}:${today}`,
        priority: s.severity === "critica" ? "urgent" : "normal",
      });
    }
    const rest = signals.length - MAX_SIGNAL_ALERTS;
    if (rest > 0)
      sent += await notify({
        workspaceId: w.id,
        userIds: users,
        type: "monitoreo.senal",
        title: `Y ${rest} ${rest === 1 ? "señal más" : "señales más"} para mirar`,
        url: "/central/monitoreo",
        dedupeKey: `monitor:resto:${today}`,
        priority: "low",
      });
  }
  return { sent };
}

/** Objetivos: avanza los de nivel 4+, y avisa los que esperan una decisión o pasaron su fecha. */
export async function objectivesDaily(today = todayAR()) {
  const advanced = await advanceScheduledObjectives(today);
  const db = getDb();
  const waiting = await db
    .select({ id: schema.objective.id, workspaceId: schema.objective.workspaceId, title: schema.objective.title, n: sql<number>`count(*)::int` })
    .from(schema.objective)
    .innerJoin(schema.objectiveStep, and(eq(schema.objectiveStep.objectiveId, schema.objective.id), eq(schema.objectiveStep.status, "waiting_approval")))
    .where(and(eq(schema.objective.status, "active"), isNull(schema.objective.deletedAt)))
    .groupBy(schema.objective.id, schema.objective.workspaceId, schema.objective.title);
  let sent = 0;
  for (const o of waiting)
    sent += await notify({
      workspaceId: o.workspaceId,
      type: "objetivo.aprobacion",
      title: `«${o.title}» espera tu decisión`,
      body: `${o.n} ${o.n === 1 ? "paso" : "pasos"} para aprobar o rechazar.`,
      entityType: "objective",
      entityId: o.id,
      dedupeKey: `objetivo:aprobacion:${o.id}:${today}`,
    });
  const overdue = await db
    .select({ id: schema.objective.id, workspaceId: schema.objective.workspaceId, title: schema.objective.title, dueOn: schema.objective.dueOn })
    .from(schema.objective)
    .where(and(inArray(schema.objective.status, ["active", "paused"]), lt(schema.objective.dueOn, today), isNull(schema.objective.deletedAt)));
  for (const o of overdue)
    sent += await notify({
      workspaceId: o.workspaceId,
      type: "objetivo.vencido",
      title: `«${o.title}» pasó su fecha límite`,
      body: "Revisalo: cerralo, cambiá la fecha o ajustá el plan.",
      entityType: "objective",
      entityId: o.id,
      dedupeKey: `objetivo:vencido:${o.id}:${o.dueOn}`,
    });
  return { ...advanced, sent };
}

export { saveMonthlyForecasts };
