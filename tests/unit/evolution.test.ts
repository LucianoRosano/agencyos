import { agentScore, detectImprovements, type EvolutionInput, evidenceHash, healthOf, healthSummary, median } from "@agencyos/core/evolution";
import { describe, expect, it } from "vitest";

const NOW = Date.UTC(2026, 11, 9, 12);
const H = 3_600_000;

const base = (over: Partial<EvolutionInput> = {}): EvolutionInput => ({
  now: NOW,
  worker: { lastSeenAt: NOW - 60_000, instances: 1 },
  jobs: [],
  ai: { configured: false, agents: [], prices: [] },
  engines: [],
  integrations: [],
  deps: null,
  series: [],
  backups: { lastOkAt: NOW - 10 * H, lastFailAt: null },
  db: { ok: true, ms: 4 },
  ...over,
});

const job = (o: Partial<EvolutionInput["jobs"][number]> = {}): EvolutionInput["jobs"][number] => ({
  name: "digests",
  runs: 10,
  failed: 0,
  avgMs: 500,
  maxMs: 900,
  lastAt: NOW - H,
  lastOkAt: NOW - H,
  medianGapMs: 24 * H,
  lastError: null,
  ...o,
});

describe("salud", () => {
  it("sin worker registrado no se muestra operativo: falta configurar", () => {
    const h = healthOf(base({ worker: { lastSeenAt: null, instances: 0 } }));
    const w = h.find((c) => c.key === "worker");
    expect(w?.state).toBe("config_required");
    expect(healthSummary(h)).not.toBe("operational");
  });

  it("un worker caído deja los trabajos sin conexión", () => {
    const h = healthOf(base({ worker: { lastSeenAt: NOW - 3 * H, instances: 1 }, jobs: [job()] }));
    expect(h.find((c) => c.key === "worker")?.state).toBe("offline");
    expect(h.find((c) => c.key === "job:digests")?.state).toBe("offline");
  });

  it("un trabajo con muchas fallas queda con error y uno sano operativo", () => {
    const h = healthOf(base({ jobs: [job({ name: "a", runs: 10, failed: 6, lastError: "timeout" }), job({ name: "b" })] }));
    expect(h.find((c) => c.key === "job:a")?.state).toBe("error");
    expect(h.find((c) => c.key === "job:b")?.state).toBe("operational");
  });

  it("la base caída es error y manda en el resumen", () => {
    const h = healthOf(base({ db: { ok: false, ms: 0 } }));
    expect(h.find((c) => c.key === "db")?.state).toBe("error");
    expect(healthSummary(h)).toBe("error");
  });
});

describe("propuestas", () => {
  it("cada propuesta trae los 12 campos y evidencia", () => {
    const d = detectImprovements(base({ worker: { lastSeenAt: null, instances: 0 } }));
    const w = d.find((p) => p.fingerprint === "worker:down");
    expect(w).toBeDefined();
    for (const k of ["problem", "current", "proposal", "rationale", "benefit", "cost", "complexity", "risks", "plan", "verification"] as const)
      expect(String(w?.[k]).length).toBeGreaterThan(2);
    expect(w?.priority).toBe(1);
    expect(w?.autonomyLevel).toBe(3);
  });

  it("detecta fallas repetidas de un trabajo, pero no con pocas corridas", () => {
    expect(detectImprovements(base({ jobs: [job({ runs: 10, failed: 4, lastError: "boom" })] })).some((p) => p.source === "job_failures")).toBe(true);
    expect(detectImprovements(base({ jobs: [job({ runs: 2, failed: 2 })] })).some((p) => p.source === "job_failures")).toBe(false);
  });

  it("sistema sano: no inventa propuestas", () => {
    expect(detectImprovements(base({ jobs: [job()] }))).toEqual([]);
  });

  it("dependencia vulnerable y discontinuada", () => {
    const d = detectImprovements(
      base({
        deps: {
          checkedAt: NOW,
          items: [
            { name: "left-pad", installed: "1.0.0", latest: "1.3.0", license: "MIT", deprecated: "use String.padStart", vulns: [], usedBy: ["web"] },
            { name: "foo", installed: "2.0.0", latest: "2.0.1", license: "MIT", vulns: [{ severity: "high", title: "RCE" }], usedBy: ["web"] },
          ],
        },
      }),
    );
    expect(d.some((p) => p.fingerprint.includes("left-pad"))).toBe(true);
    const v = d.find((p) => p.fingerprint.includes("foo"));
    expect(v?.priority).toBeLessThanOrEqual(2);
  });

  it("presupuesto de IA casi agotado", () => {
    const d = detectImprovements(
      base({
        ai: {
          configured: true,
          prices: [],
          agents: [
            {
              key: "x",
              runs: 20,
              failed: 0,
              needsHuman: 0,
              costUsd: 9,
              monthCostUsd: 9,
              monthlyBudgetUsd: 10,
              tokensIn: 1000,
              tokensOut: 1000,
              avgMs: 1000,
              model: "m",
            },
          ],
        },
      }),
    );
    expect(d.some((p) => p.source === "ai_budget")).toBe(true);
  });

  it("propuestas ordenadas por prioridad", () => {
    const d = detectImprovements(base({ worker: { lastSeenAt: null, instances: 0 }, jobs: [job({ avgMs: 200_000, runs: 5 })] }));
    const p = d.map((x) => x.priority);
    expect([...p].sort((a, b) => a - b)).toEqual(p);
  });
});

describe("huella y puntaje", () => {
  it("la huella no depende del orden de las claves", () => {
    expect(evidenceHash({ a: 1, b: 2 })).toBe(evidenceHash({ b: 2, a: 1 }));
    expect(evidenceHash({ a: 1 })).not.toBe(evidenceHash({ a: 2 }));
  });

  it("sin 5 ejecuciones no hay puntaje", () => {
    expect(agentScore({ runs: 3, failed: 0, needsHuman: 0, avgMs: 10, costPerRun: 0 }, { medianMs: 10, medianCost: 0 }).score).toBeNull();
  });

  it("un agente que falla puntúa menos que uno sano", () => {
    const ref = { medianMs: 1000, medianCost: 0.01 };
    const good = agentScore({ runs: 10, failed: 0, needsHuman: 0, avgMs: 1000, costPerRun: 0.01 }, ref).score ?? 0;
    const bad = agentScore({ runs: 10, failed: 5, needsHuman: 3, avgMs: 3000, costPerRun: 0.05 }, ref).score ?? 0;
    expect(good).toBe(100);
    expect(bad).toBeLessThan(60);
  });

  it("mediana", () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });
});
