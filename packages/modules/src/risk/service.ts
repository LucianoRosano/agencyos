import { addDays, assertCan, type Ctx, notFound, todayAR, validation, zInt, zOptDate, zOptText, zOptUuid, zRequired } from "@agencyos/core";
import { recordEvent } from "@agencyos/core/events";
import {
  INCIDENT_SEVERITIES,
  INCIDENT_STATUSES,
  type IncidentSeverity,
  mttrHours,
  RISK_CATEGORIES,
  RISK_STATUSES,
  riskLevel,
  riskMatrix,
  riskScore,
  SEVERITY_RANK,
} from "@agencyos/core/risk";
import { type IncidentNote, schema } from "@agencyos/db";
import { and, asc, desc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, scoped } from "../shared/db";

/**
 * Riesgos, incidentes y centro de monitoreo (docs/21 §2). El centro junta señales reales de otros módulos (sitios,
 * copias, trabajos, IA, stock, vencimientos), las agrupa y les pone gravedad; abrir un incidente desde una señal no
 * duplica si ya hay uno abierto por lo mismo.
 */

// ——— Riesgos ———

const riskInput = z.object({
  title: zRequired(160, "El título"),
  description: zOptText(4000),
  category: z.enum(RISK_CATEGORIES, { error: "Elegí la categoría" }),
  probability: zInt(1, 5),
  impact: zInt(1, 5),
  status: z.enum(RISK_STATUSES).default("abierto"),
  ventureId: zOptUuid,
  objectiveId: zOptUuid,
  owner: zOptText(120),
  mitigation: zOptText(4000),
  contingency: zOptText(4000),
  reviewOn: zOptDate,
});

async function ownRisk(ctx: Ctx, id: string) {
  const [r] = await getDb()
    .select()
    .from(schema.risk)
    .where(and(eq(schema.risk.id, id), scoped(schema.risk, ctx)));
  if (!r) throw notFound("El riesgo");
  return r;
}

const riskValues = (v: z.infer<typeof riskInput>) => ({
  title: v.title,
  description: v.description ?? null,
  category: v.category,
  probability: v.probability,
  impact: v.impact,
  status: v.status,
  ventureId: v.ventureId ?? null,
  objectiveId: v.objectiveId ?? null,
  owner: v.owner ?? null,
  mitigation: v.mitigation ?? null,
  contingency: v.contingency ?? null,
  reviewOn: v.reviewOn ?? null,
});

export async function createRisk(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "create", "agency");
  const v = riskInput.parse(raw);
  if (riskScore(v.probability, v.impact) >= 15 && !v.contingency)
    throw validation("Un riesgo crítico necesita un plan de contingencia.", { contingency: "Escribí qué harías si pasa" });
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.risk)
      .values({ ...riskValues(v), workspaceId: ctx.workspaceId, createdBy: ctx.userId, lastReviewedAt: new Date() })
      .returning();
    if (!row) throw new Error("No se pudo crear el riesgo");
    await recordEvent(t, ctx, {
      type: "riesgo.creado",
      entityType: "risk",
      entityId: row.id,
      summary: `Registró el riesgo «${row.title}» (${riskLevel(riskScore(row.probability, row.impact))})`,
    });
    return row;
  });
}

export async function updateRisk(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "agency");
  await ownRisk(ctx, id);
  const v = riskInput.parse(raw);
  if (riskScore(v.probability, v.impact) >= 15 && !v.contingency)
    throw validation("Un riesgo crítico necesita un plan de contingencia.", { contingency: "Escribí qué harías si pasa" });
  return getDb().transaction(async (t) => {
    const [row] = await t
      .update(schema.risk)
      .set({ ...riskValues(v), lastReviewedAt: new Date() })
      .where(and(eq(schema.risk.id, id), scoped(schema.risk, ctx)))
      .returning();
    await recordEvent(t, ctx, { type: "riesgo.revisado", entityType: "risk", entityId: id, summary: `Revisó el riesgo «${v.title}»` });
    return row;
  });
}

/** Marcar revisado sin cambios: deja constancia y propone la próxima revisión en 30 días. */
export async function markRiskReviewed(ctx: Ctx, id: string, today = todayAR()) {
  assertCan(ctx, "update", "agency");
  const r = await ownRisk(ctx, id);
  return getDb().transaction(async (t) => {
    const [row] = await t
      .update(schema.risk)
      .set({ lastReviewedAt: new Date(), reviewOn: addDays(today, 30) })
      .where(eq(schema.risk.id, id))
      .returning();
    await recordEvent(t, ctx, { type: "riesgo.revisado", entityType: "risk", entityId: id, summary: `Revisó el riesgo «${r.title}» sin cambios` });
    return row;
  });
}

export async function listRisks(ctx: Ctx, opts: { status?: string; ventureId?: string; objectiveId?: string } = {}) {
  assertCan(ctx, "read", "agency");
  const R = schema.risk;
  const rows = await getDb()
    .select({ risk: R, ventureName: schema.venture.name })
    .from(R)
    .leftJoin(schema.venture, eq(schema.venture.id, R.ventureId))
    .where(
      and(
        scoped(R, ctx),
        opts.status === "activos" ? inArray(R.status, ["abierto", "mitigando"]) : opts.status ? eq(R.status, opts.status) : undefined,
        opts.ventureId ? eq(R.ventureId, opts.ventureId) : undefined,
        opts.objectiveId ? eq(R.objectiveId, opts.objectiveId) : undefined,
      ),
    )
    .orderBy(desc(sql`${R.probability} * ${R.impact}`), asc(R.title));
  return rows.map(({ risk, ventureName }) => {
    const score = riskScore(risk.probability, risk.impact);
    return { ...risk, ventureName, score, level: riskLevel(score) };
  });
}

export async function riskOverview(ctx: Ctx, today = todayAR()) {
  const all = await listRisks(ctx);
  const active = all.filter((r) => r.status === "abierto" || r.status === "mitigando");
  return {
    risks: all,
    matrix: riskMatrix(active),
    counts: {
      active: active.length,
      critico: active.filter((r) => r.level === "critico").length,
      alto: active.filter((r) => r.level === "alto").length,
      reviewDue: active.filter((r) => r.reviewOn && r.reviewOn <= today).length,
      noPlan: active.filter((r) => r.score >= 10 && !r.mitigation).length,
    },
  };
}

// ——— Incidentes ———

const incidentInput = z.object({
  title: zRequired(160, "El título"),
  description: zOptText(4000),
  severity: z.enum(INCIDENT_SEVERITIES, { error: "Elegí la gravedad" }),
  riskId: zOptUuid,
  ventureId: zOptUuid,
  impact: zOptText(2000),
});

async function ownIncident(ctx: Ctx, id: string) {
  const [r] = await getDb()
    .select()
    .from(schema.incident)
    .where(and(eq(schema.incident.id, id), scoped(schema.incident, ctx)));
  if (!r) throw notFound("El incidente");
  return r;
}

const note = (ctx: Ctx, text: string): IncidentNote => ({ at: new Date().toISOString(), text, by: ctx.actor.name ?? null });

export async function createIncident(ctx: Ctx, raw: unknown, opts: { source?: "manual" | "monitor"; sourceKey?: string } = {}) {
  assertCan(ctx, "create", "agency");
  const v = incidentInput.parse(raw);
  return getDb().transaction(async (t) => {
    if (opts.sourceKey) {
      const [open] = await t
        .select()
        .from(schema.incident)
        .where(and(scoped(schema.incident, ctx), eq(schema.incident.sourceKey, opts.sourceKey), isNull(schema.incident.resolvedAt)));
      if (open) return { ...open, duplicate: true as const };
    }
    const [row] = await t
      .insert(schema.incident)
      .values({
        workspaceId: ctx.workspaceId,
        createdBy: ctx.userId,
        title: v.title,
        description: v.description ?? null,
        severity: v.severity,
        riskId: v.riskId ?? null,
        ventureId: v.ventureId ?? null,
        impact: v.impact ?? null,
        source: opts.source ?? "manual",
        sourceKey: opts.sourceKey ?? null,
        timeline: [note(ctx, "Incidente abierto.")],
      })
      .returning();
    if (!row) throw new Error("No se pudo abrir el incidente");
    await recordEvent(t, ctx, {
      type: "incidente.abierto",
      entityType: "incident",
      entityId: row.id,
      summary: `Abrió el incidente «${row.title}» (${row.severity})`,
    });
    return { ...row, duplicate: false as const };
  });
}

const noteInput = z.object({ text: zRequired(2000, "La nota") });

export async function addIncidentNote(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "agency");
  const inc = await ownIncident(ctx, id);
  const v = noteInput.parse(raw);
  const [row] = await getDb()
    .update(schema.incident)
    .set({ timeline: [...inc.timeline, note(ctx, v.text)] })
    .where(eq(schema.incident.id, id))
    .returning();
  return row;
}

const STATUS_TEXT: Record<string, string> = { abierto: "Reabierto", investigando: "En investigación", mitigado: "Mitigado", resuelto: "Resuelto" };

export async function setIncidentStatus(ctx: Ctx, id: string, rawStatus: string) {
  assertCan(ctx, "update", "agency");
  const status = z.enum(INCIDENT_STATUSES).parse(rawStatus);
  const inc = await ownIncident(ctx, id);
  if (inc.status === status) return inc;
  if (status === "resuelto" && !inc.rootCause)
    throw validation("Antes de cerrarlo, escribí la causa (aunque sea «no se sabe»): es lo que evita que se repita.", { rootCause: "Escribí la causa" });
  return getDb().transaction(async (t) => {
    const [row] = await t
      .update(schema.incident)
      .set({
        status,
        mitigatedAt: status === "mitigado" ? new Date() : inc.mitigatedAt,
        resolvedAt: status === "resuelto" ? new Date() : null,
        timeline: [...inc.timeline, note(ctx, STATUS_TEXT[status] ?? status)],
      })
      .where(eq(schema.incident.id, id))
      .returning();
    await recordEvent(t, ctx, {
      type: `incidente.${status}`,
      entityType: "incident",
      entityId: id,
      summary: `Incidente «${inc.title}»: ${STATUS_TEXT[status]}`,
    });
    return row;
  });
}

const postmortemInput = z.object({ impact: zOptText(2000), rootCause: zOptText(4000), lessons: zOptText(4000) });

export async function saveIncidentPostmortem(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "agency");
  await ownIncident(ctx, id);
  const v = postmortemInput.parse(raw);
  const [row] = await getDb()
    .update(schema.incident)
    .set({ impact: v.impact ?? null, rootCause: v.rootCause ?? null, lessons: v.lessons ?? null })
    .where(eq(schema.incident.id, id))
    .returning();
  return row;
}

export async function listIncidents(ctx: Ctx, opts: { open?: boolean; limit?: number } = {}) {
  assertCan(ctx, "read", "agency");
  const I = schema.incident;
  return getDb()
    .select()
    .from(I)
    .where(and(scoped(I, ctx), opts.open ? isNull(I.resolvedAt) : undefined))
    .orderBy(desc(I.openedAt))
    .limit(opts.limit ?? 100);
}

export async function getIncident(ctx: Ctx, id: string) {
  assertCan(ctx, "read", "agency");
  const [inc] = await getDb()
    .select()
    .from(schema.incident)
    .where(and(eq(schema.incident.id, id), scoped(schema.incident, ctx)));
  if (!inc) return null;
  const [r] = inc.riskId ? await getDb().select({ id: schema.risk.id, title: schema.risk.title }).from(schema.risk).where(eq(schema.risk.id, inc.riskId)) : [];
  return { incident: inc, risk: r ?? null };
}

export async function incidentStats(ctx: Ctx, now = new Date()) {
  assertCan(ctx, "read", "agency");
  const since = new Date(now.getTime() - 90 * 86_400_000);
  const rows = await getDb()
    .select({ openedAt: schema.incident.openedAt, resolvedAt: schema.incident.resolvedAt, severity: schema.incident.severity })
    .from(schema.incident)
    .where(and(scoped(schema.incident, ctx), gte(schema.incident.openedAt, since)));
  return {
    last90: rows.length,
    open: rows.filter((r) => !r.resolvedAt).length,
    mttrHours: mttrHours(rows),
  };
}

// ——— Centro de monitoreo ———

export type MonitorSignal = {
  key: string;
  source: "sitios" | "copias" | "trabajos" | "ia" | "stock" | "vencimientos" | "riesgos";
  severity: IncidentSeverity;
  title: string;
  detail: string;
  count: number;
  href: string;
  lastAt: string | null;
  /** Incidente abierto por esta señal, si lo hay. */
  incidentId: string | null;
};

export const SIGNAL_SOURCE_LABEL: Record<MonitorSignal["source"], string> = {
  sitios: "Sitios",
  copias: "Copias de seguridad",
  trabajos: "Procesos automáticos",
  ia: "Agentes de IA",
  stock: "Stock",
  vencimientos: "Vencimientos",
  riesgos: "Riesgos",
};

/**
 * Señales actuales, agrupadas (una por causa, con cantidad) y ordenadas por gravedad. Solo lee: no notifica ni abre
 * nada. El aviso diario lo manda el worker con clave de deduplicación (uno por señal y día).
 */
export async function monitorSignals(ctx: Ctx, now = new Date()): Promise<MonitorSignal[]> {
  assertCan(ctx, "read", "agency");
  const db = getDb();
  const today = todayAR(now);
  const day = new Date(now.getTime() - 86_400_000);
  const week = new Date(now.getTime() - 7 * 86_400_000);
  const out: Omit<MonitorSignal, "incidentId">[] = [];

  // Sitios caídos (último chequeo).
  const down = await db
    .select({
      id: schema.siteEnvironment.id,
      url: schema.siteEnvironment.url,
      siteId: schema.siteEnvironment.siteId,
      at: schema.siteEnvironment.lastCheckedAt,
      name: schema.site.name,
    })
    .from(schema.siteEnvironment)
    .innerJoin(schema.site, eq(schema.site.id, schema.siteEnvironment.siteId))
    .where(and(scoped(schema.siteEnvironment, ctx), scoped(schema.site, ctx), eq(schema.siteEnvironment.lastStatus, "down")));
  for (const d of down)
    out.push({
      key: `sitio-caido:${d.id}`,
      source: "sitios",
      severity: "critica",
      title: `${d.name} no responde`,
      detail: d.url,
      count: 1,
      href: `/sitios/${d.siteId}`,
      lastAt: d.at?.toISOString() ?? null,
    });

  // Certificados SSL de sitios que vencen en 14 días o menos.
  const ssl = await db
    .select({ id: schema.siteEnvironment.id, url: schema.siteEnvironment.url, siteId: schema.siteEnvironment.siteId, on: schema.siteEnvironment.sslExpiresOn })
    .from(schema.siteEnvironment)
    .where(and(scoped(schema.siteEnvironment, ctx), lte(schema.siteEnvironment.sslExpiresOn, addDays(today, 14))));
  for (const s of ssl)
    out.push({
      key: `ssl:${s.id}:${s.on}`,
      source: "vencimientos",
      severity: s.on && s.on < today ? "critica" : "alta",
      title: s.on && s.on < today ? "Certificado SSL vencido" : "Certificado SSL por vencer",
      detail: `${s.url} · ${s.on}`,
      count: 1,
      href: `/sitios/${s.siteId}`,
      lastAt: null,
    });

  // Dominios por vencer (sin renovación automática).
  const doms = await db
    .select({ id: schema.domain.id, name: schema.domain.name, on: schema.domain.expiresOn })
    .from(schema.domain)
    .where(and(scoped(schema.domain, ctx), eq(schema.domain.autoRenew, false), lte(schema.domain.expiresOn, addDays(today, 14))));
  for (const d of doms)
    out.push({
      key: `dominio:${d.id}:${d.on}`,
      source: "vencimientos",
      severity: d.on && d.on < today ? "critica" : "alta",
      title: d.on && d.on < today ? `El dominio ${d.name} venció` : `El dominio ${d.name} vence pronto`,
      detail: `Vence el ${d.on}`,
      count: 1,
      href: "/activos/dominios",
      lastAt: null,
    });

  // Copias de seguridad: la última falló o no hay ninguna buena en 7 días.
  const [lastCopy] = await db
    .select()
    .from(schema.backupCopy)
    .where(eq(schema.backupCopy.workspaceId, ctx.workspaceId))
    .orderBy(desc(schema.backupCopy.createdAt))
    .limit(1);
  const [lastOk] = await db
    .select({ at: schema.backupCopy.createdAt })
    .from(schema.backupCopy)
    .where(and(eq(schema.backupCopy.workspaceId, ctx.workspaceId), eq(schema.backupCopy.status, "ok")))
    .orderBy(desc(schema.backupCopy.createdAt))
    .limit(1);
  if (lastCopy?.status === "failed")
    out.push({
      key: `copia-fallida:${lastCopy.id}`,
      source: "copias",
      severity: "alta",
      title: "La última copia de seguridad falló",
      detail: lastCopy.error?.slice(0, 200) ?? "Sin detalle",
      count: 1,
      href: "/configuracion/datos",
      lastAt: lastCopy.createdAt.toISOString(),
    });
  else if (lastCopy && (!lastOk || lastOk.at < week))
    out.push({
      key: "copia-vieja",
      source: "copias",
      severity: "media",
      title: "Hace más de 7 días que no hay una copia buena",
      detail: lastOk ? `Última buena: ${lastOk.at.toISOString().slice(0, 10)}` : "Nunca se verificó una copia",
      count: 1,
      href: "/configuracion/datos",
      lastAt: lastOk?.at.toISOString() ?? null,
    });

  // Procesos automáticos con error en las últimas 24 h (agrupados por proceso).
  const jobs = await db
    .select({
      name: schema.jobRun.name,
      n: sql<number>`count(*)::int`,
      last: sql<Date>`max(${schema.jobRun.startedAt})`,
      error: sql<string | null>`max(${schema.jobRun.error})`,
    })
    .from(schema.jobRun)
    .where(and(eq(schema.jobRun.ok, false), gte(schema.jobRun.startedAt, day)))
    .groupBy(schema.jobRun.name);
  for (const j of jobs)
    out.push({
      key: `trabajo:${j.name}:${today}`,
      source: "trabajos",
      severity: j.n >= 3 ? "alta" : "media",
      title: `El proceso «${j.name}» falló`,
      detail: (j.error ?? "Sin detalle").slice(0, 200),
      count: j.n,
      href: "/central/observabilidad",
      lastAt: new Date(j.last).toISOString(),
    });

  // Agentes de IA con error en las últimas 24 h (agrupados por agente).
  const runs = await db
    .select({
      agent: schema.agentRun.agentKey,
      n: sql<number>`count(*)::int`,
      last: sql<Date>`max(${schema.agentRun.startedAt})`,
      budget: sql<number>`count(*) filter (where ${schema.agentRun.status} = 'budget_exceeded')::int`,
    })
    .from(schema.agentRun)
    .where(
      and(
        eq(schema.agentRun.workspaceId, ctx.workspaceId),
        inArray(schema.agentRun.status, ["failed", "budget_exceeded"]),
        gte(schema.agentRun.startedAt, day),
      ),
    )
    .groupBy(schema.agentRun.agentKey);
  for (const r of runs)
    out.push({
      key: `ia:${r.agent}:${today}`,
      source: "ia",
      severity: r.budget > 0 ? "media" : "baja",
      title: r.budget > 0 ? `El agente «${r.agent}» llegó a su tope de gasto` : `El agente «${r.agent}» terminó con error`,
      detail: r.budget > 0 ? "Se frenó para no gastar de más." : "Mirá el detalle en IA.",
      count: r.n,
      href: "/ia",
      lastAt: new Date(r.last).toISOString(),
    });

  // Stock bajo el mínimo en comercios vinculados a tus negocios (uno por comercio).
  const stock = await db
    .select({
      venture: schema.venture.name,
      ventureId: schema.venture.id,
      n: sql<number>`count(*)::int`,
      zero: sql<number>`count(*) filter (where ${schema.shopProduct.stock} <= 0)::int`,
    })
    .from(schema.venture)
    .innerJoin(schema.shop, and(eq(schema.shop.id, schema.venture.shopId), eq(schema.shop.workspaceId, ctx.workspaceId)))
    .innerJoin(schema.shopProduct, and(eq(schema.shopProduct.shopId, schema.shop.id), eq(schema.shopProduct.active, true)))
    .where(and(scoped(schema.venture, ctx), sql`${schema.shopProduct.stock} <= ${schema.shopProduct.minStock}`, sql`${schema.shopProduct.minStock} > 0`))
    .groupBy(schema.venture.id, schema.venture.name);
  for (const s of stock)
    out.push({
      key: `stock:${s.ventureId}:${today}`,
      source: "stock",
      severity: s.zero > 0 ? "alta" : "media",
      title: `${s.venture}: ${s.n} ${s.n === 1 ? "producto" : "productos"} con stock bajo`,
      detail: s.zero > 0 ? `${s.zero} sin stock` : "Debajo del mínimo",
      count: s.n,
      href: "/central/predicciones",
      lastAt: null,
    });

  // Riesgos críticos sin revisar a tiempo.
  const overdue = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.risk)
    .where(and(scoped(schema.risk, ctx), inArray(schema.risk.status, ["abierto", "mitigando"]), lte(schema.risk.reviewOn, today)));
  if ((overdue[0]?.n ?? 0) > 0)
    out.push({
      key: `riesgos-revision:${today}`,
      source: "riesgos",
      severity: "baja",
      title: "Riesgos con revisión vencida",
      detail: `${overdue[0]?.n} para revisar`,
      count: overdue[0]?.n ?? 0,
      href: "/central/riesgos",
      lastAt: null,
    });

  const open = await db
    .select({ id: schema.incident.id, key: schema.incident.sourceKey })
    .from(schema.incident)
    .where(and(scoped(schema.incident, ctx), isNull(schema.incident.resolvedAt), sql`${schema.incident.sourceKey} is not null`));
  const byKey = new Map(open.map((o) => [o.key as string, o.id]));
  return out
    .map((s) => ({ ...s, incidentId: byKey.get(s.key) ?? null }))
    .sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] || b.count - a.count);
}

/** Abrir un incidente a partir de una señal (no repite si ya hay uno abierto por la misma causa). */
export async function incidentFromSignal(ctx: Ctx, key: string) {
  assertCan(ctx, "create", "agency");
  const sig = (await monitorSignals(ctx)).find((s) => s.key === key);
  if (!sig) throw validation("Esa señal ya no está activa.");
  return createIncident(
    ctx,
    { title: sig.title.slice(0, 160), description: `${sig.detail}${sig.count > 1 ? ` (${sig.count} veces)` : ""}`, severity: sig.severity },
    { source: "monitor", sourceKey: key },
  );
}
