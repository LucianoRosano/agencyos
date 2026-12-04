import { addDays, assertCan, type Ctx, type Currency, can, diffDays, formatDayMonth, formatMoney, todayAR, toISODateAR } from "@agencyos/core";
import { schema } from "@agencyos/db";
import { and, desc, eq, gte, inArray, isNotNull, isNull, lt, lte, sql } from "drizzle-orm";
import { getDb, scoped } from "../shared/db";

/**
 * Salud de cada cliente activo o en pausa: un puntaje de 0 a 100 que arranca en 100 y baja por señales concretas
 * (hace cuánto no hablan, cobros vencidos, la encuesta, proyectos frenados o atrasados, entregas vencidas, sitio caído,
 * certificado o dominio por vencer, abono en pausa). Cada motivo trae la acción sugerida y a dónde ir para resolverlo.
 * Sin magia ni IA: reglas a la vista, iguales para todos.
 */

export type HealthLevel = "healthy" | "attention" | "risk";
export type HealthArea = "contact" | "money" | "satisfaction" | "projects" | "deliverables" | "sites" | "retainer";
export type HealthReason = { area: HealthArea; points: number; text: string; action: string; href: string };
export type ClientHealth = { score: number; level: HealthLevel; reasons: HealthReason[]; good: string[] };

export type HealthSignals = {
  clientId: string;
  /** Alta del cliente (YYYY-MM-DD): sin conversaciones se penaliza recién a las 3 semanas. */
  createdOn: string;
  lastConversationOn: string | null;
  /** Saldo vencido por moneda (solo si quien mira puede ver finanzas). */
  overdue: { currency: string; amount: string; oldestDue: string }[];
  lastScore: { score: number; on: string } | null;
  projects: { id: string; name: string; status: string; targetDate: string | null; lastActivityOn: string }[];
  deliverables: { id: string; projectId: string; title: string; status: string; dueDate: string | null }[];
  sites: { id: string; name: string; down: boolean; sslExpiresOn: string | null }[];
  domains: { id: string; name: string; expiresOn: string; autoRenew: boolean }[];
  pausedRetainers: { id: string; concept: string }[];
};

/** Umbrales a la vista (docs/ESTADO.md · Salud de clientes). */
export const HEALTH_RULES = {
  healthyFrom: 75,
  attentionFrom: 50,
  noConversationGraceDays: 21,
  quietDays: 30,
  silentDays: 60,
  stalledProjectDays: 14,
  sslWarnDays: 14,
  domainWarnDays: 30,
} as const;

export const healthLevelOf = (score: number): HealthLevel =>
  score >= HEALTH_RULES.healthyFrom ? "healthy" : score >= HEALTH_RULES.attentionFrom ? "attention" : "risk";

const ACTIVE_PROJECT = ["planning", "in_progress", "paused", "blocked"] as const;

const days = (n: number) => (n === 1 ? "1 día" : `${n} días`);
const since = (n: number) => (n <= 0 ? "hoy" : n === 1 ? "ayer" : `hace ${n} días`);

/** Suma puntos de una lista de motivos sin pasar el tope del área. */
function capped(reasons: HealthReason[], cap: number): HealthReason[] {
  let left = cap;
  const out: HealthReason[] = [];
  for (const r of reasons) {
    if (left <= 0) {
      out.push({ ...r, points: 0 });
      continue;
    }
    const p = Math.min(r.points, left);
    left -= p;
    out.push({ ...r, points: p });
  }
  return out;
}

/** Puntaje, nivel y motivos (los más graves primero). `points` en positivo = lo que resta. */
export function scoreHealth(s: HealthSignals, today = todayAR()): ClientHealth {
  const base = `/crm/clientes/${s.clientId}`;
  const reasons: HealthReason[] = [];
  const good: string[] = [];
  const R = HEALTH_RULES;

  // Conversaciones
  if (!s.lastConversationOn) {
    if (diffDays(today, s.createdOn) > R.noConversationGraceDays)
      reasons.push({
        area: "contact",
        points: 15,
        text: "Sin conversaciones registradas",
        action: "Registrá la última charla o escribile",
        href: `${base}/interacciones`,
      });
  } else {
    const d = diffDays(today, s.lastConversationOn);
    if (d > R.quietDays)
      reasons.push({
        area: "contact",
        points: d > R.silentDays ? 25 : 12,
        text: `Hace ${days(d)} que no hablan`,
        action: "Escribile para saber cómo está",
        href: `${base}/interacciones`,
      });
    else if (d <= 14) good.push(`Hablaron ${since(d)}`);
  }

  // Cobros vencidos
  const money: HealthReason[] = [];
  for (const o of [...s.overdue].sort((a, b) => a.oldestDue.localeCompare(b.oldestDue))) {
    const late = diffDays(today, o.oldestDue);
    money.push({
      area: "money",
      points: late > 30 ? 30 : 20,
      text: `Debe ${formatMoney(o.amount, o.currency as Currency)} vencido hace ${days(late)}`,
      action: "Mandale un recordatorio de pago",
      href: `${base}/dinero?responder=pago`,
    });
  }
  reasons.push(...capped(money, 30));

  // Encuesta de satisfacción (último año)
  if (s.lastScore && diffDays(today, s.lastScore.on) <= 365) {
    const { score } = s.lastScore;
    if (score <= 6)
      reasons.push({
        area: "satisfaction",
        points: 25,
        text: `Puso ${score}/10 en la encuesta`,
        action: "Llamalo para entender qué mejorar",
        href: base,
      });
    else if (score <= 8)
      reasons.push({
        area: "satisfaction",
        points: 8,
        text: `Puso ${score}/10 en la encuesta (neutral)`,
        action: "Preguntale qué le faltó para un 10",
        href: base,
      });
    else good.push(`Puso ${score}/10 en la encuesta`);
  }

  // Proyectos
  const proj: HealthReason[] = [];
  for (const p of s.projects) {
    const href = `/proyectos/${p.id}`;
    if (p.status === "blocked") proj.push({ area: "projects", points: 15, text: `«${p.name}» está bloqueado`, action: "Destrabalo o avisale qué falta", href });
    else if (p.status === "in_progress") {
      const quiet = diffDays(today, p.lastActivityOn);
      if (quiet > R.stalledProjectDays)
        proj.push({ area: "projects", points: 10, text: `«${p.name}» sin movimiento hace ${days(quiet)}`, action: "Definí el próximo paso y avanzalo", href });
    }
    if (p.targetDate && p.targetDate < today && p.status !== "paused")
      proj.push({
        area: "projects",
        points: 10,
        text: `«${p.name}» atrasado (era para el ${formatDayMonth(p.targetDate)})`,
        action: "Acordá una fecha nueva con el cliente",
        href,
      });
  }
  reasons.push(
    ...capped(
      proj.sort((a, b) => b.points - a.points),
      35,
    ),
  );

  // Entregas
  const deliv: HealthReason[] = [];
  for (const d of s.deliverables) {
    const href = `/proyectos/${d.projectId}`;
    if (d.dueDate && d.dueDate < today)
      deliv.push({
        area: "deliverables",
        points: 8,
        text: `Entrega «${d.title}» vencida hace ${days(diffDays(today, d.dueDate))}`,
        action: "Entregala o reprogramala",
        href,
      });
    else if (d.status === "changes_requested")
      deliv.push({ area: "deliverables", points: 5, text: `Pidió cambios en «${d.title}»`, action: "Resolvé los cambios pedidos", href });
  }
  reasons.push(
    ...capped(
      deliv.sort((a, b) => b.points - a.points),
      16,
    ),
  );

  // Sitios, certificados y dominios
  const tech: HealthReason[] = [];
  for (const site of s.sites) {
    const href = `/sitios/${site.id}`;
    if (site.down) tech.push({ area: "sites", points: 20, text: `${site.name} está caído`, action: "Revisalo ahora", href });
    if (site.sslExpiresOn) {
      const left = diffDays(site.sslExpiresOn, today);
      if (left < 0) tech.push({ area: "sites", points: 15, text: `El certificado de ${site.name} venció`, action: "Renovalo hoy", href });
      else if (left <= R.sslWarnDays)
        tech.push({
          area: "sites",
          points: 8,
          text: `El certificado de ${site.name} vence el ${formatDayMonth(site.sslExpiresOn)}`,
          action: "Renovalo antes de que venza",
          href,
        });
    }
  }
  for (const dom of s.domains) {
    if (dom.autoRenew) continue;
    const left = diffDays(dom.expiresOn, today);
    if (left < 0) tech.push({ area: "sites", points: 15, text: `El dominio ${dom.name} venció`, action: "Renovalo hoy", href: "/activos/dominios" });
    else if (left <= R.domainWarnDays)
      tech.push({
        area: "sites",
        points: 8,
        text: `El dominio ${dom.name} vence el ${formatDayMonth(dom.expiresOn)}`,
        action: "Renovalo o avisale al cliente",
        href: "/activos/dominios",
      });
  }
  reasons.push(
    ...capped(
      tech.sort((a, b) => b.points - a.points),
      30,
    ),
  );

  // Abonos en pausa
  reasons.push(
    ...capped(
      s.pausedRetainers.map((r) => ({
        area: "retainer" as const,
        points: 10,
        text: `Abono «${r.concept}» en pausa`,
        action: "Hablá para reactivarlo",
        href: `${base}/dinero`,
      })),
      10,
    ),
  );

  const kept = reasons.filter((r) => r.points > 0).sort((a, b) => b.points - a.points);
  const score = Math.max(0, 100 - kept.reduce((a, r) => a + r.points, 0));
  if (!kept.some((r) => r.area === "projects") && s.projects.some((p) => p.status === "in_progress")) good.push("Proyectos en marcha");
  return { score, level: healthLevelOf(score), reasons: kept, good };
}

export type ClientHealthRow = { clientId: string; name: string; status: string; health: ClientHealth };

/**
 * Señales de los clientes activos o en pausa del workspace (o de los `ids` pedidos), en pocas consultas agrupadas.
 * El saldo vencido solo se mira si quien consulta puede ver finanzas.
 */
export async function healthSignals(ctx: Ctx, ids?: string[]): Promise<Map<string, HealthSignals & { name: string; status: string }>> {
  assertCan(ctx, "read", "crm");
  const db = getDb();
  const today = todayAR();
  if (ids && !ids.length) return new Map();
  const clients = await db
    .select({ id: schema.client.id, name: schema.client.name, status: schema.client.status, createdAt: schema.client.createdAt })
    .from(schema.client)
    .where(and(scoped(schema.client, ctx), inArray(schema.client.status, ["active", "paused"]), ids ? inArray(schema.client.id, ids) : undefined));
  const out = new Map<string, HealthSignals & { name: string; status: string }>();
  if (!clients.length) return out;
  const cids = clients.map((c) => c.id);
  for (const c of clients)
    out.set(c.id, {
      clientId: c.id,
      name: c.name,
      status: c.status,
      createdOn: toISODateAR(c.createdAt),
      lastConversationOn: null,
      overdue: [],
      lastScore: null,
      projects: [],
      deliverables: [],
      sites: [],
      domains: [],
      pausedRetainers: [],
    });
  const seeMoney = can(ctx, "read", "finance");
  const I = schema.interaction;
  const Rv = schema.receivable;
  const F = schema.clientFeedback;
  const P = schema.project;
  const D = schema.deliverable;
  const S = schema.site;
  const E = schema.siteEnvironment;
  const Dm = schema.domain;
  const Rt = schema.retainer;
  const yearAgo = new Date(Date.now() - 366 * 86_400_000);
  const [conv, overdue, feedback, projects, deliverables, sites, domains, retainers] = await Promise.all([
    db
      .select({ clientId: I.clientId, last: sql<Date>`max(${I.occurredAt})`.mapWith(I.occurredAt) })
      .from(I)
      .where(and(scoped(I, ctx), inArray(I.clientId, cids)))
      .groupBy(I.clientId),
    seeMoney
      ? db
          .select({
            clientId: Rv.clientId,
            currency: Rv.currency,
            amount: sql<string>`sum(${Rv.amount} - ${Rv.paidAmount})::text`,
            oldest: sql<string>`min(${Rv.dueDate})::text`,
          })
          .from(Rv)
          .where(and(scoped(Rv, ctx), inArray(Rv.clientId, cids), inArray(Rv.status, ["pending", "partial", "overdue"]), lt(Rv.dueDate, today)))
          .groupBy(Rv.clientId, Rv.currency)
      : Promise.resolve([] as { clientId: string; currency: string; amount: string; oldest: string }[]),
    db
      .select({ clientId: F.clientId, score: F.score, createdAt: F.createdAt })
      .from(F)
      .where(and(scoped(F, ctx), inArray(F.clientId, cids), gte(F.createdAt, yearAgo)))
      .orderBy(desc(F.createdAt)),
    db
      .select({ id: P.id, name: P.name, clientId: P.clientId, status: P.status, targetDate: P.targetDate, lastActivityAt: P.lastActivityAt })
      .from(P)
      .where(and(scoped(P, ctx), inArray(P.clientId, cids), inArray(P.status, [...ACTIVE_PROJECT]))),
    db
      .select({ id: D.id, projectId: D.projectId, title: D.title, status: D.status, dueDate: D.dueDate, clientId: P.clientId })
      .from(D)
      .innerJoin(P, eq(P.id, D.projectId))
      .where(
        and(
          scoped(D, ctx),
          isNull(P.deletedAt),
          isNull(P.archivedAt),
          inArray(P.clientId, cids),
          inArray(P.status, [...ACTIVE_PROJECT]),
          inArray(D.status, ["pending", "changes_requested"]),
        ),
      ),
    db
      .select({ id: S.id, name: S.name, clientId: S.clientId, monitor: S.monitorEnabled, lastStatus: E.lastStatus, ssl: E.sslExpiresOn })
      .from(S)
      .innerJoin(E, and(eq(E.siteId, S.id), eq(E.kind, "prod"), isNull(E.deletedAt)))
      .where(and(scoped(S, ctx), inArray(S.clientId, cids))),
    db
      .select({ id: Dm.id, name: Dm.name, clientId: Dm.clientId, expiresOn: Dm.expiresOn, autoRenew: Dm.autoRenew })
      .from(Dm)
      .where(and(scoped(Dm, ctx), inArray(Dm.clientId, cids), isNotNull(Dm.expiresOn), lte(Dm.expiresOn, addDays(today, HEALTH_RULES.domainWarnDays)))),
    db
      .select({ id: Rt.id, concept: Rt.concept, clientId: Rt.clientId })
      .from(Rt)
      .where(and(scoped(Rt, ctx), inArray(Rt.clientId, cids), eq(Rt.status, "paused"))),
  ]);
  for (const r of conv) {
    const s = out.get(r.clientId);
    if (s && r.last) s.lastConversationOn = toISODateAR(r.last);
  }
  for (const r of overdue) {
    const s = out.get(r.clientId);
    if (s && Number(r.amount) > 0) s.overdue.push({ currency: r.currency, amount: r.amount, oldestDue: r.oldest });
  }
  for (const r of feedback) {
    const s = out.get(r.clientId);
    if (s && !s.lastScore) s.lastScore = { score: r.score, on: toISODateAR(r.createdAt) };
  }
  for (const p of projects) {
    const s = p.clientId ? out.get(p.clientId) : undefined;
    s?.projects.push({ id: p.id, name: p.name, status: p.status, targetDate: p.targetDate, lastActivityOn: toISODateAR(p.lastActivityAt) });
  }
  for (const d of deliverables) {
    const s = d.clientId ? out.get(d.clientId) : undefined;
    s?.deliverables.push({ id: d.id, projectId: d.projectId, title: d.title, status: d.status, dueDate: d.dueDate });
  }
  for (const r of sites) {
    const s = r.clientId ? out.get(r.clientId) : undefined;
    s?.sites.push({ id: r.id, name: r.name, down: r.monitor && r.lastStatus === "down", sslExpiresOn: r.ssl });
  }
  for (const r of domains) {
    const s = r.clientId ? out.get(r.clientId) : undefined;
    if (s && r.expiresOn) s.domains.push({ id: r.id, name: r.name, expiresOn: r.expiresOn, autoRenew: r.autoRenew });
  }
  for (const r of retainers) out.get(r.clientId)?.pausedRetainers.push({ id: r.id, concept: r.concept });
  return out;
}

/** Salud de los clientes activos o en pausa (o de los `ids`), del más comprometido al más sano. */
export async function clientsHealth(ctx: Ctx, ids?: string[]): Promise<ClientHealthRow[]> {
  const signals = await healthSignals(ctx, ids);
  const today = todayAR();
  return [...signals.values()]
    .map((s) => ({ clientId: s.clientId, name: s.name, status: s.status, health: scoreHealth(s, today) }))
    .sort((a, b) => a.health.score - b.health.score || a.name.localeCompare(b.name, "es"));
}

/** Salud de un cliente (null si no está activo ni en pausa: a los prospectos no se los mide). */
export async function clientHealth(ctx: Ctx, clientId: string): Promise<ClientHealth | null> {
  const [row] = await clientsHealth(ctx, [clientId]);
  return row?.health ?? null;
}

/** Resumen para Negocio: cuántos hay en cada nivel y los que necesitan atención (peor primero). */
export async function healthOverview(ctx: Ctx, limit = 6) {
  const rows = await clientsHealth(ctx);
  const counts = { healthy: 0, attention: 0, risk: 0 } satisfies Record<HealthLevel, number>;
  for (const r of rows) counts[r.health.level]++;
  return { total: rows.length, counts, needsAttention: rows.filter((r) => r.health.level !== "healthy").slice(0, limit) };
}
