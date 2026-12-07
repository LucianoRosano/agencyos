"use server";

import type { Result } from "@agencyos/core";
import { moveToTrash, restoreFromTrash } from "@agencyos/modules/trash/service";
import { saveSimulation } from "@agencyos/modules/twin/service";
import { run } from "@/lib/action";

type S = Result<unknown> | null;

export const saveSimulationAction = async (_: S, fd: FormData) => run(async (ctx) => ({ id: (await saveSimulation(ctx, Object.fromEntries(fd))).id }));
export const deleteSimulationAction = async (id: string) => run((ctx) => moveToTrash(ctx, "simulation", id));
export const restoreSimulationAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "simulation", id));
