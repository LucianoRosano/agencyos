import { addDays } from "@agencyos/core";
import { daysUntil, goodDays, monthlyToSave, recommendExperiences, sinceLastFun, tasteProfile, tripBudget, tripDays } from "@agencyos/core/experiences";
import { describe, expect, it } from "vitest";

const today = "2026-12-08"; // martes

describe("experiencias · gustos", () => {
  it("con menos de 3 puntuados no afirma nada", () => {
    const t = tasteProfile([
      { kind: "food", rating: 5, cost: null, doneOn: today },
      { kind: "food", rating: 5, cost: null, doneOn: today },
    ]);
    expect(t.enough).toBe(false);
    expect(t.liked).toEqual([]);
  });
  it("detecta lo que te gusta y lo que no, con al menos 2 por tipo", () => {
    const t = tasteProfile([
      { kind: "outdoors", rating: 5, cost: 0, doneOn: today },
      { kind: "outdoors", rating: 4, cost: 0, doneOn: today },
      { kind: "show", rating: 2, cost: 1, doneOn: today },
      { kind: "show", rating: 2, cost: 1, doneOn: today },
      { kind: "culture", rating: 5, cost: 1, doneOn: today },
      { kind: "food", rating: null, cost: 1, doneOn: today },
    ]);
    expect(t.rated).toBe(5);
    expect(t.liked.map((k) => k.kind)).toEqual(["outdoors"]);
    expect(t.disliked.map((k) => k.kind)).toEqual(["show"]);
  });
});

describe("experiencias · recomendaciones", () => {
  const days = [
    { day: today, freeMinutes: 60, isRest: false, level: "lleno" },
    { day: addDays(today, 3), freeMinutes: 300, isRest: false, level: "liviano" },
    { day: addDays(today, 5), freeMinutes: 600, isRest: true, level: "liviano" },
  ];
  const taste = tasteProfile([
    { kind: "outdoors", rating: 5, cost: 0, doneOn: today },
    { kind: "outdoors", rating: 5, cost: 0, doneOn: today },
    { kind: "show", rating: 1, cost: 1, doneOn: today },
  ]);
  it("prioriza lo que entra en un día libre, en la plata y en tus gustos; deja afuera lo caro", () => {
    const r = recommendExperiences(
      [
        { id: "a", title: "Caminata", kind: "outdoors", cost: 0, durationMinutes: 240, createdOn: addDays(today, -90) },
        { id: "b", title: "Recital", kind: "show", cost: 80000, durationMinutes: 180, createdOn: today },
        { id: "c", title: "Museo", kind: "culture", cost: 5000, durationMinutes: 120, createdOn: today },
        { id: "d", title: "Escapada larga", kind: "getaway", cost: 10000, durationMinutes: 480, createdOn: today },
      ],
      { days, today, leisureLeft: 20000, taste },
    );
    expect(r.map((x) => x.id)).toEqual(["a", "d", "c"]);
    expect(r[0]?.reasons).toContain("Es del tipo de cosas que más disfrutaste");
    expect(r[0]?.reasons).toContain("Lo tenés anotado hace 90 días");
    expect(r[1]?.day).toBe(addDays(today, 5)); // el día entero solo entra el día de descanso
    expect(r.find((x) => x.id === "b")).toBeUndefined();
  });
  it("sin plata cargada no filtra por precio, y sin días buenos no inventa un día", () => {
    const r = recommendExperiences([{ id: "c", title: "Museo", kind: "culture", cost: 5000, durationMinutes: 120, createdOn: today }], {
      days: [],
      today,
      leisureLeft: null,
      taste: tasteProfile([]),
    });
    expect(r).toEqual([]);
    const free = recommendExperiences([{ id: "f", title: "Plaza", kind: "outdoors", cost: 0, durationMinutes: null, createdOn: today }], {
      days: [],
      today,
      leisureLeft: null,
      taste: tasteProfile([]),
    });
    expect(free[0]).toMatchObject({ id: "f", day: null, reasons: ["Es gratis"] });
  });
  it("días buenos: livianos o de descanso con al menos 2 h", () => {
    expect(goodDays(days, today).map((d) => d.day)).toEqual([addDays(today, 3), addDays(today, 5)]);
  });
  it("cuánto hace que no hacés algo que disfrutes", () => {
    expect(sinceLastFun([], today)).toBeNull();
    expect(sinceLastFun([{ kind: "food", rating: 4, cost: null, doneOn: addDays(today, -12) }], today)).toBe(12);
  });
});

describe("experiencias · viajes", () => {
  it("presupuesto por rubro, pagado, pendiente, desvío y por día", () => {
    const b = tripBudget(
      [
        { id: "1", concept: "Micro", kind: "transport", amount: "60000", paid: true },
        { id: "2", concept: "Cabaña", kind: "lodging", amount: "150000.50", paid: false },
        { id: "3", concept: "Comidas", kind: "food", amount: "90000", paid: false },
      ],
      250000,
      "2027-01-10",
      "2027-01-14",
    );
    expect(b).toMatchObject({ total: 300000.5, paid: 60000, pending: 240000.5, days: 5, perDay: 60000.1, left: -50000.5, over: 50000.5 });
    expect(b.byKind.lodging).toBe(150000.5);
  });
  it("días que faltan, ahorro por mes e itinerario", () => {
    expect(daysUntil("2027-01-10", today)).toBe(33);
    expect(daysUntil("2026-12-01", today)).toBeNull();
    expect(monthlyToSave(240000, "2027-01-10", today)).toBe(120000);
    expect(monthlyToSave(0, "2027-01-10", today)).toBeNull();
    expect(tripDays("2027-01-10", "2027-01-12")).toEqual(["2027-01-10", "2027-01-11", "2027-01-12"]);
    expect(tripDays("2027-01-12", "2027-01-10")).toEqual([]);
  });
});
