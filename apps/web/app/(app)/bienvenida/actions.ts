"use server";

import type { Result } from "@agencyos/core";
import { completeOnboarding, setFirstStepsHidden } from "@agencyos/modules/onboarding/service";
import { run } from "@/lib/action";

type S = Result<unknown> | null;
export const completeOnboardingAction = async (_: S, fd: FormData) =>
  run(async (ctx) => {
    await completeOnboarding(ctx, Object.fromEntries(fd));
    return { ok: true };
  });
export const hideFirstStepsAction = async () => run((ctx) => setFirstStepsHidden(ctx, true));
export const showFirstStepsAction = async () => run((ctx) => setFirstStepsHidden(ctx, false));
