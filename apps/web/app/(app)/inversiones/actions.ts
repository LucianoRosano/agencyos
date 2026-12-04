"use server";

import { assertCan, type Result, validation } from "@agencyos/core";
import { refreshInvestPrices } from "@agencyos/modules/invest/prices";
import { addTx, createAsset, savePlan, setManualPrice, setTargets, updateAsset, updateTx } from "@agencyos/modules/invest/service";
import { hitRateLimit } from "@agencyos/modules/shared/rate-limit";
import { moveToTrash, restoreFromTrash } from "@agencyos/modules/trash/service";
import { run } from "@/lib/action";

type S = Result<unknown> | null;
const obj = (fd: FormData) => Object.fromEntries(fd);

export const createAssetAction = async (_: S, fd: FormData) => run((ctx) => createAsset(ctx, obj(fd)));
export const updateAssetAction = async (id: string, _: S, fd: FormData) => run((ctx) => updateAsset(ctx, id, obj(fd)));
export const deleteAssetAction = async (id: string) => run((ctx) => moveToTrash(ctx, "invest_asset", id));
export const restoreAssetAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "invest_asset", id));

export const addTxAction = async (_: S, fd: FormData) => run((ctx) => addTx(ctx, obj(fd)));
export const updateTxAction = async (id: string, _: S, fd: FormData) => run((ctx) => updateTx(ctx, id, obj(fd)));
export const deleteTxAction = async (id: string) => run((ctx) => moveToTrash(ctx, "invest_tx", id));
export const restoreTxAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "invest_tx", id));

export const setPriceAction = async (assetId: string, _: S, fd: FormData) => run((ctx) => setManualPrice(ctx, assetId, obj(fd)));
export const setTargetsAction = async (_: S, fd: FormData) => run((ctx) => setTargets(ctx, obj(fd)));
export const savePlanAction = async (assetId: string, _: S, fd: FormData) => run((ctx) => savePlan(ctx, assetId, obj(fd)));

/** «Actualizar precios ahora»: como mucho una vez por minuto por espacio de trabajo. */
export const refreshPricesAction = async () =>
  run(async (ctx) => {
    assertCan(ctx, "update", "investment");
    const { ok } = await hitRateLimit(`invest-refresh:${ctx.workspaceId}`, { name: "invest-refresh", max: 2, windowSec: 60 });
    if (!ok) throw validation("Ya se actualizaron hace un momento. Probá en un minuto.");
    const r = await refreshInvestPrices({ workspaceId: ctx.workspaceId });
    if (r.skipped) throw validation("Los precios automáticos están desactivados en este servidor.");
    return r;
  });
