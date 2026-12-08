import { addDays, todayAR } from "@agencyos/core";
import {
  addTripChecks,
  addTripCost,
  addTripStop,
  createExperience,
  createTrip,
  experiencesOverview,
  experiencesToday,
  getTrip,
  markExperienceDone,
  restoreExperience,
  saveExpPrefs,
  setTripStatus,
  toggleTripCheck,
  toggleTripCost,
  updateExperience,
} from "@agencyos/modules/life/experiences";
import { listTrash, moveToTrash } from "@agencyos/modules/trash/service";
import { describe, expect, it } from "vitest";
import { makeWorkspace } from "./helpers";

const today = todayAR();

describe("Vida · Experiencias", () => {
  it("deseos, recuerdos con puntaje, plata para salidas y recomendaciones", async () => {
    const ws = await makeWorkspace();
    await expect(createExperience(ws, { title: "X", link: "javascript:alert(1)" })).rejects.toThrow();
    const walk = await createExperience(ws, { title: "Caminata por la costa", kind: "outdoors", cost: "0", durationMinutes: "120" });
    const show = await createExperience(ws, { title: "Recital", kind: "show", cost: "90.000", durationMinutes: "180" });
    const museum = await createExperience(ws, { title: "Museo", kind: "culture", cost: "5.000", plannedOn: addDays(today, 2) });
    expect(walk?.status).toBe("wish");
    expect(museum?.status).toBe("planned");

    await saveExpPrefs(ws, { leisureMonthly: "50.000" });
    let o = await experiencesOverview(ws);
    expect(o.leisureLeft).toBe(50000);
    expect(o.taste.enough).toBe(false);
    expect(o.recommendations.map((r) => r.id)).toContain(walk?.id);
    expect(o.recommendations.map((r) => r.id)).not.toContain(show?.id); // no entra en la plata
    expect(o.planned.map((p) => p.id)).toEqual([museum?.id]);

    await expect(markExperienceDone(ws, museum?.id as string, { doneOn: addDays(today, 1) })).rejects.toThrow(/futura/);
    const done = await markExperienceDone(ws, museum?.id as string, { rating: "5", memory: "La sala de Quinquela", cost: "6.000" });
    expect(done.row).toMatchObject({ status: "done", rating: 5, doneOn: today });
    o = await experiencesOverview(ws);
    expect(o.memories[0]?.memory).toBe("La sala de Quinquela");
    expect(o.leisureLeft).toBe(44000);
    expect(o.sinceLastFun).toBe(0);
    await restoreExperience(ws, museum?.id as string, done.previous);
    o = await experiencesOverview(ws);
    expect(o.planned.map((p) => p.id)).toEqual([museum?.id]);

    // Editar sin fecha la vuelve deseo
    await updateExperience(ws, museum?.id as string, { title: "Museo", kind: "culture" });
    o = await experiencesOverview(ws);
    expect(o.planned).toEqual([]);

    // Papelera
    await moveToTrash(ws, "experience", show?.id as string);
    expect((await listTrash(ws)).some((t) => t.id === show?.id)).toBe(true);
  });

  it("viaje con presupuesto, gastos, itinerario y lista", async () => {
    const ws = await makeWorkspace();
    await expect(createTrip(ws, { title: "X", startOn: addDays(today, 10), endOn: addDays(today, 5) })).rejects.toThrow(/antes de la ida/);
    const t = await createTrip(ws, { title: "Bariloche", destination: "Bariloche", startOn: addDays(today, 40), endOn: addDays(today, 44), budget: "500.000" });
    expect(t?.status).toBe("planning");
    const id = t?.id as string;
    await addTripCost(ws, id, { concept: "Pasajes", kind: "transport", amount: "200.000", paid: "on" });
    const r = await addTripCost(ws, id, { concept: "Cabaña", kind: "lodging", amount: "350.000" });
    await toggleTripCost(ws, id, r?.costs[1]?.id as string);
    await expect(addTripStop(ws, id, { day: addDays(today, 50), text: "Cerro Catedral" })).rejects.toThrow(/no es parte del viaje/);
    await addTripStop(ws, id, { day: addDays(today, 41), text: "Cerro Catedral" });
    const c = await addTripChecks(ws, id, { text: "- Campera\n- Documento\n\n" });
    expect(c?.checklist.map((x) => x.text)).toEqual(["Campera", "Documento"]);
    await toggleTripCheck(ws, id, c?.checklist[0]?.id as string);
    await createExperience(ws, { title: "Navegar el lago", kind: "outdoors", tripId: id });

    const v = await getTrip(ws, id);
    expect(v.money).toMatchObject({ total: 550000, paid: 550000, pending: 0, days: 5, over: 50000 });
    expect(v.days).toHaveLength(5);
    expect(v.daysUntil).toBe(40);
    expect(v.toSaveMonthly).toBeNull();
    expect(v.experiences.map((e) => e.title)).toEqual(["Navegar el lago"]);
    expect(v.trip.checklist[0]?.done).toBe(true);

    // Lo que es de un viaje no compite en las recomendaciones del día a día
    const o = await experiencesOverview(ws);
    expect(o.wishes).toEqual([]);
    expect(o.trips[0]?.money.over).toBe(50000);

    await setTripStatus(ws, id, "booked");
    const tdy = await experiencesToday(ws);
    expect(tdy.nextTrip).toMatchObject({ title: "Bariloche", daysUntil: 40 });
  });

  it("otro espacio no ve ni toca lo tuyo", async () => {
    const a = await makeWorkspace();
    const b = await makeWorkspace();
    const t = await createTrip(a, { title: "Privado" });
    await expect(getTrip(b, t?.id as string)).rejects.toThrow();
    await expect(addTripCost(b, t?.id as string, { concept: "x", amount: "1" })).rejects.toThrow();
  });
});
