"use server";

import type { Result } from "@agencyos/core";
import {
  createPurchaseOrder,
  createQuote,
  orderFromQuote,
  receivePurchaseItem,
  saveImportEstimate,
  setPurchaseOrderStatus,
  updateQuote,
} from "@agencyos/modules/procurement/service";
import { moveToTrash, restoreFromTrash } from "@agencyos/modules/trash/service";
import { run } from "@/lib/action";

type S = Result<unknown> | null;
const obj = (fd: FormData) => Object.fromEntries(fd);

// Cotizaciones
export const createQuoteAction = async (_: S, fd: FormData) => run(async (ctx) => ({ id: (await createQuote(ctx, obj(fd))).id }));
export const updateQuoteAction = async (id: string, _: S, fd: FormData) => run(async (ctx) => Boolean(await updateQuote(ctx, id, obj(fd))));
export const orderFromQuoteAction = async (quoteId: string) => run(async (ctx) => ({ id: (await orderFromQuote(ctx, quoteId)).id }));
export const deleteQuoteAction = async (id: string) => run((ctx) => moveToTrash(ctx, "supplier_quote", id));
export const restoreQuoteAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "supplier_quote", id));

// Órdenes
export const createOrderAction = async (_: S, fd: FormData) => run(async (ctx) => ({ id: (await createPurchaseOrder(ctx, obj(fd))).id }));
export const orderStatusAction = async (id: string, status: string) => run(async (ctx) => (await setPurchaseOrderStatus(ctx, id, status))?.status ?? null);
export const receiveItemAction = async (orderId: string, _: S, fd: FormData) =>
  run(async (ctx) => (await receivePurchaseItem(ctx, orderId, obj(fd)))?.status ?? null);
export const deleteOrderAction = async (id: string) => run((ctx) => moveToTrash(ctx, "purchase_order", id));
export const restoreOrderAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "purchase_order", id));

// Importación
export const saveImportAction = async (_: S, fd: FormData) => run(async (ctx) => ({ id: (await saveImportEstimate(ctx, obj(fd))).id }));
export const deleteImportAction = async (id: string) => run((ctx) => moveToTrash(ctx, "import_estimate", id));
export const restoreImportAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "import_estimate", id));
