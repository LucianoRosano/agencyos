import { type CommitteeInput, runCommittee, scenarios, seriesStats } from "@agencyos/core/committee";
import { bestSuppliers, type PriceRow, priceGaps, ventureSummary, viabilityScore } from "@agencyos/core/ventures";
import { detectConflicts, routeRequest } from "@agencyos/modules/agency/missions";
import { AGENCY_AGENTS, DEPARTMENTS, ENGINES, ROUTES } from "@agencyos/modules/agency/registry";
import { mdToBlocks, periodOf, reportTitle } from "@agencyos/modules/agency/reports";
import { reliabilityOf, scoreItem } from "@agencyos/modules/intel/sources";
import { contrastOf, planAreas, RESEARCH_KINDS } from "@agencyos/modules/research/service";
import { describe, expect, it } from "vitest";

/** Serie con tendencia y ruido determinista (sin azar en las pruebas). */
function series(n: number, drift: number, wiggle = 0.01, start = 100) {
  const out: number[] = [];
  let p = start;
  for (let i = 0; i < n; i++) {
    p *= 1 + drift + wiggle * Math.sin(i * 1.7);
    out.push(Number(p.toFixed(4)));
  }
  return out;
}

const baseInput = (over: Partial<CommitteeInput> = {}): CommitteeInput => ({
  symbol: "TEST",
  name: "Activo de prueba",
  kind: "etf",
  currency: "USD",
  last: 150,
  closes: series(400, 0.0008),
  mood: "up",
  technical: { happening: ["Sube de a poco"], pros: ["Está sobre su promedio de 200 días"], cons: ["Subió mucho en el mes"] },
  thermo: { score: 55, reading: "Neutral", market: "Wall Street" },
  benchTrend: { label: "S&P 500", d90: 0.05 },
  portfolio: { totalUsd: 10_000, weight: null, kindWeight: 20, kindTarget: 30, holdings: 5 },
  rules: { riskPct: 1, maxPositionPct: 10 },
  support: 140,
  ...over,
});

describe("Comité de inversión (core)", () => {
  it("seriesStats necesita al menos 60 cierres y mide caída máxima negativa", () => {
    expect(seriesStats(series(30, 0.001)).cagr).toBeNull();
    const s = seriesStats(series(400, 0.001, 0.02));
    expect(s.days).toBe(400);
    expect(s.cagr).toBeGreaterThan(0);
    expect(s.vol).toBeGreaterThan(0);
    expect(s.maxDd).toBeLessThanOrEqual(0);
  });

  it("escenarios: malo < típico < bueno, el típico apenas por debajo de cero (sin suponer suba)", () => {
    expect(scenarios(null)).toEqual([]);
    const [malo, tipico, bueno] = scenarios(0.3);
    expect(malo?.pct).toBeLessThan(0);
    expect(bueno?.pct).toBeGreaterThan(0);
    expect(tipico?.pct).toBeLessThan(0);
    expect(tipico?.pct).toBeGreaterThan(-0.06);
    expect((malo?.pct ?? 0) < (tipico?.pct ?? 0) && (tipico?.pct ?? 0) < (bueno?.pct ?? 0)).toBe(true);
  });

  it("vota con seis miembros, da puntaje 0–100 y respeta el tope de posición", () => {
    const r = runCommittee(baseInput());
    expect(r.members).toHaveLength(6);
    expect(r.score).toBeGreaterThanOrEqual(0);
    expect(r.score).toBeLessThanOrEqual(100);
    expect(["favorable", "neutral", "desfavorable"]).toContain(r.verdict);
    expect(r.scenarios).toHaveLength(3);
    if (r.sizing?.maxUsd !== null && r.sizing?.maxUsd !== undefined) expect(r.sizing.maxUsd).toBeLessThanOrEqual(1000 + 0.01);
    expect(r.conclusion.length).toBeGreaterThan(10);
  });

  it("una caída fuerte y sostenida no sale favorable", () => {
    const r = runCommittee(
      baseInput({
        closes: series(400, -0.003, 0.02),
        mood: "down_strong",
        technical: { happening: ["Cae fuerte"], pros: [], cons: ["Rompió el soporte", "Debajo del promedio de 200 días"] },
        thermo: { score: 15, reading: "Miedo extremo", market: "Wall Street" },
      }),
    );
    expect(r.verdict).not.toBe("favorable");
  });

  it("sin precios: avisa lo que falta y no inventa escenarios", () => {
    const r = runCommittee(baseInput({ closes: [], last: null, support: null, mood: "unknown" }));
    expect(r.scenarios).toEqual([]);
    expect(r.missing.length).toBeGreaterThan(0);
  });
});

describe("Mis negocios (core)", () => {
  const rows = [
    { month: "2025-11", sales: 1000, cogs: 600, expenses: 200 },
    { month: "2026-10", sales: 1500, cogs: 800, expenses: 300 },
    { month: "2026-11", sales: 1200, cogs: 800, expenses: 500 },
  ];
  it("resumen: último mes, contra el anterior y contra el año pasado (en porcentaje)", () => {
    const s = ventureSummary(rows);
    expect(s.last?.month).toBe("2026-11");
    expect(s.vsPrev).toBeCloseTo(-20, 5);
    expect(s.vsYearAgo).toBeCloseTo(20, 5);
    expect(s.last?.net).toBe(-100);
    expect(s.problems.some((p) => p.includes("Perdió plata"))).toBe(true);
    expect(s.problems.some((p) => p.includes("margen bruto bajó"))).toBe(true);
  });

  const prices: PriceRow[] = [
    { product: "Resma A4", contactId: "c1", contactName: "Competidor 1", kind: "competitor", price: 100, ourPrice: 130, checkedOn: "2026-11-01" },
    { product: "resma a4", contactId: "c2", contactName: "Competidor 2", kind: "competitor", price: 110, ourPrice: null, checkedOn: "2026-11-02" },
    { product: "Resma A4", contactId: "c1", contactName: "Competidor 1", kind: "competitor", price: 90, ourPrice: 130, checkedOn: "2026-10-01" },
    { product: "Resma A4", contactId: "s1", contactName: "Proveedor 1", kind: "supplier", price: 60, ourPrice: null, checkedOn: "2026-11-01" },
    { product: "Resma A4", contactId: "s2", contactName: "Proveedor 2", kind: "supplier", price: 80, ourPrice: null, checkedOn: "2026-11-01" },
  ];
  it("precios: usa el último relevamiento de cada competidor y marca si estás caro", () => {
    const [g] = priceGaps(prices);
    expect(g?.competitors).toHaveLength(2);
    expect(g?.avg).toBe(105);
    expect(g?.position).toBe("caro");
  });
  it("proveedores: el más barato y cuánto ahorrás contra el promedio", () => {
    const [b] = bestSuppliers(prices);
    expect(b?.best?.name).toBe("Proveedor 1");
    expect(b?.savingPct).toBeCloseTo((10 / 70) * 100, 5);
  });
  it("viabilidad: necesita 4 respuestas; 5 en todo es 100", () => {
    expect(viabilityScore({ demanda: "5" }).score).toBeNull();
    const all = viabilityScore({ demanda: "5", competencia: "5", inversion: "5", costos: "5" });
    expect(all.score).toBe(100);
    expect(all.level).toBe("alta");
    expect(viabilityScore({ demanda: "1", competencia: "2", inversion: "1", costos: "2" }).weakest.length).toBe(4);
  });
});

describe("Central: registro, ruteo y contradicciones", () => {
  it("el registro no tiene agentes repetidos y cada uno tiene departamento válido", () => {
    const keys = AGENCY_AGENTS.map((a) => a.key);
    expect(new Set(keys).size).toBe(keys.length);
    const deps = new Set(DEPARTMENTS.map((d) => d.key));
    for (const a of AGENCY_AGENTS) {
      expect(deps.has(a.department)).toBe(true);
      expect([1, 2, 3, 4]).toContain(a.autonomy);
      if (a.engine.kind === "engine") expect(ENGINES).toContain(a.engine.engine);
    }
    for (const r of ROUTES) expect(keys).toContain(r.agent);
  });

  it("ruteo: por palabras, sin repetir, con tope de 6 y respaldo por defecto", () => {
    expect(routeRequest("¿Cómo vienen las finanzas y el flujo de caja?")).toContain("cfo");
    expect(routeRequest("Analizá si conviene comprar acciones de Apple con el comité")).toContain("investment_committee");
    expect(routeRequest("Hola")).toEqual(["chief_of_staff", "knowledge_manager"]);
    const many = routeRequest("finanzas cartera dolar competencia ventas oportunidad investigá decisión objetivo seguridad herramienta");
    expect(many.length).toBe(6);
    expect(new Set(many).size).toBe(many.length);
  });

  it("contradicciones: comité favorable con alerta del CFO, y el caso genérico", () => {
    const c = detectConflicts([
      { agentKey: "investment_committee", status: "done", signal: "ok", data: { verdict: "favorable" } },
      { agentKey: "cfo", status: "done", signal: "alerta", data: {} },
    ]);
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ a: "investment_committee", b: "cfo" });
    expect(detectConflicts([{ agentKey: "cfo", status: "done", signal: "ok", data: {} }])).toEqual([]);
    const g = detectConflicts([
      { agentKey: "coo", status: "done", signal: "ok", data: {} },
      { agentKey: "cybersecurity", status: "done", signal: "alerta", data: {} },
      { agentKey: "macro", status: "failed", signal: "alerta", data: {} },
    ]);
    expect(g).toHaveLength(1);
  });
});

describe("Informes de la Central", () => {
  it("período: día, lunes de la semana y mes anterior (con cambio de año)", () => {
    expect(periodOf("daily", "2026-12-06")).toBe("2026-12-06");
    expect(periodOf("weekly", "2026-12-06")).toBe("2026-11-30");
    expect(periodOf("weekly", "2026-11-30")).toBe("2026-11-30");
    expect(periodOf("monthly", "2026-12-01")).toBe("2026-11");
    expect(periodOf("monthly", "2027-01-01")).toBe("2026-12");
    expect(reportTitle("monthly", "2026-11")).toBe("Informe de noviembre de 2026");
  });
  it("markdown → bloques del PDF, sin enlaces ni negritas", () => {
    const b = mdToBlocks("## Caja\nTexto con **negrita** y [un enlace](/x).\n- Uno\n- Dos\n\nCierre");
    expect(b[0]).toEqual({ type: "subtitle", text: "Caja" });
    expect(b[1]).toEqual({ type: "note", text: "Texto con negrita y un enlace." });
    expect(b[2]).toEqual({ type: "list", items: [{ title: "Uno" }, { title: "Dos" }] });
    expect(b[3]).toEqual({ type: "note", text: "Cierre" });
  });
});

describe("Investigaciones e Inteligencia", () => {
  it("cada tipo de investigación arranca por tu Cerebro y tiene áreas únicas", () => {
    for (const k of RESEARCH_KINDS) {
      const areas = planAreas("litio", k);
      expect(areas[0]?.key).toBe("tuyo");
      expect(new Set(areas.map((a) => a.key)).size).toBe(areas.length);
    }
  });
  it("contraste: sin fuentes, una sola, parcial y contrastada", () => {
    expect(contrastOf([])).toBe("sin_fuentes");
    expect(contrastOf([{ publisher: "A", reliability: "media" }])).toBe("una_fuente");
    expect(
      contrastOf([
        { publisher: "A", reliability: "media" },
        { publisher: "B", reliability: "baja" },
      ]),
    ).toBe("parcial");
    expect(
      contrastOf([
        { publisher: "A", reliability: "alta" },
        { publisher: "B", reliability: "media" },
        { publisher: "C", reliability: "baja" },
      ]),
    ).toBe("contrastada");
  });
  it("confiabilidad por fuente y puntaje por tus temas, frescura y si te afecta", () => {
    expect(reliabilityOf("Reuters", "https://reuters.com/x").level).toBe("alta");
    expect(reliabilityOf(null, "https://www.argentina.gob.ar/x").level).toBe("alta");
    expect(reliabilityOf("Blog cualquiera", "https://blog.example/x").level).toBe("baja");
    const now = new Date("2026-12-06T12:00:00Z");
    const item = { title: "Sube el precio del papel", url: "https://x", publisher: null, publishedAt: new Date("2026-12-06T06:00:00Z"), summary: null };
    const a = scoreItem(item, ["papel"], "media", false, now);
    expect(a.matched).toEqual(["papel"]);
    expect(a.score).toBe(20 + 30 + 20);
    expect(scoreItem(item, ["papel"], "media", true, now).score).toBe(100);
    expect(scoreItem(item, ["ab"], "baja", false, now).matched).toEqual([]);
  });
});
