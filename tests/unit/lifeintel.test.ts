import {
  balanceDims,
  balanceScore,
  buildBriefing,
  deriveFacts,
  LIFE_MODULES,
  type LifeSnapshot,
  scanOpportunities,
  weeklyLifeReview,
} from "@agencyos/core/lifeintel";
import { describe, expect, it } from "vitest";

const today = "2026-12-08";
const all = Object.fromEntries(LIFE_MODULES.map((m) => [m, true])) as LifeSnapshot["enabled"];
const empty: LifeSnapshot = {
  today,
  enabled: all,
  week: null,
  habits: [],
  goals: [],
  people: [],
  journal: null,
  learning: null,
  money: null,
  health: null,
  home: null,
  fun: null,
  trips: [],
  postponed: [],
};

describe("vida inteligente · sin datos no inventa", () => {
  it("foto vacía: sin hechos, sin oportunidades, sin puntaje", () => {
    expect(deriveFacts(empty)).toEqual([]);
    expect(scanOpportunities(empty)).toEqual([]);
    const dims = balanceDims(empty);
    expect(dims.every((d) => d.score === null)).toBe(true);
    expect(balanceScore(dims).score).toBeNull();
  });
});

const full: LifeSnapshot = {
  ...empty,
  week: { overloaded: 3, light: 1, restBroken: 1, days: 7 },
  habits: [
    { name: "Leer", rate30: 0.9, paused: false },
    { name: "Meditar", rate30: 0.1, paused: false },
    { name: "Correr", rate30: 0.2, paused: false },
  ],
  goals: [{ id: "g1", title: "Aprender alemán", pct: 10, onTrack: false, daysSinceUpdate: 60, status: "active" }],
  people: [
    { id: "p1", name: "Ana", contactIn: -5 },
    { id: "p2", name: "Juan", contactIn: 10 },
  ],
  health: {
    sleepAvg: 6.2,
    sleepDays: 20,
    sleepTarget: 7.5,
    workoutsWeek: 1,
    workoutsTarget: 3,
    loggedDays28: 20,
    checkupsOverdue: [{ id: "c1", title: "Dentista" }],
  },
  home: {
    maintenanceOverdue: [{ id: "m1", title: "Limpiar el filtro", days: 10 }],
    warrantiesExpiring: [{ id: "i1", name: "Heladera", days: 20 }],
    repairsOpen: 1,
  },
  fun: { sinceLastFun: 40, doneLast90: 2, wishes: 3, recommendation: { id: "e1", title: "Caminata", day: null }, liked: ["aire libre"] },
  learning: { skills: [{ id: "s1", title: "Electrónica", daysSince: 20, status: "active" }], dueCards: 25 },
  money: { savings: [{ id: "sv1", title: "Fondo de emergencia", status: "active", pace: "behind", perMonth: 50000 }], unusual: 0 },
  trips: [{ id: "t1", title: "Bariloche", daysUntil: 40, toSaveMonthly: 150000, over: 0 }],
  postponed: [
    { title: "Hacer la declaración", count: 5 },
    { title: "Ordenar el placard", count: 3 },
  ],
  journal: { entries30: 15, streak: 4 },
};

describe("vida inteligente · perfil", () => {
  it("cada hecho tiene evidencia, confianza y dominio; nada se afirma sin mínimo de datos", () => {
    const f = deriveFacts(full);
    const keys = f.map((x) => x.key);
    expect(keys).toContain("health.sleep_avg");
    expect(keys).toContain("habit.solid.leer");
    expect(keys).toContain("plan.postpones");
    expect(keys).toContain("journal.writer");
    expect(f.every((x) => x.evidence.length > 0 && x.confidence > 0 && x.confidence <= 100)).toBe(true);
    // Pocas noches: no afirma el sueño
    expect(deriveFacts({ ...full, health: { ...(full.health as NonNullable<LifeSnapshot["health"]>), sleepDays: 6 } }).map((x) => x.key)).not.toContain(
      "health.sleep_avg",
    );
  });
  it("un módulo apagado no aporta nada", () => {
    const off = { ...full, enabled: { ...all, health: false, habits: false } };
    const keys = deriveFacts(off).map((x) => x.key);
    expect(keys).not.toContain("health.sleep_avg");
    expect(keys.some((k) => k.startsWith("habit."))).toBe(false);
    expect(scanOpportunities(off).some((o) => o.domain === "health" || o.domain === "habits")).toBe(false);
    expect(balanceDims(off).some((d) => d.dim === "sleep" || d.dim === "habits")).toBe(false);
  });
});

describe("vida inteligente · oportunidades", () => {
  it("incluye descansar y soltar, con todos los campos, ordenadas por prioridad", () => {
    const o = scanOpportunities(full);
    const kinds = new Set(o.map((x) => x.kind));
    expect(kinds).toEqual(new Set(["do", "rest", "letgo"]));
    expect(o[0]?.key).toBe("rest.week_overloaded");
    for (const x of o) {
      expect(x.reason && x.benefit && x.next.href.startsWith("/vida")).toBeTruthy();
      expect(["low", "medium", "high"]).toContain(x.effort);
    }
    for (let i = 1; i < o.length; i++) expect((o[i - 1] as { priority: number }).priority).toBeGreaterThanOrEqual((o[i] as { priority: number }).priority);
    expect(o.find((x) => x.key === "letgo.goal.g1")?.title).toBe("¿Seguís queriendo «Aprender alemán»?");
    expect(o.find((x) => x.key === "do.trip_save.t1")?.cost).toBe("$ 150.000 por mes");
  });
});

describe("vida inteligente · equilibrio", () => {
  it("puntúa solo lo que tiene datos y pondera", () => {
    const dims = balanceDims(full);
    const by = Object.fromEntries(dims.map((d) => [d.dim, d.score]));
    expect(by.rest).toBe(42); // 100 - 3/7*100 - 15
    expect(by.sleep).toBe(61); // 100 - 1.3*30
    expect(by.relationships).toBe(50);
    expect(by.home).toBe(60);
    const s = balanceScore(dims);
    expect(s.score).not.toBeNull();
    expect(s.used).toBe(dims.filter((d) => d.score !== null).length);
    const only = balanceScore(dims, { rest: 3, sleep: 0 });
    expect(only.score).not.toBe(s.score);
    expect(balanceScore(dims.slice(0, 2)).score).toBeNull(); // con menos de 3 no hay general
  });
});

describe("vida inteligente · briefing y revisión semanal", () => {
  const input = {
    today,
    enabled: all,
    home: {
      maintenance: [{ id: "m1", title: "Limpiar filtro del aire", due: { status: "overdue", text: "Atrasado 3 días" } }],
      warranties: [{ id: "i1", name: "Heladera", warranty: { text: "La garantía vence en 20 días" } }],
    },
    experiences: { soon: [{ id: "e1", title: "Asado con amigos", plannedOn: today }], nextTrip: { id: "t1", title: "Bariloche", daysUntil: 12 } },
    health: { checkups: [{ id: "c1", title: "Dentista", dueOn: "2026-12-10" }] },
    opportunity: { key: "do.warranty.i1", title: "Revisá la heladera", reason: "Garantía", next: { href: "/vida/hogar" } },
  };

  it("briefing: junta lo de hoy, sin repetir la oportunidad que ya está y con tope de 6", () => {
    const b = buildBriefing(input);
    expect(b.map((x) => x.key)).toEqual(["health.c1", "exp.e1", "trip.t1", "home.m.m1", "home.w.i1"]);
    expect(b[0]?.detail).toBe("En 2 días");
    expect(b[1]?.detail).toBe("Hoy");
    expect(b[2]?.detail).toBe("Faltan 12 días para el viaje");
  });

  it("briefing: respeta los módulos apagados", () => {
    const b = buildBriefing({ ...input, enabled: { ...all, health: false, home: false }, opportunity: { ...input.opportunity, key: "rest.fun_gap" } });
    expect(b.map((x) => x.domain)).toEqual(["experiences", "experiences", "opportunity"]);
  });

  it("revisión semanal: sin datos no inventa logros; con datos, logros, alertas y una pregunta", () => {
    const none = weeklyLifeReview(empty, { strongest: null, weakest: null });
    expect(none.wins).toEqual([]);
    expect(none.attention).toEqual([]);
    const r = weeklyLifeReview(full, { strongest: "habits", weakest: "sleep" });
    expect(r.wins).toContain("Sostuviste «Leer» en el último mes.");
    expect(r.attention).toContain("2 hábitos casi no se cumplen: quizás sean demasiados a la vez.");
    expect(r.attention.some((a) => a.includes("sobrecargados"))).toBe(true);
    expect(r.question).toBe("¿Qué cambiarías a la noche para dormir un poco más?");
  });
});
