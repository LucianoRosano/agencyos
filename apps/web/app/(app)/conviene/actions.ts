"use server";

import type { Result } from "@agencyos/core";
import { createEval, recordOutcome, setChoice, updateEval } from "@agencyos/modules/decide/service";
import { moveToTrash, restoreFromTrash } from "@agencyos/modules/trash/service";
import { run } from "@/lib/action";

type S = Result<unknown> | null;
const obj = (fd: FormData) => Object.fromEntries(fd);

export const createEvalAction = async (_: S, fd: FormData) => run((ctx) => createEval(ctx, obj(fd)));
export const updateEvalAction = async (id: string, _: S, fd: FormData) => run((ctx) => updateEval(ctx, id, obj(fd)));
export const setChoiceAction = async (id: string, _: S, fd: FormData) => run((ctx) => setChoice(ctx, id, obj(fd)));
export const recordOutcomeAction = async (id: string, _: S, fd: FormData) => run((ctx) => recordOutcome(ctx, id, obj(fd)));
export const deleteEvalAction = async (id: string) => run((ctx) => moveToTrash(ctx, "decision_eval", id));
export const restoreEvalAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "decision_eval", id));
