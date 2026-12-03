"use server";

import { documentReminder, documentToNote, linkDocument, readDocuments } from "@agencyos/modules/brain/documents";
import { run } from "@/lib/action";

/** Lee ya los documentos recién subidos (resumen, datos e índice del Cerebro). */
export const readDocumentsAction = async (ids: string[]) => run((ctx) => readDocuments(ctx, ids));

/** «Volver a leer»: relee el documento aunque no haya cambiado de versión. */
export const rereadDocumentAction = async (id: string) => run((ctx) => readDocuments(ctx, [id], { force: true }));

export const linkDocumentAction = async (id: string, _prev: unknown, fd: FormData) => run((ctx) => linkDocument(ctx, id, Object.fromEntries(fd)));

export const documentToNoteAction = async (id: string) => run(async (ctx) => (await documentToNote(ctx, id)).id);

export const documentReminderAction = async (id: string, date: string) => run(async (ctx) => (await documentReminder(ctx, id, { date })).id);
