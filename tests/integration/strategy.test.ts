import { addDays, todayAR } from "@agencyos/core";
import type { Rules } from "@agencyos/core/strategy";
import { getDb, schema } from "@agencyos/db";
import { ensureLongHistory, loadStrategySeries, normalizeSymbol } from "@agencyos/modules/strategy/data";
import { refreshStrategySignals } from "@agencyos/modules/strategy/jobs";
import { searchDetail, strategyDetail, strategyHome } from "@agencyos/modules/strategy/queries";
import { retestStrategy, runSearch, saveFromSearch, saveStrategy, saveTemplate, setFollowing, updateStrategy } from "@agencyos/modules/strategy/service";
import { moveToTrash } from "@agencyos/modules/trash/service";
import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeWorkspace } from "./helpers";

const today = todayAR();
const isWeekday = (d: string) => ![0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay());
const json = (data: unknown) => new Response(JSON.stringify(data), { status: 200, headers: { "content-type": "application/json" } });

/** Ruedas hábiles de los últimos `days` días con la función de precio dada (índice desde la más vieja). */
function weekdays(days: number, f: (i: number, n: number) => number) {
  const list: string[] = [];
  for (let i = days; i >= 0; i--) {
    const d = addDays(today, -i);
    if (isWeekday(d)) list.push(d);
  }
  return list.map((day, i) => ({ day, close: f(i, list.length) }));
}

/** Tendencias largas con ruido repetible. */
function trendy(i: number) {
  let p = 100;
  let s = 12345;
  for (let k = 0; k <= i; k++) {
    s = (s * 1103515245 + 12345) % 2147483648;
    const regime = Math.floor(k / 170) % 3 === 2 ? -0.0011 : 0.0012;
    p *= 1 + regime + (s / 2147483648 - 0.5) * 0.022;
  }
  return p;
}
const TRENDY = weekdays(3700, (i) => trendy(i));

async function putBars(symbol: string, bars: { day: string; close: number }[]) {
  for (let i = 0; i < bars.length; i += 500)
    await getDb()
      .insert(schema.marketBar)
      .values(bars.slice(i, i + 500).map((b) => ({ symbol, day: b.day, close: b.close.toFixed(6) })))
      .onConflictDoUpdate({ target: [schema.marketBar.symbol, schema.marketBar.day], set: { close: sql`excluded.close` } });
}

const SYMS = ["us:ZZLAB", "us:ZZJUMP", "us:ZZSHORT", "us:ZZNEW"];
const calls: string[] = [];
const fakeFetch = (async (input: string | URL | Request) => {
  const url = String(input);
  calls.push(url);
  if (url.includes("/historical/usa_stocks/ZZNEW")) {
    const s = TRENDY.slice(-2600);
    return json({ ticker: "ZZNEW", dates: s.map((x) => x.day), prices: s.map((x) => x.close) });
  }
  return new Response("no", { status: 404 });
}) as typeof fetch;

describe("Laboratorio de estrategias", () => {
  beforeAll(async () => {
    await getDb().delete(schema.marketBar).where(inArray(schema.marketBar.symbol, SYMS));
    await putBars("us:ZZLAB", TRENDY.slice(-2600));
    await putBars("us:ZZSHORT", TRENDY.slice(-200));
    // Sube años, cae las últimas semanas y hoy pega un salto: cruza hacia arriba su media de 20 justo en el último cierre.
    const jump = weekdays(1400, (i, n) => (i < n - 31 ? 100 * 1.0006 ** i : i < n - 1 ? 100 * 1.0006 ** (n - 31) * 0.993 ** (i - (n - 31)) : 0));
    const last = jump.at(-2)?.close ?? 100;
    (jump.at(-1) as { close: number }).close = last * 1.2;
    await putBars("us:ZZJUMP", jump);
  });
  afterAll(() => {
    delete process.env.INVEST_PRICES_DISABLED;
  });

  it("símbolos: escrito a mano o con el mercado", () => {
    expect(normalizeSymbol("ggal")).toBe("ar:GGAL");
    expect(normalizeSymbol("brk.b")).toBe("us:BRK-B");
    expect(normalizeSymbol("btc")).toBe("cg:BTC");
    expect(normalizeSymbol("us:spy")).toBe("us:SPY");
  });

  it("historia larga: la baja la primera vez y completa hacia atrás; después no vuelve a pedir", async () => {
    const r1 = await ensureLongHistory("us:ZZNEW", { fetchImpl: fakeFetch });
    expect(r1.added).toBe(2600);
    const before = calls.length;
    const r2 = await ensureLongHistory("us:ZZNEW", { fetchImpl: fakeFetch });
    expect(r2.skipped).toBe(true);
    expect(calls.length).toBe(before);
    const l = await loadStrategySeries("us:ZZNEW", "USD");
    expect(l.s.c.length).toBe(2600);
    process.env.INVEST_PRICES_DISABLED = "1";
  });

  it("buscar: candidatas con nota, guardar una, una plantilla, cambiar, seguir y papelera", async () => {
    const ws = await makeWorkspace();
    const s = await runSearch(ws, { symbol: "ZZLAB", style: "cualquiera", risk: "media", maxConds: "2", costPct: "0,5" }, { seed: 11 });
    expect(s.symbol).toBe("us:ZZLAB");
    expect(s.evaluated).toBeGreaterThan(300);
    expect(s.splitDay).toBeTruthy();
    const d = await searchDetail(ws, s.id);
    expect(d?.results.length).toBeGreaterThan(0);
    for (const r of d?.results ?? []) {
      expect(r.snapshot.score).toBeGreaterThanOrEqual(0);
      expect(r.tests.map((t) => t.key)).toContain("oos");
      expect(r.words.entry.length).toBeGreaterThan(0);
      // Riesgo «equilibrado»: siempre con stop o stop que acompaña de hasta 15 %.
      expect(Math.max(r.rules.stop ?? 0, r.rules.trail ?? 0)).toBeGreaterThan(0);
      expect(Math.max(r.rules.stop ?? 0, r.rules.trail ?? 0)).toBeLessThanOrEqual(0.15);
    }

    const saved = await saveFromSearch(ws, { searchId: s.id, index: "0", following: "on" });
    expect(saved.origin).toBe("busqueda");
    expect(saved.following).toBe(true);
    expect(saved.followSince).toBe(today);
    expect((saved.snapshot as { score: number }).score).toBe(d?.results[0]?.snapshot.score);

    const tpl = await saveTemplate(ws, { template: "media-200", symbol: "ZZLAB" });
    expect(tpl).toMatchObject({ name: "Arriba de la media de 200", origin: "plantilla", costPct: "0.500" });

    const det = await strategyDetail(ws, tpl.id);
    expect(det?.analysis.ok).toBe(true);
    if (det?.analysis.ok) {
      expect(det.analysis.words.entry[0]).toBe("El precio está arriba de la media de 200 días");
      expect(det.analysis.code.pine).toContain("ta.sma(close, 200)");
      expect(det.analysis.code.python).toContain("c.rolling(200).mean()");
      expect(det.analysis.chart.length).toBeGreaterThan(50);
      expect(det.analysis.yearly.length).toBeGreaterThanOrEqual(9);
      expect(["comprar", "vender", "mantener", "esperar"]).toContain(det.analysis.today.action);
    }

    const before = tpl.snapshot as { totalReturn: number };
    const upd = await updateStrategy(ws, tpl.id, { name: "Media 200 cara", notesMd: "Con costo alto", costPct: "2" });
    expect(upd.name).toBe("Media 200 cara");
    expect((upd.snapshot as { totalReturn: number }).totalReturn).toBeLessThan(before.totalReturn);
    expect((await retestStrategy(ws, tpl.id)).testedAt).toBeTruthy();

    const on = await setFollowing(ws, tpl.id, true);
    expect(on.followSince).toBe(today);
    expect((await setFollowing(ws, tpl.id, false)).followSince).toBeNull();

    let home = await strategyHome(ws);
    expect(home.strategies.map((x) => x.id)).toEqual(expect.arrayContaining([saved.id, tpl.id]));
    expect(home.strategies[0]?.following).toBe(true);
    expect(home.searches[0]).toMatchObject({ id: s.id, symbol: "us:ZZLAB" });

    await moveToTrash(ws, "strategy", tpl.id);
    home = await strategyHome(ws);
    expect(home.strategies.map((x) => x.id)).not.toContain(tpl.id);
    expect(await strategyDetail(ws, tpl.id)).toBeNull();
  });

  it("validación: poca historia, reglas sin sentido y símbolo inválido", async () => {
    const ws = await makeWorkspace();
    await expect(runSearch(ws, { symbol: "ZZSHORT", style: "tendencia", risk: "baja" })).rejects.toMatchObject({
      code: "VALIDATION",
      message: expect.stringMatching(/pocos datos/),
    });
    await expect(runSearch(ws, { symbol: "ZZNADA", style: "tendencia", risk: "baja" })).rejects.toMatchObject({ code: "VALIDATION" });
    const bad = { entry: [{ a: { k: "precio" }, op: "mayor", b: { k: "rsi", n: 14 } }], exit: [], stop: 0.1, target: null, trail: null, maxDays: null };
    await expect(saveStrategy(ws, { symbol: "ZZLAB", rules: JSON.stringify(bad) })).rejects.toThrow();
    await expect(runSearch(ws, { symbol: "a b c", style: "tendencia", risk: "baja" })).rejects.toThrow();
  });

  it("señal del día: avisa una sola vez cuando una estrategia que seguís dice comprar", async () => {
    const ws = await makeWorkspace();
    const rules: Rules = {
      entry: [{ a: { k: "precio" }, op: "cruza_arriba", b: { k: "sma", n: 20 } }],
      exit: [{ a: { k: "precio" }, op: "menor", b: { k: "sma", n: 50 } }],
      stop: 0.1,
      target: null,
      trail: null,
      maxDays: null,
    };
    const st = await saveStrategy(ws, { name: "Salto", symbol: "ZZJUMP", rules: JSON.stringify(rules), following: "on" });
    expect((st.lastSignal as { action: string }).action).toBe("comprar");
    const r1 = await refreshStrategySignals();
    expect(r1.signals).toBeGreaterThanOrEqual(1);
    const sig = await getDb().select().from(schema.strategySignal).where(eq(schema.strategySignal.strategyId, st.id));
    expect(sig).toHaveLength(1);
    expect(sig[0]?.action).toBe("comprar");
    const notes = await getDb()
      .select()
      .from(schema.notification)
      .where(and(eq(schema.notification.workspaceId, ws.workspaceId), eq(schema.notification.type, "estrategia.senal")));
    expect(notes).toHaveLength(1);
    expect(notes[0]?.title).toBe("«Salto» dice comprar ZZJUMP");
    expect(notes[0]?.url).toBe(`/inversiones/estrategias/${st.id}`);
    await refreshStrategySignals();
    expect(await getDb().select().from(schema.strategySignal).where(eq(schema.strategySignal.strategyId, st.id))).toHaveLength(1);
    const det = await strategyDetail(ws, st.id);
    expect(det?.signals[0]).toMatchObject({ action: "comprar" });
  });

  it("permisos: solo el dueño; aislamiento entre espacios", async () => {
    const ws = await makeWorkspace();
    const other = await makeWorkspace();
    await expect(runSearch({ ...ws, role: "admin" }, { symbol: "ZZLAB", style: "tendencia", risk: "baja" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(strategyHome({ ...ws, role: "member" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    const tpl = await saveTemplate(ws, { template: "cruce-dorado", symbol: "ZZLAB" });
    expect(await strategyDetail(other, tpl.id)).toBeNull();
    await expect(updateStrategy(other, tpl.id, { name: "x", costPct: "1" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await strategyHome(other)).strategies).toHaveLength(0);
  });
});
