import { addDays, todayAR } from "@agencyos/core";
import { getDb, schema } from "@agencyos/db";
import {
  addResource,
  addStep,
  answerExam,
  createCard,
  createExam,
  createMistake,
  createPracticeTask,
  createSkill,
  createUnits,
  dueCount,
  dueQueue,
  finishExam,
  getExam,
  getSkill,
  learningOverview,
  ownerStudy,
  reviewCard,
  setMistakeResolved,
  setSkillStatus,
  toggleStep,
  undoReview,
} from "@agencyos/modules/life/learning";
import { createAssessment, createCourse } from "@agencyos/modules/study/service";
import { listTrash, moveToTrash } from "@agencyos/modules/trash/service";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { agentCtx, makeWorkspace } from "./helpers";

const today = todayAR();

describe("Aprender + Facultad", () => {
  it("habilidad: plan, recursos, práctica como tarea real y lograda", async () => {
    const ws = await makeWorkspace();
    await expect(createSkill(ws, { title: "Inglés", level: "4", target: "2" })).rejects.toMatchObject({ code: "VALIDATION" });
    const s = await createSkill(ws, { title: "Inglés", level: "1", target: "4", steps: "- Gramática básica\n- Series sin subtítulos\n\n" });
    expect(s?.steps.map((x) => x.title)).toEqual(["Gramática básica", "Series sin subtítulos"]);
    const id = s?.id as string;
    await addStep(ws, id, { title: "Conversar 30 min" });
    const step = (await getSkill(ws, id)).skill.steps[0];
    const after = await toggleStep(ws, id, step?.id as string);
    expect(after?.steps[0]?.done).toBe(true);
    expect(after?.lastPracticedOn).toBe(today);
    await expect(addResource(ws, id, { title: "Curso", url: "no es una url" })).rejects.toMatchObject({ name: "ZodError" });
    await addResource(ws, id, { title: "Curso de inglés", url: "https://example.org/curso", kind: "curso" });
    const task = await createPracticeTask(ws, id, { title: "Escribir un mail en inglés", dueDate: addDays(today, 2) });
    const full = await getSkill(ws, id);
    expect(full.practice.map((t) => t.id)).toEqual([task.id]);
    expect(full.skill.resources).toHaveLength(1);
    const done = await setSkillStatus(ws, id, "done");
    expect(done?.level).toBe(4);
  });

  it("tarjetas: repaso espaciado con deshacer, tope antes del parcial y simulacro que reprograma lo que no sabías", async () => {
    const ws = await makeWorkspace();
    const course = await createCourse(ws, { name: "Análisis II" });
    await createAssessment(ws, course.id, { kind: "parcial", title: "Parcial 1", date: addDays(today, 5) });
    const owner = `course:${course.id}`;
    const [u1, u2] = await createUnits(ws, { owner, titles: "1. Derivadas\n2. Integrales" });
    expect(u2?.sort).toBe(1);
    await expect(createCard(ws, { owner, front: "¿?", back: "" })).rejects.toMatchObject({ name: "ZodError" });
    await expect(createCard(ws, { owner: "course:nada", front: "a", back: "b" })).rejects.toMatchObject({ name: "ZodError" });
    const cards = [];
    for (let i = 0; i < 5; i++) cards.push(await createCard(ws, { owner, unitId: u1?.id, front: `Derivada ${i}`, back: `Respuesta ${i}` }));
    expect(await dueCount(ws)).toBe(5);

    const c0 = cards[0]?.id as string;
    const r = await reviewCard(ws, c0, "good");
    expect(r.card?.dueOn).toBe(addDays(today, 1));
    expect(await dueCount(ws)).toBe(4);
    await undoReview(ws, r.reviewId);
    expect((await dueQueue(ws, null)).map((q) => q.id)).toContain(c0);

    // Varias veces «Fácil»: nunca queda después del día anterior al parcial.
    let dueOn = today;
    for (let i = 0; i < 3; i++) dueOn = (await reviewCard(ws, c0, "easy")).card?.dueOn as string;
    expect(dueOn <= addDays(today, 4)).toBe(true);

    const exam = await createExam(ws, { owner, questions: "4" });
    expect(exam?.cardIds).toHaveLength(4);
    const first = exam?.cardIds[0] as string;
    await answerExam(ws, exam?.id as string, first, false);
    await expect(answerExam(ws, exam?.id as string, first, true)).rejects.toMatchObject({ code: "VALIDATION" });
    await answerExam(ws, exam?.id as string, exam?.cardIds[1] as string, true);
    const fin = await finishExam(ws, exam?.id as string);
    expect(fin).toMatchObject({ status: "done", score: 50 });
    const [card] = await getDb().select().from(schema.studyCard).where(eq(schema.studyCard.id, first));
    expect(card?.lapses).toBe(1);
    expect(card?.dueOn).toBe(addDays(today, 1));
    const view = await getExam(ws, exam?.id as string);
    expect(view.questions[0]?.answer).toEqual({ cardId: first, correct: false });

    // Errores: dos con la misma causa en la misma unidad = se repite.
    await createMistake(ws, { owner, cardId: first, what: "Confundí la regla de la cadena", cause: "concepto", source: "exam" });
    const m2 = await createMistake(ws, { owner, unitId: u1?.id, what: "Otra vez la cadena", cause: "concepto" });
    await expect(createMistake(ws, { owner, what: "x", occurredOn: addDays(today, 1) })).rejects.toMatchObject({ code: "VALIDATION" });
    const study = await ownerStudy(ws, { courseId: course.id, skillId: null });
    expect(study.repeated).toHaveLength(1);
    expect(study.repeated[0]).toMatchObject({ count: 2, unitTitle: "Derivadas" });
    expect(study.units.find((u) => u.id === u1?.id)?.cards).toBe(5);
    expect(study.owner.nextExam?.title).toBe("Parcial 1");
    expect(study.tips.some((t) => t.kind === "exam" && t.text.includes("«Integrales»"))).toBe(true);
    await setMistakeResolved(ws, m2?.id as string, true);
    expect((await ownerStudy(ws, { courseId: course.id, skillId: null })).repeated).toHaveLength(0);

    const ov = await learningOverview(ws);
    expect(ov.courses.find((c) => c.id === course.id)?.cards).toBe(5);
  });

  it("privacidad: un admin ve la materia pero no su estudio; la papelera no le muestra lo personal", async () => {
    const ws = await makeWorkspace();
    const s = await createSkill(ws, { title: "Electrónica" });
    const card = await createCard(ws, { owner: `skill:${s?.id}`, front: "Ley de Ohm", back: "V = I × R" });
    const admin = { ...ws, role: "admin" as const };
    await expect(learningOverview(admin)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(createCard(admin, { owner: `skill:${s?.id}`, front: "a", back: "b" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await dueCount(admin)).toBe(0);
    await expect(dueQueue(agentCtx(ws, ["read:all"]), null)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await moveToTrash(ws, "study_card", card?.id as string);
    expect(await dueCount(ws)).toBe(0);
    expect((await listTrash(ws)).some((t) => t.id === card?.id)).toBe(true);
    expect((await listTrash(admin)).some((t) => t.id === card?.id)).toBe(false);
  });
});
