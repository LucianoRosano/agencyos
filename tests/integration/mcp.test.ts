import { getDb, schema } from "@agencyos/db";
import { buildMcpServer } from "@agencyos/modules/mcp/server";
import { createMcpToken, ctxFromToken, revokeMcpToken } from "@agencyos/modules/mcp/tokens";
import { createProject } from "@agencyos/modules/projects/service";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { makeWorkspace } from "./helpers";

async function connect(token: string) {
  const ctx = await ctxFromToken(token);
  if (!ctx) throw new Error("token inválido");
  const server = buildMcpServer(ctx);
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const client = new Client({ name: "test", version: "1" });
  await client.connect(b);
  return { client, ctx };
}
const textOf = (r: unknown) => (r as { content: { text: string }[] }).content[0]?.text ?? "";

describe("servidor MCP", () => {
  it("con alcance limitado: lee Hoy, crea tarea y decisión; eliminar es rechazado y auditado", async () => {
    const owner = await makeWorkspace();
    const p = await createProject(owner, { name: "Proyecto MCP" });
    const { token } = await createMcpToken(owner, { name: "Claude Code", scopes: ["read:all", "write:tasks", "write:decisions", "write:inbox"] });
    const { client } = await connect(token);

    const tools = await client.listTools();
    expect(tools.tools.map((t) => t.name)).toEqual(
      expect.arrayContaining([
        "ver_hoy",
        "crear_tarea",
        "registrar_decision",
        "proponer_cambio",
        "leer_documento",
        "salud_clientes",
        "redactar_respuesta",
        "metas_del_mes",
        "calcular_conviene",
      ]),
    );

    const hoy = await client.callTool({ name: "ver_hoy", arguments: {} });
    expect(hoy.isError).toBeFalsy();
    expect(JSON.parse(textOf(hoy))).toHaveProperty("ponerse_al_dia");

    const t = await client.callTool({ name: "crear_tarea", arguments: { titulo: "Tarea desde Claude", proyecto_id: p.id } });
    expect(t.isError).toBeFalsy();
    const created = await getDb()
      .select()
      .from(schema.task)
      .where(and(eq(schema.task.workspaceId, owner.workspaceId), eq(schema.task.title, "Tarea desde Claude")));
    expect(created[0]?.projectId).toBe(p.id);

    const d = await client.callTool({ name: "registrar_decision", arguments: { proyecto_id: p.id, decision: "Usar Next.js", motivo: "Un solo lenguaje" } });
    expect(d.isError).toBeFalsy();

    const del = await client.callTool({ name: "eliminar_elemento", arguments: { tipo: "project", id: p.id } });
    expect(del.isError).toBe(true);
    const denied = await getDb()
      .select()
      .from(schema.auditLog)
      .where(and(eq(schema.auditLog.workspaceId, owner.workspaceId), eq(schema.auditLog.action, "mcp.denied")));
    expect(denied.length).toBe(1);

    const cv = await client.callTool({
      name: "calcular_conviene",
      arguments: { tipo: "sale", datos: { price: "45.000", unitCost: "18000", platformPct: "6", unitsPerMonth: "10" }, moneda: "ARS" },
    });
    expect(cv.isError).toBeFalsy();
    const cvOut = JSON.parse(textOf(cv));
    expect(cvOut.veredicto).toBeTruthy();
    expect(cvOut.cifras.find((c: { dato: string }) => c.dato === "Ganancia por venta")).toBeTruthy();

    const fin = await client.callTool({ name: "ver_finanzas_resumen", arguments: {} });
    expect(fin.isError).toBeFalsy(); // read:all incluye finanzas (lectura)
  });

  it("token revocado o inventado no autentica", async () => {
    const owner = await makeWorkspace();
    const { token, row } = await createMcpToken(owner, { name: "temporal" });
    expect(await ctxFromToken(token)).not.toBeNull();
    await revokeMcpToken(owner, row.id);
    expect(await ctxFromToken(token)).toBeNull();
    expect(await ctxFromToken("ag_inventado")).toBeNull();
  });

  it("sin write:crm no puede registrar interacciones", async () => {
    const owner = await makeWorkspace();
    const { token } = await createMcpToken(owner, { name: "solo lectura", scopes: ["read:all"] });
    const { client } = await connect(token);
    const r = await client.callTool({ name: "capturar", arguments: { texto: "hola" } });
    expect(r.isError).toBe(true);
  });
});

describe("servidor MCP · fechas escritas y abonos", () => {
  it("crear_tarea entiende «mañana 10hs» y listar_abonos devuelve el ingreso recurrente", async () => {
    const { addDays, todayAR } = await import("@agencyos/core");
    const { createClient } = await import("@agencyos/modules/crm/service");
    const { createRetainer } = await import("@agencyos/modules/retainers/service");
    const owner = await makeWorkspace();
    const c = await createClient(owner, { name: "Cliente MCP" });
    await createRetainer(owner, { clientId: c.id, concept: "Mantenimiento", amount: "30000", currency: "ARS" });
    const { token } = await createMcpToken(owner, { name: "Claude", scopes: ["read:all", "write:tasks"] });
    const { client } = await connect(token);
    const t = await client.callTool({ name: "crear_tarea", arguments: { titulo: "Llamar a la imprenta", fecha: "mañana 10hs" } });
    expect(t.isError).toBeFalsy();
    const [row] = await getDb()
      .select()
      .from(schema.task)
      .where(and(eq(schema.task.workspaceId, owner.workspaceId), eq(schema.task.title, "Llamar a la imprenta")));
    expect(row?.dueDate).toBe(addDays(todayAR(), 1));
    expect(row?.dueTime?.slice(0, 5)).toBe("10:00");
    const bad = await client.callTool({ name: "crear_tarea", arguments: { titulo: "X", fecha: "cuando pueda" } });
    expect(bad.isError).toBe(true);
    const ab = JSON.parse(textOf(await client.callTool({ name: "listar_abonos", arguments: {} })));
    expect(ab.ingreso_recurrente).toEqual([{ currency: "ARS", total: "30000.00" }]);
    expect(ab.abonos[0]).toMatchObject({ cliente: "Cliente MCP", concepto: "Mantenimiento", moneda: "ARS" });
    // capacidad: la tarea de mañana (sin estimar) cuenta en la semana que corresponda
    const cap = JSON.parse(textOf(await client.callTool({ name: "ver_capacidad", arguments: { semanas: 3 } })));
    expect(cap.semanas).toHaveLength(3);
    expect(cap.semanas.reduce((a: number, w: { tareas_sin_estimar: number }) => a + w.tareas_sin_estimar, 0)).toBe(1);
    expect(cap.semanas[1].horas_disponibles).toBe(30); // 5 días hábiles × 6 h por defecto
    // Cerebro: recupera una decisión anterior con su fuente
    const { createProject, addDecision } = await import("@agencyos/modules/projects/service");
    const { indexPending } = await import("@agencyos/modules/brain/knowledge");
    const p = await createProject(owner, { name: "Tienda MCP", clientId: c.id });
    await addDecision(owner, p.id, { title: "Cobrar con Mercado Pago y transferencia" });
    await indexPending({ workspaceId: owner.workspaceId });
    const br = JSON.parse(textOf(await client.callTool({ name: "preguntar_cerebro", arguments: { pregunta: "¿cómo decidimos cobrar?" } })));
    expect(br.fuentes[0]).toMatchObject({ tipo: "Decisión" });
    expect(br.respuesta_probable.texto).toMatch(/Mercado Pago/);

    // Documentos del Cerebro: lista, busca dentro y lee uno (resumen, datos y texto)
    const { uploadFile } = await import("@agencyos/modules/library/service");
    const { readDocuments } = await import("@agencyos/modules/brain/documents");
    const { contractPdf } = await import("../fixtures/pdf");
    const { file } = await uploadFile(owner, "contrato.pdf", contractPdf());
    await readDocuments(owner, [file.id]);
    const docs = JSON.parse(textOf(await client.callTool({ name: "leer_documento", arguments: { buscar: "renovación del dominio" } })));
    expect(docs).toHaveLength(1);
    expect(docs[0]).toMatchObject({ id: file.id, nombre: "contrato.pdf", estado: "Leído", paginas: 2 });
    const doc = JSON.parse(textOf(await client.callTool({ name: "leer_documento", arguments: { id: file.id } })));
    expect(doc.datos).toEqual(expect.arrayContaining([{ tipo: "date", valor: "15/03/2027", fecha: "2027-03-15" }]));
    expect(doc.texto).toContain("Panadería La Espiga");

    // Salud de clientes: el prospecto no se mide; al pasar a activo aparece con su puntaje y motivos
    const { setClientStatus } = await import("@agencyos/modules/crm/service");
    expect(JSON.parse(textOf(await client.callTool({ name: "salud_clientes", arguments: {} })))).toEqual([]);
    await setClientStatus(owner, c.id, "active");
    const health = JSON.parse(textOf(await client.callTool({ name: "salud_clientes", arguments: { cliente_id: c.id } })));
    expect(health).toHaveLength(1);
    expect(health[0]).toMatchObject({ cliente: "Cliente MCP", enlace: `/crm/clientes/${c.id}` });
    expect(health[0].puntaje).toBeGreaterThanOrEqual(0);
    expect(["Sana", "Atención", "En riesgo"]).toContain(health[0].nivel);

    // Respuestas rápidas: lista los títulos y redacta una con los datos del cliente (sin mandar nada)
    const { ensureQuickReplies } = await import("@agencyos/modules/crm/replies");
    await ensureQuickReplies(owner);
    const titles = JSON.parse(textOf(await client.callTool({ name: "redactar_respuesta", arguments: { cliente_id: c.id } })));
    expect(titles.map((t: { titulo: string }) => t.titulo)).toContain("Recordatorio de pago");
    const draft = JSON.parse(textOf(await client.callTool({ name: "redactar_respuesta", arguments: { cliente_id: c.id, respuesta: "recordatorio" } })));
    expect(draft).toMatchObject({ titulo: "Recordatorio de pago", cliente: "Cliente MCP", para: null });
    expect(draft.texto).toMatch(/^Hola Cliente MCP, ¿cómo va\?/);
    const missing = await client.callTool({ name: "redactar_respuesta", arguments: { cliente_id: c.id, respuesta: "no existe" } });
    expect(missing.isError).toBe(true);
  });

  it("inversiones: solo con el alcance read:investments (no entra en read:all)", async () => {
    const owner = await makeWorkspace();
    const { createAsset, addTx } = await import("@agencyos/modules/invest/service");
    const a = await createAsset(owner, { kind: "crypto", symbol: "BTC", currency: "USD" });
    await addTx(owner, { assetId: a.id, kind: "buy", date: "2026-01-10", quantity: "0,5", price: "60000" });

    const { token: plain } = await createMcpToken(owner, { name: "Sin inversiones", scopes: ["read:all"] });
    const denied = await (await connect(plain)).client.callTool({ name: "ver_inversiones", arguments: {} });
    expect(denied.isError).toBe(true);

    const { token } = await createMcpToken(owner, { name: "Con inversiones", scopes: ["read:investments"] });
    const out = JSON.parse(textOf(await (await connect(token)).client.callTool({ name: "ver_inversiones", arguments: {} })));
    expect(out.posiciones).toHaveLength(1);
    expect(out.posiciones[0]).toMatchObject({ simbolo: "BTC", tipo: "Cripto", moneda: "USD", enlace: `/inversiones/activos/${a.id}` });
    expect(Number(out.posiciones[0].cantidad)).toBe(0.5);

    // Estudiar: mismo alcance; sin internet usa los precios guardados
    process.env.INVEST_PRICES_DISABLED = "1";
    try {
      const deniedStudy = await (await connect(plain)).client.callTool({ name: "estudiar_activo", arguments: { activo_id: a.id } });
      expect(deniedStudy.isError).toBe(true);
      const st = JSON.parse(textOf(await (await connect(token)).client.callTool({ name: "estudiar_activo", arguments: { activo_id: a.id } })));
      expect(st.activo).toMatchObject({ simbolo: "BTC", tipo: "Cripto", lo_tiene: true });
      expect(st.titular).toMatch(/BTC/);
      expect(st.enlace).toBe(`/inversiones/estudiar?activo=${a.id}`);
      expect(st.aviso).toMatch(/no es una recomendación/);

      // Mercado y análisis de la cartera: mismo alcance
      expect((await (await connect(plain)).client.callTool({ name: "ver_mercado", arguments: {} })).isError).toBe(true);
      expect((await (await connect(plain)).client.callTool({ name: "analizar_cartera", arguments: {} })).isError).toBe(true);
      const mk = JSON.parse(textOf(await (await connect(token)).client.callTool({ name: "ver_mercado", arguments: { mercado: "us" } })));
      expect(mk.termometro).toHaveProperty("eeuu");
      expect(mk.enlace).toBe("/inversiones/mercado");
      expect(Array.isArray(mk.acciones)).toBe(true);
      const bad = JSON.parse(textOf(await (await connect(token)).client.callTool({ name: "ver_mercado", arguments: { simbolo: "xx:<b>" } })));
      expect(bad.error).toMatch(/No encontré/);
      const an = JSON.parse(textOf(await (await connect(token)).client.callTool({ name: "analizar_cartera", arguments: { periodo: "todo" } })));
      expect(an.periodo).toBe("Desde el inicio");
      expect(an.salud.puntaje).toBeGreaterThan(0);
      expect(an.exposicion.moneda[0].clave).toBe("Dólar");

      // Laboratorio de estrategias: mismo alcance
      const { addDays, todayAR } = await import("@agencyos/core");
      const bars: { symbol: string; day: string; close: string }[] = [];
      let p = 100;
      for (let i = 1100; i >= 0; i--) {
        const day = addDays(todayAR(), -i);
        if ([0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay())) continue;
        p *= 1 + Math.sin(i / 40) * 0.01 + 0.0004;
        bars.push({ symbol: "us:ZZMCP", day, close: p.toFixed(6) });
      }
      await getDb().delete(schema.marketBar).where(eq(schema.marketBar.symbol, "us:ZZMCP"));
      await getDb().insert(schema.marketBar).values(bars);
      expect((await (await connect(plain)).client.callTool({ name: "ver_estrategias", arguments: {} })).isError).toBe(true);
      expect(
        (await (await connect(plain)).client.callTool({ name: "probar_estrategia", arguments: { simbolo: "us:ZZMCP", plantilla: "media-200" } })).isError,
      ).toBe(true);
      const ve = JSON.parse(textOf(await (await connect(token)).client.callTool({ name: "ver_estrategias", arguments: {} })));
      expect(ve.estrategias).toEqual([]);
      expect(ve.plantillas.map((t: { clave: string }) => t.clave)).toContain("rsi-2");
      const pr = JSON.parse(
        textOf(await (await connect(token)).client.callTool({ name: "probar_estrategia", arguments: { simbolo: "us:ZZMCP", plantilla: "media-200" } })),
      );
      expect(pr.nombre).toBe("Tendencia sobre la media de 200");
      expect(pr.nota).toBeGreaterThanOrEqual(0);
      expect(pr.pruebas.length).toBeGreaterThan(3);
      expect(pr.aviso).toMatch(/no es una recomendación/);
      const prBad = JSON.parse(
        textOf(await (await connect(token)).client.callTool({ name: "probar_estrategia", arguments: { simbolo: "us:ZZMCP", reglas: '{"entry":[]}' } })),
      );
      expect(prBad.error).toMatch(/al menos una condición/);

      // Diario, vivir de rentas y probar carteras: mismo alcance
      for (const name of ["ver_diario", "vivir_de_rentas"]) expect((await (await connect(plain)).client.callTool({ name, arguments: {} })).isError).toBe(true);
      const vd = JSON.parse(textOf(await (await connect(token)).client.callTool({ name: "ver_diario", arguments: {} })));
      expect(vd.enlace).toBe("/inversiones/diario");
      const vr = JSON.parse(textOf(await (await connect(token)).client.callTool({ name: "vivir_de_rentas", arguments: { escenario: "conservador" } })));
      expect(vr.escenario).toBe("Conservador");
      expect(vr.tasa_segura_9_de_10.fijo_pct).toBeGreaterThan(0);
      const pc = JSON.parse(
        textOf(
          await (await connect(token)).client.callTool({
            name: "probar_cartera",
            arguments: { activos: [{ simbolo: "ZZMCP", pct: 100 }], referencia: "ZZMCP", rebalanceo: "anual" },
          }),
        ),
      );
      expect(pc.tu_cartera.rendimiento_anual_pct).toBe(pc.referencia.numeros.rendimiento_anual_pct);
    } finally {
      delete process.env.INVEST_PRICES_DISABLED;
    }
  });

  it("vida: ver con read:life y marcar hábitos con write:life (no entra en read:all)", async () => {
    const owner = await makeWorkspace();
    const { createHabit, createPerson } = await import("@agencyos/modules/life/service");
    const { addDays, todayAR } = await import("@agencyos/core");
    const today = todayAR();
    const read = await createHabit(owner, { name: "Leer", area: "learning" });
    await createHabit(owner, { name: "Tomar agua", area: "health", kind: "count", target: "8", unit: "vasos" });
    const [, m, d] = addDays(today, 2).split("-");
    await createPerson(owner, { name: "Mamá", relation: "family", birthday: `${d}/${m}` });

    const { token: plain } = await createMcpToken(owner, { name: "Sin vida", scopes: ["read:all", "write:tasks"] });
    expect((await (await connect(plain)).client.callTool({ name: "ver_vida", arguments: {} })).isError).toBe(true);

    const { token: ro } = await createMcpToken(owner, { name: "Solo ver", scopes: ["read:life"] });
    const out = JSON.parse(textOf(await (await connect(ro)).client.callTool({ name: "ver_vida", arguments: {} })));
    expect(out.hechos).toBe("0 de 2");
    expect(out.cumpleanos).toEqual([expect.objectContaining({ nombre: "Mamá", en_dias: 2 })]);
    expect((await (await connect(ro)).client.callTool({ name: "registrar_habito", arguments: { habito: "leer" } })).isError).toBe(true);

    const { token: rw } = await createMcpToken(owner, { name: "Ver y marcar", scopes: ["read:life", "write:life"] });
    const { client } = await connect(rw);
    const done = JSON.parse(textOf(await client.callTool({ name: "registrar_habito", arguments: { habito: "leer" } })));
    expect(done).toMatchObject({ habito: "Leer", dia: today, estado: "Hecho", racha: "1 día", enlace: `/vida/habitos/${read.id}` });
    // Otra vez: no lo desmarca
    const again = JSON.parse(textOf(await client.callTool({ name: "registrar_habito", arguments: { habito: read.id } })));
    expect(again.estado).toBe("Ya estaba marcado como hecho");
    await client.callTool({ name: "registrar_habito", arguments: { habito: "agua", cantidad: 6 } });
    const after = JSON.parse(textOf(await client.callTool({ name: "ver_vida", arguments: {} })));
    expect(after.hechos).toBe("1 de 2");
    expect(after.habitos_de_hoy.find((h: { nombre: string }) => h.nombre === "Tomar agua").cantidad).toEqual({ hoy: 6, meta: 8, unidad: "vasos" });
    expect((await client.callTool({ name: "registrar_habito", arguments: { habito: "nadar" } })).isError).toBe(true);

    // Perfil, oportunidades y equilibrio: con read:life; sin, rechazado
    expect((await (await connect(plain)).client.callTool({ name: "ver_vida_inteligente", arguments: {} })).isError).toBe(true);
    const intel = JSON.parse(textOf(await (await connect(ro)).client.callTool({ name: "ver_vida_inteligente", arguments: {} })));
    expect(intel).toHaveProperty("perfil.validado");
    expect(Array.isArray(intel.oportunidades)).toBe(true);
    expect(intel.equilibrio.dimensiones.length).toBeGreaterThan(0);
    expect(intel.aviso).toContain("no hay nada corriendo en segundo plano");
  });

  it("divisas: ver_dolar y convertir_moneda con read:all; sin alcance, rechazado", async () => {
    const owner = await makeWorkspace();
    const { todayAR } = await import("@agencyos/core");
    const day = todayAR();
    const rows = [
      { source: "oficial", buy: "1000", sell: "1050" },
      { source: "bolsa", buy: "1180", sell: "1200" },
      { source: "blue", buy: "1220", sell: "1250" },
      { source: "tarjeta", buy: null, sell: "1365" },
      { source: "eur", buy: "1150", sell: "1220" },
    ];
    for (const r of rows)
      await getDb()
        .insert(schema.fxRate)
        .values({ day, ...r })
        .onConflictDoUpdate({ target: [schema.fxRate.day, schema.fxRate.source], set: { buy: r.buy, sell: r.sell } });

    const { token: none } = await createMcpToken(owner, { name: "Solo tareas", scopes: ["write:tasks"] });
    expect((await (await connect(none)).client.callTool({ name: "ver_dolar", arguments: {} })).isError).toBe(true);

    const { token } = await createMcpToken(owner, { name: "Lectura", scopes: ["read:all"] });
    const { client } = await connect(token);
    const v = JSON.parse(textOf(await client.callTool({ name: "ver_dolar", arguments: {} })));
    expect(v.dolares).toEqual(expect.arrayContaining([expect.objectContaining({ tipo: "MEP", venta: 1200, enlace: "/divisas/dolar/mep" })]));
    expect(v.aviso).toMatch(/No es una recomendación/);

    const c = JSON.parse(textOf(await client.callTool({ name: "convertir_moneda", arguments: { monto: 100, de: "mep", a: "ars" } })));
    expect(c).toMatchObject({ de: "Dólar MEP", a: "Pesos", resultado: 118000, moneda: "ARS" });
    const p = JSON.parse(textOf(await client.callTool({ name: "convertir_moneda", arguments: { monto: 125000, de: "pesos", a: "dólar blue" } })));
    expect(p.resultado).toBe(100);
    expect((await client.callTool({ name: "convertir_moneda", arguments: { monto: 1, de: "xyz", a: "ars" } })).isError).toBe(true);
  });
});
