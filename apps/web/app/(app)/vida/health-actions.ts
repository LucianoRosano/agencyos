"use server";

import type { Result } from "@agencyos/core";
import { addWorkout, createCheckup, importHealthCsv, logDay, setCheckupDone, setTargets, updateCheckup } from "@agencyos/modules/life/health";
import { moveToTrash, restoreFromTrash } from "@agencyos/modules/trash/service";
import { run } from "@/lib/action";

type S = Result<unknown> | null;
const fdo = (fd: FormData) => Object.fromEntries(fd);

export const logDayAction = async (_: S, fd: FormData) => run((ctx) => logDay(ctx, fdo(fd)));
export const addWorkoutAction = async (_: S, fd: FormData) => run((ctx) => addWorkout(ctx, fdo(fd)));
export const deleteLogAction = async (id: string) => run((ctx) => moveToTrash(ctx, "health_log", id));
export const restoreLogAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "health_log", id));
export const setTargetsAction = async (_: S, fd: FormData) => run((ctx) => setTargets(ctx, fdo(fd)));

export const createCheckupAction = async (_: S, fd: FormData) => run((ctx) => createCheckup(ctx, fdo(fd)));
export const updateCheckupAction = async (id: string, _: S, fd: FormData) => run((ctx) => updateCheckup(ctx, id, fdo(fd)));
export const checkupDoneAction = async (id: string, done: boolean, nextId?: string) => run((ctx) => setCheckupDone(ctx, id, done, nextId));
export const deleteCheckupAction = async (id: string) => run((ctx) => moveToTrash(ctx, "health_checkup", id));
export const restoreCheckupAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "health_checkup", id));

/** El archivo se lee en el navegador; acá llega el texto (se trata como dato). */
export const importHealthAction = async (text: string) => run((ctx) => importHealthCsv(ctx, text));
