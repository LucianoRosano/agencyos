import { addDays } from "@agencyos/core";
import { type DaySignal, decisionCalibration, moodPatterns, parseTags, promptFor, REFLECTION_PROMPTS } from "@agencyos/core/lifejournal";
import { describe, expect, it } from "vitest";

const today = "2026-06-30";
const sig = (i: number, over: Partial<DaySignal> = {}): DaySignal => ({
  day: addDays(today, -i),
  mood: 3,
  energy: null,
  habitsDone: [],
  habitsDue: [],
  prioritiesDone: null,
  focusMinutes: 0,
  tags: [],
  ...over,
});

describe("preguntas y etiquetas", () => {
  it("la pregunta del día es estable y cambia con el día", () => {
    expect(promptFor("2026-06-30")).toBe(promptFor("2026-06-30"));
    expect(promptFor("2026-06-30")).not.toBe(promptFor("2026-07-01"));
    expect(REFLECTION_PROMPTS).toContain(promptFor("2030-01-01"));
  });
  it("etiquetas limpias, sin repetidos y con tope", () => {
    expect(parseTags("Trabajo, familia ,trabajo, #gym")).toEqual(["trabajo", "familia", "gym"]);
    expect(parseTags(Array.from({ length: 12 }, (_, i) => `t${i}`))).toHaveLength(8);
    expect(parseTags("")).toEqual([]);
  });
});

describe("patrones", () => {
  it("con menos de 14 días no inventa nada", () => {
    const r = moodPatterns(
      Array.from({ length: 10 }, (_, i) => sig(i)),
      today,
    );
    expect(r.enough).toBe(false);
    expect(r.n).toBe(10);
    expect(r.insights).toEqual([]);
    expect(r.habits).toEqual([]);
  });

  it("detecta la asociación entre un hábito y el ánimo, solo en días en que tocaba", () => {
    const days = Array.from({ length: 20 }, (_, i) => {
      const did = i % 2 === 0;
      return sig(i, { mood: did ? 4 : 2, habitsDue: ["Caminar"], habitsDone: did ? ["Caminar"] : [] });
    });
    // Días en que el hábito no tocaba: no cuentan como «no lo hiciste»
    days.push(sig(25, { mood: 5 }), sig(26, { mood: 5 }));
    const r = moodPatterns(days, today);
    expect(r.enough).toBe(true);
    expect(r.habits[0]).toMatchObject({ label: "Caminar", withAvg: 4, withoutAvg: 2, nWith: 10, nWithout: 10, diff: 2 });
    expect(r.insights.some((t) => t.includes("«Caminar»"))).toBe(true);
  });

  it("ignora diferencias chicas y grupos de menos de 5 días", () => {
    const days = Array.from({ length: 20 }, (_, i) =>
      sig(i, { mood: i % 2 ? 3 : 3.2, tags: i < 3 ? ["viaje"] : [], habitsDue: ["Leer"], habitsDone: i % 2 ? ["Leer"] : [] }),
    );
    const r = moodPatterns(days, today);
    expect(r.habits).toEqual([]);
    expect(r.tags).toEqual([]);
    expect(r.insights[0]).toMatch(/ninguna diferencia clara/);
  });

  it("tendencia: últimas dos semanas contra las dos anteriores", () => {
    const days = Array.from({ length: 28 }, (_, i) => sig(i, { mood: i < 14 ? 2 : 4 }));
    const r = moodPatterns(days, today);
    expect(r.trend).toEqual({ recent: 2, previous: 4, diff: -2 });
    expect(r.insights[0]).toMatch(/bajó/);
  });
});

describe("calibración de decisiones", () => {
  it("necesita 5 revisadas", () => {
    expect(decisionCalibration([{ confidence: 5, outcomeRating: 1 }]).enough).toBe(false);
  });
  it("avisa si la seguridad no se corresponde con los resultados", () => {
    const c = decisionCalibration([
      { confidence: 5, outcomeRating: 2 },
      { confidence: 4, outcomeRating: 1 },
      { confidence: 5, outcomeRating: 2 },
      { confidence: 2, outcomeRating: 4 },
      { confidence: 3, outcomeRating: 3 },
    ]);
    expect(c.enough).toBe(true);
    if (c.enough) {
      expect(c.sure).toBe(3);
      expect(c.sureAvg).toBe(1.7);
      expect(c.insight).toMatch(/muy seguro/);
    }
  });
});
