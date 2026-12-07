import {
  addDays,
  addMoney,
  assertCan,
  type Ctx,
  cmpMoney,
  forbidden,
  formatMoney,
  notFound,
  systemCtx,
  todayAR,
  validation,
  zInt,
  zOptDate,
  zOptMoney,
  zOptText,
  zOptUuid,
  zPositiveMoney,
  zRequired,
} from "@agencyos/core";
import { AUTONOMY_ACTION_LABEL, type AutonomyAction, autonomyDecision, EXECUTION_LIMITS } from "@agencyos/core/autonomy";
import { recordEvent } from "@agencyos/core/events";
import { type ObjectiveKpi, schema } from "@agencyos/db";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { runEngine } from "../agency/engines";
import { ENGINES, type EngineKey } from "../agency/registry";
import { saveVentureForecast } from "../forecast/service";
import { listRisks } from "../risk/service";
import { getDb, scoped, type Tx } from "../shared/db";
import { createTask } from "../tasks/service";
import { saveSimulation } from "../twin/service";
import {
  guessKind,
  OBJECTIVE_KIND_LABEL,
  OBJECTIVE_KINDS,
  type ObjectiveKind,
  planFor,
  STEP_KIND_LABEL,
  type StepKind,
  type StepTemplate,
  simulationLeversFor,
} from "./plan";

/**
 * Objetivos con plan y ejecución controlada (docs/21 §2, Objective-Driven Intelligence).
 *
 * Ciclo: la persona escribe el objetivo → la Central lo interpreta y propone un plan (borrador) → la persona lo revisa
 * y lo activa → «Avanzar» ejecuta hasta EXECUTION_LIMITS.stepsPerRun pasos listos, cada uno según la política de
 * autonomía del objetivo: lo que el nivel permite corre solo (motores, simulaciones, pronósticos), lo que no queda
 * esperando aprobación, y el trabajo humano se convierte en tareas. Nunca envía nada afuera ni mueve dinero.
 * Topes: pasos por corrida, iteraciones totales y replanificaciones; al pasarse del presupuesto se pausa solo.
 */

type Objective = typeof schema.objective.$inferSelect;
type Step = typeof schema.objectiveStep.$inferSelect;

export const KPI_METRICS = ["venture_sales", "venture_net", "venture_margin", "manual"] as const;
export type KpiMetric = (typeof KPI_METRICS)[number];
export const KPI_METRIC_LABEL: Record<KpiMetric, string> = {
  venture_sales: "Ventas del mes del negocio",
  venture_net: "Resultado neto del mes del negocio",
  venture_margin: "Margen neto del negocio (%)",
  manual: "Indicador que cargás vos",
};

const blank = (v: unknown) => (v === "" || v === null || v === undefined ? undefined : v);
const optNum = z.preprocess((v) => {
  const b = blank(v);
  if (typeof b !== "string") return b;
  const s = b.trim().replace(/\s|%|\$/g, "");
  return Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : /^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, "") : s);
}, z.number({ error: "Escribí un número" }).finite().optional());

const objectiveInput = z
  .object({
    title: zRequired(200, "El objetivo"),
    descriptionMd: zOptText(4000),
    kind: z.preprocess(blank, z.enum(OBJECTIVE_KINDS).optional()),
    parentId: zOptUuid,
    ventureId: zOptUuid,
    projectId: zOptUuid,
    owner: zOptText(120),
    autonomyLevel: z.preprocess((v) => blank(v) ?? 2, zInt(1, 5)),
    startOn: zOptDate,
    dueOn: zOptDate,
    currency: z.enum(["ARS", "USD"]).default("ARS"),
    budget: zOptMoney,
    kpiMetric: z.preprocess(blank, z.enum(KPI_METRICS).optional()),
    kpiLabel: zOptText(120),
    kpiUnit: zOptText(20),
    kpiTarget: optNum,
    kpiBaseline: optNum,
  })
  .superRefine((v, c) => {
    if (v.startOn && v.dueOn && v.dueOn < v.startOn) c.addIssue({ code: "custom", path: ["dueOn"], message: "La fecha límite es anterior al inicio" });
    if (v.kpiMetric && v.kpiTarget === undefined) c.addIssue({ code: "custom", path: ["kpiTarget"], message: "Escribí la meta del indicador" });
    if (v.kpiMetric && v.kpiMetric !== "manual" && !v.ventureId)
      c.addIssue({ code: "custom", path: ["ventureId"], message: "Para medir con números del negocio, elegí el negocio" });
    if (v.kpiMetric === "manual" && !v.kpiLabel) c.addIssue({ code: "custom", path: ["kpiLabel"], message: "Poné nombre al indicador" });
  });

async function ownObjective(ctx: Ctx, id: string, db: Pick<Tx, "select"> = getDb()) {
  const [o] = await db
    .select()
    .from(schema.objective)
    .where(and(eq(schema.objective.id, id), scoped(schema.objective, ctx)));
  if (!o) throw notFound("El objetivo");
  return o;
}

async function ventureOf(ctx: Ctx, ventureId: string | null) {
  if (!ventureId) return null;
  const [v] = await getDb()
    .select()
    .from(schema.venture)
    .where(and(eq(schema.venture.id, ventureId), scoped(schema.venture, ctx)));
  return v ?? null;
}

async function logEvent(t: Pick<Tx, "insert">, ctx: Ctx, objectiveId: string, kind: string, message: string, data: Record<string, unknown> = {}) {
  await t.insert(schema.objectiveEvent).values({
    workspaceId: ctx.workspaceId,
    objectiveId,
    actorType: ctx.actor.type,
    actorName: ctx.actor.name ?? null,
    kind,
    message,
    data,
  });
}

// ——— Indicadores ———

/** Último mes cerrado del negocio (el actual puede estar incompleto). */
async function lastClosedMonth(ctx: Ctx, ventureId: string, today: string) {
  const [m] = await getDb()
    .select()
    .from(schema.ventureMonth)
    .where(
      and(
        eq(schema.ventureMonth.ventureId, ventureId),
        eq(schema.ventureMonth.workspaceId, ctx.workspaceId),
        sql`${schema.ventureMonth.month} < ${today.slice(0, 7)}`,
      ),
    )
    .orderBy(desc(schema.ventureMonth.month))
    .limit(1);
  return m ?? null;
}

export async function measureMetric(ctx: Ctx, metric: string, ventureId: string | null, today = todayAR()): Promise<{ value: number; period: string } | null> {
  if (metric === "manual" || !ventureId) return null;
  const m = await lastClosedMonth(ctx, ventureId, today);
  if (!m) return null;
  const sales = Number(m.sales);
  const net = sales - Number(m.cogs) - Number(m.expenses);
  if (metric === "venture_sales") return { value: sales, period: m.month };
  if (metric === "venture_net") return { value: net, period: m.month };
  if (metric === "venture_margin") return sales > 0 ? { value: Math.round((net / sales) * 1000) / 10, period: m.month } : null;
  return null;
}

/** Avance de un indicador: 0–100 % del camino entre la base y la meta (null si no hay datos). */
export function kpiProgress(k: Pick<ObjectiveKpi, "baseline" | "target" | "current">): number | null {
  if (k.current === null) return null;
  if (k.baseline === null || k.baseline === k.target) return k.current >= k.target ? 100 : null;
  const p = ((k.current - k.baseline) / (k.target - k.baseline)) * 100;
  return Math.max(0, Math.min(100, Math.round(p)));
}

// ——— Alta y plan ———

export async function createObjective(ctx: Ctx, raw: unknown, today = todayAR()) {
  assertCan(ctx, "create", "agency");
  const v = objectiveInput.parse(raw);
  const venture = await ventureOf(ctx, v.ventureId ?? null);
  if (v.ventureId && !venture) throw validation("Ese negocio no existe.", { ventureId: "Elegí un negocio" });
  if (v.parentId) await ownObjective(ctx, v.parentId);
  if (v.projectId) {
    const [p] = await getDb()
      .select({ id: schema.project.id })
      .from(schema.project)
      .where(and(eq(schema.project.id, v.projectId), scoped(schema.project, ctx)));
    if (!p) throw validation("Ese proyecto no existe.", { projectId: "Elegí un proyecto" });
  }
  // Un agente (MCP) puede proponer objetivos, pero nunca con más autonomía que «planificación».
  const autonomyLevel = ctx.actor.type === "user" ? v.autonomyLevel : Math.min(v.autonomyLevel, 2);
  const kind: ObjectiveKind = v.kind ?? guessKind(`${v.title} ${v.descriptionMd ?? ""}`);
  const kpis: ObjectiveKpi[] = [];
  if (v.kpiMetric && v.kpiTarget !== undefined) {
    const measured = await measureMetric(ctx, v.kpiMetric, v.ventureId ?? null, today);
    const baseline = v.kpiBaseline ?? measured?.value ?? null;
    kpis.push({
      key: "k1",
      label: v.kpiLabel ?? KPI_METRIC_LABEL[v.kpiMetric],
      metric: v.kpiMetric,
      unit: v.kpiMetric === "venture_margin" ? "%" : v.kpiMetric === "manual" ? (v.kpiUnit ?? "") : (venture?.currency ?? v.currency),
      baseline,
      target: v.kpiTarget,
      current: measured?.value ?? v.kpiBaseline ?? null,
      measuredAt: measured ? today : null,
    });
  }
  const plan = planFor(kind, { hasVenture: Boolean(venture), hasBudget: Boolean(v.budget) });
  const start = v.startOn ?? today;
  return getDb().transaction(async (t) => {
    const [o] = await t
      .insert(schema.objective)
      .values({
        workspaceId: ctx.workspaceId,
        createdBy: ctx.userId,
        title: v.title,
        descriptionMd: v.descriptionMd ?? "",
        kind,
        parentId: v.parentId ?? null,
        ventureId: v.ventureId ?? null,
        projectId: v.projectId ?? null,
        owner: v.owner ?? null,
        autonomyLevel,
        startOn: start,
        dueOn: v.dueOn ?? null,
        currency: venture ? (venture.currency as "ARS" | "USD") : v.currency,
        budget: v.budget ?? null,
        kpis,
      })
      .returning();
    if (!o) throw new Error("No se pudo crear el objetivo");
    await insertSteps(t, ctx, o, plan, 0, start);
    await logEvent(t, ctx, o.id, "created", `Objetivo creado (${OBJECTIVE_KIND_LABEL[kind]}). Plan propuesto con ${plan.length} pasos: revisalo y activalo.`, {
      kind,
      steps: plan.length,
    });
    await recordEvent(t, ctx, { type: "objetivo.creado", entityType: "objective", entityId: o.id, summary: `Nuevo objetivo: ${o.title}` });
    return o;
  });
}

async function insertSteps(t: Pick<Tx, "insert">, ctx: Ctx, o: Objective, plan: StepTemplate[], offset: number, start: string) {
  if (!plan.length) return;
  await t.insert(schema.objectiveStep).values(
    plan.map((s, i) => ({
      workspaceId: ctx.workspaceId,
      objectiveId: o.id,
      idx: offset + i,
      title: s.title,
      kind: s.kind,
      engine: s.engine ?? null,
      action: s.action,
      dependsOn: (s.dependsOn ?? []).filter((d) => d !== i).map((d) => offset + d),
      detailMd: s.detail ?? null,
      owner: s.kind === "task" || s.kind === "approval" ? o.owner : null,
      dueOn: s.dueInDays ? addDays(start, s.dueInDays) : null,
    })),
  );
}

/** Rehace los pasos que no empezaron (respeta lo hecho). Con tope de replanificaciones. */
export async function replanObjective(ctx: Ctx, id: string, today = todayAR()) {
  assertCan(ctx, "update", "agency");
  const o = await ownObjective(ctx, id);
  if (!["draft", "active", "paused"].includes(o.status)) throw validation("Solo se replanifica un objetivo abierto.");
  if (o.replans >= EXECUTION_LIMITS.maxReplans) throw validation(`Ya se replanificó ${o.replans} veces: revisá el objetivo y agregá los pasos a mano.`);
  const steps = await stepsOf(ctx, id);
  const started = steps.filter((s) => s.status !== "pending");
  const venture = await ventureOf(ctx, o.ventureId);
  const plan = planFor(o.kind as ObjectiveKind, { hasVenture: Boolean(venture), hasBudget: Boolean(o.budget) });
  const doneTitles = new Set(started.map((s) => s.title));
  // Los pasos nuevos que ya están hechos con el mismo título no se repiten; las dependencias a ellos se dan por cumplidas.
  const keep = plan.map((s, i) => ({ s, i })).filter(({ s }) => !doneTitles.has(s.title));
  const offset = (steps.reduce((m, s) => Math.max(m, s.idx), -1) ?? -1) + 1;
  const remap = new Map(keep.map(({ i }, j) => [i, offset + j]));
  return getDb().transaction(async (t) => {
    await t.delete(schema.objectiveStep).where(and(eq(schema.objectiveStep.objectiveId, id), eq(schema.objectiveStep.status, "pending")));
    if (keep.length)
      await t.insert(schema.objectiveStep).values(
        keep.map(({ s }, j) => ({
          workspaceId: ctx.workspaceId,
          objectiveId: id,
          idx: offset + j,
          title: s.title,
          kind: s.kind,
          engine: s.engine ?? null,
          action: s.action,
          dependsOn: (s.dependsOn ?? []).map((d) => remap.get(d)).filter((d): d is number => d !== undefined),
          detailMd: s.detail ?? null,
          owner: s.kind === "task" || s.kind === "approval" ? o.owner : null,
          dueOn: s.dueInDays ? addDays(today, s.dueInDays) : null,
        })),
      );
    const [row] = await t
      .update(schema.objective)
      .set({ replans: o.replans + 1 })
      .where(eq(schema.objective.id, id))
      .returning();
    await logEvent(t, ctx, id, "replanned", `Plan rehecho: ${keep.length} pasos pendientes (se mantienen los ${started.length} ya empezados).`);
    return row;
  });
}

const stepInput = z.object({
  title: zRequired(200, "El paso"),
  kind: z.enum(["task", "approval"]),
  owner: zOptText(120),
  dueOn: zOptDate,
  detailMd: zOptText(2000),
});

/** Agregar un paso a mano (tarea o aprobación) al final del plan. */
export async function addObjectiveStep(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "agency");
  const o = await ownObjective(ctx, id);
  if (!["draft", "active", "paused"].includes(o.status)) throw validation("El objetivo está cerrado.");
  const v = stepInput.parse(raw);
  const steps = await stepsOf(ctx, id);
  const idx = steps.reduce((m, s) => Math.max(m, s.idx), -1) + 1;
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.objectiveStep)
      .values({
        workspaceId: ctx.workspaceId,
        objectiveId: id,
        idx,
        title: v.title,
        kind: v.kind,
        action: v.kind === "task" ? "create_task" : "financial",
        owner: v.owner ?? o.owner,
        dueOn: v.dueOn ?? null,
        detailMd: v.detailMd ?? null,
      })
      .returning();
    await logEvent(t, ctx, id, "step_added", `Paso agregado: ${v.title}`);
    return row;
  });
}

/** Quitar un paso que todavía no empezó. */
export async function removeObjectiveStep(ctx: Ctx, id: string, stepId: string) {
  assertCan(ctx, "update", "agency");
  await ownObjective(ctx, id);
  return getDb().transaction(async (t) => {
    const [s] = await t
      .select()
      .from(schema.objectiveStep)
      .where(and(eq(schema.objectiveStep.id, stepId), eq(schema.objectiveStep.objectiveId, id), eq(schema.objectiveStep.workspaceId, ctx.workspaceId)));
    if (!s) throw notFound("El paso");
    if (s.status !== "pending") throw validation("Solo se quita un paso que no empezó.");
    await t.delete(schema.objectiveStep).where(eq(schema.objectiveStep.id, stepId));
    // Lo que dependía de este paso ya no lo espera.
    await t
      .update(schema.objectiveStep)
      .set({ dependsOn: sql`array_remove(${schema.objectiveStep.dependsOn}, ${s.idx})` })
      .where(eq(schema.objectiveStep.objectiveId, id));
    await logEvent(t, ctx, id, "step_removed", `Paso quitado: ${s.title}`);
    return s;
  });
}

// ——— Ciclo de vida ———

async function setStatus(ctx: Ctx, o: Objective, status: Objective["status"], message: string, extra: Partial<Objective> = {}) {
  return getDb().transaction(async (t) => {
    const [row] = await t
      .update(schema.objective)
      .set({ status, ...extra })
      .where(eq(schema.objective.id, o.id))
      .returning();
    await logEvent(t, ctx, o.id, status, message);
    await recordEvent(t, ctx, { type: `objetivo.${status}`, entityType: "objective", entityId: o.id, summary: `Objetivo «${o.title}»: ${message}` });
    return row;
  });
}

/** Activar el plan (lo decide una persona). */
export async function activateObjective(ctx: Ctx, id: string) {
  assertCan(ctx, "update", "agency");
  if (ctx.actor.type !== "user") throw forbidden("Activar un objetivo lo hace una persona.");
  const o = await ownObjective(ctx, id);
  if (o.status !== "draft") throw validation("El objetivo ya está activo o cerrado.");
  return setStatus(ctx, o, "active", "Plan aprobado: el objetivo está en marcha.");
}

const pauseInput = z.object({ reason: zOptText(300) });

export async function pauseObjective(ctx: Ctx, id: string, raw: unknown = {}) {
  assertCan(ctx, "update", "agency");
  const o = await ownObjective(ctx, id);
  if (o.status !== "active") throw validation("Solo se pausa un objetivo en marcha.");
  const v = pauseInput.parse(raw);
  return setStatus(ctx, o, "paused", `En pausa${v.reason ? `: ${v.reason}` : ""}.`, { pausedReason: v.reason ?? "Pausado por vos" });
}

/** Retomar: lo decide una persona. Si se había frenado por el tope de iteraciones, el contador vuelve a cero. */
export async function resumeObjective(ctx: Ctx, id: string) {
  assertCan(ctx, "update", "agency");
  if (ctx.actor.type !== "user") throw forbidden("Retomar un objetivo lo hace una persona.");
  const o = await ownObjective(ctx, id);
  if (o.status !== "paused") throw validation("El objetivo no está en pausa.");
  if (o.budget && cmpMoney(o.spent, o.budget) > 0)
    throw validation("Se pasó del presupuesto: subí el presupuesto antes de retomarlo.", { budget: "Ajustá el presupuesto" });
  const reset = o.iterations >= EXECUTION_LIMITS.maxIterations;
  return setStatus(ctx, o, "active", reset ? "Retomado: el contador de pasos vuelve a cero." : "Retomado.", {
    pausedReason: null,
    ...(reset ? { iterations: 0 } : {}),
  });
}

export async function cancelObjective(ctx: Ctx, id: string, raw: unknown = {}) {
  assertCan(ctx, "update", "agency");
  const o = await ownObjective(ctx, id);
  if (["done", "cancelled", "failed"].includes(o.status)) throw validation("El objetivo ya está cerrado.");
  const v = pauseInput.parse(raw);
  await getDb()
    .update(schema.objectiveStep)
    .set({ status: "skipped", resultMd: "Objetivo cancelado." })
    .where(and(eq(schema.objectiveStep.objectiveId, id), inArray(schema.objectiveStep.status, ["pending", "waiting_approval"])));
  return setStatus(ctx, o, "cancelled", `Cancelado${v.reason ? `: ${v.reason}` : ""}. Las tareas que ya se crearon siguen en Tareas.`, {
    finishedAt: new Date(),
  });
}

const closeInput = z.object({ outcome: z.enum(["done", "failed"]), resultMd: zOptText(4000) });

/** Cerrar a mano: cumplido o no se logró, con la conclusión. */
export async function closeObjective(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "agency");
  if (ctx.actor.type !== "user") throw forbidden("Cerrar un objetivo lo hace una persona.");
  const o = await ownObjective(ctx, id);
  if (["done", "cancelled", "failed"].includes(o.status)) throw validation("El objetivo ya está cerrado.");
  const v = closeInput.parse(raw);
  return setStatus(ctx, o, v.outcome, v.outcome === "done" ? "Cumplido." : "Cerrado sin lograrse.", {
    finishedAt: new Date(),
    resultMd: v.resultMd ?? o.resultMd,
  });
}

const spendInput = z.object({ amount: zPositiveMoney, note: zRequired(200, "En qué se gastó") });

/** Registrar un gasto del objetivo (lo ya gastado por vos). Si se pasa del presupuesto, se pausa solo. */
export async function registerObjectiveSpend(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "agency");
  const o = await ownObjective(ctx, id);
  const v = spendInput.parse(raw);
  const spent = addMoney(o.spent, v.amount);
  const over = o.budget !== null && cmpMoney(spent, o.budget) > 0;
  return getDb().transaction(async (t) => {
    const [row] = await t
      .update(schema.objective)
      .set({
        spent,
        ...(over && o.status === "active" ? { status: "paused", pausedReason: "Se pasó del presupuesto" } : {}),
      })
      .where(eq(schema.objective.id, id))
      .returning();
    await logEvent(t, ctx, id, "spend", `Gasto: ${formatMoney(v.amount, o.currency)} (${v.note}). Total: ${formatMoney(spent, o.currency)}.`, {
      amount: v.amount,
    });
    if (over)
      await logEvent(
        t,
        ctx,
        id,
        "paused",
        `Se pasó del presupuesto (${formatMoney(o.budget ?? "0", o.currency)})${o.status === "active" ? ": quedó en pausa" : ""}.`,
      );
    return row;
  });
}

const budgetInput = z.object({ budget: zOptMoney });

export async function setObjectiveBudget(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "agency");
  if (ctx.actor.type !== "user") throw forbidden("El presupuesto lo define una persona.");
  const o = await ownObjective(ctx, id);
  const v = budgetInput.parse(raw);
  return getDb().transaction(async (t) => {
    const [row] = await t
      .update(schema.objective)
      .set({ budget: v.budget ?? null })
      .where(eq(schema.objective.id, id))
      .returning();
    await logEvent(t, ctx, id, "budget", v.budget ? `Presupuesto: ${formatMoney(v.budget, o.currency)}.` : "Sin presupuesto.");
    return row;
  });
}

const kpiValueInput = z.object({ key: z.string().min(1).max(20), value: optNum.refine((x) => x !== undefined, "Escribí el valor") });

/** Cargar el valor actual de un indicador manual. */
export async function updateKpiValue(ctx: Ctx, id: string, raw: unknown, today = todayAR()) {
  assertCan(ctx, "update", "agency");
  const o = await ownObjective(ctx, id);
  const v = kpiValueInput.parse(raw);
  const k = o.kpis.find((x) => x.key === v.key);
  if (!k) throw notFound("El indicador");
  if (k.metric !== "manual") throw validation("Este indicador se mide solo con los números del negocio.");
  const kpis = o.kpis.map((x) => (x.key === v.key ? { ...x, current: v.value as number, measuredAt: today, baseline: x.baseline ?? (v.value as number) } : x));
  return getDb().transaction(async (t) => {
    const [row] = await t.update(schema.objective).set({ kpis }).where(eq(schema.objective.id, id)).returning();
    await logEvent(t, ctx, id, "kpi", `${k.label}: ${(v.value as number).toLocaleString("es-AR")} ${k.unit}`.trim(), { key: k.key, value: v.value });
    return row;
  });
}

/** Vuelve a medir los indicadores del negocio. */
async function remeasure(ctx: Ctx, o: Objective, today: string) {
  let changed = false;
  const kpis: ObjectiveKpi[] = [];
  for (const k of o.kpis) {
    const m = await measureMetric(ctx, k.metric, o.ventureId, today);
    if (m && (m.value !== k.current || k.measuredAt !== today)) {
      changed = true;
      kpis.push({ ...k, current: m.value, measuredAt: today, baseline: k.baseline ?? m.value });
    } else kpis.push(k);
  }
  return { kpis, changed };
}

// ——— Ejecución ———

const FINISHED = new Set(["done", "skipped"]);

async function stepsOf(ctx: Ctx, id: string) {
  return getDb()
    .select()
    .from(schema.objectiveStep)
    .where(and(eq(schema.objectiveStep.objectiveId, id), eq(schema.objectiveStep.workspaceId, ctx.workspaceId)))
    .orderBy(asc(schema.objectiveStep.idx));
}

const linkMd = (links: { label: string; href: string }[]) => (links.length ? `\n\n${links.map((l) => `[${l.label}](${l.href})`).join(" · ")}` : "");

/** Ejecuta un paso ya autorizado. Devuelve los cambios a guardar. */
async function runStep(ctx: Ctx, o: Objective, s: Step, today: string): Promise<Partial<Step>> {
  const venture = await ventureOf(ctx, o.ventureId);
  const kind = s.kind as StepKind;
  if (kind === "engine") {
    if (!s.engine || !(ENGINES as readonly string[]).includes(s.engine)) return { status: "failed", resultMd: "Motor desconocido." };
    const r = await runEngine(ctx, s.engine as EngineKey, {
      instruction: `${o.title}${venture ? ` (${venture.name})` : ""}. ${o.descriptionMd}`.slice(0, 2000),
      today,
    });
    return { status: "done", resultMd: `${r.md}${linkMd(r.links)}`, data: { signal: r.signal, ...r.data } };
  }
  if (kind === "measure") {
    const { kpis } = await remeasure(ctx, o, today);
    await getDb().update(schema.objective).set({ kpis }).where(eq(schema.objective.id, o.id));
    const lines = kpis.map((k) => {
      const p = kpiProgress(k);
      return `- ${k.label}: ${k.current === null ? "sin dato todavía" : `${k.current.toLocaleString("es-AR")} ${k.unit}`.trim()} (meta ${k.target.toLocaleString("es-AR")} ${k.unit}${p !== null ? `, ${p} % del camino` : ""})`;
    });
    return {
      status: "done",
      resultMd: `## Indicadores\n${lines.length ? lines.join("\n") : "- Este objetivo no tiene indicadores: agregá uno para medir el avance."}`,
      data: { kpis },
    };
  }
  if (kind === "forecast") {
    if (!o.ventureId) return { status: "skipped", resultMd: "Sin negocio vinculado no hay serie para pronosticar." };
    const run = await saveVentureForecast(ctx, o.ventureId, "venture_sales", { horizon: 3, today });
    if (!run) return { status: "skipped", resultMd: "Todavía no hay meses suficientes para pronosticar (hacen falta al menos 4 seguidos)." };
    const pts = run.points.map(
      (p) =>
        `- ${p.period}: ${formatMoney(String(Math.round(p.value)), o.currency)} (80 %: ${formatMoney(String(Math.round(p.lo80)), o.currency)} a ${formatMoney(String(Math.round(p.hi80)), o.currency)})`,
    );
    return {
      status: "done",
      resultMd: `## Pronóstico de ventas (si nada cambia)\n${pts.join("\n")}\n\n_Es una estimación con rango, no una certeza._${linkMd([{ label: "Ver predicciones", href: `/central/predicciones?negocio=${o.ventureId}` }])}`,
      data: { forecastRunId: run.id },
    };
  }
  if (kind === "simulate") {
    if (!o.ventureId) return { status: "skipped", resultMd: "Sin negocio vinculado no hay línea base real para simular." };
    const kpi = o.kpis.find((k) => k.metric === "venture_sales") ?? null;
    const levers = simulationLeversFor(o.kind as ObjectiveKind, kpi, o.budget ? Number(o.budget) : null);
    try {
      const sim = await saveSimulation(ctx, { name: `Objetivo: ${o.title}`.slice(0, 120), ventureId: o.ventureId, ...levers }, { objectiveId: o.id });
      const sum = sim.summary as { base: number; sinCambios: number; diff: number; payback: number | null; horizon: number };
      const missing = o.kind === "lanzar_producto" || o.kind === "abrir_sucursal";
      return {
        status: "done",
        resultMd: `## Simulación (${sum.horizon} meses, escenario base)\n- Con el cambio: ${formatMoney(String(sum.base), o.currency)}\n- Sin cambios: ${formatMoney(String(sum.sinCambios), o.currency)}\n- Diferencia: ${formatMoney(String(sum.diff), o.currency)}${sum.payback ? `\n- Recupero de la inversión: mes ${sum.payback}` : ""}${missing ? "\n\n**Completá los supuestos** (ventas estimadas de lo nuevo) en el simulador: sin ese dato el resultado no dice nada." : ""}\n\n_Estimación con supuestos explícitos: abrila para ver escenarios y sensibilidad._${linkMd([{ label: "Abrir la simulación", href: `/central/simulador/${sim.id}` }])}`,
        data: { simulationId: sim.id },
      };
    } catch (e) {
      return { status: "skipped", resultMd: `No se pudo simular: ${e instanceof Error ? e.message : String(e)}` };
    }
  }
  if (kind === "risk") {
    const risks = await listRisks(ctx, { status: "activos" });
    const mine = risks.filter((r) => r.objectiveId === o.id || (o.ventureId && r.ventureId === o.ventureId));
    const lines = mine.map((r) => `- ${r.title}: nivel ${r.level} (${r.score})${r.mitigation ? "" : " — sin plan de mitigación"}`);
    return {
      status: "done",
      resultMd: `## Riesgos\n${lines.length ? lines.join("\n") : "- No hay riesgos registrados para este objetivo o su negocio. Registralos en Riesgos (qué puede salir mal, probabilidad, impacto y qué harías)."}${linkMd([{ label: "Riesgos", href: "/central/riesgos" }])}`,
      data: { risks: mine.length, critical: mine.filter((r) => r.level === "critico").length },
    };
  }
  if (kind === "task") {
    const t = await createTask(ctx, {
      title: s.title.slice(0, 300),
      descriptionMd: `${s.detailMd ?? ""}\n\nPaso del objetivo «${o.title}» (Central → Objetivos).${s.owner ? ` Responsable: ${s.owner}.` : ""}`.trim(),
      projectId: o.projectId ?? undefined,
      dueDate: s.dueOn ?? undefined,
      priority: 2,
    });
    return { status: "waiting_human", taskId: t.id, resultMd: "Quedó como tarea: se marca hecho cuando completes la tarea." };
  }
  // approval
  return { status: "waiting_approval", resultMd: "Espera tu decisión." };
}

export type AdvanceResult = { ran: number; waiting: number; finished: boolean; stoppedBy: string | null };

/**
 * Avanzar: sincroniza tareas hechas, mide y ejecuta hasta `stepsPerRun` pasos listos según la autonomía del objetivo.
 * `scheduled`: corrida del worker (solo objetivos con nivel 4 o más).
 */
export async function advanceObjective(ctx: Ctx, id: string, opts: { today?: string; scheduled?: boolean } = {}): Promise<AdvanceResult> {
  assertCan(ctx, "update", "agency");
  const today = opts.today ?? todayAR();
  // Un candado por objetivo: dos «Avanzar» a la vez no ejecutan el mismo paso dos veces.
  const db = getDb();
  return db.transaction(async (lockTx) => {
    await lockTx.execute(sql`select pg_advisory_xact_lock(hashtext(${`objective:${id}`}))`);
    const o = await ownObjective(ctx, id, lockTx);
    if (o.status !== "active") throw validation(o.status === "draft" ? "Primero revisá y activá el plan." : "El objetivo no está en marcha.");
    if (opts.scheduled && o.autonomyLevel < 4) return { ran: 0, waiting: 0, finished: false, stoppedBy: "Necesita nivel 4 para avanzar solo." };
    let steps = await stepsOf(ctx, id);

    // 1) Tareas humanas terminadas → paso hecho.
    const waitingTasks = steps.filter((s) => s.status === "waiting_human" && s.taskId);
    if (waitingTasks.length) {
      const tasks = await db
        .select({ id: schema.task.id, status: schema.task.status, deletedAt: schema.task.deletedAt })
        .from(schema.task)
        .where(
          inArray(
            schema.task.id,
            waitingTasks.map((s) => s.taskId as string),
          ),
        );
      for (const s of waitingTasks) {
        const t = tasks.find((x) => x.id === s.taskId);
        const st = !t || t.deletedAt ? "skipped" : t.status === "done" ? "done" : t.status === "cancelled" ? "skipped" : null;
        if (st) {
          await db
            .update(schema.objectiveStep)
            .set({ status: st, finishedAt: new Date(), resultMd: st === "done" ? "Tarea completada." : "La tarea se canceló o se borró." })
            .where(eq(schema.objectiveStep.id, s.id));
          await logEvent(db, ctx, id, "step", `${s.title}: ${st === "done" ? "tarea completada" : "tarea cancelada"}`);
        }
      }
      steps = await stepsOf(ctx, id);
    }

    // 2) Pasos listos (dependencias cumplidas), en orden, hasta el tope por corrida. Lo que queda listo al terminar un
    //    paso entra en la misma corrida (siempre dentro del tope).
    const status = new Map(steps.map((s) => [s.idx, s.status]));
    const nextReady = () => steps.find((s) => status.get(s.idx) === "pending" && s.dependsOn.every((d) => FINISHED.has(status.get(d) ?? "done")));
    let ran = 0;
    let stoppedBy: string | null = null;
    let iterations = o.iterations;
    for (let s = nextReady(); s; s = nextReady()) {
      if (ran >= EXECUTION_LIMITS.stepsPerRun) {
        stoppedBy = `Tope de ${EXECUTION_LIMITS.stepsPerRun} pasos por corrida.`;
        break;
      }
      if (iterations >= EXECUTION_LIMITS.maxIterations) {
        stoppedBy = `Llegó al tope de ${EXECUTION_LIMITS.maxIterations} pasos: se pausó para que lo revises.`;
        await db.update(schema.objective).set({ status: "paused", pausedReason: "Tope de pasos alcanzado" }).where(eq(schema.objective.id, id));
        await logEvent(db, ctx, id, "paused", stoppedBy);
        break;
      }
      const action = s.action as AutonomyAction;
      const decision = autonomyDecision(o.autonomyLevel, action);
      const started = new Date();
      let set: Partial<Step>;
      if (s.kind === "approval") set = { status: "waiting_approval", resultMd: "Espera tu decisión." };
      else if (decision.allowed) {
        await db
          .update(schema.objectiveStep)
          .set({ status: "running", startedAt: started, attempts: s.attempts + 1 })
          .where(eq(schema.objectiveStep.id, s.id));
        try {
          set = await runStep(ctx, o, s, today);
        } catch (e) {
          set = { status: "failed", resultMd: `No se pudo completar: ${e instanceof Error ? e.message : String(e)}`.slice(0, 2000) };
        }
      } else if (decision.needsApproval) set = { status: "waiting_approval", resultMd: decision.reason };
      else set = { status: "skipped", resultMd: decision.reason };
      await db
        .update(schema.objectiveStep)
        .set({
          ...set,
          startedAt: set.status === "waiting_approval" ? null : started,
          finishedAt: FINISHED.has(set.status ?? "") || set.status === "failed" ? new Date() : null,
        })
        .where(eq(schema.objectiveStep.id, s.id));
      await logEvent(db, ctx, id, "step", `${s.title}: ${stepOutcome(set.status)}`, { step: s.idx, status: set.status });
      status.set(s.idx, set.status ?? "failed");
      ran++;
      iterations++;
    }

    await db.update(schema.objective).set({ iterations, lastRunAt: new Date() }).where(eq(schema.objective.id, id));
    const { finished, waiting } = await finishIfComplete(ctx, o, today);
    return { ran, waiting, finished, stoppedBy };
  });
}

/** Mide de nuevo y, si todos los pasos terminaron y el objetivo sigue en marcha, lo da por cumplido. */
async function finishIfComplete(ctx: Ctx, o: Objective, today: string) {
  const db = getDb();
  const steps = await stepsOf(ctx, o.id);
  const { kpis } = await remeasure(ctx, o, today);
  const allDone = steps.length > 0 && steps.every((s) => FINISHED.has(s.status));
  const waiting = steps.filter((s) => s.status === "waiting_approval" || s.status === "waiting_human").length;
  const [cur] = await db.select({ status: schema.objective.status }).from(schema.objective).where(eq(schema.objective.id, o.id));
  const close = allDone && cur?.status === "active";
  await db
    .update(schema.objective)
    .set({ kpis, ...(close ? { status: "done", finishedAt: new Date(), resultMd: closingSummary(steps, kpis) } : {}) })
    .where(eq(schema.objective.id, o.id));
  if (close) {
    await logEvent(db, ctx, o.id, "done", "Todos los pasos terminados.");
    await recordEvent(db, ctx, { type: "objetivo.done", entityType: "objective", entityId: o.id, summary: `Objetivo «${o.title}»: plan completo` });
  }
  return { finished: allDone, waiting };
}

const stepOutcome = (st: string | undefined) =>
  st === "done"
    ? "hecho"
    : st === "waiting_approval"
      ? "espera tu aprobación"
      : st === "waiting_human"
        ? "tarea creada"
        : st === "skipped"
          ? "salteado"
          : st === "failed"
            ? "falló"
            : (st ?? "");

function closingSummary(steps: Step[], kpis: ObjectiveKpi[]) {
  const done = steps.filter((s) => s.status === "done").length;
  const skipped = steps.filter((s) => s.status === "skipped").length;
  const k = kpis.map((x) => {
    const p = kpiProgress(x);
    return `- ${x.label}: ${x.current === null ? "sin dato" : `${x.current.toLocaleString("es-AR")} ${x.unit}`.trim()} de ${x.target.toLocaleString("es-AR")} ${x.unit}${p !== null ? ` (${p} %)` : ""}`;
  });
  return `Plan completo: ${done} pasos hechos${skipped ? `, ${skipped} salteados` : ""}.${k.length ? `\n\n**Indicadores**\n${k.join("\n")}` : ""}`;
}

const decideInput = z.object({ decision: z.enum(["approve", "reject"]), note: zOptText(500) });

/** Decidir un paso que espera aprobación (solo una persona). Aprobar un paso de acción lo ejecuta ahora. */
export async function decideObjectiveStep(ctx: Ctx, id: string, stepId: string, raw: unknown, today = todayAR()) {
  assertCan(ctx, "update", "agency");
  if (ctx.actor.type !== "user") throw forbidden("Las aprobaciones las decide una persona.");
  const o = await ownObjective(ctx, id);
  if (o.status !== "active" && o.status !== "paused") throw validation("El objetivo no está abierto.");
  const v = decideInput.parse(raw);
  const [s] = await getDb()
    .select()
    .from(schema.objectiveStep)
    .where(and(eq(schema.objectiveStep.id, stepId), eq(schema.objectiveStep.objectiveId, id), eq(schema.objectiveStep.workspaceId, ctx.workspaceId)));
  if (!s) throw notFound("El paso");
  if (s.status !== "waiting_approval") throw validation("Ese paso no espera aprobación.");
  const action = s.action as AutonomyAction;
  if (action === "permissions") throw forbidden("Los permisos se cambian solo desde Configuración.");
  let set: Partial<Step>;
  if (v.decision === "reject") set = { status: "skipped", resultMd: `Rechazado por vos${v.note ? `: ${v.note}` : ""}.` };
  else if (s.kind === "approval")
    set = {
      status: "done",
      resultMd: `Aprobado${v.note ? `: ${v.note}` : ""}.${action === "financial" ? " Queda registrado: AGENCYOS no paga, compra ni transfiere nada." : ""}`,
    };
  else {
    try {
      set = await runStep(ctx, o, s, today);
    } catch (e) {
      set = { status: "failed", resultMd: `No se pudo completar: ${e instanceof Error ? e.message : String(e)}` };
    }
  }
  const row = await getDb().transaction(async (t) => {
    const [row] = await t
      .update(schema.objectiveStep)
      .set({ ...set, finishedAt: new Date(), attempts: s.attempts + (v.decision === "approve" && s.kind !== "approval" ? 1 : 0) })
      .where(eq(schema.objectiveStep.id, stepId))
      .returning();
    await logEvent(t, ctx, id, "decision", `${s.title}: ${v.decision === "approve" ? "aprobado" : "rechazado"}${v.note ? ` (${v.note})` : ""}`, {
      step: s.idx,
      action,
      label: AUTONOMY_ACTION_LABEL[action],
    });
    await recordEvent(t, ctx, {
      type: `objetivo.paso.${v.decision === "approve" ? "aprobado" : "rechazado"}`,
      entityType: "objective",
      entityId: id,
      summary: `«${o.title}» · ${s.title}: ${v.decision === "approve" ? "aprobado" : "rechazado"}`,
    });
    return row;
  });
  await finishIfComplete(ctx, o, today);
  return row;
}

/** Reintentar un paso que falló. */
export async function retryObjectiveStep(ctx: Ctx, id: string, stepId: string) {
  assertCan(ctx, "update", "agency");
  await ownObjective(ctx, id);
  const [row] = await getDb()
    .update(schema.objectiveStep)
    .set({ status: "pending", resultMd: null, finishedAt: null })
    .where(and(eq(schema.objectiveStep.id, stepId), eq(schema.objectiveStep.objectiveId, id), eq(schema.objectiveStep.status, "failed")))
    .returning();
  if (!row) throw validation("Solo se reintenta un paso que falló.");
  return row;
}

// ——— Lecturas ———

function progressOf(steps: Pick<Step, "status">[]) {
  const total = steps.length;
  const finished = steps.filter((s) => FINISHED.has(s.status)).length;
  return { total, finished, pct: total ? Math.round((finished / total) * 100) : 0 };
}

export async function listObjectives(ctx: Ctx, opts: { status?: "open" | "closed" | "all" } = {}) {
  assertCan(ctx, "read", "agency");
  const O = schema.objective;
  const rows = await getDb()
    .select({ o: O, ventureName: schema.venture.name })
    .from(O)
    .leftJoin(schema.venture, eq(schema.venture.id, O.ventureId))
    .where(
      and(
        scoped(O, ctx),
        opts.status === "closed"
          ? inArray(O.status, ["done", "cancelled", "failed"])
          : opts.status === "all"
            ? undefined
            : inArray(O.status, ["draft", "active", "paused"]),
      ),
    )
    .orderBy(asc(sql`case ${O.status} when 'active' then 0 when 'draft' then 1 when 'paused' then 2 else 3 end`), asc(O.dueOn), desc(O.createdAt));
  const ids = rows.map((r) => r.o.id);
  const steps = ids.length
    ? await getDb()
        .select({ objectiveId: schema.objectiveStep.objectiveId, status: schema.objectiveStep.status })
        .from(schema.objectiveStep)
        .where(inArray(schema.objectiveStep.objectiveId, ids))
    : [];
  return rows.map(({ o, ventureName }) => {
    const mine = steps.filter((s) => s.objectiveId === o.id);
    return {
      ...o,
      ventureName,
      progress: progressOf(mine),
      waiting: mine.filter((s) => s.status === "waiting_approval").length,
      kpiPct: o.kpis[0] ? kpiProgress(o.kpis[0]) : null,
    };
  });
}

export async function getObjective(ctx: Ctx, id: string) {
  assertCan(ctx, "read", "agency");
  const [o] = await getDb()
    .select()
    .from(schema.objective)
    .where(and(eq(schema.objective.id, id), scoped(schema.objective, ctx)));
  if (!o) return null;
  const [steps, events, children, venture, parent, project] = await Promise.all([
    stepsOf(ctx, id),
    getDb()
      .select()
      .from(schema.objectiveEvent)
      .where(and(eq(schema.objectiveEvent.objectiveId, id), eq(schema.objectiveEvent.workspaceId, ctx.workspaceId)))
      .orderBy(desc(schema.objectiveEvent.at))
      .limit(100),
    getDb()
      .select({ id: schema.objective.id, title: schema.objective.title, status: schema.objective.status })
      .from(schema.objective)
      .where(and(scoped(schema.objective, ctx), eq(schema.objective.parentId, id))),
    ventureOf(ctx, o.ventureId),
    o.parentId
      ? getDb()
          .select({ id: schema.objective.id, title: schema.objective.title })
          .from(schema.objective)
          .where(and(eq(schema.objective.id, o.parentId), scoped(schema.objective, ctx)))
          .then((r) => r[0] ?? null)
      : Promise.resolve(null),
    o.projectId
      ? getDb()
          .select({ id: schema.project.id, name: schema.project.name })
          .from(schema.project)
          .where(and(eq(schema.project.id, o.projectId), scoped(schema.project, ctx)))
          .then((r) => r[0] ?? null)
      : Promise.resolve(null),
  ]);
  const status = new Map(steps.map((s) => [s.idx, s.status]));
  return {
    objective: o,
    steps: steps.map((s) => ({
      ...s,
      ready: s.status === "pending" && s.dependsOn.every((d) => FINISHED.has(status.get(d) ?? "done")),
      decision: autonomyDecision(o.autonomyLevel, s.action as AutonomyAction),
      kindLabel: STEP_KIND_LABEL[s.kind as StepKind] ?? s.kind,
    })),
    events,
    children,
    venture: venture ? { id: venture.id, name: venture.name } : null,
    parent,
    project,
    progress: progressOf(steps),
    overBudget: o.budget !== null && cmpMoney(o.spent, o.budget) > 0,
    overdue: Boolean(o.dueOn && o.dueOn < todayAR() && ["active", "paused", "draft"].includes(o.status)),
  };
}

export type ObjectiveDetail = NonNullable<Awaited<ReturnType<typeof getObjective>>>;

/** Resumen para la Central y los informes. */
export async function objectivesOverview(ctx: Ctx, today = todayAR()) {
  const open = await listObjectives(ctx);
  return {
    active: open.filter((o) => o.status === "active").length,
    drafts: open.filter((o) => o.status === "draft").length,
    paused: open.filter((o) => o.status === "paused").length,
    waiting: open.reduce((s, o) => s + o.waiting, 0),
    overdue: open.filter((o) => o.dueOn && o.dueOn < today).length,
    top: open.slice(0, 5),
  };
}

/** Trabajo diario del worker: avanza solo los objetivos con nivel 4 o más (y nunca más de stepsPerRun pasos). */
export async function advanceScheduledObjectives(today = todayAR()) {
  const rows = await getDb()
    .select({ id: schema.objective.id, workspaceId: schema.objective.workspaceId })
    .from(schema.objective)
    .where(and(eq(schema.objective.status, "active"), sql`${schema.objective.autonomyLevel} >= 4`, isNull(schema.objective.deletedAt)));
  let advanced = 0;
  let steps = 0;
  for (const r of rows) {
    const res = await advanceObjective(systemCtx(r.workspaceId), r.id, { today, scheduled: true }).catch(() => null);
    if (res) {
      advanced++;
      steps += res.ran;
    }
  }
  return { objectives: rows.length, advanced, steps };
}
