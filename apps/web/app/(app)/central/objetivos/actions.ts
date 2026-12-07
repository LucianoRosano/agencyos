"use server";

import type { Result } from "@agencyos/core";
import {
  activateObjective,
  addObjectiveStep,
  advanceObjective,
  cancelObjective,
  closeObjective,
  createObjective,
  decideObjectiveStep,
  pauseObjective,
  registerObjectiveSpend,
  removeObjectiveStep,
  replanObjective,
  resumeObjective,
  retryObjectiveStep,
  setObjectiveBudget,
  updateKpiValue,
} from "@agencyos/modules/objectives/service";
import { moveToTrash, restoreFromTrash } from "@agencyos/modules/trash/service";
import { run } from "@/lib/action";

type S = Result<unknown> | null;
const obj = (fd: FormData) => Object.fromEntries(fd);

export const createObjectiveAction = async (_: S, fd: FormData) => run(async (ctx) => ({ id: (await createObjective(ctx, obj(fd))).id }));
export const activateObjectiveAction = async (id: string) => run(async (ctx) => Boolean(await activateObjective(ctx, id)));
export const replanObjectiveAction = async (id: string) => run(async (ctx) => Boolean(await replanObjective(ctx, id)));
export const advanceObjectiveAction = async (id: string) => run((ctx) => advanceObjective(ctx, id));
export const pauseObjectiveAction = async (id: string) => run(async (ctx) => Boolean(await pauseObjective(ctx, id)));
export const resumeObjectiveAction = async (id: string) => run(async (ctx) => Boolean(await resumeObjective(ctx, id)));
export const cancelObjectiveAction = async (id: string, _: S, fd: FormData) => run(async (ctx) => Boolean(await cancelObjective(ctx, id, obj(fd))));
export const closeObjectiveAction = async (id: string, _: S, fd: FormData) => run(async (ctx) => Boolean(await closeObjective(ctx, id, obj(fd))));
export const spendObjectiveAction = async (id: string, _: S, fd: FormData) =>
  run(async (ctx) => ({ paused: (await registerObjectiveSpend(ctx, id, obj(fd)))?.status === "paused" }));
export const budgetObjectiveAction = async (id: string, _: S, fd: FormData) => run(async (ctx) => Boolean(await setObjectiveBudget(ctx, id, obj(fd))));
export const kpiValueAction = async (id: string, _: S, fd: FormData) => run(async (ctx) => Boolean(await updateKpiValue(ctx, id, obj(fd))));
export const addStepAction = async (id: string, _: S, fd: FormData) => run(async (ctx) => Boolean(await addObjectiveStep(ctx, id, obj(fd))));
export const removeStepAction = async (id: string, stepId: string) => run(async (ctx) => Boolean(await removeObjectiveStep(ctx, id, stepId)));
export const retryStepAction = async (id: string, stepId: string) => run(async (ctx) => Boolean(await retryObjectiveStep(ctx, id, stepId)));
export const decideStepAction = async (id: string, stepId: string, decision: "approve" | "reject") =>
  run(async (ctx) => (await decideObjectiveStep(ctx, id, stepId, { decision }))?.status ?? null);
export const deleteObjectiveAction = async (id: string) => run((ctx) => moveToTrash(ctx, "objective", id));
export const restoreObjectiveAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "objective", id));
