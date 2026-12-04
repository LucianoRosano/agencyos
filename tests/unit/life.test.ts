import {
  addDays,
  budgetStatus,
  contactDueIn,
  goalProgress,
  type HabitDef,
  habitScheduleText,
  habitStats,
  nextBirthday,
  weekStart,
  wheelSummary,
} from "@agencyos/core";
import { describe, expect, it } from "vitest";

const today = "2026-12-04"; // viernes
const daily: HabitDef = { kind: "check", target: null, schedule: "daily", days: [], timesPerWeek: null, startDate: "2026-10-01" };
const logs = (days: number[], value = 1) => days.map((d) => ({ day: addDays(today, -d), value }));

describe("hábitos", () => {
  it("racha diaria: hoy sin marcar no la corta; un día salteado sí", () => {
    const s = habitStats(daily, logs([1, 2, 3, 5, 6]), today);
    expect(s.doneToday).toBe(false);
    expect(s.streak).toBe(3);
    expect(s.best).toBe(3);
    expect(s.unit).toBe("días");
    const s2 = habitStats(daily, logs([0, 1, 2, 3, 5, 6]), today);
    expect(s2.streak).toBe(4);
    expect(s2.doneToday).toBe(true);
    expect(s2.heat).toHaveLength(84);
    expect(s2.heat.at(-1)).toMatchObject({ day: today, done: true });
  });

  it("ciertos días: los que no tocan no cortan la racha", () => {
    const weekdays: HabitDef = { ...daily, schedule: "days", days: [1, 2, 3, 4, 5] };
    // Viernes 4, jueves 3, miércoles 2, martes 1, lunes 30/11; sábado y domingo no tocan; viernes 27/11
    const s = habitStats(weekdays, logs([0, 1, 2, 3, 4, 7]), today);
    expect(s.streak).toBe(6);
    expect(habitScheduleText(weekdays)).toBe("De lunes a viernes");
    expect(habitScheduleText({ ...weekdays, days: [0, 6] })).toBe("Fines de semana");
  });

  it("cantidad con meta: solo cuenta si llega", () => {
    const water: HabitDef = { ...daily, kind: "count", target: 8 };
    const s = habitStats(water, [...logs([1], 8), ...logs([2], 5), ...logs([0], 3)], today);
    expect(s.doneToday).toBe(false);
    expect(s.todayValue).toBe(3);
    expect(s.streak).toBe(1);
  });

  it("veces por semana: racha en semanas y cumplimiento", () => {
    const gym: HabitDef = { ...daily, schedule: "weekly", timesPerWeek: 3 };
    // Esta semana (desde el lunes 30/11): 2 veces; las 2 anteriores: 3 cada una.
    const s = habitStats(gym, logs([1, 3, 7, 8, 10, 14, 16, 17]), today);
    expect(weekStart(today)).toBe("2026-11-30");
    expect(s.unit).toBe("semanas");
    expect(s.weekCount).toBe(2);
    expect(s.streak).toBe(2);
    expect(s.rate30).toBeCloseTo(8 / 12, 5);
  });

  it("en pausa no toca", () => {
    const s = habitStats({ ...daily, paused: true }, [], today);
    expect(s.dueToday).toBe(false);
    expect(s.rate30).toBeNull();
  });
});

describe("personas", () => {
  it("próximo cumpleaños con edad y 29 de febrero", () => {
    expect(nextBirthday({ birthDay: 10, birthMonth: 12, birthYear: 1990 }, today)).toEqual({ date: "2026-12-10", inDays: 6, turning: 36 });
    expect(nextBirthday({ birthDay: 1, birthMonth: 3, birthYear: null }, today)).toEqual({ date: "2027-03-01", inDays: 87, turning: null });
    expect(nextBirthday({ birthDay: 29, birthMonth: 2 }, today)?.date).toBe("2027-02-28");
    expect(nextBirthday({ birthDay: 4, birthMonth: 12 }, today)?.inDays).toBe(0);
    expect(nextBirthday({ birthDay: null, birthMonth: null }, today)).toBeNull();
  });

  it("cada cuánto hablar", () => {
    expect(contactDueIn({ contactEveryDays: 14, lastContactOn: addDays(today, -20) }, today)).toBe(-6);
    expect(contactDueIn({ contactEveryDays: 14, lastContactOn: null }, today)).toBe(0);
    expect(contactDueIn({ contactEveryDays: null, lastContactOn: null }, today)).toBeNull();
  });
});

describe("metas, presupuesto y rueda", () => {
  it("avance por número (también cuando el objetivo es bajar) y por pasos, con ritmo", () => {
    const save = goalProgress(
      { startValue: 0, targetValue: 3000, currentValue: 1500, steps: [], dueDate: "2026-12-31", startedOn: "2026-01-01", unit: "US$" },
      "2026-07-01",
    );
    expect(save.pct).toBeCloseTo(0.5);
    expect(save.onTrack).toBe(true);
    expect(save.text).toBe("1.500 US$ de 3.000 US$");
    const weight = goalProgress({ startValue: 85, targetValue: 80, currentValue: 84, steps: [], dueDate: null, startedOn: today }, today);
    expect(weight.pct).toBeCloseTo(0.2);
    const steps = goalProgress(
      { startValue: null, targetValue: null, currentValue: null, steps: [{ done: true }, { done: false }], dueDate: "2026-12-31", startedOn: "2026-01-01" },
      "2026-12-20",
    );
    expect(steps.text).toBe("1 de 2 pasos");
    expect(steps.onTrack).toBe(false);
  });

  it("presupuesto: bien, a este ritmo te pasás y pasado", () => {
    expect(budgetStatus(100000, 10000, "2026-12-10").tone).toBe("ok");
    const fast = budgetStatus(100000, 60000, "2026-12-10");
    expect(fast.tone).toBe("warning");
    expect(fast.text).toMatch(/A este ritmo te pasás/);
    expect(budgetStatus(100000, 120000, "2026-12-20")).toMatchObject({ tone: "danger", left: -20000 });
  });

  it("rueda de la vida: promedio y áreas más bajas", () => {
    const w = wheelSummary({ health: 4, mind: 7, money: 4, work: 8 });
    expect(w.avg).toBeCloseTo(5.75);
    expect(w.lowest).toEqual(["health", "money"]);
    expect(w.highest).toEqual(["work"]);
    expect(wheelSummary({}).avg).toBeNull();
  });
});
