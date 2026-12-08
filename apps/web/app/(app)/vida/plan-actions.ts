"use server";

import type { Result } from "@agencyos/core";
import {
  addBig,
  addBlock,
  addPriority,
  closeDay,
  createEvent,
  dismissSuggestion,
  moveTaskTo,
  removeBig,
  removeBlock,
  removePriority,
  reopenDay,
  resetFeedback,
  saveDayHeader,
  saveLifePrefs,
  saveWeek,
  saveWeekReview,
  toggleBig,
  togglePriority,
  updateEvent,
} from "@agencyos/modules/life/plan";
import { moveToTrash, restoreFromTrash } from "@agencyos/modules/trash/service";
import { run } from "@/lib/action";

type S = Result<unknown> | null;
const obj = (fd: FormData) => {
  const o: Record<string, unknown> = Object.fromEntries(fd);
  const rest = fd.getAll("restDays");
  o.restDays = rest.map(String);
  return o;
};

// Compromisos
export const createEventAction = async (_: S, fd: FormData) => run((ctx) => createEvent(ctx, Object.fromEntries(fd)));
export const updateEventAction = async (id: string, _: S, fd: FormData) => run((ctx) => updateEvent(ctx, id, Object.fromEntries(fd)));
export const deleteEventAction = async (id: string) => run((ctx) => moveToTrash(ctx, "life_event", id));
export const restoreEventAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "life_event", id));

// Mi día
export const dayHeaderAction = async (day: string, _: S, fd: FormData) => run((ctx) => saveDayHeader(ctx, day, Object.fromEntries(fd)));
export const addPriorityAction = async (day: string, _: S, fd: FormData) => run((ctx) => addPriority(ctx, day, Object.fromEntries(fd)));
export const acceptSuggestionAction = async (day: string, taskId: string, reasons: string[]) => run((ctx) => addPriority(ctx, day, { taskId, reasons }));
export const dismissSuggestionAction = async (day: string, taskId: string, reasons: string[]) => run((ctx) => dismissSuggestion(ctx, day, taskId, reasons));
export const togglePriorityAction = async (day: string, id: string) => run((ctx) => togglePriority(ctx, day, id));
export const removePriorityAction = async (day: string, id: string) => run((ctx) => removePriority(ctx, day, id));
export const addBlockAction = async (day: string, _: S, fd: FormData) => run((ctx) => addBlock(ctx, day, Object.fromEntries(fd)));
export const removeBlockAction = async (day: string, id: string) => run((ctx) => removeBlock(ctx, day, id));
export const closeDayAction = async (day: string, _: S, fd: FormData) => run((ctx) => closeDay(ctx, day, Object.fromEntries(fd)));
export const reopenDayAction = async (day: string) => run((ctx) => reopenDay(ctx, day));

// Semana
export const saveWeekAction = async (week: string, _: S, fd: FormData) => run((ctx) => saveWeek(ctx, week, obj(fd)));
export const addBigAction = async (week: string, _: S, fd: FormData) => run((ctx) => addBig(ctx, week, Object.fromEntries(fd)));
export const toggleBigAction = async (week: string, id: string) => run((ctx) => toggleBig(ctx, week, id));
export const removeBigAction = async (week: string, id: string) => run((ctx) => removeBig(ctx, week, id));
export const moveTaskAction = async (taskId: string, day: string) => run((ctx) => moveTaskTo(ctx, taskId, day));
export const weekReviewAction = async (week: string, _: S, fd: FormData) => run((ctx) => saveWeekReview(ctx, week, Object.fromEntries(fd)));

// Ajustes
export const savePrefsAction = async (_: S, fd: FormData) => run((ctx) => saveLifePrefs(ctx, obj(fd)));
export const resetFeedbackAction = async () => run((ctx) => resetFeedback(ctx));
