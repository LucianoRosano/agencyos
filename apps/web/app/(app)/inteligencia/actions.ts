"use server";

import type { Result } from "@agencyos/core";
import { opportunityFromIntel } from "@agencyos/modules/agency/opportunities";
import { dismissIntelItem, refreshIntelNow, saveIntelItem, saveIntelSettings } from "@agencyos/modules/intel/service";
import { run } from "@/lib/action";

type S = Result<unknown> | null;

export const saveIntelSettingsAction = async (_: S, fd: FormData) => run((ctx) => saveIntelSettings(ctx, Object.fromEntries(fd)));
export const refreshIntelAction = async (channel?: string) => run(async (ctx) => (await refreshIntelNow(ctx, channel)).added);
export const saveIntelAction = async (id: string, saved: boolean) => run(async (ctx) => Boolean(await saveIntelItem(ctx, id, saved)));
export const dismissIntelAction = async (id: string, dismissed: boolean) => run(async (ctx) => Boolean(await dismissIntelItem(ctx, id, dismissed)));
export const intelToOpportunityAction = async (id: string) => run(async (ctx) => ({ id: (await opportunityFromIntel(ctx, id)).id }));
