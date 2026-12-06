import { addDays, todayAR } from "@agencyos/core";
import { type Rules, rulesProblem, todaySignal } from "@agencyos/core/strategy";
import { schema } from "@agencyos/db";
import { eq } from "drizzle-orm";
import { ownerIds } from "../invest/alerts";
import { notify } from "../notifications/notify";
import { getDb } from "../shared/db";
import { loadStrategySeries, symbolTicker } from "./data";
import { followedStrategies } from "./queries";

const money = (v: number, unit: string) => `${unit === "ARS" ? "$" : "US$"} ${v.toLocaleString("es-AR", { maximumFractionDigits: 2 })}`;

/**
 * Job diario (después de bajar los cierres): para cada estrategia que seguís calcula qué dice con el último cierre.
 * Si dice comprar o vender, guarda la señal (una por día) y te avisa. Nunca opera sola.
 */
export async function refreshStrategySignals(opts: { today?: string } = {}) {
  const today = opts.today ?? todayAR();
  const list = await followedStrategies();
  const db = getDb();
  let signals = 0;
  let notified = 0;
  for (const s of list) {
    const rules = s.rules as unknown as Rules;
    if (rulesProblem(rules)) continue;
    const unit = s.unit === "ARS" ? "ARS" : "USD";
    const l = await loadStrategySeries(s.symbol, unit);
    if (l.s.c.length < 260) continue;
    const t = todaySignal(l.s, rules, Number(s.costPct) / 100);
    await db
      .update(schema.strategy)
      .set({ lastSignal: t as unknown as Record<string, unknown>, lastSignalDay: t.day })
      .where(eq(schema.strategy.id, s.id));
    if (!t.day || (t.action !== "comprar" && t.action !== "vender") || t.price === null) continue;
    // Señales viejas (sin cierres nuevos hace días) no se avisan.
    if (t.day < addDays(today, -5)) continue;
    const inserted = await db
      .insert(schema.strategySignal)
      .values({ workspaceId: s.workspaceId, strategyId: s.id, day: t.day, action: t.action, price: t.price.toFixed(6) })
      .onConflictDoNothing()
      .returning();
    if (!inserted.length) continue;
    signals++;
    const users = await ownerIds(s.workspaceId);
    if (!users.length) continue;
    const ticker = symbolTicker(s.symbol);
    const why =
      t.action === "comprar"
        ? "Se cumplieron las condiciones para comprar al cierre de hoy: la estrategia compra en la próxima rueda."
        : t.exitReason === "stop"
          ? "Tocó el stop."
          : t.exitReason === "objetivo"
            ? "Llegó al objetivo."
            : t.exitReason === "arrastre"
              ? "Tocó el stop que acompaña."
              : "Se cumplió una condición para vender: la estrategia vende en la próxima rueda.";
    notified += await notify({
      workspaceId: s.workspaceId,
      userIds: users,
      type: "estrategia.senal",
      title: `«${s.name}» dice ${t.action === "comprar" ? "comprar" : "vender"} ${ticker}`,
      body: `${why} Último cierre: ${money(t.price, unit)}${t.openReturn !== null && t.action === "vender" ? ` (${t.openReturn >= 0 ? "+" : ""}${(t.openReturn * 100).toLocaleString("es-AR", { maximumFractionDigits: 1 })} % desde la compra)` : ""}. Es una regla del pasado, no una recomendación: vos decidís.`,
      url: `/inversiones/estrategias/${s.id}`,
      dedupeKey: `strategy:signal:${s.id}:${t.day}`,
      priority: "normal",
    });
  }
  return { checked: list.length, signals, notified };
}
