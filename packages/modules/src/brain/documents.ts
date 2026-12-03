import { assertCan, type Ctx, formatDate, notFound, todayAR, validation, zOptUuid, zUuid } from "@agencyos/core";
import { recordEvent } from "@agencyos/core/events";
import { schema } from "@agencyos/db";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { updateFile } from "../library/service";
import { createNote } from "../notes/service";
import { assertFullAccess, assertOwned, getDb, scoped } from "../shared/db";
import { createTask } from "../tasks/service";
import { FACT_LABEL } from "./doc-analysis";
import { type DocStatus, docMimeSql, ensureDocText, isDocMime } from "./doc-text";
import { askBrain, type BrainHit, indexSource, queryTerms, relatedTo } from "./knowledge";

/**
 * Documentos del Cerebro: PDFs, Word y textos que subís para guardarlos como información. Se guardan en la Biblioteca
 * (cuota, versiones, papelera y descarga firmada) y el Cerebro los lee: resumen, datos detectados, búsqueda dentro del
 * texto y preguntas con la fuente. Solo dueño y administradores (el Cerebro no es parte del alcance de colaboradores).
 */

function guard(ctx: Ctx, action: "read" | "update" = "read") {
  assertCan(ctx, action, "note");
  assertFullAccess(ctx);
}

export const DOC_STATUS_LABEL: Record<DocStatus | "pending", string> = {
  ready: "Leído",
  empty: "Sin texto",
  error: "No se pudo leer",
  pending: "Por leer",
};

export type DocListItem = {
  id: string;
  name: string;
  mime: string;
  size: number;
  createdAt: Date;
  clientId: string | null;
  clientName: string | null;
  projectId: string | null;
  projectName: string | null;
  status: DocStatus | "pending";
  pages: number | null;
  words: number;
  lead: string | null;
  excerpts: string[];
};

/** Documentos (PDF, Word, texto) del espacio de trabajo, del más nuevo al más viejo; con `q`, solo los que lo mencionan. */
export async function listDocuments(ctx: Ctx, opts: { q?: string; clientId?: string; projectId?: string; limit?: number } = {}) {
  guard(ctx);
  const db = getDb();
  const q = (opts.q ?? "").trim().slice(0, 300);
  const terms = q ? queryTerms(q) : [];
  let hits: Map<string, BrainHit> | null = null;
  if (q) {
    if (!terms.length) return { items: [] as DocListItem[], terms, q };
    const ans = await askBrain(ctx, q, { types: ["file"], limit: 60, excerpts: 2 });
    hits = new Map(ans.hits.map((h) => [h.sourceId, h]));
    if (!hits.size) return { items: [] as DocListItem[], terms, q };
  }
  const rows = await db
    .select({
      id: schema.file.id,
      name: schema.file.name,
      mime: schema.file.mime,
      size: schema.file.size,
      createdAt: schema.file.createdAt,
      currentVersion: schema.file.currentVersion,
      clientId: schema.file.clientId,
      clientName: schema.client.name,
      projectId: schema.file.projectId,
      projectName: schema.project.name,
      docVersion: schema.docText.version,
      status: schema.docText.status,
      pages: schema.docText.pages,
      words: schema.docText.words,
      summary: schema.docText.summary,
    })
    .from(schema.file)
    .leftJoin(schema.docText, eq(schema.docText.fileId, schema.file.id))
    .leftJoin(schema.client, and(eq(schema.client.id, schema.file.clientId), eq(schema.client.workspaceId, schema.file.workspaceId)))
    .leftJoin(schema.project, and(eq(schema.project.id, schema.file.projectId), eq(schema.project.workspaceId, schema.file.workspaceId)))
    .where(
      and(
        scoped(schema.file, ctx),
        docMimeSql,
        isNull(schema.file.url),
        opts.clientId ? eq(schema.file.clientId, opts.clientId) : undefined,
        opts.projectId ? eq(schema.file.projectId, opts.projectId) : undefined,
        hits ? inArray(schema.file.id, [...hits.keys()]) : undefined,
      ),
    )
    .orderBy(desc(schema.file.createdAt))
    .limit(Math.min(opts.limit ?? 200, 500));
  const items: DocListItem[] = rows.map((r) => {
    const current = r.docVersion != null && r.docVersion === r.currentVersion;
    return {
      id: r.id,
      name: r.name,
      mime: r.mime,
      size: r.size,
      createdAt: r.createdAt,
      clientId: r.clientId,
      clientName: r.clientName,
      projectId: r.projectId,
      projectName: r.projectName,
      status: current ? (r.status as DocStatus) : "pending",
      pages: current ? r.pages : null,
      words: current ? (r.words ?? 0) : 0,
      lead: current ? (r.summary?.[0] ?? null) : null,
      excerpts: hits?.get(r.id)?.excerpts ?? [],
    };
  });
  if (hits) {
    const order = [...hits.keys()];
    items.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  }
  return { items, terms, q };
}

/** Totales para el encabezado: documentos, páginas y palabras leídas. */
export async function documentStats(ctx: Ctx) {
  guard(ctx);
  const [r] = await getDb()
    .select({
      docs: sql<number>`count(*)::int`,
      pages: sql<number>`coalesce(sum(${schema.docText.pages}), 0)::int`,
      words: sql<number>`coalesce(sum(${schema.docText.words}), 0)::int`,
    })
    .from(schema.file)
    .leftJoin(schema.docText, eq(schema.docText.fileId, schema.file.id))
    .where(and(scoped(schema.file, ctx), docMimeSql, isNull(schema.file.url)));
  return r ?? { docs: 0, pages: 0, words: 0 };
}

async function docFile(ctx: Ctx, id: string) {
  const [f] = await getDb()
    .select()
    .from(schema.file)
    .where(and(eq(schema.file.id, id), scoped(schema.file, ctx)));
  if (!f || !isDocMime(f.mime) || f.url) throw notFound("El documento");
  return f;
}

/** Ficha del documento: archivo, lectura (la hace ahora si falta), cliente/proyecto y lo relacionado en el Cerebro. */
export async function getDocument(ctx: Ctx, id: string) {
  guard(ctx);
  const f = await docFile(ctx, id);
  const doc = await ensureDocText(f);
  const db = getDb();
  const [client, project, related] = await Promise.all([
    f.clientId
      ? db
          .select({ id: schema.client.id, name: schema.client.name })
          .from(schema.client)
          .where(and(eq(schema.client.id, f.clientId), scoped(schema.client, ctx, { withArchived: true })))
          .then((r) => r[0] ?? null)
      : null,
    f.projectId
      ? db
          .select({ id: schema.project.id, name: schema.project.name })
          .from(schema.project)
          .where(and(eq(schema.project.id, f.projectId), scoped(schema.project, ctx, { withArchived: true })))
          .then((r) => r[0] ?? null)
      : null,
    relatedTo(ctx, "file", f.id, 6).catch(() => [] as BrainHit[]),
  ]);
  return { file: f, doc, client, project, related };
}

/**
 * Lee ya (sin esperar al worker) los documentos recién subidos y los suma al índice del Cerebro.
 * `force` vuelve a leer aunque la versión no haya cambiado («Volver a leer»).
 */
export async function readDocuments(ctx: Ctx, rawIds: unknown, opts: { force?: boolean } = {}) {
  guard(ctx, "update");
  const ids = z.array(zUuid).min(1).max(10).parse(rawIds);
  const out: { id: string; name: string; status: DocStatus; pages: number | null; words: number }[] = [];
  for (const id of ids) {
    const f = await docFile(ctx, id);
    const doc = await ensureDocText(f, { force: opts.force });
    await indexSource(ctx.workspaceId, "file", f.id);
    out.push({ id: f.id, name: f.name, status: (doc?.status as DocStatus) ?? "error", pages: doc?.pages ?? null, words: doc?.words ?? 0 });
  }
  return out;
}

/** Pregunta dentro de un solo documento: los pasajes que mejor responden, con la palabra resaltable. */
export async function askDocument(ctx: Ctx, id: string, question: string) {
  guard(ctx);
  const f = await docFile(ctx, id);
  const ans = await askBrain(ctx, question, { types: ["file"], sourceId: f.id, limit: 1, excerpts: 5 });
  return { terms: ans.terms, passages: ans.hits[0]?.excerpts ?? [] };
}

const linksInput = z.object({ clientId: zOptUuid, projectId: zOptUuid });

/** Vincula el documento a un cliente y/o proyecto (aparece en su ficha de Archivos y en su constelación). */
export async function linkDocument(ctx: Ctx, id: string, raw: unknown) {
  guard(ctx, "update");
  const input = linksInput.parse(raw);
  const f = await docFile(ctx, id);
  const db = getDb();
  await assertOwned(db, ctx, schema.client, input.clientId, "El cliente");
  await assertOwned(db, ctx, schema.project, input.projectId, "El proyecto");
  return updateFile(ctx, f.id, {
    name: f.name.slice(0, 120),
    description: f.description ?? "",
    folderId: f.folderId ?? "",
    clientId: input.clientId ?? "",
    projectId: input.projectId ?? "",
    siteId: f.siteId ?? "",
  });
}

/** Guarda el resumen y los datos del documento como nota (con enlace al documento), para escribir encima. */
export async function documentToNote(ctx: Ctx, id: string) {
  guard(ctx);
  assertCan(ctx, "create", "note");
  const f = await docFile(ctx, id);
  const doc = await ensureDocText(f);
  if (doc?.status !== "ready") throw validation("Este documento no tiene texto para resumir.");
  const groups = new Map<string, string[]>();
  for (const fact of doc.facts) groups.set(fact.kind, [...(groups.get(fact.kind) ?? []), fact.label]);
  const body = [
    `Resumen de [${f.name}](/cerebro/documentos/${f.id}) · ${doc.pages ? `${doc.pages} páginas · ` : ""}${doc.words.toLocaleString("es-AR")} palabras.`,
    "",
    "## Resumen",
    ...doc.summary.map((s) => `- ${s}`),
    ...(groups.size
      ? ["", "## Datos", ...[...groups.entries()].map(([k, v]) => `- **${FACT_LABEL[k as keyof typeof FACT_LABEL] ?? k}:** ${v.join(" · ")}`)]
      : []),
    "",
    "## Mis notas",
    "",
  ].join("\n");
  const base = `Resumen: ${f.name.replace(/\.[a-z0-9]{1,5}$/i, "")}`.slice(0, 180);
  for (let i = 0; i < 20; i++) {
    const title = i ? `${base} (${i + 1})` : base;
    try {
      return await createNote(ctx, {
        title,
        bodyMd: body,
        ...(f.projectId ? { entityType: "project", entityId: f.projectId } : f.clientId ? { entityType: "client", entityId: f.clientId } : {}),
      });
    } catch (e) {
      // título repetido: se prueba con el siguiente número
      if (!(e instanceof Error) || !/existe|repet|título/i.test(e.message)) throw e;
    }
  }
  throw validation("Ya hay muchas notas con ese título.");
}

const reminderInput = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida") });

/** Crea una tarea para una fecha detectada en el documento (vencimiento, entrega, renovación…). */
export async function documentReminder(ctx: Ctx, id: string, raw: unknown) {
  guard(ctx);
  const { date } = reminderInput.parse(raw);
  const f = await docFile(ctx, id);
  const doc = await ensureDocText(f);
  if (!doc?.facts.some((x) => x.kind === "date" && x.iso === date)) throw validation("Esa fecha no está en el documento.");
  if (date < todayAR()) throw validation("Esa fecha ya pasó.");
  const task = await createTask(ctx, {
    title: `Revisar «${f.name}» (${formatDate(date)})`.slice(0, 300),
    descriptionMd: `Fecha detectada en el documento: [${f.name}](/cerebro/documentos/${f.id}).`,
    dueDate: date,
    projectId: f.projectId ?? "",
    priority: 2,
  });
  await getDb().transaction((t) =>
    recordEvent(t, ctx, {
      type: "documento.recordatorio",
      entityType: "file",
      entityId: f.id,
      summary: `Agendó «${task.title}»`,
      payload: { taskId: task.id, date },
    }),
  );
  return task;
}
