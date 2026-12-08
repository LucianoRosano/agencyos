"use server";

import type { Result } from "@agencyos/core";
import {
  addTripChecks,
  addTripCost,
  addTripStop,
  createExperience,
  createTrip,
  markExperienceDone,
  removeTripCheck,
  removeTripCost,
  removeTripStop,
  restoreExperience,
  saveExpPrefs,
  saveTripMemory,
  setExperienceStatus,
  setTripStatus,
  toggleTripCheck,
  toggleTripCost,
  updateExperience,
  updateTrip,
} from "@agencyos/modules/life/experiences";
import { moveToTrash, restoreFromTrash } from "@agencyos/modules/trash/service";
import { run } from "@/lib/action";

type S = Result<unknown> | null;
const fdo = (fd: FormData) => Object.fromEntries(fd);
type Kind = "experience" | "trip";
type ExpStatus = "wish" | "planned" | "done" | "dropped";
type TripStatus = "idea" | "planning" | "booked" | "done" | "cancelled";
type Prev = { status: string; doneOn: string | null; rating: number | null; memory: string | null; cost: string | null };

export const trashExpAction = async (kind: Kind, id: string) => run((ctx) => moveToTrash(ctx, kind, id));
export const restoreExpAction = async (kind: Kind, id: string) => run((ctx) => restoreFromTrash(ctx, kind, id));

export const saveExpPrefsAction = async (_: S, fd: FormData) => run((ctx) => saveExpPrefs(ctx, fdo(fd)));

export const createExperienceAction = async (_: S, fd: FormData) => run((ctx) => createExperience(ctx, fdo(fd)));
export const updateExperienceAction = async (id: string, _: S, fd: FormData) => run((ctx) => updateExperience(ctx, id, fdo(fd)));
export const doneExperienceAction = async (id: string, _: S, fd: FormData) => run((ctx) => markExperienceDone(ctx, id, fdo(fd)));
export const expStatusAction = async (id: string, status: ExpStatus) => run((ctx) => setExperienceStatus(ctx, id, status));
export const restoreExperienceAction = async (id: string, prev: Prev) => run((ctx) => restoreExperience(ctx, id, prev));

export const createTripAction = async (_: S, fd: FormData) => run((ctx) => createTrip(ctx, fdo(fd)));
export const updateTripAction = async (id: string, _: S, fd: FormData) => run((ctx) => updateTrip(ctx, id, fdo(fd)));
export const tripStatusAction = async (id: string, status: TripStatus) => run((ctx) => setTripStatus(ctx, id, status));
export const tripMemoryAction = async (id: string, _: S, fd: FormData) => run((ctx) => saveTripMemory(ctx, id, fdo(fd)));
export const addTripCostAction = async (id: string, _: S, fd: FormData) => run((ctx) => addTripCost(ctx, id, fdo(fd)));
export const toggleTripCostAction = async (id: string, cid: string) => run((ctx) => toggleTripCost(ctx, id, cid));
export const removeTripCostAction = async (id: string, cid: string) => run((ctx) => removeTripCost(ctx, id, cid));
export const addTripStopAction = async (id: string, _: S, fd: FormData) => run((ctx) => addTripStop(ctx, id, fdo(fd)));
export const removeTripStopAction = async (id: string, sid: string) => run((ctx) => removeTripStop(ctx, id, sid));
export const addTripChecksAction = async (id: string, _: S, fd: FormData) => run((ctx) => addTripChecks(ctx, id, fdo(fd)));
export const toggleTripCheckAction = async (id: string, cid: string) => run((ctx) => toggleTripCheck(ctx, id, cid));
export const removeTripCheckAction = async (id: string, cid: string) => run((ctx) => removeTripCheck(ctx, id, cid));
