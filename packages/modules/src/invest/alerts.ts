import { addDays, addMonths, formatPrice, todayAR } from "@agencyos/core";
import { schema } from "@agencyos/db";
import { and, eq, isNull, lte } from "drizzle-orm";
import { notify } from "../notifications/notify";
import { getDb } from "../shared/db";

type Asset = typeof schema.investAsset.$inferSelect;

/** Las inversiones son personales: los avisos van solo a los dueños del workspace (no a los administradores). */
export async function ownerIds(workspaceId: string) {
  const rows = await getDb()
    .select({ userId: schema.membership.userId })
    .from(schema.membership)
    .where(and(eq(schema.membership.workspaceId, workspaceId), eq(schema.membership.role, "owner"), eq(schema.membership.status, "active")));
  return rows.map((r) => r.userId);
}

const href = (a: Asset) => `/inversiones/activos/${a.id}`;

/** Movimiento del día que merece un aviso (cripto se mueve más: el umbral es mayor). */
export const bigMoveThreshold = (kind: string) => (kind === "crypto" ? 10 : 7);

/**
 * Revisa las alertas de precio de un activo: objetivo alcanzado, precio de revisión (stop) perforado, precio de compra
 * de la lista de seguimiento y movimiento fuerte del día. Cada alerta avisa una vez (hasta que cambies ese precio).
 */
export async function checkPriceAlerts(a: Asset, now = new Date()) {
  if (a.deletedAt || !a.lastPrice) return 0;
  const price = Number(a.lastPrice);
  const db = getDb();
  let n = 0;
  const users = await ownerIds(a.workspaceId);
  if (!users.length) return 0;
  const p = (v: string | null) => formatPrice(v, a.currency);

  if (!a.watch && a.targetPrice && !a.targetAlertAt && price >= Number(a.targetPrice)) {
    n += await notify({
      workspaceId: a.workspaceId,
      userIds: users,
      type: "inversion.objetivo",
      title: `${a.symbol} llegó a tu precio objetivo (${p(a.targetPrice)})`,
      body: `Ahora está en ${p(a.lastPrice)}. Revisá tu plan: ¿vendés una parte, todo o lo dejás correr?`,
      url: href(a),
      dedupeKey: `inv:target:${a.id}:${a.targetPrice}`,
    });
    await db.update(schema.investAsset).set({ targetAlertAt: now }).where(eq(schema.investAsset.id, a.id));
  }
  if (!a.watch && a.stopPrice && !a.stopAlertAt && price <= Number(a.stopPrice)) {
    n += await notify({
      workspaceId: a.workspaceId,
      userIds: users,
      type: "inversion.revisar",
      title: `${a.symbol} bajó a tu precio de revisión (${p(a.stopPrice)})`,
      body: `Ahora está en ${p(a.lastPrice)}. Es el momento que te marcaste para revisar si la idea sigue en pie.`,
      url: href(a),
      dedupeKey: `inv:stop:${a.id}:${a.stopPrice}`,
      priority: "urgent",
    });
    await db.update(schema.investAsset).set({ stopAlertAt: now }).where(eq(schema.investAsset.id, a.id));
  }
  if (a.watch && a.buyBelow && !a.buyAlertAt && price <= Number(a.buyBelow)) {
    n += await notify({
      workspaceId: a.workspaceId,
      userIds: users,
      type: "inversion.oportunidad",
      title: `${a.symbol} bajó al precio que esperabas (${p(a.buyBelow)})`,
      body: `Ahora está en ${p(a.lastPrice)}. Estaba en tu lista de seguimiento.`,
      url: href(a),
      dedupeKey: `inv:buy:${a.id}:${a.buyBelow}`,
    });
    await db.update(schema.investAsset).set({ buyAlertAt: now }).where(eq(schema.investAsset.id, a.id));
  }
  const ch = a.changePct === null ? null : Number(a.changePct);
  if (ch !== null && Math.abs(ch) >= bigMoveThreshold(a.kind)) {
    n += await notify({
      workspaceId: a.workspaceId,
      userIds: users,
      type: "inversion.movimiento",
      title: `${a.symbol} ${ch > 0 ? "subió" : "bajó"} ${Math.abs(ch).toLocaleString("es-AR", { maximumFractionDigits: 1 })} % hoy`,
      body: `Precio: ${p(a.lastPrice)}. Mirá por qué se movió: noticias del día, comparación con el mercado y qué conviene.`,
      url: `/inversiones/estudiar?activo=${a.id}`,
      dedupeKey: `inv:move:${a.id}:${todayAR(now)}`,
      priority: "low",
    });
  }
  return n;
}

const nextOf = (date: string, frequency: string) =>
  frequency === "weekly" ? addDays(date, 7) : frequency === "biweekly" ? addDays(date, 14) : addMonths(date, 1);

/**
 * Job diario de inversiones: aportes periódicos que tocan hoy (o quedaron atrasados) y fechas de revisión del plan.
 * Cada aporte avisa una vez y pasa a la próxima fecha.
 */
export async function investDaily(today = todayAR()) {
  const db = getDb();
  let n = 0;
  const plans = await db
    .select({ plan: schema.investPlan, asset: schema.investAsset })
    .from(schema.investPlan)
    .innerJoin(schema.investAsset, eq(schema.investAsset.id, schema.investPlan.assetId))
    .where(
      and(
        eq(schema.investPlan.active, true),
        isNull(schema.investPlan.deletedAt),
        isNull(schema.investAsset.deletedAt),
        lte(schema.investPlan.nextDate, today),
      ),
    );
  for (const { plan, asset } of plans) {
    const users = await ownerIds(asset.workspaceId);
    if (users.length)
      n += await notify({
        workspaceId: asset.workspaceId,
        userIds: users,
        type: "inversion.aporte",
        title: `Toca tu aporte: ${formatPrice(plan.amount, asset.currency)} en ${asset.symbol}`,
        body: "Cuando compres, registralo para llevar el promedio al día.",
        url: `/inversiones/activos/${asset.id}?operar=buy&monto=${plan.amount}`,
        dedupeKey: `inv:plan:${plan.id}:${plan.nextDate}`,
      });
    let next = plan.nextDate;
    while (next <= today) next = nextOf(next, plan.frequency);
    await db.update(schema.investPlan).set({ nextDate: next, lastNotifiedOn: today }).where(eq(schema.investPlan.id, plan.id));
  }
  const reviews = await db
    .select()
    .from(schema.investAsset)
    .where(and(isNull(schema.investAsset.deletedAt), eq(schema.investAsset.reviewDate, today)));
  for (const a of reviews) {
    const users = await ownerIds(a.workspaceId);
    if (!users.length) continue;
    n += await notify({
      workspaceId: a.workspaceId,
      userIds: users,
      type: "inversion.revision_plan",
      title: `Hoy revisás tu plan de ${a.symbol}`,
      body: a.thesisMd ? `Tu idea: ${a.thesisMd.slice(0, 160)}` : "¿Sigue en pie por qué lo compraste?",
      url: href(a),
      dedupeKey: `inv:review:${a.id}:${today}`,
    });
  }
  return n;
}
