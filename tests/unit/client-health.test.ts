import { HEALTH_RULES, type HealthSignals, healthLevelOf, scoreHealth } from "@agencyos/modules/crm/health";
import { describe, expect, it } from "vitest";

const TODAY = "2026-12-03";

const base = (over: Partial<HealthSignals> = {}): HealthSignals => ({
  clientId: "c1",
  createdOn: "2026-01-10",
  lastConversationOn: "2026-11-30",
  overdue: [],
  lastScore: null,
  projects: [],
  deliverables: [],
  sites: [],
  domains: [],
  pausedRetainers: [],
  ...over,
});

describe("salud de clientes", () => {
  it("un cliente al día queda sano con 100 y sin motivos", () => {
    const h = scoreHealth(base({ lastScore: { score: 10, on: "2026-10-01" } }), TODAY);
    expect(h.score).toBe(100);
    expect(h.level).toBe("healthy");
    expect(h.reasons).toEqual([]);
    expect(h.good).toContain("Hablaron hace 3 días");
    expect(h.good).toContain("Puso 10/10 en la encuesta");
  });

  it("niveles: sana desde 75, atención desde 50, en riesgo debajo", () => {
    expect(healthLevelOf(100)).toBe("healthy");
    expect(healthLevelOf(HEALTH_RULES.healthyFrom)).toBe("healthy");
    expect(healthLevelOf(74)).toBe("attention");
    expect(healthLevelOf(50)).toBe("attention");
    expect(healthLevelOf(49)).toBe("risk");
    expect(healthLevelOf(0)).toBe("risk");
  });

  it("sin conversaciones: recién se penaliza a las 3 semanas del alta", () => {
    expect(scoreHealth(base({ lastConversationOn: null, createdOn: "2026-11-20" }), TODAY).score).toBe(100);
    const h = scoreHealth(base({ lastConversationOn: null, createdOn: "2026-10-01" }), TODAY);
    expect(h.score).toBe(85);
    expect(h.reasons[0]).toMatchObject({ area: "contact", text: "Sin conversaciones registradas", href: "/crm/clientes/c1/interacciones" });
  });

  it("silencio: más de 30 días resta 12, más de 60 resta 25", () => {
    expect(scoreHealth(base({ lastConversationOn: "2026-10-20" }), TODAY)).toMatchObject({ score: 88 });
    const h = scoreHealth(base({ lastConversationOn: "2026-09-01" }), TODAY);
    expect(h.score).toBe(75);
    expect(h.reasons[0]?.text).toBe("Hace 93 días que no hablan");
  });

  it("cobros vencidos: 20 (o 30 si pasó más de un mes), con tope de 30 entre monedas", () => {
    const one = scoreHealth(base({ overdue: [{ currency: "ARS", amount: "85000.00", oldestDue: "2026-11-25" }] }), TODAY);
    expect(one.score).toBe(80);
    expect(one.reasons[0]).toMatchObject({ area: "money", href: "/crm/clientes/c1/dinero?responder=pago", action: "Mandale un recordatorio de pago" });
    expect(one.reasons[0]?.text).toMatch(/^Debe \$\s?85\.000 vencido hace 8 días$/);
    const both = scoreHealth(
      base({
        overdue: [
          { currency: "ARS", amount: "85000.00", oldestDue: "2026-10-01" },
          { currency: "USD", amount: "300.00", oldestDue: "2026-11-30" },
        ],
      }),
      TODAY,
    );
    expect(both.score).toBe(70);
    expect(both.reasons.filter((r) => r.area === "money")).toHaveLength(1);
  });

  it("encuesta: detractor resta 25, neutral 8, promotor suma a lo bueno; más de un año no cuenta", () => {
    expect(scoreHealth(base({ lastScore: { score: 5, on: "2026-11-01" } }), TODAY).score).toBe(75);
    expect(scoreHealth(base({ lastScore: { score: 8, on: "2026-11-01" } }), TODAY).score).toBe(92);
    expect(scoreHealth(base({ lastScore: { score: 2, on: "2025-10-01" } }), TODAY).score).toBe(100);
  });

  it("proyectos: bloqueado, sin movimiento y atrasado, con tope de 35", () => {
    const h = scoreHealth(
      base({
        projects: [
          { id: "p1", name: "Tienda", status: "blocked", targetDate: "2026-11-15", lastActivityOn: "2026-11-01" },
          { id: "p2", name: "Landing", status: "in_progress", targetDate: null, lastActivityOn: "2026-11-10" },
          { id: "p3", name: "Blog", status: "planning", targetDate: "2026-12-20", lastActivityOn: "2026-12-01" },
        ],
      }),
      TODAY,
    );
    const texts = h.reasons.map((r) => r.text);
    expect(texts).toContain("«Tienda» está bloqueado");
    expect(texts).toContain("«Tienda» atrasado (era para el 15/11)");
    expect(texts).toContain("«Landing» sin movimiento hace 23 días");
    expect(h.score).toBe(65);
    expect(h.reasons.find((r) => r.text.startsWith("«Tienda» está"))?.href).toBe("/proyectos/p1");
    // Un proyecto en pausa no se marca atrasado
    const paused = scoreHealth(
      base({ projects: [{ id: "p4", name: "App", status: "paused", targetDate: "2026-01-01", lastActivityOn: "2026-01-01" }] }),
      TODAY,
    );
    expect(paused.score).toBe(100);
  });

  it("entregas vencidas y cambios pedidos", () => {
    const h = scoreHealth(
      base({
        deliverables: [
          { id: "d1", projectId: "p1", title: "Diseño home", status: "pending", dueDate: "2026-11-28" },
          { id: "d2", projectId: "p1", title: "Logo", status: "changes_requested", dueDate: null },
        ],
      }),
      TODAY,
    );
    expect(h.reasons.map((r) => r.text)).toEqual(["Entrega «Diseño home» vencida hace 5 días", "Pidió cambios en «Logo»"]);
    expect(h.score).toBe(87);
  });

  it("sitio caído, certificado y dominio por vencer (el dominio con renovación automática no cuenta)", () => {
    const h = scoreHealth(
      base({
        sites: [{ id: "s1", name: "laespiga.com.ar", down: true, sslExpiresOn: "2026-12-10" }],
        domains: [
          { id: "m1", name: "laespiga.com.ar", expiresOn: "2026-12-20", autoRenew: false },
          { id: "m2", name: "otra.com", expiresOn: "2026-12-05", autoRenew: true },
        ],
      }),
      TODAY,
    );
    const texts = h.reasons.map((r) => r.text);
    expect(texts[0]).toBe("laespiga.com.ar está caído");
    expect(texts).toContain("El certificado de laespiga.com.ar vence el 10/12");
    expect(texts).toContain("El dominio laespiga.com.ar vence el 20/12");
    expect(texts.some((t) => t.includes("otra.com"))).toBe(false);
    expect(h.score).toBe(70);
  });

  it("todo junto no baja de 0 y queda en riesgo, con lo más grave primero", () => {
    const h = scoreHealth(
      base({
        lastConversationOn: "2026-08-01",
        overdue: [{ currency: "ARS", amount: "500000.00", oldestDue: "2026-09-01" }],
        lastScore: { score: 3, on: "2026-11-01" },
        projects: [{ id: "p1", name: "Tienda", status: "blocked", targetDate: "2026-10-01", lastActivityOn: "2026-10-01" }],
        sites: [{ id: "s1", name: "tienda.com", down: true, sslExpiresOn: "2026-11-01" }],
        pausedRetainers: [{ id: "r1", concept: "Mantenimiento" }],
      }),
      TODAY,
    );
    expect(h.score).toBe(0);
    expect(h.level).toBe("risk");
    expect(h.reasons[0]?.points).toBeGreaterThanOrEqual(h.reasons.at(-1)?.points ?? 0);
    expect(h.reasons.map((r) => r.area)).toEqual(expect.arrayContaining(["contact", "money", "satisfaction", "projects", "sites", "retainer"]));
  });
});
