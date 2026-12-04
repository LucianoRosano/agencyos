"use server";

import type { Result } from "@agencyos/core";
import { setMonthGoals } from "@agencyos/modules/business/goals";
import { run } from "@/lib/action";

type S = Result<unknown> | null;

export const setMonthGoalsAction = async (_: S, fd: FormData) => run((ctx) => setMonthGoals(ctx, Object.fromEntries(fd)));
