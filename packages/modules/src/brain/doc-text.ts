import { getDb, schema } from "@agencyos/db";
import { eq, sql } from "drizzle-orm";
import { getStorage } from "../shared/storage";
import { analyzeText, countWords } from "./doc-analysis";
import { extractDocument } from "./extract";

/**
 * Texto leído de un documento de la Biblioteca (PDF, Word o texto), con resumen y datos detectados.
 * Se lee una sola vez por versión del archivo y queda guardado (`doc_text`): la ficha del documento, la búsqueda
 * y el índice del Cerebro lo reutilizan sin volver a abrir el archivo.
 */

type FileRow = typeof schema.file.$inferSelect;
export type DocTextRow = typeof schema.docText.$inferSelect;
export type DocStatus = "ready" | "empty" | "error";

/** Hasta 25 MB se lee; más grande se guarda igual pero no se lee (memoria del servidor). */
export const MAX_READ_BYTES = 25 * 1024 * 1024;

/** PDF, Word (.docx) o texto (txt, md, csv): lo que el Cerebro sabe leer. */
export const isDocMime = (mime: string) => mime === "application/pdf" || mime.includes("wordprocessingml") || mime.startsWith("text/");

/** Misma condición en SQL (listados). */
export const docMimeSql = sql`(${schema.file.mime} = 'application/pdf' or ${schema.file.mime} like '%wordprocessingml%' or ${schema.file.mime} like 'text/%')`;

/**
 * Devuelve el texto de la versión actual del archivo; si no está leído (o cambió de versión, o se pide `force`), lo lee
 * ahora y lo guarda. Sin contexto de usuario: lo usan el indexador (worker) y los servicios que ya verificaron acceso.
 */
export async function ensureDocText(f: FileRow, opts: { force?: boolean } = {}): Promise<DocTextRow | null> {
  if (!isDocMime(f.mime) || f.url) return null;
  const db = getDb();
  if (!opts.force) {
    const [cur] = await db.select().from(schema.docText).where(eq(schema.docText.fileId, f.id));
    if (cur && cur.version === f.currentVersion) return cur;
  }
  let status: DocStatus = "ready";
  let text = "";
  let pages: number | null = null;
  if (f.size > MAX_READ_BYTES) status = "error";
  else {
    try {
      ({ text, pages } = await extractDocument(await getStorage().get(f.storageKey), f.mime, f.name));
      if (countWords(text) < 5) status = "empty";
    } catch (e) {
      status = "error";
      console.error(`[cerebro] no se pudo leer el archivo ${f.id}:`, e instanceof Error ? e.message : e);
    }
  }
  const a = status === "ready" ? analyzeText(text) : { words: countWords(text), summary: [] as string[], facts: [] };
  const values = {
    workspaceId: f.workspaceId,
    version: f.currentVersion,
    status,
    pages,
    words: a.words,
    text: status === "ready" ? text : "",
    summary: a.summary,
    facts: a.facts,
    extractedAt: new Date(),
  };
  const [row] = await db
    .insert(schema.docText)
    .values({ fileId: f.id, ...values })
    .onConflictDoUpdate({ target: schema.docText.fileId, set: values })
    .returning();
  return row ?? null;
}
