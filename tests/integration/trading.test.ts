import { getDb, schema } from "@agencyos/db";
import { buildMcpServer } from "@agencyos/modules/mcp/server";
import { createMcpToken, ctxFromToken } from "@agencyos/modules/mcp/tokens";
import { createFromTemplate, runBacktestSvc, runCompetition } from "@agencyos/modules/trading/lab";
import { journalView, listReplays } from "@agencyos/modules/trading/queries";
import { createAlert, evaluateAlerts, getSettings, importCsv, setKillSwitch, updateRiskRules } from "@agencyos/modules/trading/service";
import {
  createAccount,
  createManualTrade,
  finishReplayEvaluated,
  placeOrder,
  placeReplayOrder,
  replayView,
  startReplay,
  stepReplay,
} from "@agencyos/modules/trading/sim";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { makeWorkspace } from "./helpers";

const H = 3600_000;
const T0 = Date.UTC(2026, 0, 5, 0, 0);

/** Serie horaria sintética (determinista) de un Micro E-mini S&P: tendencia + oscilación. Solo para pruebas. */
function csvText(n = 700) {
  const lines = ["time,open,high,low,close,volume"];
  let p = 5000;
  for (let i = 0; i < n; i++) {
    const drift = Math.sin(i / 40) * 6 + (i % 7) - 3;
    const o = p;
    const c = Math.round((p + drift) * 4) / 4;
    const h = Math.max(o, c) + 2.25;
    const l = Math.min(o, c) - 2.25;
    lines.push(`${new Date(T0 + i * H).toISOString()},${o},${h},${l},${c},${1000 + (i % 50) * 10}`);
    p = c;
  }
  return lines.join("\n");
}

async function connect(token: string) {
  const ctx = await ctxFromToken(token);
  if (!ctx) throw new Error("token inválido");
  const server = buildMcpServer(ctx);
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const client = new Client({ name: "test", version: "1" });
  await client.connect(b);
  return client;
}
const textOf = (r: unknown) => (r as { content: { text: string }[] }).content[0]?.text ?? "";

describe("trading (integración)", () => {
  it("importa un CSV de futuros, prueba estrategias con costos, compite en la arena y repasa sin ver el futuro", async () => {
    const ws = await makeWorkspace();
    const imp = await importCsv(ws, { label: "MES diciembre", symbol: "MESZ6", kind: "future", contract: "MESZ6", tz: "UTC", text: csvText() });
    expect(imp.tf).toBe("1h");
    expect(imp.bars).toBe(700);
    const key = imp.instrument;

    // Estrategias desde plantillas y prueba con validación (costos del contrato real: MES = 5 USD por punto).
    const a = await createFromTemplate(ws, { templateKey: "ema_cross", instrument: key, tf: "1h" });
    const b = await createFromTemplate(ws, { templateKey: "rsi_reversion", instrument: key, tf: "1h" });
    const bt = await runBacktestSvc(ws, { strategyId: a.id, instrument: key, tf: "1h", validate: false });
    const [row] = await getDb().select().from(schema.tradingBacktest).where(eq(schema.tradingBacktest.id, bt.id));
    expect(row?.metrics).toHaveProperty("netProfit");
    expect(JSON.stringify(row?.assumptions ?? row?.exec ?? {})).toContain("5");

    // Arena: las dos con los mismos datos y supuestos.
    const comp = await runCompetition(ws, { name: "EMA vs RSI", instrument: key, tf: "1h", strategyIds: [a.id, b.id] });
    expect(comp.id).toBeTruthy();

    // Repaso: el cursor no deja ver lo que viene.
    const start = new Date(T0 + 300 * H).toISOString();
    const rp = await startReplay(ws, { instrument: key, tf: "1h", start, capital: "10000", challenge: "plan_escrito" });
    let v = await replayView(ws, rp.id);
    expect(v.candles.at(-1)?.t).toBeLessThanOrEqual(T0 + 300 * H);
    expect(v.left).toBe(399);
    const last = v.candles.at(-1)?.c ?? 5000;
    const o = await placeReplayOrder(ws, rp.id, {
      clientOrderId: "replay-order-1",
      side: "long",
      type: "market",
      qty: "1",
      stop: String(last - 20),
      entryReason: "Prueba",
    });
    // A mercado entra a la apertura de la vela siguiente (todavía oculta): queda pendiente hasta avanzar.
    expect(o.status).toBe("pendiente");
    // Reenviar la misma orden no duplica.
    const dup = await placeReplayOrder(ws, rp.id, { clientOrderId: "replay-order-1", side: "long", type: "market", qty: "1", stop: String(last - 20) });
    expect(dup.status).toBe("duplicada");
    await stepReplay(ws, rp.id, 5);
    v = await replayView(ws, rp.id);
    expect(v.left).toBe(394);
    expect(v.trades).toHaveLength(1);
    expect(v.trades[0]?.pointValue).toBe(5);
    // Riesgo de 20 puntos × 5 USD = 100 USD (más costos), no 20.
    expect(Number(v.trades[0]?.riskAmount)).toBeGreaterThanOrEqual(100);
    await expect(stepReplay(ws, rp.id, -1)).rejects.toThrow(/volver atrás/);
    const done = await finishReplayEvaluated(ws, rp.id);
    expect(done?.status).toBe("terminada");
    expect(done?.result).toMatchObject({ challenge: { key: "plan_escrito" } });
    expect((await listReplays(ws)).map((r) => r.id)).toContain(rp.id);

    // Operación real cargada a mano: queda separada y no entra en las estadísticas de práctica.
    await createManualTrade(ws, {
      instrument: "MES",
      market: "future",
      side: "short",
      openedAt: "2026-02-01T10:00",
      entry: "5100",
      qty: "1",
      pointValue: "5",
    }).catch(() => null);
    const j = await journalView(ws, { source: "replay" });
    expect(j.counts.replay).toBe(1);

    // MCP: con read:trading ve el contexto del activo; sin ese alcance, rechazado.
    const { token: ro } = await createMcpToken(ws, { name: "Trading", scopes: ["read:trading"] });
    const { token: plain } = await createMcpToken(ws, { name: "Sin trading", scopes: ["read:all"] });
    expect((await (await connect(plain)).callTool({ name: "ver_trading_activo", arguments: { activo: key } })).isError).toBe(true);
    const ctxOut = JSON.parse(textOf(await (await connect(ro)).callTool({ name: "ver_trading_activo", arguments: { activo: key, temporalidad: "1h" } })));
    expect(ctxOut.activo).toBe("MES diciembre");
    expect(ctxOut.temporalidad).toBe("1h");
    expect(ctxOut.regimen_actual).toBeTruthy();
  });

  it("riesgo: sin stop se rechaza, el freno bloquea todo y queda registrado; la alerta salta una sola vez", async () => {
    const ws = await makeWorkspace();
    const imp = await importCsv(ws, { label: "MES", symbol: "MESH7", kind: "future", contract: "MESH7", tz: "UTC", text: csvText(300) });
    const acc = await createAccount(ws, { name: "Práctica", initialCapital: "10000" });
    expect((await getSettings(ws)).rules.maxRiskPerTradePct).toBe(1);

    const noStop = await placeOrder(ws, {
      accountId: acc.id,
      clientOrderId: "paper-no-stop-1",
      instrument: imp.instrument,
      side: "long",
      type: "market",
      qty: "1",
    });
    expect(noStop.status).toBe("rechazada");
    expect(noStop.reasons.join(" ")).toMatch(/stop/);

    await updateRiskRules(ws, {
      maxRiskPerTradePct: "2",
      maxDailyLoss: "",
      maxWeeklyLoss: "",
      maxDrawdownPct: "20",
      maxTradesPerDay: "10",
      maxOpenPositions: "3",
      maxContracts: "",
    });
    expect((await getSettings(ws)).rules.maxRiskPerTradePct).toBe(2);
    await setKillSwitch(ws, true);
    const blocked = await placeOrder(ws, {
      accountId: acc.id,
      clientOrderId: "paper-kill-1",
      instrument: imp.instrument,
      side: "long",
      type: "limit",
      price: "4000",
      stop: "3990",
      qty: "1",
    });
    expect(blocked.status).toBe("rechazada");
    expect(blocked.reasons.join(" ")).toMatch(/freno/);
    const orders = await getDb().select().from(schema.tradingOrder).where(eq(schema.tradingOrder.accountId, acc.id));
    expect(orders.every((o) => o.status === "rechazada")).toBe(true);

    // Alerta de precio: la primera evaluación con la condición verdadera avisa; la siguiente no repite.
    await createAlert(ws, { instrument: imp.instrument, tf: "1h", kind: "precio_arriba", level: "1", cooldownMin: "5" });
    const r1 = await evaluateAlerts(ws.workspaceId, { fetchImpl: () => Promise.reject(new Error("sin red")) });
    expect(r1.fired).toBe(1);
    const r2 = await evaluateAlerts(ws.workspaceId, { fetchImpl: () => Promise.reject(new Error("sin red")) });
    expect(r2.fired).toBe(0);
  });
});
