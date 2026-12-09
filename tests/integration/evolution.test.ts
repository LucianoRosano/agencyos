import { systemCtx } from "@agencyos/core";
import { getDb, schema } from "@agencyos/db";
import { buildDependencyReport } from "@agencyos/modules/evolution/deps";
import { evolutionView, latestWeeklyReport, radarItems } from "@agencyos/modules/evolution/queries";
import {
  addManualImprovement,
  buildWeeklyReport,
  scanImprovements,
  setImprovementStatus,
  syncRadarFromDependencies,
  upsertRadarItem,
} from "@agencyos/modules/evolution/service";
import { buildMcpServer } from "@agencyos/modules/mcp/server";
import { createMcpToken, ctxFromToken } from "@agencyos/modules/mcp/tokens";
import { moveToTrash } from "@agencyos/modules/trash/service";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { makeWorkspace } from "./helpers";

/** Registro de npm simulado: zod con un aviso de seguridad alto; el resto sin novedades. */
const fakeRegistry: typeof fetch = async (input, init) => {
  const url = String(input);
  if (init?.method === "POST") return Response.json({ zod: [{ severity: "high", title: "Aviso de prueba", url: "https://example.test/adv" }] });
  if (url.endsWith("/latest")) return Response.json({ version: "999.0.0" });
  return Response.json({});
};

async function connect(token: string) {
  const ctx = await ctxFromToken(token);
  if (!ctx) throw new Error("token");
  const server = buildMcpServer(ctx);
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const client = new Client({ name: "test", version: "1" });
  await client.connect(b);
  return client;
}
const textOf = (r: unknown) => ((r as { content: { text: string }[] }).content[0] as { text: string }).text;

describe("mejora continua", () => {
  it("detecta con evidencia, no duplica, respeta lo rechazado y solo una persona decide", async () => {
    const ws = await makeWorkspace();
    const report = await buildDependencyReport({ fetchImpl: fakeRegistry });
    expect(report?.summary).toMatchObject({ withVulns: 1 });

    const first = await scanImprovements(ws);
    expect(first.created).toBeGreaterThan(0);
    const vuln = await getDb()
      .select()
      .from(schema.improvement)
      .where(and(eq(schema.improvement.workspaceId, ws.workspaceId), eq(schema.improvement.fingerprint, "dep_vuln:zod")));
    expect(vuln).toHaveLength(1);
    const v = vuln[0] as typeof schema.improvement.$inferSelect;
    expect(v.status).toBe("proposed");
    expect(v.evidence).toMatchObject({ vulns: ["Aviso de prueba"] });
    expect(v.verification.length).toBeGreaterThan(5);

    // Segunda revisión: misma propuesta, una ocurrencia más (sin duplicar).
    const second = await scanImprovements(ws);
    expect(second.created).toBe(0);
    const [again] = await getDb().select().from(schema.improvement).where(eq(schema.improvement.id, v.id));
    expect(again?.occurrences).toBe(2);

    // Un proceso (no una persona) no puede aprobar ni rechazar.
    await expect(setImprovementStatus(systemCtx(ws.workspaceId), { id: v.id, status: "approved" })).rejects.toThrow(/persona/);
    // Pero sí puede marcarla como "investigando" (nivel 1).
    expect((await setImprovementStatus(systemCtx(ws.workspaceId), { id: v.id, status: "researching" }))?.status).toBe("researching");

    // Rechazar exige motivo; rechazada no vuelve con la misma evidencia.
    await expect(setImprovementStatus(ws, { id: v.id, status: "rejected" })).rejects.toThrow(/por qué/);
    const rejected = await setImprovementStatus(ws, {
      id: v.id,
      status: "rejected",
      note: "Es solo de desarrollo",
      learnings: "Revisar si llega a producción",
    });
    expect(rejected?.decidedBy).toBe(ws.userId);
    await scanImprovements(ws);
    const [still] = await getDb().select().from(schema.improvement).where(eq(schema.improvement.id, v.id));
    expect(still?.status).toBe("rejected");
    expect(still?.learnings).toBe("Revisar si llega a producción");

    // Postergar exige fecha.
    const manual = await addManualImprovement(ws, {
      title: "Atajos de teclado en el terminal",
      area: "Trading",
      problem: "Cambiar de temporalidad es lento",
      proposal: "Teclas 1-9",
    });
    expect(manual.source).toBe("manual");
    await expect(setImprovementStatus(ws, { id: manual.id, status: "deferred" })).rejects.toThrow(/cuándo/);
    expect((await setImprovementStatus(ws, { id: manual.id, status: "deferred", reviewAt: "2027-01-15" }))?.reviewAt).toBe("2027-01-15");

    // Radar: lo que se usa sale de las dependencias; lo agregado a mano no se duplica; se puede quitar (papelera).
    const sync = await syncRadarFromDependencies(ws);
    expect(sync.created).toBeGreaterThan(0);
    const zod = (await radarItems(ws)).find((i) => i.name === "zod");
    expect(zod?.origin).toBe("en_uso");
    expect(zod?.latestVersion).toBe("999.0.0");
    const item = await upsertRadarItem(ws, { name: "DuckDB", category: "Base de datos analítica", ring: "assess", description: "Para backtests grandes" });
    await expect(upsertRadarItem(ws, { name: "duckdb", category: "Base de datos", ring: "trial" })).rejects.toThrow(/radar/);
    const edited = await upsertRadarItem(ws, { id: item.id, name: "DuckDB", category: "Base de datos analítica", ring: "trial" });
    expect(edited.ring).toBe("trial");
    await moveToTrash(ws, "tech_radar_item", item.id);
    expect((await radarItems(ws)).some((i) => i.id === item.id)).toBe(false);

    // Informe semanal: guarda la foto de métricas y separa lo hecho de lo recomendado.
    const weekly = await buildWeeklyReport(ws);
    expect(weekly.security.withVulns).toBe(1);
    expect(weekly.done).toEqual([]);
    const snap = await latestWeeklyReport(ws);
    expect(snap?.period).toBe(weekly.period);

    const view = await evolutionView(ws);
    expect(view.health.length).toBeGreaterThan(0);
    expect(view.history.some((h) => h.id === v.id)).toBe(true);

    // MCP: con read:agency lee; con otro alcance, rechazado.
    const { token: ok } = await createMcpToken(ws, { name: "Evolución", scopes: ["read:agency"] });
    const { token: no } = await createMcpToken(ws, { name: "Sin agencia", scopes: ["read:trading"] });
    expect((await (await connect(no)).callTool({ name: "ver_evolucion", arguments: {} })).isError).toBe(true);
    const out = JSON.parse(textOf(await (await connect(ok)).callTool({ name: "ver_evolucion", arguments: {} })));
    expect(out.componentes.length).toBeGreaterThan(0);
    expect(out.informe_semanal.semana).toBe(weekly.period);
  });
});
