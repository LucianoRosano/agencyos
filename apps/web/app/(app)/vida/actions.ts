"use server";

import type { Result } from "@agencyos/core";
import {
  createGoal,
  createHabit,
  createPerson,
  logGoalProgress,
  logHabit,
  markContacted,
  renewPaper,
  saveLifeCheck,
  setBudget,
  setGoalStatus,
  setHabitPaused,
  toggleGoalStep,
  updateGoal,
  updateHabit,
  updatePerson,
} from "@agencyos/modules/life/service";
import { completeReminder, createReminder, reopenReminder } from "@agencyos/modules/today/service";
import { moveToTrash, restoreFromTrash } from "@agencyos/modules/trash/service";
import { run } from "@/lib/action";

type S = Result<unknown> | null;
const obj = (fd: FormData) => {
  const o: Record<string, unknown> = Object.fromEntries(fd);
  // Varios valores con el mismo nombre (días de la semana)
  const days = fd.getAll("days");
  if (days.length) o.days = days.map(String);
  return o;
};

// Hábitos
export const createHabitAction = async (_: S, fd: FormData) => run((ctx) => createHabit(ctx, obj(fd)));
export const updateHabitAction = async (id: string, _: S, fd: FormData) => run((ctx) => updateHabit(ctx, id, obj(fd)));
export const quickHabitAction = async (values: Record<string, string>) => run((ctx) => createHabit(ctx, values));
export const logHabitAction = async (id: string, input: { day?: string; value?: string }) => run((ctx) => logHabit(ctx, id, input));
export const pauseHabitAction = async (id: string, paused: boolean) => run((ctx) => setHabitPaused(ctx, id, paused));
export const deleteHabitAction = async (id: string) => run((ctx) => moveToTrash(ctx, "habit", id));
export const restoreHabitAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "habit", id));

// Metas
export const createGoalAction = async (_: S, fd: FormData) => run((ctx) => createGoal(ctx, obj(fd)));
export const updateGoalAction = async (id: string, _: S, fd: FormData) => run((ctx) => updateGoal(ctx, id, obj(fd)));
export const logGoalAction = async (id: string, _: S, fd: FormData) => run((ctx) => logGoalProgress(ctx, id, obj(fd)));
export const toggleStepAction = async (id: string, step: string) => run((ctx) => toggleGoalStep(ctx, id, step));
export const goalStatusAction = async (id: string, status: "active" | "done" | "dropped") => run((ctx) => setGoalStatus(ctx, id, status));
export const deleteGoalAction = async (id: string) => run((ctx) => moveToTrash(ctx, "life_goal", id));
export const restoreGoalAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "life_goal", id));

// Personas
export const createPersonAction = async (_: S, fd: FormData) => run((ctx) => createPerson(ctx, obj(fd)));
export const updatePersonAction = async (id: string, _: S, fd: FormData) => run((ctx) => updatePerson(ctx, id, obj(fd)));
export const contactedAction = async (id: string) => run((ctx) => markContacted(ctx, id));
export const deletePersonAction = async (id: string) => run((ctx) => moveToTrash(ctx, "person", id));
export const restorePersonAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "person", id));

// Papeles (vencimientos personales)
export const createPaperAction = async (_: S, fd: FormData) => run((ctx) => createReminder(ctx, obj(fd)));
export const renewPaperAction = async (id: string, _: S, fd: FormData) => run((ctx) => renewPaper(ctx, id, obj(fd)));
export const completePaperAction = async (id: string) => run((ctx) => completeReminder(ctx, id));
export const reopenPaperAction = async (id: string) => run((ctx) => reopenReminder(ctx, id));
export const deletePaperAction = async (id: string) => run((ctx) => moveToTrash(ctx, "reminder", id));
export const restorePaperAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "reminder", id));

// Presupuesto y rueda
export const setBudgetAction = async (_: S, fd: FormData) => run((ctx) => setBudget(ctx, obj(fd)));
export const deleteBudgetAction = async (id: string) => run((ctx) => moveToTrash(ctx, "budget", id));
export const restoreBudgetAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "budget", id));
export const saveCheckAction = async (_: S, fd: FormData) => run((ctx) => saveLifeCheck(ctx, obj(fd)));
