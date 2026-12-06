import { addDays, assertCan, type Ctx, closeAt, systemCtx, todayAR, txFlow } from "@agencyos/core";
import { schema } from "@agencyos/db";
import { and, asc, eq, gte, isNull } from "drizzle-orm";
import { loadFxSeries } from "../market/series";
import { getDb } from "../shared/db";
import { asTx, getPortfolio, loadInvest } from "./queries";

/**
 * Foto de la noche: cuánto valía la cartera y cada posición hoy (en dólares, con el MEP). Una por día y espacio; si
 * se vuelve a correr el mismo día, se actualiza. Es historial fiel y, a la vez, copia de lo invertido.
 */
export async function takeSnapshot(ctx: Ctx, today = todayAR()) {
  const p = await getPortfolio(ctx, { today });
  if (p.empty || !p.holdings.length) return null;
  const positions = p.holdings
    .filter((h) => Number(h.position.quantity) > 0)
    .map((h) => ({
      assetId: h.id,
      symbol: h.symbol,
      kind: h.kind,
      currency: h.currency,
      quantity: h.position.quantity,
      price: h.lastPrice,
      valueUsd: h.valueUsd === null ? null : Math.round(h.valueUsd * 100) / 100,
    }));
  const values = {
    workspaceId: ctx.workspaceId,
    day: today,
    valueUsd: p.totals.valueUsd.toFixed(2),
    costUsd: p.totals.costUsd.toFixed(2),
    fxRate: p.fx ? p.fx.rate.toFixed(4) : null,
    positions,
  };
  const [row] = await getDb()
    .insert(schema.investSnapshot)
    .values(values)
    .onConflictDoUpdate({ target: [schema.investSnapshot.workspaceId, schema.investSnapshot.day], set: { ...values, createdAt: new Date() } })
    .returning();
  return row ?? null;
}

/** Job de la noche (23:45): una foto por cada espacio con inversiones. */
export async function dailySnapshots(today = todayAR()) {
  const spaces = await getDb().selectDistinct({ id: schema.investAsset.workspaceId }).from(schema.investAsset).where(isNull(schema.investAsset.deletedAt));
  let taken = 0;
  for (const w of spaces) if (await takeSnapshot(systemCtx(w.id), today)) taken++;
  return { spaces: spaces.length, taken };
}

/**
 * Cómo cambió tu patrimonio según las fotos: contra ayer, hace una semana, un mes y el 1/1 (la foto más cercana
 * anterior o igual a cada fecha). `null` si todavía no hay fotos de esa fecha.
 */
export async function snapshotChanges(ctx: Ctx, opts: { today?: string } = {}) {
  assertCan(ctx, "read", "investment");
  const today = opts.today ?? todayAR();
  const since = addDays(today, -400);
  const rows = await getDb()
    .select({ day: schema.investSnapshot.day, valueUsd: schema.investSnapshot.valueUsd, costUsd: schema.investSnapshot.costUsd })
    .from(schema.investSnapshot)
    .where(and(eq(schema.investSnapshot.workspaceId, ctx.workspaceId), gte(schema.investSnapshot.day, since)))
    .orderBy(asc(schema.investSnapshot.day));
  const at = (day: string) => {
    let hit: (typeof rows)[number] | null = null;
    for (const r of rows) if (r.day <= day) hit = r;
    return hit;
  };
  const last = rows.at(-1) ?? null;
  // Plata que entró (compras) o salió (ventas, dividendos) de la cartera después de cada foto: no es ganancia ni pérdida.
  const flows: { day: string; usd: number }[] = [];
  if (rows.length >= 2) {
    const { assets, byAsset } = await loadInvest(ctx);
    const fx = assets.some((a) => a.currency === "ARS") ? await loadFxSeries("bolsa", addDays(since, -10)) : [];
    for (const a of assets)
      for (const t of byAsset.get(a.id) ?? []) {
        if (t.date < since) continue;
        const f = txFlow(asTx(t), a.pricePer);
        if (!f) continue;
        const rate = a.currency === "USD" ? 1 : closeAt(fx, t.date);
        if (rate) flows.push({ day: t.date, usd: a.currency === "USD" ? f : f / rate });
      }
  }
  const flowsBetween = (from: string, to: string) => flows.filter((f) => f.day > from && f.day <= to).reduce((s, f) => s + f.usd, 0);
  const points = [
    { key: "dia", label: "Desde ayer", day: addDays(today, -1) },
    { key: "semana", label: "En 7 días", day: addDays(today, -7) },
    { key: "mes", label: "En 30 días", day: addDays(today, -30) },
    { key: "anio", label: "En el año", day: `${Number(today.slice(0, 4)) - 1}-12-31` },
  ].map((p) => {
    const r = at(p.day);
    // Se descuenta lo que pusiste o sacaste entre las dos fotos.
    const value = last && r && r.day !== last.day ? Number(last.valueUsd) - Number(r.valueUsd) - flowsBetween(r.day, last.day) : null;
    return { ...p, from: r?.day ?? null, change: value };
  });
  return {
    count: rows.length,
    first: rows[0]?.day ?? null,
    last: last?.day ?? null,
    points,
    series: rows.map((r) => ({ day: r.day, value: Number(r.valueUsd) })),
  };
}

/** Todas las fotos (para el Excel). */
export async function allSnapshots(ctx: Ctx) {
  assertCan(ctx, "read", "investment");
  return getDb().select().from(schema.investSnapshot).where(eq(schema.investSnapshot.workspaceId, ctx.workspaceId)).orderBy(asc(schema.investSnapshot.day));
}
