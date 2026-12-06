"use server";

import { assertCan, type Result, validation } from "@agencyos/core";
import { convokeCommittee } from "@agencyos/modules/invest/committee";
import { setPlanning } from "@agencyos/modules/invest/planning";
import { refreshInvestPrices } from "@agencyos/modules/invest/prices";
import { addTx, createAsset, savePlan, setManualPrice, setTargets, updateAsset, updateTx } from "@agencyos/modules/invest/service";
import { refreshMarketHistory } from "@agencyos/modules/market/jobs";
import { hitRateLimit } from "@agencyos/modules/shared/rate-limit";
import { moveToTrash, restoreFromTrash } from "@agencyos/modules/trash/service";
import { run } from "@/lib/action";

type S = Result<unknown> | null;
const obj = (fd: FormData) => Object.fromEntries(fd);
/** Operaciones: los errores del diario son varias casillas con el mismo nombre. */
const txObj = (fd: FormData) => ({ ...Object.fromEntries(fd), mistakes: fd.getAll("mistakes").map(String) });

export const createAssetAction = async (_: S, fd: FormData) => run((ctx) => createAsset(ctx, obj(fd)));
export const updateAssetAction = async (id: string, _: S, fd: FormData) => run((ctx) => updateAsset(ctx, id, obj(fd)));
export const deleteAssetAction = async (id: string) => run((ctx) => moveToTrash(ctx, "invest_asset", id));
export const restoreAssetAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "invest_asset", id));

export const addTxAction = async (_: S, fd: FormData) => run((ctx) => addTx(ctx, txObj(fd)));
export const updateTxAction = async (id: string, _: S, fd: FormData) => run((ctx) => updateTx(ctx, id, txObj(fd)));
export const deleteTxAction = async (id: string) => run((ctx) => moveToTrash(ctx, "invest_tx", id));
export const restoreTxAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "invest_tx", id));

export const setPriceAction = async (assetId: string, _: S, fd: FormData) => run((ctx) => setManualPrice(ctx, assetId, obj(fd)));
export const setPlanningAction = async (_: S, fd: FormData) => run((ctx) => setPlanning(ctx, obj(fd)));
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

/** Baja ahora el historial del mercado (normalmente lo hace el worker cada mañana). */
export const refreshMarketAction = async () =>
  run(async (ctx) => {
    assertCan(ctx, "update", "investment");
    const { ok } = await hitRateLimit(`market-refresh:${ctx.workspaceId}`, { name: "market-refresh", max: 1, windowSec: 300 });
    if (!ok) throw validation("El mercado se actualizó hace un momento. Probá en unos minutos.");
    const r = await refreshMarketHistory();
    if (r.skipped) throw validation("Los datos automáticos del mercado están desactivados en este servidor.");
    return { symbols: r.symbols, errors: r.errors.length };
  });

/** Comité de inversión: junta las seis miradas y guarda el informe. Nunca opera. */
export const convokeCommitteeAction = async (_: S, fd: FormData) =>
  run(async (ctx) => {
    assertCan(ctx, "create", "investment");
    const { ok } = await hitRateLimit(`committee:${ctx.workspaceId}`, { name: "committee", max: 6, windowSec: 60 });
    if (!ok) throw validation("Demasiadas reuniones seguidas. Probá en un minuto.");
    const r = await convokeCommittee(ctx, obj(fd));
    return { id: r.id as string };
  });
export const deleteCommitteeAction = async (id: string) => run((ctx) => moveToTrash(ctx, "invest_committee", id));
export const restoreCommitteeAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "invest_committee", id));
