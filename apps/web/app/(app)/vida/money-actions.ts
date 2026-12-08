"use server";

import type { Result } from "@agencyos/core";
import {
  addAlternative,
  addSavingsMove,
  canIAfford,
  createAsset,
  createPurchase,
  createSavingsGoal,
  removeAlternative,
  removeSavingsMove,
  setPurchaseStatus,
  setSavingsStatus,
  updateAsset,
  updatePurchase,
  updateSavingsGoal,
} from "@agencyos/modules/life/money";
import { moveToTrash, restoreFromTrash } from "@agencyos/modules/trash/service";
import { run } from "@/lib/action";

type S = Result<unknown> | null;
const fdo = (fd: FormData) => Object.fromEntries(fd);

// Objetivos de ahorro
export const createSavingsAction = async (_: S, fd: FormData) => run((ctx) => createSavingsGoal(ctx, fdo(fd)));
export const updateSavingsAction = async (id: string, _: S, fd: FormData) => run((ctx) => updateSavingsGoal(ctx, id, fdo(fd)));
export const savingsStatusAction = async (id: string, status: "active" | "done" | "dropped") => run((ctx) => setSavingsStatus(ctx, id, status));
export const addSavingsMoveAction = async (id: string, _: S, fd: FormData) => run((ctx) => addSavingsMove(ctx, id, fdo(fd)));
export const removeSavingsMoveAction = async (moveId: string) => run((ctx) => removeSavingsMove(ctx, moveId));
export const deleteSavingsAction = async (id: string) => run((ctx) => moveToTrash(ctx, "savings_goal", id));
export const restoreSavingsAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "savings_goal", id));

// Bienes y deudas
export const createAssetAction = async (_: S, fd: FormData) => run((ctx) => createAsset(ctx, fdo(fd)));
export const updateAssetAction = async (id: string, _: S, fd: FormData) => run((ctx) => updateAsset(ctx, id, fdo(fd)));
export const deleteAssetAction = async (id: string) => run((ctx) => moveToTrash(ctx, "life_asset", id));
export const restoreAssetAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "life_asset", id));

// Compras pensadas (nunca compran ni registran gastos solas)
export const createPurchaseAction = async (_: S, fd: FormData) => run((ctx) => createPurchase(ctx, fdo(fd)));
export const updatePurchaseAction = async (id: string, _: S, fd: FormData) => run((ctx) => updatePurchase(ctx, id, fdo(fd)));
export const addAlternativeAction = async (id: string, _: S, fd: FormData) => run((ctx) => addAlternative(ctx, id, fdo(fd)));
export const removeAlternativeAction = async (id: string, altId: string) => run((ctx) => removeAlternative(ctx, id, altId));
export const setPurchaseStatusAction = async (id: string, status: "thinking" | "bought" | "dropped") => run((ctx) => setPurchaseStatus(ctx, id, status));
export const deletePurchaseAction = async (id: string) => run((ctx) => moveToTrash(ctx, "planned_purchase", id));
export const restorePurchaseAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "planned_purchase", id));

/** ¿Me lo puedo permitir? Solo lee: no revalida la pantalla. */
export const affordAction = async (_: S, fd: FormData) => run((ctx) => canIAfford(ctx, fdo(fd)), { revalidate: false });
