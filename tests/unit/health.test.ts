import { addDays } from "@agencyos/core";
import { healthDays, healthTips, nextCheckup, parseDay, parseHealthCsv, parseMinutes, sleepVsPerformance, targetStatus, trendOf } from "@agencyos/core/health";
import { describe, expect, it } from "vitest";

const today = "2026-06-30";

describe("salud: días, tendencias y objetivos", () => {
  it("arma un día por fecha y toma el último dato de cada tipo", () => {
    const d = healthDays(
      [
        { day: today, kind: "sleep", value: 6, minutes: null, quality: 3 },
        { day: today, kind: "sleep", value: 7.5, minutes: null, quality: 4 },
        { day: today, kind: "workout", value: 5, minutes: 30, quality: 3 },
        { day: today, kind: "workout", value: null, minutes: 20, quality: null },
      ],
      addDays(today, -2),
      today,
    );
    expect(d).toHaveLength(3);
    expect(d[2]).toMatchObject({ sleep: 7.5, sleepQ: 4, workouts: 2, workoutMin: 50 });
    expect(d[0]?.sleep).toBeNull();
  });

  it("sin datos suficientes no hay tendencia; con datos, sube, baja o se mantiene", () => {
    expect(trendOf([7, 7, null]).direction).toBeNull();
    const up = [...Array(21).fill(6), ...Array(7).fill(7.5)];
    expect(trendOf(up)).toMatchObject({ direction: "up", last: 7.5, prev: 6 });
    expect(trendOf([...Array(21).fill(7), ...Array(7).fill(7.1)]).direction).toBe("flat");
  });

  it("objetivos: sin datos no evalúa; entrenamientos cuenta los últimos 7 días", () => {
    const days = healthDays([{ day: today, kind: "workout", value: null, minutes: 40, quality: null }], addDays(today, -6), today);
    const s = targetStatus(
      [
        { kind: "sleep", value: 7.5 },
        { kind: "workouts", value: 3 },
      ],
      days,
    );
    expect(s[0]).toMatchObject({ met: null, actual: null });
    expect(s[1]).toMatchObject({ met: false, actual: 1 });
    expect(healthTips(days, s).some((t) => t.kind === "general")).toBe(true);
  });

  it("sin nada anotado pide datos y no recomienda nada más", () => {
    const days = healthDays([], addDays(today, -6), today);
    const tips = healthTips(days, []);
    expect(tips).toHaveLength(1);
    expect(tips[0]?.kind).toBe("data");
  });

  it("descanso y rendimiento: necesita 5 días por grupo y lo dice como asociación", () => {
    const logs = Array.from({ length: 12 }, (_, i) => ({ day: addDays(today, -i), kind: "sleep", value: i < 6 ? 8 : 5.5, minutes: null, quality: null }));
    const days = healthDays(logs, addDays(today, -11), today);
    const perf = new Map(days.map((d, i) => [d.day, (d.sleep ?? 0) >= 7 ? 120 : 60 + i * 0]));
    const r = sleepVsPerformance(days, perf, "minutos de foco");
    expect(r.ready).toBe(true);
    if (r.ready) expect(r.text).toMatch(/100 % más de minutos de foco/);
    expect(sleepVsPerformance(days.slice(0, 4), perf, "x").ready).toBe(false);
  });
});

describe("salud: importación", () => {
  it("lee el CSV de AGENCYOS con alias en castellano y salta lo inválido", () => {
    const p = parseHealthCsv(
      "fecha;tipo;valor;minutos;calidad;detalle\n05/03/2026;sueño;7,5;;4;\n2026-03-05;entrenamiento;5;45;3;Correr\nmal;pasos;1;;;\n2026-03-06;cualquiera;1;;;",
    );
    expect(p.format).toBe("agencyos");
    expect(p.rows).toHaveLength(2);
    expect(p.rows[0]).toMatchObject({ day: "2026-03-05", kind: "sleep", value: 7.5, quality: 4 });
    expect(p.rows[1]).toMatchObject({ kind: "workout", minutes: 45, label: "Correr" });
    expect(p.skipped).toBe(2);
  });

  it("lee actividades de Strava (segundos) y de Garmin (h:mm:ss)", () => {
    const strava = parseHealthCsv(
      'Activity ID,Activity Date,Activity Name,Activity Type,Elapsed Time,Distance\n123,"Mar 5, 2026, 7:12:33 PM",Vuelta,Run,1800,5.2',
    );
    expect(strava.format).toBe("activities");
    expect(strava.rows[0]).toMatchObject({ day: "2026-03-05", kind: "workout", minutes: 30, value: 5.2, externalId: "act:123" });
    const garmin = parseHealthCsv("Activity Type,Date,Title,Distance,Time\nCycling,2026-03-07 08:00:00,Bici,20.5,01:02:00");
    expect(garmin.rows[0]).toMatchObject({ day: "2026-03-07", minutes: 62, value: 20.5 });
    expect(parseHealthCsv("a,b\n1,2").format).toBe("unknown");
  });

  it("fechas y minutos", () => {
    expect(parseDay("2026-01-02T10:00")).toBe("2026-01-02");
    expect(parseDay("hola")).toBeNull();
    expect(parseMinutes("45:30")).toBe(46);
    expect(parseMinutes("3600", true)).toBe(60);
  });

  it("próximo control: suma meses respetando fin de mes", () => {
    expect(nextCheckup("2026-01-31", 1)).toBe("2026-02-28");
    expect(nextCheckup("2026-06-15", 12)).toBe("2027-06-15");
  });
});

describe("salud: entrenamiento semanal", () => {
  it("suma la semana y la compara con el promedio semanal anterior", async () => {
    const { weeklyTrend } = await import("@agencyos/core/health");
    expect(weeklyTrend(Array(28).fill(0)).last).toBeNull();
    const m = [...Array(21).fill(0), 30, 0, 30, 0, 30, 0, 0];
    expect(weeklyTrend(m)).toMatchObject({ last: 90, direction: null });
    const m2 = [...Array(14).fill(0), 60, 0, 0, 0, 0, 0, 0, 30, 0, 30, 0, 30, 0, 0];
    expect(weeklyTrend(m2)).toMatchObject({ last: 90, prev: 20, direction: "up" });
  });
});
