"use server";

import type { Result } from "@agencyos/core";
import {
  addOption,
  createDecision,
  createEntry,
  decide,
  removeOption,
  reopenDecision,
  reviewDecision,
  updateDecisionHeader,
  updateEntry,
  updateOption,
} from "@agencyos/modules/life/journal";
import { moveToTrash, restoreFromTrash } from "@agencyos/modules/trash/service";
import { run } from "@/lib/action";

type S = Result<unknown> | null;

// Diario
export const createEntryAction = async (_: S, fd: FormData) => run((ctx) => createEntry(ctx, Object.fromEntries(fd)));
export const updateEntryAction = async (id: string, _: S, fd: FormData) => run((ctx) => updateEntry(ctx, id, Object.fromEntries(fd)));
export const deleteEntryAction = async (id: string) => run((ctx) => moveToTrash(ctx, "journal_entry", id));
export const restoreEntryAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "journal_entry", id));

// Decisiones
export const createDecisionAction = async (_: S, fd: FormData) => run((ctx) => createDecision(ctx, Object.fromEntries(fd)));
export const updateDecisionAction = async (id: string, _: S, fd: FormData) => run((ctx) => updateDecisionHeader(ctx, id, Object.fromEntries(fd)));
export const addOptionAction = async (id: string, _: S, fd: FormData) => run((ctx) => addOption(ctx, id, Object.fromEntries(fd)));
export const updateOptionAction = async (id: string, optionId: string, _: S, fd: FormData) =>
  run((ctx) => updateOption(ctx, id, optionId, Object.fromEntries(fd)));
export const removeOptionAction = async (id: string, optionId: string) => run((ctx) => removeOption(ctx, id, optionId));
export const decideAction = async (id: string, _: S, fd: FormData) => run((ctx) => decide(ctx, id, Object.fromEntries(fd)));
export const reviewDecisionAction = async (id: string, _: S, fd: FormData) => run((ctx) => reviewDecision(ctx, id, Object.fromEntries(fd)));
export const reopenDecisionAction = async (id: string) => run((ctx) => reopenDecision(ctx, id));
export const deleteDecisionAction = async (id: string) => run((ctx) => moveToTrash(ctx, "life_decision", id));
export const restoreDecisionAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "life_decision", id));
