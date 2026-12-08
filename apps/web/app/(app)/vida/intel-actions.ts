"use server";

import type { Result } from "@agencyos/core";
import {
  addFact,
  opportunityFeedback,
  resetOpportunityFeedback,
  saveBalancePrefs,
  saveLifeModules,
  setFactStatus,
  updateFact,
} from "@agencyos/modules/life/intel";
import { run } from "@/lib/action";

type S = Result<unknown> | null;
const fdo = (fd: FormData) => Object.fromEntries(fd);

export const addFactAction = async (_: S, fd: FormData) => run((ctx) => addFact(ctx, fdo(fd)));
export const updateFactAction = async (id: string, _: S, fd: FormData) => run((ctx) => updateFact(ctx, id, fdo(fd)));
export const factStatusAction = async (id: string, status: "suggested" | "validated" | "rejected") => run((ctx) => setFactStatus(ctx, id, status));

export const oppAction = async (key: string, action: "dismiss" | "snooze" | "restore") => run((ctx) => opportunityFeedback(ctx, { key, action }));
export const resetOppAction = async () => run((ctx) => resetOpportunityFeedback(ctx));

export const saveBalancePrefsAction = async (_: S, fd: FormData) => run((ctx) => saveBalancePrefs(ctx, fdo(fd)));
export const saveLifeModulesAction = async (_: S, fd: FormData) => run((ctx) => saveLifeModules(ctx, fdo(fd)));
