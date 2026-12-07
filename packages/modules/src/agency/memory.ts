import { assertCan, type Ctx, forbidden, notFound, todayAR, validation } from "@agencyos/core";
import { recordEvent } from "@agencyos/core/events";
import { schema } from "@agencyos/db";
import { and, asc, desc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import { askBrain } from "../brain/knowledge";
import { getDb, scoped } from "../shared/db";
import { AGENCY_AGENTS, DEPARTMENT_KEYS } from "./registry";

/**
 * Memoria compartida de la Central (docs/20 §3): lo que vos o los agentes quieren que se recuerde.
 * Alcances: personal (solo el dueño), empresarial, por proyecto o negocio, por departamento, por agente y temporal (de una tarea o
 * misión; vence sola). La no personal entra al Cerebro y se busca junto con notas y documentos.
 */
export const MEMORY_SCOPES = ["personal", "business", "project", "department", "agent", "task"] as const;
export type MemoryScope = (typeof MEMORY_SCOPES)[number];
export const MEMORY_SCOPE_LABEL: Record<MemoryScope, string> = {
  personal: "Personal",
  business: "Empresarial",
  project: "De un proyecto o negocio",
  department: "De un departamento",
  agent: "De un agente",
  task: "Temporal",
};
export const MEMORY_SCOPE_HINT: Record<MemoryScope, string> = {
  personal: "Solo la ves vos (el dueño). No entra al Cerebro compartido.",
  business: "Datos de tus negocios y de la agencia que todos los agentes pueden usar.",
  project: "Vale para un proyecto o un negocio puntual.",
  department: "Lo que un departamento tiene que saber siempre.",
  agent: "Instrucciones o datos para un agente puntual (lo usa cuando trabaja).",
  task: "Para una tarea o misión: vence sola (por defecto, en 30 días).",
};

/** La personal: el dueño en persona (o el sistema). Un token MCP del dueño, solo si tiene el alcance de datos personales. */
const canSeePersonal = (ctx: Ctx) => ctx.role === "owner" && (ctx.actor.type !== "agent" || (ctx.scopes ?? []).includes("read:life"));

const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
export const memoryInput = z
  .object({
    scope: z.enum(MEMORY_SCOPES, { error: "Elegí un alcance" }),
    scopeRef: z.preprocess(blank, z.string().max(80).optional()),
    title: z.string().trim().min(2, "Escribí un título").max(160, "Hasta 160 caracteres"),
    body: z.string().trim().min(2, "Escribí qué hay que recordar").max(8000, "Hasta 8.000 caracteres"),
    pinned: z.preprocess((v) => v === true || v === "on" || v === "true", z.boolean()).optional(),
    expiresOn: z.preprocess(
      blank,
      z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida")
        .optional(),
    ),
  })
  .superRefine((v, c) => {
    if (v.scope === "department" && !(DEPARTMENT_KEYS as string[]).includes(v.scopeRef ?? ""))
      c.addIssue({ code: "custom", path: ["scopeRef"], message: "Elegí el departamento" });
    if (v.scope === "agent" && !AGENCY_AGENTS.some((a) => a.key === v.scopeRef)) c.addIssue({ code: "custom", path: ["scopeRef"], message: "Elegí el agente" });
    if (v.scope === "project" && !v.scopeRef) c.addIssue({ code: "custom", path: ["scopeRef"], message: "Elegí el proyecto o negocio" });
  });

function addDaysStr(day: string, n: number) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export async function remember(ctx: Ctx, raw: unknown, source: "user" | "agent" | "mission" = ctx.actor.type === "user" ? "user" : "agent") {
  assertCan(ctx, "create", "agency");
  const v = memoryInput.parse(raw);
  if (v.scope === "personal" && !canSeePersonal(ctx)) throw forbidden("La memoria personal es solo del dueño.");
  const today = todayAR();
  if (v.expiresOn && v.expiresOn < today) throw validation("La fecha de vencimiento ya pasó", { expiresOn: "Elegí una fecha futura" });
  const expiresOn = v.expiresOn ?? (v.scope === "task" ? addDaysStr(today, 30) : null);
  return getDb().transaction(async (t) => {
    // Sin duplicados: mismo alcance y mismo título → se actualiza.
    const [dup] = await t
      .select()
      .from(schema.agencyMemory)
      .where(
        and(
          scoped(schema.agencyMemory, ctx),
          eq(schema.agencyMemory.scope, v.scope),
          sql`coalesce(${schema.agencyMemory.scopeRef}, '') = ${v.scopeRef ?? ""}`,
          sql`lower(${schema.agencyMemory.title}) = ${v.title.toLowerCase()}`,
        ),
      )
      .limit(1);
    const values = { scope: v.scope, scopeRef: v.scopeRef ?? null, title: v.title, body: v.body, pinned: v.pinned ?? false, expiresOn, source };
    const [row] = dup
      ? await t
          .update(schema.agencyMemory)
          .set({ ...values, updatedAt: new Date() })
          .where(eq(schema.agencyMemory.id, dup.id))
          .returning()
      : await t
          .insert(schema.agencyMemory)
          .values({ ...values, workspaceId: ctx.workspaceId, createdBy: ctx.userId })
          .returning();
    if (!row) throw new Error("No se pudo guardar la memoria");
    await recordEvent(t, ctx, {
      type: dup ? "memoria.actualizada" : "memoria.creada",
      entityType: "agency_memory",
      entityId: row.id,
      summary: `${dup ? "Actualizó" : "Guardó"} en memoria (${MEMORY_SCOPE_LABEL[v.scope].toLowerCase()}): ${v.title}`,
    });
    return { ...row, updated: Boolean(dup) };
  });
}

export async function updateMemory(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "agency");
  const v = memoryInput.parse(raw);
  if (v.scope === "personal" && !canSeePersonal(ctx)) throw forbidden("La memoria personal es solo del dueño.");
  return getDb().transaction(async (t) => {
    const [cur] = await t
      .select()
      .from(schema.agencyMemory)
      .where(and(eq(schema.agencyMemory.id, id), scoped(schema.agencyMemory, ctx)));
    if (!cur || (cur.scope === "personal" && !canSeePersonal(ctx))) throw notFound("La memoria");
    const [row] = await t
      .update(schema.agencyMemory)
      .set({
        scope: v.scope,
        scopeRef: v.scopeRef ?? null,
        title: v.title,
        body: v.body,
        pinned: v.pinned ?? false,
        expiresOn: v.expiresOn ?? (v.scope === "task" ? (cur.expiresOn ?? addDaysStr(todayAR(), 30)) : null),
        updatedAt: new Date(),
      })
      .where(eq(schema.agencyMemory.id, id))
      .returning();
    await recordEvent(t, ctx, { type: "memoria.actualizada", entityType: "agency_memory", entityId: id, summary: `Actualizó la memoria: ${v.title}` });
    return row;
  });
}

export async function setMemoryPinned(ctx: Ctx, id: string, pinned: boolean) {
  assertCan(ctx, "update", "agency");
  const [row] = await getDb()
    .update(schema.agencyMemory)
    .set({ pinned, updatedAt: new Date() })
    .where(
      and(eq(schema.agencyMemory.id, id), scoped(schema.agencyMemory, ctx), canSeePersonal(ctx) ? undefined : sql`${schema.agencyMemory.scope} <> 'personal'`),
    )
    .returning();
  if (!row) throw notFound("La memoria");
  return row;
}

export type MemoryFilters = { scope?: string; scopeRef?: string; q?: string; includeExpired?: boolean; limit?: number };

export async function listMemory(ctx: Ctx, f: MemoryFilters = {}) {
  assertCan(ctx, "read", "agency");
  const M = schema.agencyMemory;
  const q = f.q?.trim();
  const today = todayAR();
  const rows = await getDb()
    .select()
    .from(M)
    .where(
      and(
        scoped(M, ctx),
        canSeePersonal(ctx) ? undefined : sql`${M.scope} <> 'personal'`,
        f.scope && (MEMORY_SCOPES as readonly string[]).includes(f.scope) ? eq(M.scope, f.scope) : undefined,
        f.scopeRef ? eq(M.scopeRef, f.scopeRef) : undefined,
        f.includeExpired ? undefined : or(isNull(M.expiresOn), sql`${M.expiresOn} >= ${today}`),
        q ? sql`(${M.title} ilike ${`%${q}%`} or ${M.body} ilike ${`%${q}%`})` : undefined,
      ),
    )
    .orderBy(desc(M.pinned), desc(M.updatedAt))
    .limit(f.limit ?? 200);
  const counts = await getDb()
    .select({ scope: M.scope, n: sql<number>`count(*)::int` })
    .from(M)
    .where(and(scoped(M, ctx), canSeePersonal(ctx) ? undefined : sql`${M.scope} <> 'personal'`, or(isNull(M.expiresOn), sql`${M.expiresOn} >= ${today}`)))
    .groupBy(M.scope)
    .orderBy(asc(M.scope));
  return { rows, counts: Object.fromEntries(counts.map((c) => [c.scope, c.n])) as Partial<Record<MemoryScope, number>>, canSeePersonal: canSeePersonal(ctx) };
}

export async function getMemory(ctx: Ctx, id: string) {
  assertCan(ctx, "read", "agency");
  const [row] = await getDb()
    .select()
    .from(schema.agencyMemory)
    .where(and(eq(schema.agencyMemory.id, id), scoped(schema.agencyMemory, ctx)));
  if (!row || (row.scope === "personal" && !canSeePersonal(ctx))) return null;
  return row;
}

/**
 * Buscar en la memoria: la compartida vía Cerebro (búsqueda de texto completo en español) y la personal (si sos el
 * dueño) con coincidencia simple. Para agentes y la Central.
 */
export async function searchMemory(ctx: Ctx, query: string, opts: { limit?: number; alsoBrain?: boolean } = {}) {
  assertCan(ctx, "read", "agency");
  const q = query.trim();
  if (q.length < 2) return { memory: [], brain: [] };
  const limit = opts.limit ?? 8;
  const shared = await askBrain(ctx, q, { types: ["memory"], limit });
  const personal = canSeePersonal(ctx) ? (await listMemory(ctx, { scope: "personal", q, limit })).rows : [];
  const hitIds = shared.hits.map((h) => h.sourceId);
  const scopes = hitIds.length
    ? new Map(
        (
          await getDb()
            .select({ id: schema.agencyMemory.id, scope: schema.agencyMemory.scope })
            .from(schema.agencyMemory)
            .where(and(scoped(schema.agencyMemory, ctx), inArray(schema.agencyMemory.id, hitIds)))
        ).map((r) => [r.id, r.scope as MemoryScope]),
      )
    : new Map<string, MemoryScope>();
  const ids = new Set<string>();
  const memory = [
    ...personal.map((m) => ({
      id: m.id,
      title: m.title,
      scope: m.scope as MemoryScope,
      excerpt: m.body.slice(0, 400),
      href: `/central/memoria?id=${m.id}`,
      date: m.updatedAt.toISOString().slice(0, 10),
    })),
    ...shared.hits.map((h) => ({
      id: h.sourceId,
      title: h.title,
      scope: scopes.get(h.sourceId) ?? ("business" as MemoryScope),
      excerpt: h.excerpts.join(" … "),
      href: h.href,
      date: h.date,
    })),
  ].filter((m) => {
    if (ids.has(m.id)) return false;
    ids.add(m.id);
    return true;
  });
  const brain = opts.alsoBrain ? (await askBrain(ctx, q, { types: ["note", "file", "decision", "interaction", "project", "client"], limit: 6 })).hits : [];
  return { memory: memory.slice(0, limit), brain };
}

/** Job diario: la memoria temporal vencida pasa a la papelera de forma lógica (se marca borrada). */
export async function purgeExpiredMemory() {
  const today = todayAR();
  const res = await getDb()
    .update(schema.agencyMemory)
    .set({ deletedAt: new Date() })
    .where(and(isNull(schema.agencyMemory.deletedAt), eq(schema.agencyMemory.scope, "task"), lt(schema.agencyMemory.expiresOn, today)))
    .returning({ id: schema.agencyMemory.id });
  return { expired: res.length };
}
