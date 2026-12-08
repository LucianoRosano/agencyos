import { addDays, todayAR } from "@agencyos/core";
import { getDb, schema } from "@agencyos/db";
import {
  addOption,
  createDecision,
  createEntry,
  decide,
  decisionsDue,
  getDecision,
  getEntry,
  journalStats,
  listDecisions,
  listEntries,
  patterns,
  removeOption,
  reopenDecision,
  reviewDecision,
  updateEntry,
} from "@agencyos/modules/life/journal";
import { createHabit } from "@agencyos/modules/life/service";
import { listTrash, moveToTrash } from "@agencyos/modules/trash/service";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { agentCtx, makeWorkspace } from "./helpers";

const today = todayAR();

describe("Vida · Desarrollo personal", () => {
  it("diario: el texto queda cifrado en la base, se busca y se edita; la actividad no guarda el contenido", async () => {
    const ws = await makeWorkspace();
    await expect(createEntry(ws, { day: today, body: "  " })).rejects.toMatchObject({ name: "ZodError" });
    await expect(createEntry(ws, { day: today, body: "Hola", mood: "7" })).rejects.toMatchObject({ name: "ZodError" });

    const e = await createEntry(ws, {
      day: today,
      kind: "reflection",
      prompt: "¿Qué te dio energía hoy?",
      body: "Caminar con Sofi por la costanera",
      mood: "4",
      energy: "3",
      tags: "Familia, aire libre, familia",
    });
    const [raw] = await getDb()
      .select()
      .from(schema.journalEntry)
      .where(eq(schema.journalEntry.id, e?.id as string));
    expect(raw?.bodyEnc.toString("utf8")).not.toContain("costanera");
    expect(raw?.tags).toEqual(["familia", "aire libre"]);

    const view = await getEntry(ws, e?.id as string);
    expect(view.body).toBe("Caminar con Sofi por la costanera");
    expect((await listEntries(ws, { q: "COSTANERA" })).map((x) => x.id)).toEqual([e?.id]);
    expect(await listEntries(ws, { q: "montaña" })).toEqual([]);
    expect((await listEntries(ws, { tag: "familia" })).length).toBe(1);

    await updateEntry(ws, e?.id as string, { day: today, kind: "free", body: "Otra cosa", mood: "", tags: "" });
    expect((await getEntry(ws, e?.id as string)).mood).toBeNull();

    const acts = await getDb()
      .select()
      .from(schema.activity)
      .where(eq(schema.activity.entityId, e?.id as string));
    expect(acts.length).toBeGreaterThan(0);
    for (const a of acts) expect(JSON.stringify(a)).not.toMatch(/costanera|Otra cosa/);
  });

  it("racha del diario y etiquetas más usadas", async () => {
    const ws = await makeWorkspace();
    for (const d of [0, 1, 2, 4]) await createEntry(ws, { day: addDays(today, -d), body: `Día ${d}`, tags: "trabajo" });
    const s = await journalStats(ws, today);
    expect(s.streak).toBe(3);
    expect(s.writtenToday).toBe(true);
    expect(s.tags[0]).toMatchObject({ tag: "trabajo", n: 4 });
  });

  it("patrones: no muestra nada con pocos días y encuentra la asociación con un hábito con suficientes", async () => {
    const ws = await makeWorkspace();
    const walk = await createHabit(ws, { name: "Caminar", startDate: addDays(today, -40) });
    for (let i = 0; i < 6; i++) await createEntry(ws, { day: addDays(today, -i), body: "x", mood: "3" });
    expect((await patterns(ws, today)).enough).toBe(false);

    for (let i = 6; i < 20; i++) await createEntry(ws, { day: addDays(today, -i), body: "x", mood: "3" });
    // Los días pares caminó y anotó mejor ánimo (datos de prueba)
    for (let i = 0; i < 20; i += 2) {
      await getDb()
        .insert(schema.habitLog)
        .values({ workspaceId: ws.workspaceId, habitId: walk.id, day: addDays(today, -i), value: "1" });
      await createEntry(ws, { day: addDays(today, -i), body: "y", mood: "5" });
    }
    const p = await patterns(ws, today);
    expect(p.enough).toBe(true);
    const h = p.habits.find((x) => x.label === "Caminar");
    expect(h).toMatchObject({ nWith: 10, nWithout: 10, withAvg: 4, withoutAvg: 3 });
    expect(p.insights.join(" ")).toContain("«Caminar»");
    expect(p.series).toHaveLength(90);
  });

  it("decisiones: opciones, decidir con confianza, revisar en fecha y calibrar", async () => {
    const ws = await makeWorkspace();
    const d = await createDecision(ws, { title: "¿Me mudo a Córdoba?", area: "home", context: "Trabajo remoto, familia lejos", options: "Mudarme\nQuedarme" });
    const id = d?.id as string;
    const [raw] = await getDb().select().from(schema.lifeDecision).where(eq(schema.lifeDecision.id, id));
    expect(raw?.detailsEnc.toString("utf8")).not.toContain("familia lejos");

    let v = await getDecision(ws, id);
    expect(v.details.options.map((o) => o.title)).toEqual(["Mudarme", "Quedarme"]);
    await addOption(ws, id, { title: "Probar 3 meses alquilando", pros: "Sin atarme", cons: "Más caro" });
    v = await getDecision(ws, id);
    const trial = v.details.options[2];
    expect(trial).toMatchObject({ title: "Probar 3 meses alquilando", pros: "Sin atarme" });
    await removeOption(ws, id, v.details.options[1]?.id as string);
    expect((await getDecision(ws, id)).details.options).toHaveLength(2);

    await expect(decide(ws, id, { chosen: "nope", expected: "x", confidence: "4", decidedOn: today, reviewOn: addDays(today, 30) })).rejects.toMatchObject({
      code: "VALIDATION",
    });
    await expect(decide(ws, id, { chosen: trial?.id, expected: "x", confidence: "4", decidedOn: today, reviewOn: today })).rejects.toMatchObject({
      code: "VALIDATION",
    });
    await decide(ws, id, {
      chosen: trial?.id,
      reasoning: "Es reversible",
      expected: "Saber si me adapto",
      confidence: "4",
      decidedOn: addDays(today, -31),
      reviewOn: addDays(today, -1),
    });
    expect((await decisionsDue(ws, today)).map((x) => x.id)).toEqual([id]);
    const list = await listDecisions(ws, today);
    expect(list.due[0]).toMatchObject({ id, chosenTitle: "Probar 3 meses alquilando", reviewDue: true });

    await reviewDecision(ws, id, { outcomeRating: "4", outcome: "Me encantó, pero extraño", lesson: "Probar antes de comprometerme" });
    v = await getDecision(ws, id);
    expect(v.status).toBe("reviewed");
    expect(v.details.lesson).toBe("Probar antes de comprometerme");
    expect(await decisionsDue(ws, today)).toEqual([]);
    expect((await listDecisions(ws, today)).calibration).toMatchObject({ n: 1, enough: false });

    await reopenDecision(ws, id);
    expect((await getDecision(ws, id)).status).toBe("open");
  });

  it("privacidad: admin y tokens sin read:life no ven nada; la papelera no muestra lo personal a otros", async () => {
    const ws = await makeWorkspace();
    const e = await createEntry(ws, { day: today, body: "Secreto" });
    const d = await createDecision(ws, { title: "Cambiar de carrera" });
    const admin = { ...ws, role: "admin" as const };
    await expect(listEntries(admin)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(listDecisions(admin)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(createEntry(admin, { day: today, body: "x" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(patterns(agentCtx(ws, ["read:all"]))).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect((await listEntries(agentCtx(ws, ["read:life"]))).map((x) => x.body)).toEqual(["Secreto"]);

    await moveToTrash(ws, "journal_entry", e?.id as string);
    await moveToTrash(ws, "life_decision", d?.id as string);
    expect(await listEntries(ws)).toEqual([]);
    const mine = await listTrash(ws);
    expect(mine.map((x) => x.type)).toEqual(expect.arrayContaining(["journal_entry", "life_decision"]));
    expect(mine.find((x) => x.type === "journal_entry")?.title).toBe(today);
    const theirs = await listTrash(admin);
    expect(theirs.some((x) => x.type === "journal_entry" || x.type === "life_decision")).toBe(false);

    const other = await makeWorkspace("Otro");
    expect(await listDecisions(other)).toMatchObject({ open: [], reviewed: [] });
  });
});
