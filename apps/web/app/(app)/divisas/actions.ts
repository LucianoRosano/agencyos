"use server";

import type { Result } from "@agencyos/core";
import { createFxAlert } from "@agencyos/modules/fx/service";
import { moveToTrash, restoreFromTrash } from "@agencyos/modules/trash/service";
import { run } from "@/lib/action";

type S = Result<unknown> | null;

export const createFxAlertAction = async (_: S, fd: FormData) => run((ctx) => createFxAlert(ctx, Object.fromEntries(fd)));
export const deleteFxAlertAction = async (id: string) => run((ctx) => moveToTrash(ctx, "fx_alert", id));
export const restoreFxAlertAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "fx_alert", id));
