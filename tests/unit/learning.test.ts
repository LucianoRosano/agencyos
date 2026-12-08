import { examScore, isWeak, pickExam, repeatedMistakes, retention, scheduleCard, studyTips } from "@agencyos/core/learning";
import { describe, expect, it } from "vitest";

const today = "2026-06-10";
const fresh = { ease: 2.5, intervalDays: 0, reps: 0, lapses: 0 };

describe("repaso espaciado (SM-2)", () => {
  it("una tarjeta nueva: Bien → mañana, después 3 días, después intervalo × facilidad", () => {
    const a = scheduleCard(fresh, "good", today);
    expect(a).toMatchObject({ intervalDays: 1, reps: 1, dueOn: "2026-06-11", ease: 2.5 });
    const b = scheduleCard(a, "good", "2026-06-11");
    expect(b).toMatchObject({ intervalDays: 3, reps: 2, dueOn: "2026-06-14" });
    const c = scheduleCard(b, "good", "2026-06-14");
    expect(c.intervalDays).toBe(8); // 3 × 2,5 = 7,5 → 8
  });

  it("No me salió: vuelve mañana, cuenta el olvido, baja la facilidad sin pasar el piso", () => {
    const a = scheduleCard({ ease: 1.4, intervalDays: 20, reps: 5, lapses: 2 }, "again", today);
    expect(a).toMatchObject({ intervalDays: 1, reps: 0, lapses: 3, ease: 1.3, dueOn: "2026-06-11" });
    expect(isWeak(a)).toBe(true);
  });

  it("Fácil salta más lejos y sube la facilidad; Me costó apenas avanza", () => {
    expect(scheduleCard(fresh, "easy", today)).toMatchObject({ intervalDays: 4, ease: 2.65 });
    const hard = scheduleCard({ ease: 2.5, intervalDays: 10, reps: 3, lapses: 0 }, "hard", today);
    expect(hard).toMatchObject({ intervalDays: 12, ease: 2.35 });
  });

  it("con un examen cerca, el repaso queda antes del examen", () => {
    const r = scheduleCard({ ease: 2.5, intervalDays: 10, reps: 3, lapses: 0 }, "good", today, "2026-06-15");
    expect(r.dueOn).toBe("2026-06-14");
    // Si el examen es mañana, no se puede adelantar más: sigue la regla normal.
    expect(scheduleCard(fresh, "good", today, "2026-06-11").dueOn).toBe("2026-06-11");
  });

  it("nunca pasa de un año", () => {
    expect(scheduleCard({ ease: 3, intervalDays: 300, reps: 9, lapses: 0 }, "easy", today).intervalDays).toBe(365);
  });
});

describe("simulacros", () => {
  const cards = Array.from({ length: 20 }, (_, i) => ({ id: `c${i}`, lapses: i < 4 ? 4 - i : 0, ease: 2.5 }));
  it("misma semilla = mismas preguntas; la mitad entre las que más cuestan", () => {
    const a = pickExam(cards, 8, "seed");
    expect(a.map((c) => c.id)).toEqual(pickExam(cards, 8, "seed").map((c) => c.id));
    expect(a).toHaveLength(8);
    expect(new Set(a.map((c) => c.id)).size).toBe(8);
    for (const id of ["c0", "c1", "c2", "c3"]) expect(a.map((c) => c.id)).toContain(id);
  });
  it("no pide más preguntas de las que hay", () => {
    expect(pickExam(cards.slice(0, 3), 10, "x")).toHaveLength(3);
  });
  it("puntaje", () => {
    expect(examScore([{ correct: true }, { correct: false }, { correct: true }])).toBe(67);
    expect(examScore([])).toBeNull();
  });
});

describe("errores y qué repasar", () => {
  it("errores repetidos: 2 o más sin resolver con la misma causa y unidad", () => {
    const r = repeatedMistakes([
      { unitId: "u1", unitTitle: "Límites", cause: "calculo", occurredOn: "2026-06-01", resolved: false },
      { unitId: "u1", unitTitle: "Límites", cause: "calculo", occurredOn: "2026-06-05", resolved: false },
      { unitId: "u1", unitTitle: "Límites", cause: "calculo", occurredOn: "2026-06-06", resolved: true },
      { unitId: "u2", cause: "concepto", occurredOn: "2026-06-02", resolved: false },
    ]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ cause: "calculo", count: 2, last: "2026-06-05", unitTitle: "Límites" });
  });

  it("la retención necesita 10 respuestas", () => {
    const rv = Array.from({ length: 9 }, (_, i) => ({ unitId: null, correct: i % 2 === 0, day: today }));
    expect(retention(rv, today).pct).toBeNull();
    expect(retention([...rv, { unitId: null, correct: true, day: today }], today).pct).toBe(60);
  });

  it("qué repasar: vencidas, unidad floja (con 5 respuestas) y unidades sin empezar antes del examen", () => {
    const tips = studyTips({
      today,
      units: [
        { id: "u1", title: "Derivadas", status: "studying" },
        { id: "u2", title: "Integrales", status: "pending" },
      ],
      cards: [
        { unitId: "u1", dueOn: today, reps: 2, lapses: 0, ease: 2.5, suspended: false },
        { unitId: "u1", dueOn: "2026-06-20", reps: 0, lapses: 0, ease: 2.5, suspended: false },
      ],
      reviews: Array.from({ length: 6 }, (_, i) => ({ unitId: "u1", correct: i < 2, day: today })),
      repeated: [],
      nextExam: { date: "2026-06-20", title: "Parcial" },
    });
    expect(tips.map((t) => t.kind)).toEqual(["due", "unit", "exam"]);
    expect(tips[1]?.text).toContain("33 %");
    expect(tips[2]?.text).toContain("«Integrales»");
  });

  it("sin datos no inventa consejos", () => {
    expect(studyTips({ today, units: [], cards: [], reviews: [], repeated: [] })).toEqual([]);
  });
});
