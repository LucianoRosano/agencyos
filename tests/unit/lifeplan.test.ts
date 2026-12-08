import {
  type AgendaItem,
  DEFAULT_LIFE_PREFS,
  dayLoad,
  expandEvents,
  feedbackFactor,
  findConflicts,
  freeSlots,
  mondayOf,
  type PlanTask,
  parseLifePrefs,
  planWeek,
  postponedReport,
  suggestPriorities,
  timeBreakdown,
  toHHMM,
  toMin,
} from "@agencyos/core/lifeplan";
import { describe, expect, it } from "vitest";

const item = (id: string, day: string, start: string | null, end: string | null, extra: Partial<AgendaItem> = {}): AgendaItem => ({
  id,
  title: id,
  day,
  start,
  end,
  kind: "personal",
  source: "event",
  ...extra,
});
const task = (id: string, extra: Partial<PlanTask> = {}): PlanTask => ({
  id,
  title: id,
  priority: 3,
  dueDate: null,
  estimateMinutes: null,
  postponeCount: 0,
  spaceKind: "personal",
  ...extra,
});

describe("horas y preferencias", () => {
  it("convierte horas", () => {
    expect(toMin("09:30")).toBe(570);
    expect(toHHMM(570)).toBe("09:30");
    expect(toHHMM(-5)).toBe("00:00");
  });
  it("las preferencias rotas vuelven a las de siempre", () => {
    expect(parseLifePrefs(null)).toEqual(DEFAULT_LIFE_PREFS);
    expect(parseLifePrefs({ dayStart: "25:00" })).toEqual(DEFAULT_LIFE_PREFS);
    expect(parseLifePrefs({ dayStart: "07:00", maxPriorities: "2" })).toMatchObject({ dayStart: "07:00", maxPriorities: 2, dayEnd: "22:00" });
    // Un día de menos de 4 horas no es un día.
    expect(parseLifePrefs({ dayStart: "20:00", dayEnd: "22:00" })).toEqual(DEFAULT_LIFE_PREFS);
  });
});

describe("agenda", () => {
  it("expande repeticiones hasta la fecha límite", () => {
    const evs = expandEvents(
      [
        { id: "a", title: "Inglés", day: "2026-12-01", startTime: "18:00", endTime: "19:30", kind: "study", repeat: "weekly", repeatUntil: "2026-12-20" },
        { id: "b", title: "Dentista", day: "2026-12-09", startTime: "10:00", endTime: null, kind: "health", repeat: "none", repeatUntil: null },
        { id: "c", title: "Pago", day: "2026-11-15", startTime: null, endTime: null, kind: "errand", repeat: "monthly", repeatUntil: null },
      ],
      "2026-12-07",
      "2026-12-31",
    );
    expect(evs.filter((e) => e.title === "Inglés").map((e) => e.day)).toEqual(["2026-12-08", "2026-12-15"]);
    expect(evs.find((e) => e.title === "Dentista")?.day).toBe("2026-12-09");
    expect(evs.filter((e) => e.title === "Pago").map((e) => e.day)).toEqual(["2026-12-15"]);
  });

  it("detecta choques y no cuenta los de todo el día", () => {
    const c = findConflicts([
      item("a", "2026-12-08", "10:00", "11:00"),
      item("b", "2026-12-08", "10:30", null),
      item("c", "2026-12-08", null, null),
      item("d", "2026-12-09", "10:00", "11:00"),
    ]);
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ minutes: 30 });
  });

  it("encuentra huecos con margen entre compromisos", () => {
    const prefs = { ...DEFAULT_LIFE_PREFS, dayStart: "08:00", dayEnd: "14:00", bufferMinutes: 15 };
    const s = freeSlots([item("a", "d", "09:00", "10:00"), item("b", "d", "10:30", "12:00")], prefs);
    // 08:00–08:45, (10:15–10:15 no entra), 12:15–14:00
    expect(s.map((x) => `${x.start}-${x.end}`)).toEqual(["08:00-08:45", "12:15-14:00"]);
    expect(freeSlots([], prefs, { fromMin: toMin("13:45") })).toEqual([]);
  });
});

describe("carga y prioridades", () => {
  it("mide la carga con la capacidad real del día", () => {
    const prefs = { ...DEFAULT_LIFE_PREFS, dayStart: "08:00", dayEnd: "18:00" }; // 600 min, capacidad 510
    expect(dayLoad([], [], prefs).level).toBe("liviano");
    const busy = dayLoad([item("a", "d", "08:00", "13:00")], [task("t", { estimateMinutes: 240 })], prefs);
    expect(busy.committedMinutes).toBe(300);
    expect(busy.level).toBe("sobrecargado");
    expect(busy.freeMinutes).toBe(0);
  });

  it("sugiere prioridades con sus motivos", () => {
    const day = "2026-12-08";
    const s = suggestPriorities(
      [
        task("vencida", { dueDate: "2026-12-05" }),
        task("hoy", { dueDate: day }),
        task("urgente", { priority: 1 }),
        task("sin apuro"),
        task("estudiar", { spaceKind: "study" }),
      ],
      day,
      { max: 3, assessments: [{ title: "Parcial de Álgebra", date: "2026-12-12" }] },
    );
    expect(s.map((x) => x.taskId)).toEqual(["vencida", "urgente", "hoy"]);
    expect(s[0]?.reasons[0]?.text).toBe("Venció hace 3 días");
    // Sin ningún motivo, no se sugiere (no se rellena por rellenar).
    expect(suggestPriorities([task("sin apuro")], day, { max: 3 })).toEqual([]);
    expect(
      suggestPriorities([task("estudiar", { spaceKind: "study" })], day, { max: 3, assessments: [{ title: "Parcial", date: "2026-12-12" }] })[0]?.reasons[0]
        ?.text,
    ).toContain("4 días");
  });

  it("aprende de lo que aceptás, con tope y sin saltos por pocas respuestas", () => {
    expect(feedbackFactor(undefined, "urgent")).toBe(1);
    expect(feedbackFactor({ urgent: { accepted: 1, dismissed: 0 } }, "urgent")).toBeCloseTo(1.12, 2);
    expect(feedbackFactor({ urgent: { accepted: 100, dismissed: 0 } }, "urgent")).toBeLessThanOrEqual(1.3);
    expect(feedbackFactor({ urgent: { accepted: 0, dismissed: 100 } }, "urgent")).toBeGreaterThanOrEqual(0.7);
  });

  it("las postergadas reciben un consejo que no es «esforzate más»", () => {
    const r = postponedReport([task("a", { postponeCount: 6 }), task("b", { postponeCount: 2, estimateMinutes: 120 }), task("c", { postponeCount: 1 })]);
    expect(r.map((x) => x.id)).toEqual(["a", "b"]);
    expect(r[0]?.advice).toContain("Soltarla");
    expect(r[1]?.advice).toContain("15 minutos");
  });
});

describe("semana", () => {
  it("sugiere mover tareas de un día que no entra a uno liviano y cuida el descanso", () => {
    const prefs = { ...DEFAULT_LIFE_PREFS, dayStart: "08:00", dayEnd: "18:00", restDays: [0] };
    const monday = mondayOf("2026-12-09");
    expect(monday).toBe("2026-12-07");
    const days = Array.from({ length: 7 }, (_, i) => {
      const day = new Date(Date.UTC(2026, 11, 7 + i)).toISOString().slice(0, 10);
      if (i === 2)
        return {
          day,
          items: [item("reunión", day, "08:00", "15:00", { kind: "work" })],
          tasks: [task("baja", { dueDate: day, priority: 4, estimateMinutes: 90 }), task("p1", { dueDate: day, priority: 1, estimateMinutes: 60 })],
        };
      if (i === 6) return { day, items: [], tasks: [task("domingo", { dueDate: day })] };
      return { day, items: [], tasks: [] };
    });
    const w = planWeek(days, prefs, "2026-12-07");
    const wed = w.days.find((d) => d.day === "2026-12-09");
    expect(wed?.load.level).toBe("sobrecargado");
    // Mueve la de baja prioridad, nunca la urgente, y nunca al domingo de descanso.
    expect(w.moves.map((m) => m.taskId)).toEqual(["baja"]);
    expect(w.moves[0]?.to).not.toBe("2026-12-13");
    expect(w.days.find((d) => d.day === "2026-12-13")?.restBroken).toBe(true);
    expect(w.advice.join(" ")).toContain("descanso");
  });
});

describe("tiempo", () => {
  it("reparte el tiempo de las últimas 4 semanas y lo compara", () => {
    const r = timeBreakdown(
      [
        { date: "2026-12-07", minutes: 120, spaceKind: "agency", label: "Tienda" },
        { date: "2026-12-01", minutes: 60, spaceKind: "study", label: "Álgebra" },
        { date: "2026-11-01", minutes: 30, spaceKind: "agency", label: "Tienda" },
        { date: "2026-08-01", minutes: 999, spaceKind: "agency", label: "Viejo" },
      ],
      "2026-12-08",
    );
    expect(r.totalMinutes).toBe(180);
    expect(r.previousMinutes).toBe(30);
    expect(r.top[0]).toMatchObject({ label: "Tienda", minutes: 120, change: 90 });
    expect(r.top.find((x) => x.label === "Álgebra")?.change).toBeNull();
    expect(r.spaces[0]).toMatchObject({ kind: "agency" });
  });
});
