"use server";

import type { Result } from "@agencyos/core";
import { moveToTrash, restoreFromTrash } from "@agencyos/modules/trash/service";
import {
  addVentureContact,
  addVenturePrice,
  connectWoo,
  createVenture,
  disconnectWoo,
  saveVentureMonth,
  saveViability,
  syncWoo,
  updateVenture,
} from "@agencyos/modules/ventures/service";
import { run } from "@/lib/action";

type S = Result<unknown> | null;
const obj = (fd: FormData) => Object.fromEntries(fd);

export const createVentureAction = async (_: S, fd: FormData) => run(async (ctx) => ({ id: (await createVenture(ctx, obj(fd))).id }));
export const updateVentureAction = async (id: string, _: S, fd: FormData) =>
  run(async (ctx) => {
    await updateVenture(ctx, id, obj(fd));
    return { id };
  });
export const deleteVentureAction = async (id: string) => run((ctx) => moveToTrash(ctx, "venture", id));
export const restoreVentureAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "venture", id));

export const saveMonthAction = async (id: string, _: S, fd: FormData) => run(async (ctx) => Boolean(await saveVentureMonth(ctx, id, obj(fd))));
export const addContactAction = async (id: string, _: S, fd: FormData) => run(async (ctx) => ({ id: (await addVentureContact(ctx, id, obj(fd))).id }));
export const deleteContactAction = async (id: string) => run((ctx) => moveToTrash(ctx, "venture_contact", id));
export const restoreContactAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "venture_contact", id));
export const addPriceAction = async (id: string, _: S, fd: FormData) => run(async (ctx) => ({ id: (await addVenturePrice(ctx, id, obj(fd))).id }));
export const deletePriceAction = async (id: string) => run((ctx) => moveToTrash(ctx, "venture_price", id));
export const restorePriceAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "venture_price", id));
export const saveViabilityAction = async (id: string, _: S, fd: FormData) =>
  run(async (ctx) => Boolean(await saveViability(ctx, id, obj(fd) as Record<string, unknown>)));

export const connectWooAction = async (id: string, _: S, fd: FormData) => run((ctx) => connectWoo(ctx, id, obj(fd)));
export const syncWooAction = async (id: string) => run((ctx) => syncWoo(ctx, id));
export const disconnectWooAction = async (id: string) => run((ctx) => disconnectWoo(ctx, id));
