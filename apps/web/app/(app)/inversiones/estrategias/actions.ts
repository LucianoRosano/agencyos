"use server";

import { assertCan, type Result, validation } from "@agencyos/core";
import { hitRateLimit } from "@agencyos/modules/shared/rate-limit";
import { retestStrategy, runSearch, saveFromSearch, saveStrategy, saveTemplate, setFollowing, updateStrategy } from "@agencyos/modules/strategy/service";
import { moveToTrash, restoreFromTrash } from "@agencyos/modules/trash/service";
import { run } from "@/lib/action";

type S = Result<unknown> | null;
const obj = (fd: FormData) => Object.fromEntries(fd);

/** Buscar: como mucho 6 por minuto (cada una prueba miles de reglas). «Otro ticker» reemplaza al de la lista. */
export const searchAction = async (_: S, fd: FormData) =>
  run(async (ctx) => {
    assertCan(ctx, "create", "investment");
    const { ok } = await hitRateLimit(`strategy-search:${ctx.workspaceId}`, { name: "strategy-search", max: 6, windowSec: 60 });
    if (!ok) throw validation("Hiciste muchas búsquedas seguidas. Esperá un minuto.");
    const raw = obj(fd);
    const custom = String(raw.custom ?? "").trim();
    return runSearch(ctx, { ...raw, symbol: custom || raw.symbol });
  });

export const saveFromSearchAction = async (searchId: string, index: number, following: boolean) =>
  run((ctx) => saveFromSearch(ctx, { searchId, index, following }));

export const saveStrategyAction = async (input: {
  name?: string;
  symbol: string;
  unit: string;
  costPct: string;
  rules: string;
  origin: string;
  following: boolean;
}) => run((ctx) => saveStrategy(ctx, input));

export const saveTemplateAction = async (_: S, fd: FormData) => run((ctx) => saveTemplate(ctx, obj(fd)));

export const updateStrategyAction = async (id: string, _: S, fd: FormData) => run((ctx) => updateStrategy(ctx, id, obj(fd)));
export const followStrategyAction = async (id: string, following: boolean) => run((ctx) => setFollowing(ctx, id, following));
export const retestStrategyAction = async (id: string) => run((ctx) => retestStrategy(ctx, id));
export const deleteStrategyAction = async (id: string) => run((ctx) => moveToTrash(ctx, "strategy", id));
export const restoreStrategyAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "strategy", id));
