import { addDays, DOLLAR_INFO, formatMoney, formatPct, gapPct, isDollarKey, todayAR } from "@agencyos/core";
import { getDb, schema } from "@agencyos/db";
import { and, desc, eq, isNull, lt, ne, or, sql } from "drizzle-orm";
import { notify, onlyOwnersOf } from "../notifications/notify";
import { refreshFxHistory } from "./history";
import { FX_LABEL_ALL } from "./service";

const R = schema.fxRate;

/** Último valor de hoy y el anterior (último día antes de hoy) de cada cotización. */
async function todayAndBefore(today: string) {
  const [now, prev] = await Promise.all([
    getDb().select({ source: R.source, buy: R.buy, sell: R.sell }).from(R).where(eq(R.day, today)),
    getDb()
      .selectDistinctOn([R.source], { source: R.source, buy: R.buy, sell: R.sell, day: R.day })
      .from(R)
      .where(lt(R.day, today))
      .orderBy(R.source, desc(R.day)),
  ]);
  const v = (r?: { buy: string | null; sell: string | null }) => (r ? Number(r.sell ?? r.buy ?? 0) || null : null);
  return {
    now: (s: string) => v(now.find((r) => r.source === s)),
    prev: (s: string) => v(prev.find((r) => r.source === s)),
  };
}

const money = (v: number) => formatMoney(Math.round(v * 100) / 100, "ARS", { decimals: v < 100 });

/**
 * Después de traer las cotizaciones: alertas de cada persona (una vez por día cada una) y aviso al dueño de cada
 * espacio si el oficial, el MEP o el blue se mueven 3 % o más en el día.
 */
export async function fxAfterRefresh(today = todayAR()) {
  const db = getDb();
  const q = await todayAndBefore(today);
  let n = 0;

  const alerts = await db
    .select()
    .from(schema.fxAlert)
    .where(
      and(isNull(schema.fxAlert.deletedAt), isNull(schema.fxAlert.archivedAt), or(isNull(schema.fxAlert.lastFiredDay), ne(schema.fxAlert.lastFiredDay, today))),
    );
  for (const a of alerts) {
    const now = q.now(a.source);
    if (!now) continue;
    const th = Number(a.threshold);
    const name = FX_LABEL_ALL[a.source] ?? a.source;
    const dollar = isDollarKey(a.source) ? `dólar ${name}` : name;
    let title: string | null = null;
    let body: string | null = null;
    if (a.kind === "above" && now >= th) {
      title = `El ${dollar} pasó ${money(th)}: está en ${money(now)}`;
    } else if (a.kind === "below" && now <= th) {
      title = `El ${dollar} bajó de ${money(th)}: está en ${money(now)}`;
    } else if (a.kind === "move") {
      const prev = q.prev(a.source);
      const ch = prev ? (now / prev - 1) * 100 : null;
      if (ch !== null && Math.abs(ch) >= th) {
        title = `El ${dollar} ${ch > 0 ? "subió" : "bajó"} ${formatPct(Math.abs(ch))} hoy`;
        body = `Pasó de ${money(prev as number)} a ${money(now)}.`;
      }
    } else if (a.kind === "gap") {
      const g = gapPct(now, q.now("oficial"));
      if (g !== null && g >= th) title = `La brecha del ${dollar} con el oficial llegó a ${formatPct(g)}`;
    }
    if (!title) continue;
    n += await notify({
      workspaceId: a.workspaceId,
      userIds: [a.userId],
      type: "divisas.alerta",
      title,
      body: body ?? a.note ?? "Tocá para ver qué está pasando y qué conviene.",
      url: isDollarKey(a.source) ? `/divisas/dolar/${DOLLAR_INFO[a.source].slug}` : "/divisas/monedas",
      dedupeKey: `divisas:alerta:${a.id}:${today}`,
    });
    await db.update(schema.fxAlert).set({ lastFiredDay: today, lastFiredAt: new Date() }).where(eq(schema.fxAlert.id, a.id));
  }

  // Movimientos grandes del día (para el dueño de cada espacio que no lo apagó en Configuración → Notificaciones).
  const big = (["oficial", "bolsa", "blue"] as const)
    .map((s) => {
      const now = q.now(s);
      const prev = q.prev(s);
      return { s, now, prev, ch: now && prev ? (now / prev - 1) * 100 : null };
    })
    .filter((m) => m.ch !== null && Math.abs(m.ch) >= 3);
  if (big.length) {
    const workspaces = await db.select({ id: schema.workspace.id }).from(schema.workspace);
    for (const ws of workspaces) {
      const users = await onlyOwnersOf(ws.id);
      if (!users.length) continue;
      for (const m of big) {
        n += await notify({
          workspaceId: ws.id,
          userIds: users,
          type: "divisas.movimiento",
          title: `El dólar ${DOLLAR_INFO[m.s].name} ${(m.ch ?? 0) > 0 ? "sube" : "baja"} ${formatPct(Math.abs(m.ch ?? 0))} hoy: ${money(m.now ?? 0)}`,
          body: "Mirá qué se ve afectado y qué conviene hacer.",
          url: "/divisas",
          dedupeKey: `divisas:mov:${m.s}:${today}`,
        });
      }
    }
  }

  // Si nunca se trajo el historial (instalación nueva), traerlo ahora.
  const [hasHistory] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(R)
    .where(and(eq(R.source, "oficial"), lt(R.day, addDays(today, -30))));
  if (!hasHistory?.n) await refreshFxHistory().catch(() => null);
  return { notified: n };
}
