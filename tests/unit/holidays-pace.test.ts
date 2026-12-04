import { easterSunday, goalStatus, holidayAR, holidaysAR, isWorkdayAR, monthPace, movedHoliday, progressPct, workdaysAR } from "@agencyos/core";
import { describe, expect, it } from "vitest";

describe("feriados nacionales (Ley 27.399)", () => {
  it("Pascua y feriados que dependen de ella", () => {
    expect(easterSunday(2026)).toBe("2026-04-05");
    expect(easterSunday(2027)).toBe("2027-03-28");
    expect(holidayAR("2026-04-03")).toBe("Viernes Santo");
    expect(holidayAR("2026-02-16")).toBe("Carnaval");
    expect(holidayAR("2026-02-17")).toBe("Carnaval");
  });

  it("2026 coincide con el calendario oficial (16 feriados, trasladables en su lunes)", () => {
    const h = holidaysAR(2026);
    expect(h.size).toBe(16);
    expect(h.get("2026-06-15")).toMatch(/Güemes/);
    expect(h.get("2026-08-17")).toMatch(/San Martín/);
    expect(h.get("2026-10-12")).toMatch(/Diversidad/);
    expect(h.get("2026-11-23")).toMatch(/Soberanía/);
    expect(h.get("2026-12-08")).toMatch(/Inmaculada/);
  });

  it("traslados: martes y miércoles al lunes anterior; jueves y viernes al lunes siguiente", () => {
    expect(movedHoliday("2027-06-17")).toBe("2027-06-21"); // jueves → lunes siguiente
    expect(movedHoliday("2027-08-17")).toBe("2027-08-16"); // martes → lunes anterior
    expect(movedHoliday("2027-10-12")).toBe("2027-10-11"); // martes → lunes anterior
    expect(movedHoliday("2027-11-20")).toBe("2027-11-20"); // sábado: queda donde cae
    expect(movedHoliday("2025-11-20")).toBe("2025-11-24"); // jueves → lunes siguiente
  });

  it("días hábiles", () => {
    expect(isWorkdayAR("2026-12-08")).toBe(false);
    expect(isWorkdayAR("2026-12-05")).toBe(false); // sábado
    expect(isWorkdayAR("2026-12-07")).toBe(true);
    expect(workdaysAR("2026-12-01", "2026-12-31")).toBe(21);
  });
});

describe("ritmo de las metas", () => {
  it("diciembre 2026: 21 días hábiles; el 3 se esperaba el 14% y quedan 19 contando hoy", () => {
    expect(monthPace("2026-12-03")).toMatchObject({ month: "2026-12", workdays: 21, elapsed: 3, left: 19, expectedPct: 14 });
    // Un feriado no suma día transcurrido
    expect(monthPace("2026-12-08")).toMatchObject({ elapsed: 5, left: 16 });
    expect(monthPace("2026-12-31")).toMatchObject({ elapsed: 21, left: 1, expectedPct: 100 });
  });

  it("estado según avance real y esperado", () => {
    expect(goalStatus(100, 50)).toBe("done");
    expect(goalStatus(70, 50)).toBe("ahead");
    expect(goalStatus(45, 50)).toBe("on_track");
    expect(goalStatus(20, 50)).toBe("behind");
    expect(progressPct(1, 3)).toBe(33);
    expect(progressPct(5, 0)).toBe(0);
  });
});
