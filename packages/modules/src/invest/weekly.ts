import { addDays, systemCtx, todayAR } from "@agencyos/core";
import { schema } from "@agencyos/db";
import { isNull } from "drizzle-orm";
import { notify } from "../notifications/notify";
import { getDb } from "../shared/db";
import { ownerIds } from "./alerts";
import { journalTrades } from "./journal";
import { incomeEvents } from "./retirement";
import { snapshotChanges } from "./snapshots";

const money = (v: number) => `${v < 0 ? "−" : "+"}US$ ${Math.abs(Math.round(v)).toLocaleString("es-AR")}`;

/** Texto del resumen de la semana (null si no pasó nada que contar). */
export async function weeklySummary(workspaceId: string, today = todayAR()) {
  const ctx = systemCtx(workspaceId);
  const weekAgo = addDays(today, -7);
  const [snaps, trades, income] = await Promise.all([snapshotChanges(ctx, { today }), journalTrades(ctx), incomeEvents(ctx, { since: addDays(weekAgo, 1) })]);
  const week = snaps.points.find((p) => p.key === "semana");
  const closed = trades.filter((t) => t.exitDate > weekAgo && t.exitDate <= today);
  const closedPnl = closed.reduce((s, t) => s + t.pnlUsd, 0);
  const cobros = income.filter((e) => e.day <= today).reduce((s, e) => s + e.usd, 0);
  const parts: string[] = [];
  if (week?.change !== null && week?.change !== undefined) parts.push(`Tu cartera: ${money(week.change)} en 7 días (sin contar lo que pusiste o sacaste).`);
  if (closed.length) parts.push(`${closed.length} ${closed.length === 1 ? "venta" : "ventas"}: ${money(closedPnl)}.`);
  if (cobros > 0) parts.push(`Cobraste ${money(cobros).replace("+", "")} de dividendos, intereses o recompensas.`);
  if (!parts.length) return null;
  const sinDiario = closed.filter((t) => !t.setup && !t.emotion && !t.mistakes.length).length;
  if (sinDiario) parts.push(`Te ${sinDiario === 1 ? "falta anotar 1 venta" : `faltan anotar ${sinDiario} ventas`} en el diario.`);
  return { title: week?.change != null ? `Tu semana en inversiones: ${money(week.change)}` : "Tu semana en inversiones", body: parts.join(" ") };
}

/** Job de los sábados: un resumen corto por espacio con inversiones, solo a los dueños. */
export async function weeklyInvestSummaries(today = todayAR()) {
  const spaces = await getDb().selectDistinct({ id: schema.investAsset.workspaceId }).from(schema.investAsset).where(isNull(schema.investAsset.deletedAt));
  let sent = 0;
  for (const w of spaces) {
    const s = await weeklySummary(w.id, today);
    if (!s) continue;
    const users = await ownerIds(w.id);
    if (!users.length) continue;
    sent += await notify({
      workspaceId: w.id,
      userIds: users,
      type: "inversion.resumen_semanal",
      title: s.title,
      body: s.body,
      url: "/inversiones/diario",
      dedupeKey: `inv:semana:${today}`,
    });
  }
  return sent;
}
