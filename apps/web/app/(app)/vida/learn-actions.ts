"use server";

import type { Result } from "@agencyos/core";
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
  finishExam,
  logPractice,
  removeResource,
  removeStep,
  reviewCard,
  setCardSuspended,
  setMistakeResolved,
  setSkillStatus,
  toggleResource,
  toggleStep,
  undoReview,
  updateCard,
  updateSkill,
  updateUnit,
} from "@agencyos/modules/life/learning";
import { moveToTrash, restoreFromTrash } from "@agencyos/modules/trash/service";
import { run } from "@/lib/action";

type S = Result<unknown> | null;
const fdo = (fd: FormData) => Object.fromEntries(fd);

// Habilidades
export const createSkillAction = async (_: S, fd: FormData) => run((ctx) => createSkill(ctx, fdo(fd)));
export const updateSkillAction = async (id: string, _: S, fd: FormData) => run((ctx) => updateSkill(ctx, id, fdo(fd)));
export const setSkillStatusAction = async (id: string, status: "active" | "paused" | "done") => run((ctx) => setSkillStatus(ctx, id, status));
export const logPracticeAction = async (id: string) => run((ctx) => logPractice(ctx, id));
export const addStepAction = async (id: string, _: S, fd: FormData) => run((ctx) => addStep(ctx, id, fdo(fd)));
export const toggleStepAction = async (id: string, stepId: string) => run((ctx) => toggleStep(ctx, id, stepId));
export const removeStepAction = async (id: string, stepId: string) => run((ctx) => removeStep(ctx, id, stepId));
export const addResourceAction = async (id: string, _: S, fd: FormData) => run((ctx) => addResource(ctx, id, fdo(fd)));
export const toggleResourceAction = async (id: string, resourceId: string) => run((ctx) => toggleResource(ctx, id, resourceId));
export const removeResourceAction = async (id: string, resourceId: string) => run((ctx) => removeResource(ctx, id, resourceId));
export const practiceTaskAction = async (id: string, _: S, fd: FormData) => run((ctx) => createPracticeTask(ctx, id, fdo(fd)));
export const deleteSkillAction = async (id: string) => run((ctx) => moveToTrash(ctx, "learn_skill", id));
export const restoreSkillAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "learn_skill", id));

// Unidades
export const createUnitsAction = async (_: S, fd: FormData) => run((ctx) => createUnits(ctx, fdo(fd)));
export const updateUnitAction = async (id: string, _: S, fd: FormData) => run((ctx) => updateUnit(ctx, id, fdo(fd)));
export const setUnitStatusAction = async (id: string, title: string, status: string) => run((ctx) => updateUnit(ctx, id, { title, status }));
export const deleteUnitAction = async (id: string) => run((ctx) => moveToTrash(ctx, "study_unit", id));
export const restoreUnitAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "study_unit", id));

// Tarjetas
export const createCardAction = async (_: S, fd: FormData) => run((ctx) => createCard(ctx, fdo(fd)));
export const updateCardAction = async (id: string, _: S, fd: FormData) => run((ctx) => updateCard(ctx, id, fdo(fd)));
export const suspendCardAction = async (id: string, suspended: boolean) => run((ctx) => setCardSuspended(ctx, id, suspended));
export const deleteCardAction = async (id: string) => run((ctx) => moveToTrash(ctx, "study_card", id));
export const restoreCardAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "study_card", id));
/** Repasar no revalida la pantalla en cada respuesta (la sesión lleva su propia cola). */
export const reviewCardAction = async (id: string, grade: string) => run((ctx) => reviewCard(ctx, id, grade), { revalidate: false });
export const undoReviewAction = async (reviewId: string) => run((ctx) => undoReview(ctx, reviewId), { revalidate: false });

// Simulacros
export const createExamAction = async (_: S, fd: FormData) => run((ctx) => createExam(ctx, fdo(fd)));
export const answerExamAction = async (id: string, cardId: string, correct: boolean) =>
  run((ctx) => answerExam(ctx, id, cardId, correct), { revalidate: false });
export const finishExamAction = async (id: string) => run((ctx) => finishExam(ctx, id));
export const deleteExamAction = async (id: string) => run((ctx) => moveToTrash(ctx, "mock_exam", id));
export const restoreExamAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "mock_exam", id));

// Errores
export const createMistakeAction = async (_: S, fd: FormData) => run((ctx) => createMistake(ctx, fdo(fd)));
export const resolveMistakeAction = async (id: string, resolved: boolean) => run((ctx) => setMistakeResolved(ctx, id, resolved));
export const deleteMistakeAction = async (id: string) => run((ctx) => moveToTrash(ctx, "study_mistake", id));
export const restoreMistakeAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "study_mistake", id));
