import { assertCan, type Ctx, notFound, systemCtx, todayAR, validation } from "@agencyos/core";
import { recordEvent } from "@agencyos/core/events";
import { schema } from "@agencyos/db";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { providerState } from "../ai/queries";
import { startRun } from "../ai/service";
import { getDb, scoped } from "../shared/db";
import { createTask } from "../tasks/service";
import { type EngineResult, runEngine, type Signal } from "./engines";
import { AGENCY_AGENTS, agencyAgent, DEPARTMENTS, ROUTES } from "./registry";

/**
 * Orquestador de la Central (docs/20 §3): un pedido se divide en subtareas por agente (ruteo visible por palabras, el plan
 * se puede editar), cada subtarea la resuelve un motor propio (sin costo), un agente de IA (solo si hay clave y lo pide
 * una persona; si no, queda «falta la clave») o se convierte en tarea para vos. Al final se arma un informe y se marcan
 * contradicciones entre resultados. Un agente (MCP) puede crear misiones pero no ejecutar agentes de IA ni cambiar
 * permisos: lo que gasta o escribe afuera siempre lo dispara una persona.
 */
export const MAX_MISSION_AGENTS = 6;

export const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Agentes que intervienen según las palabras del pedido (sin repetir). Sin coincidencias: Chief of Staff y Memoria. */
export function routeRequest(request: string): string[] {
  const text = ` ${norm(request)} `;
  const picked: string[] = [];
  for (const r of ROUTES) if (r.words.some((w) => text.includes(w)) && !picked.includes(r.agent)) picked.push(r.agent);
  if (!picked.length) picked.push("chief_of_staff", "knowledge_manager");
  return picked.slice(0, MAX_MISSION_AGENTS);
}

const missionInput = z.object({
  request: z.string().trim().min(5, "Escribí el pedido (al menos 5 letras)").max(2000, "Hasta 2.000 caracteres"),
  title: z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), z.string().trim().max(160).optional()),
});

const titleOf = (req: string) => {
  const t = req.replace(/\s+/g, " ").trim();
  return t.length > 90 ? `${t.slice(0, 87)}…` : t;
};

export async function createMission(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "create", "agency");
  const v = missionInput.parse(raw);
  const agents = routeRequest(v.request);
  return getDb().transaction(async (t) => {
    const [m] = await t
      .insert(schema.agencyMission)
      .values({ workspaceId: ctx.workspaceId, request: v.request, title: v.title ?? titleOf(v.request), createdBy: ctx.userId })
      .returning();
    if (!m) throw new Error("No se pudo crear la misión");
    await t.insert(schema.agencyMissionTask).values(
      agents.map((key, index) => ({
        workspaceId: ctx.workspaceId,
        missionId: m.id,
        index,
        department: agencyAgent(key)?.department ?? "central",
        agentKey: key,
        instruction: v.request,
      })),
    );
    await recordEvent(t, ctx, { type: "mision.creada", entityType: "agency_mission", entityId: m.id, summary: `Nueva misión: ${m.title}` });
    return m;
  });
}

const planInput = z.object({
  agents: z.preprocess(
    (v) => (Array.isArray(v) ? v : typeof v === "string" ? v.split(",").filter(Boolean) : []),
    z.array(z.string()).min(1, "Elegí al menos un agente").max(MAX_MISSION_AGENTS, `Hasta ${MAX_MISSION_AGENTS} agentes`),
  ),
});

/** Editar el plan antes de ejecutar: qué agentes intervienen (sin repetir). */
export async function updateMissionPlan(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "agency");
  const v = planInput.parse(raw);
  const agents = [...new Set(v.agents)];
  const unknown = agents.filter((a) => !agencyAgent(a));
  if (unknown.length) throw validation("Hay agentes que no existen", { agents: unknown.join(", ") });
  return getDb().transaction(async (t) => {
    const [m] = await t
      .select()
      .from(schema.agencyMission)
      .where(and(eq(schema.agencyMission.id, id), scoped(schema.agencyMission, ctx)))
      .for("update");
    if (!m) throw notFound("La misión");
    if (m.status !== "planned") throw validation("La misión ya se ejecutó: creá una nueva para cambiar el plan.");
    await t.delete(schema.agencyMissionTask).where(eq(schema.agencyMissionTask.missionId, id));
    await t.insert(schema.agencyMissionTask).values(
      agents.map((key, index) => ({
        workspaceId: ctx.workspaceId,
        missionId: id,
        index,
        department: agencyAgent(key)?.department ?? "central",
        agentKey: key,
        instruction: m.request,
      })),
    );
    await recordEvent(t, ctx, {
      type: "mision.plan",
      entityType: "agency_mission",
      entityId: id,
      summary: `Cambió el plan de «${m.title}» (${agents.length} agentes)`,
    });
    return m;
  });
}

type TaskRow = typeof schema.agencyMissionTask.$inferSelect;

/** Contradicciones entre resultados (reglas explícitas, no opinión). */
export function detectConflicts(tasks: Pick<TaskRow, "agentKey" | "signal" | "data" | "status">[]): { a: string; b: string; detail: string }[] {
  const out: { a: string; b: string; detail: string }[] = [];
  const by = (k: string) => tasks.find((t) => t.agentKey === k && t.status === "done");
  const name = (k: string) => agencyAgent(k)?.name ?? k;
  const committee = by("investment_committee");
  const verdict = (committee?.data as { verdict?: string } | null)?.verdict;
  if (verdict === "favorable") {
    for (const k of ["cfo", "portfolio_manager"]) {
      const t = by(k);
      if (t?.signal === "alerta")
        out.push({
          a: "investment_committee",
          b: k,
          detail: `El comité ve favorable el activo, pero ${name(k)} marca problemas${k === "cfo" ? " en tus finanzas: invertir puede dejarte sin caja" : " en tu cartera (concentración o riesgo)"}.`,
        });
    }
  }
  const growth = tasks.find((t) => t.status === "done" && t.agentKey === "business_development" && t.signal === "atencion");
  const cfo = by("cfo");
  if (growth && cfo?.signal === "alerta")
    out.push({
      a: "business_development",
      b: "cfo",
      detail: "Hay oportunidades nuevas para crecer, pero el CFO marca problemas de caja: priorizá las que no requieren inversión.",
    });
  // Genérico: un área dice «todo bien» y otra «alerta».
  const ok = tasks.filter((t) => t.status === "done" && t.signal === "ok");
  const bad = tasks.filter((t) => t.status === "done" && t.signal === "alerta");
  for (const a of ok)
    for (const b of bad)
      if (!out.some((c) => (c.a === a.agentKey && c.b === b.agentKey) || (c.a === b.agentKey && c.b === a.agentKey)))
        out.push({
          a: a.agentKey,
          b: b.agentKey,
          detail: `${name(a.agentKey)} no ve problemas y ${name(b.agentKey)} marca una alerta: mirá los dos informes.`,
        });
  return out.slice(0, 8);
}

const SIGNAL_RANK: Record<string, number> = { alerta: 0, atencion: 1, info: 2, ok: 3 };

function buildReport(m: { title: string; request: string }, tasks: TaskRow[], conflicts: { a: string; b: string; detail: string }[]) {
  const name = (k: string) => agencyAgent(k)?.name ?? k;
  const head = `# ${m.title}\n\n> ${m.request.replace(/\n/g, " ")}\n`;
  const summary = tasks
    .map((t) => `- **${name(t.agentKey)}**: ${STATUS_TEXT[t.status] ?? t.status}${t.signal ? ` · ${SIGNAL_TEXT[t.signal as Signal] ?? t.signal}` : ""}`)
    .join("\n");
  const body = [...tasks]
    .sort((a, b) => (SIGNAL_RANK[a.signal ?? "info"] ?? 2) - (SIGNAL_RANK[b.signal ?? "info"] ?? 2) || a.index - b.index)
    .filter((t) => t.resultMd)
    .map((t) => t.resultMd?.replace(/^# /m, "## "))
    .join("\n\n---\n\n");
  const conf = conflicts.length ? `\n\n## Contradicciones\n${conflicts.map((c) => `- ${c.detail}`).join("\n")}` : "";
  return `${head}\n## Quién intervino\n${summary}${conf}\n\n${body}`;
}

export const STATUS_TEXT: Record<string, string> = {
  pending: "pendiente",
  done: "listo",
  failed: "falló",
  queued: "en cola (agente de IA)",
  needs_key: "falta la clave de IA",
  task_created: "quedó como tarea para vos",
  skipped: "se hace en su sección",
};
export const SIGNAL_TEXT: Record<Signal, string> = { ok: "sin problemas", atencion: "para mirar", alerta: "alerta", info: "informativo" };

/** Ejecuta las subtareas pendientes. */
export async function executeMission(ctx: Ctx, id: string, opts: { today?: string } = {}) {
  assertCan(ctx, "update", "agency");
  const today = opts.today ?? todayAR();
  const db = getDb();
  const [m] = await db
    .select()
    .from(schema.agencyMission)
    .where(and(eq(schema.agencyMission.id, id), scoped(schema.agencyMission, ctx)));
  if (!m) throw notFound("La misión");
  const tasks = await db
    .select()
    .from(schema.agencyMissionTask)
    .where(and(eq(schema.agencyMissionTask.missionId, id), eq(schema.agencyMissionTask.workspaceId, ctx.workspaceId)))
    .orderBy(asc(schema.agencyMissionTask.index));
  const human = ctx.actor.type === "user";
  const ai = human ? await providerState(ctx) : null;

  for (const task of tasks.filter((t) => t.status === "pending" || t.status === "failed" || t.status === "needs_key")) {
    const agent = agencyAgent(task.agentKey);
    const started = Date.now();
    let set: Partial<TaskRow> = {};
    try {
      if (!agent) throw new Error("El agente ya no existe en el registro");
      if (agent.engine.kind === "engine") {
        const r: EngineResult = await runEngine(ctx, agent.engine.engine, { instruction: task.instruction, agent, today });
        const links = r.links.length ? `\n\n${r.links.map((l) => `[${l.label}](${l.href})`).join(" · ")}` : "";
        set = { status: "done", resultMd: `${r.md}${links}`, signal: r.signal, data: r.data };
      } else if (agent.engine.kind === "ai") {
        if (!human || !ai?.configured) {
          set = {
            status: "needs_key",
            resultMd: `## ${agent.name}\n${human ? "Este agente usa IA y todavía no cargaste la clave (IA → Configuración). Lo demás de la misión funciona igual." : "Los agentes de IA solo los dispara una persona desde la Central."}`,
            signal: "info",
          };
        } else {
          const run = await startRun(ctx, {
            agentKey: agent.engine.aiKey,
            request: `Pedido de la Central (${agent.name}): ${task.instruction}`.slice(0, 4000),
          });
          set = { status: "queued", runId: run.id, resultMd: `## ${agent.name}\nEn cola: la respuesta aparece acá cuando termine.`, signal: "info" };
        }
      } else {
        const href = agent.engine.href;
        if (human && agent.autonomy >= 2) {
          const t = await createTask(ctx, {
            title: `${agent.name}: ${task.instruction}`.slice(0, 300),
            descriptionMd: `Pedido de la Central (misión «${m.title}»). Se hace en ${href}.`,
            priority: 3,
          });
          set = {
            status: "task_created",
            taskId: t.id,
            resultMd: `## ${agent.name}\nSe hace en [su sección](${href}): quedó como tarea para vos.`,
            signal: "info",
          };
        } else set = { status: "skipped", resultMd: `## ${agent.name}\nSe hace en [su sección](${href}).`, signal: "info" };
      }
    } catch (e) {
      set = {
        status: "failed",
        error: e instanceof Error ? e.message.slice(0, 500) : String(e),
        resultMd: `## ${agent?.name ?? task.agentKey}\nNo se pudo completar: ${e instanceof Error ? e.message : String(e)}`,
        signal: "info",
      };
    }
    await db
      .update(schema.agencyMissionTask)
      .set({ ...set, ms: Date.now() - started, finishedAt: new Date() })
      .where(eq(schema.agencyMissionTask.id, task.id));
  }
  return finalize(ctx, id);
}

/** Recalcula estado, informe y contradicciones (también al terminar un agente de IA). */
async function finalize(ctx: Ctx, id: string) {
  const db = getDb();
  const [m] = await db.select().from(schema.agencyMission).where(eq(schema.agencyMission.id, id));
  if (!m) throw notFound("La misión");
  const tasks = await db.select().from(schema.agencyMissionTask).where(eq(schema.agencyMissionTask.missionId, id)).orderBy(asc(schema.agencyMissionTask.index));
  const conflicts = detectConflicts(tasks);
  const finished = (s: string) => ["done", "skipped", "task_created"].includes(s);
  const status = tasks.every((t) => finished(t.status)) ? "done" : tasks.every((t) => t.status === "failed") ? "failed" : "partial";
  const reportMd = buildReport(m, tasks, conflicts);
  return db.transaction(async (t) => {
    const [row] = await t
      .update(schema.agencyMission)
      .set({ status, reportMd, conflicts, executedAt: m.executedAt ?? new Date(), updatedAt: new Date() })
      .where(eq(schema.agencyMission.id, id))
      .returning();
    await recordEvent(t, ctx, {
      type: "mision.ejecutada",
      entityType: "agency_mission",
      entityId: id,
      summary: `Misión «${m.title}»: ${status === "done" ? "lista" : status === "partial" ? "con partes pendientes" : "falló"}${conflicts.length ? ` (${conflicts.length} contradicciones)` : ""}`,
    });
    return row;
  });
}

/** Trae las respuestas de los agentes de IA que ya terminaron. */
export async function refreshMission(ctx: Ctx, id: string) {
  assertCan(ctx, "read", "agency");
  const db = getDb();
  const queued = await db
    .select({ t: schema.agencyMissionTask, run: schema.agentRun })
    .from(schema.agencyMissionTask)
    .innerJoin(schema.agentRun, eq(schema.agentRun.id, schema.agencyMissionTask.runId))
    .where(
      and(eq(schema.agencyMissionTask.missionId, id), eq(schema.agencyMissionTask.workspaceId, ctx.workspaceId), eq(schema.agencyMissionTask.status, "queued")),
    );
  let changed = 0;
  for (const { t, run } of queued) {
    if (run.status === "queued" || run.status === "running") continue;
    const ok = run.status === "succeeded";
    await db
      .update(schema.agencyMissionTask)
      .set({
        status: ok ? "done" : "failed",
        resultMd: ok ? `## ${agencyAgent(t.agentKey)?.name ?? t.agentKey}\n${run.outputMd ?? ""}` : t.resultMd,
        error: ok ? null : (run.errorMessage ?? `Terminó con estado ${run.status}`),
        finishedAt: new Date(),
      })
      .where(eq(schema.agencyMissionTask.id, t.id));
    changed++;
  }
  return changed ? finalize(ctx, id) : null;
}

/** Job: actualiza todas las misiones con agentes de IA en cola. */
export async function refreshQueuedMissions() {
  const rows = await getDb()
    .selectDistinct({ missionId: schema.agencyMissionTask.missionId, workspaceId: schema.agencyMissionTask.workspaceId })
    .from(schema.agencyMissionTask)
    .where(eq(schema.agencyMissionTask.status, "queued"))
    .limit(50);
  let n = 0;
  for (const r of rows) if (await refreshMission(systemCtx(r.workspaceId), r.missionId)) n++;
  return { refreshed: n };
}

export async function listMissions(ctx: Ctx, opts: { limit?: number } = {}) {
  assertCan(ctx, "read", "agency");
  const M = schema.agencyMission;
  return getDb()
    .select({
      id: M.id,
      title: M.title,
      status: M.status,
      createdAt: M.createdAt,
      executedAt: M.executedAt,
      conflicts: sql<number>`jsonb_array_length(${M.conflicts})`,
      agents: sql<string[]>`(select array_agg(t.agent_key order by t.index) from agency_mission_task t where t.mission_id = "agency_mission"."id")`,
    })
    .from(M)
    .where(scoped(M, ctx))
    .orderBy(desc(M.createdAt))
    .limit(opts.limit ?? 50);
}

export async function getMission(ctx: Ctx, id: string) {
  assertCan(ctx, "read", "agency");
  const [m] = await getDb()
    .select()
    .from(schema.agencyMission)
    .where(and(eq(schema.agencyMission.id, id), scoped(schema.agencyMission, ctx)));
  if (!m) return null;
  const tasks = await getDb()
    .select()
    .from(schema.agencyMissionTask)
    .where(and(eq(schema.agencyMissionTask.missionId, id), eq(schema.agencyMissionTask.workspaceId, ctx.workspaceId)))
    .orderBy(asc(schema.agencyMissionTask.index));
  return { mission: m, tasks: tasks.map((t) => ({ ...t, agent: agencyAgent(t.agentKey) ?? null })) };
}

export type MissionDetail = NonNullable<Awaited<ReturnType<typeof getMission>>>;

/** Historial de un agente: sus subtareas recientes. */
export async function agentHistory(ctx: Ctx, agentKey: string, limit = 20) {
  assertCan(ctx, "read", "agency");
  return getDb()
    .select({ t: schema.agencyMissionTask, title: schema.agencyMission.title })
    .from(schema.agencyMissionTask)
    .innerJoin(schema.agencyMission, eq(schema.agencyMission.id, schema.agencyMissionTask.missionId))
    .where(and(eq(schema.agencyMissionTask.workspaceId, ctx.workspaceId), eq(schema.agencyMissionTask.agentKey, agentKey)))
    .orderBy(desc(schema.agencyMissionTask.createdAt))
    .limit(limit);
}

/** Actividad por agente en los últimos 30 días (para el registro y la observabilidad). */
export async function agentActivity(ctx: Ctx) {
  assertCan(ctx, "read", "agency");
  const T = schema.agencyMissionTask;
  const rows = await getDb()
    .select({
      agentKey: T.agentKey,
      runs: sql<number>`count(*)::int`,
      failed: sql<number>`count(*) filter (where ${T.status} = 'failed')::int`,
      avgMs: sql<number | null>`avg(${T.ms})::int`,
      last: sql<Date | null>`max(${T.createdAt})`,
    })
    .from(T)
    .where(and(eq(T.workspaceId, ctx.workspaceId), sql`${T.createdAt} >= now() - interval '30 days'`))
    .groupBy(T.agentKey);
  return new Map(rows.map((r) => [r.agentKey, r]));
}

export const departmentName = (k: string) => DEPARTMENTS.find((d) => d.key === k)?.name ?? k;
export const agentOptions = () => AGENCY_AGENTS.map((a) => ({ key: a.key, name: a.name, department: a.department }));
