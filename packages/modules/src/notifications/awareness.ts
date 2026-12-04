/**
 * «Estar al tanto de todo»: avisos diarios de lo que se viene o se está quedando (worker, 8:40).
 * Cada aviso es idempotente por `dedupeKey` (correr el job dos veces el mismo día no duplica nada) y cada tipo
 * se puede apagar o mandar solo a la campana en Configuración → Notificaciones.
 */
import { addDays, diffDays, formatDate, formatMoney, L, label, subMoney, todayAR } from "@agencyos/core";
import { getDb, schema } from "@agencyos/db";
import { and, eq, inArray, isNull, lte, sql } from "drizzle-orm";
import { getMonthGoals } from "../business/goals";
import { clientsHealth } from "../crm/health";
import { notify } from "./notify";

const sysCtx = (workspaceId: string, userId: string) => ({
  workspaceId,
  userId,
  role: "owner" as const,
  actor: { type: "system" as const, id: null, name: "Sistema" },
});

const inDays = (d: number) => (d === 0 ? "hoy" : d === 1 ? "mañana" : `en ${d} días`);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

async function workspacesWithOwner() {
  const rows = await getDb()
    .selectDistinct({ workspaceId: schema.membership.workspaceId, userId: schema.membership.userId })
    .from(schema.membership)
    .where(and(eq(schema.membership.role, "owner"), eq(schema.membership.status, "active")));
  const map = new Map<string, string>();
  for (const r of rows) if (!map.has(r.workspaceId)) map.set(r.workspaceId, r.userId);
  return [...map.entries()].map(([workspaceId, ownerId]) => ({ workspaceId, ownerId }));
}

/** Tareas que ayer quedaron sin hacer (un solo aviso por día, no uno por tarea). */
async function overdueTasks(ws: string, today: string) {
  const t = schema.task;
  const rows = await getDb()
    .select({ title: t.title })
    .from(t)
    .where(
      and(eq(t.workspaceId, ws), isNull(t.deletedAt), isNull(t.archivedAt), inArray(t.status, ["todo", "doing", "waiting"]), eq(t.dueDate, addDays(today, -1))),
    )
    .limit(20);
  if (!rows.length) return 0;
  return notify({
    workspaceId: ws,
    type: "tarea.vencida",
    title: `Ayer ${rows.length === 1 ? "quedó 1 tarea" : `quedaron ${rows.length} tareas`} sin hacer`,
    body: rows
      .slice(0, 5)
      .map((r) => r.title)
      .join(" · "),
    url: "/tareas?ver=hoy",
    dedupeKey: `tareas-vencidas:${today}`,
  });
}

/** Cobros y pagos que vencen en 3 días y mañana. */
async function moneySoon(ws: string, today: string) {
  let n = 0;
  const r = schema.receivable;
  const recs = await getDb()
    .select({ id: r.id, concept: r.concept, amount: r.amount, paid: r.paidAmount, currency: r.currency, due: r.dueDate, client: schema.client.name })
    .from(r)
    .leftJoin(schema.client, eq(schema.client.id, r.clientId))
    .where(
      and(eq(r.workspaceId, ws), isNull(r.deletedAt), inArray(r.status, ["pending", "partial"]), inArray(r.dueDate, [addDays(today, 1), addDays(today, 3)])),
    );
  for (const x of recs) {
    const d = diffDays(x.due as string, today);
    n += await notify({
      workspaceId: ws,
      type: "cobro.por_vencer",
      title: `Cobro ${inDays(d)}: ${formatMoney(subMoney(x.amount, x.paid), x.currency)}${x.client ? ` de ${x.client}` : ""}`,
      body: `«${x.concept}» vence el ${formatDate(x.due)}. Si hace falta, mandá un recordatorio.`,
      entityType: "receivable",
      entityId: x.id,
      dedupeKey: `cobro-pronto:${x.id}:${x.due}:${d}`,
    });
  }
  const p = schema.payable;
  const pays = await getDb()
    .select({ id: p.id, concept: p.concept, counterpart: p.counterpart, amount: p.amount, paid: p.paidAmount, currency: p.currency, due: p.dueDate })
    .from(p)
    .where(
      and(
        eq(p.workspaceId, ws),
        isNull(p.deletedAt),
        inArray(p.status, ["pending", "partial"]),
        inArray(p.dueDate, [today, addDays(today, 1), addDays(today, 3)]),
      ),
    );
  for (const x of pays) {
    const d = diffDays(x.due as string, today);
    n += await notify({
      workspaceId: ws,
      type: "pago.por_vencer",
      title: `Pagás ${inDays(d)}: ${formatMoney(subMoney(x.amount, x.paid), x.currency)} a ${x.counterpart}`,
      body: `«${x.concept}» vence el ${formatDate(x.due)}.`,
      entityType: "payable",
      entityId: x.id,
      dedupeKey: `pago-pronto:${x.id}:${x.due}:${d}`,
    });
  }
  const s = schema.subscription;
  const subs = await getDb()
    .select({ id: s.id, vendor: s.vendor, amount: s.amount, currency: s.currency, due: s.nextDue, before: s.notifyDaysBefore })
    .from(s)
    .where(and(eq(s.workspaceId, ws), isNull(s.deletedAt), eq(s.status, "active"), lte(s.nextDue, addDays(today, 30))));
  for (const x of subs) {
    const d = diffDays(x.due, today);
    if (!(d === 0 || (d === x.before && d > 0))) continue;
    n += await notify({
      workspaceId: ws,
      type: "suscripcion.por_cobrar",
      title: `${x.vendor} te cobra ${inDays(d)}: ${formatMoney(x.amount, x.currency)}`,
      body: "Si ya no la usás, es el momento de darla de baja.",
      entityType: "subscription",
      entityId: x.id,
      dedupeKey: `suscripcion:${x.id}:${x.due}:${d}`,
    });
  }
  return n;
}

/** Proyectos: fecha objetivo cerca o pasada, sin movimiento hace 2 semanas, y bloqueos para revisar hoy. */
async function projects(ws: string, today: string) {
  let n = 0;
  const pr = schema.project;
  const live = await getDb()
    .select({ id: pr.id, name: pr.name, status: pr.status, target: pr.targetDate, last: pr.lastActivityAt, next: pr.nextAction })
    .from(pr)
    .where(and(eq(pr.workspaceId, ws), isNull(pr.deletedAt), isNull(pr.archivedAt), inArray(pr.status, ["planning", "in_progress", "blocked"])));
  for (const x of live) {
    if (x.target) {
      const d = diffDays(x.target, today);
      if (d === 3 || d === 0)
        n += await notify({
          workspaceId: ws,
          type: "proyecto.fecha_cerca",
          title: `«${x.name}» tiene fecha ${inDays(d)}`,
          body: x.next ? `Próximo paso: ${x.next}` : "Revisá qué falta para llegar.",
          entityType: "project",
          entityId: x.id,
          dedupeKey: `proyecto-fecha:${x.id}:${x.target}:${d}`,
        });
      if (d === -1)
        n += await notify({
          workspaceId: ws,
          type: "proyecto.atrasado",
          title: `«${x.name}» se pasó de la fecha objetivo`,
          body: "Ajustá la fecha o avisale al cliente: así nadie se entera tarde.",
          entityType: "project",
          entityId: x.id,
          dedupeKey: `proyecto-atrasado:${x.id}:${x.target}`,
        });
    }
    const idle = Math.floor((Date.now() - x.last.getTime()) / 86_400_000);
    if (x.status === "in_progress" && idle >= 14 && idle % 7 === 0)
      n += await notify({
        workspaceId: ws,
        type: "proyecto.frenado",
        title: `«${x.name}» no se mueve hace ${idle} días`,
        body: x.next ? `Lo que seguía: ${x.next}` : "Definí el próximo paso o ponelo en pausa.",
        entityType: "project",
        entityId: x.id,
        dedupeKey: `proyecto-frenado:${x.id}:${today}`,
        priority: "low",
      });
  }
  const b = schema.blocker;
  const blockers = await getDb()
    .select({ id: b.id, projectId: b.projectId, waitingFor: b.waitingFor, project: pr.name })
    .from(b)
    .innerJoin(pr, eq(pr.id, b.projectId))
    .where(and(eq(b.workspaceId, ws), isNull(b.deletedAt), isNull(b.resolvedAt), eq(b.revisitOn, today)));
  for (const x of blockers)
    n += await notify({
      workspaceId: ws,
      type: "bloqueo.revisar",
      title: `¿Ya llegó? «${x.project}» esperaba: ${x.waitingFor}`,
      body: "Hoy era el día para volver a preguntar.",
      entityType: "project",
      entityId: x.projectId,
      dedupeKey: `bloqueo:${x.id}:${today}`,
    });
  return n;
}

/** Facultad: evaluaciones a 7, 3 y 1 día, y el mismo día. */
async function study(ws: string, today: string) {
  const a = schema.assessment;
  const c = schema.course;
  const rows = await getDb()
    .select({ id: a.id, kind: a.kind, title: a.title, date: a.date, time: a.time, course: c.name, courseId: c.id })
    .from(a)
    .innerJoin(c, eq(c.id, a.courseId))
    .where(
      and(eq(a.workspaceId, ws), isNull(a.deletedAt), isNull(c.deletedAt), inArray(a.date, [today, addDays(today, 1), addDays(today, 3), addDays(today, 7)])),
    );
  let n = 0;
  for (const x of rows) {
    const d = diffDays(x.date, today);
    n += await notify({
      workspaceId: ws,
      type: "facultad.evaluacion",
      title: `${label(L.assessmentKind, x.kind)} de ${x.course} ${inDays(d)}${x.time && d <= 1 ? ` a las ${x.time}` : ""}`,
      body: d >= 3 ? "Buen momento para armar el plan de estudio." : (x.title ?? null),
      entityType: "course",
      entityId: x.courseId,
      dedupeKey: `evaluacion:${x.id}:${x.date}:${d}`,
      priority: d <= 1 ? "normal" : "low",
    });
  }
  return n;
}

/** Metas del mes: cumplidas (una vez) y, los lunes, las que van atrasadas. */
async function goals(ws: string, ownerId: string, today: string) {
  const g = await getMonthGoals(sysCtx(ws, ownerId), { today }).catch(() => null);
  if (!g?.items.length) return 0;
  let n = 0;
  for (const i of g.items.filter((x) => x.status === "done"))
    n += await notify({
      workspaceId: ws,
      userIds: [ownerId],
      type: "meta.cumplida",
      title: `¡Meta cumplida! ${i.label}: ${i.actualText}`,
      body: `Te habías propuesto ${i.targetText} este mes.`,
      url: "/negocio",
      dedupeKey: `meta-cumplida:${g.month}:${i.key}`,
    });
  const behind = g.items.filter((x) => x.status === "behind");
  if (behind.length && new Date(`${today}T12:00:00Z`).getUTCDay() === 1)
    n += await notify({
      workspaceId: ws,
      userIds: [ownerId],
      type: "meta.atrasada",
      title: `Metas del mes: ${plural(behind.length, "va atrasada", "van atrasadas")}`,
      body: behind.map((i) => `${i.label}: ${i.missingText ?? `${Math.round(i.pct)} %`}`).join(" · "),
      url: "/negocio",
      dedupeKey: `meta-atrasada:${today}`,
    });
  return n;
}

/** Clientes que pasan a «en riesgo» (una vez por mes y cliente). */
async function clients(ws: string, ownerId: string, today: string) {
  const rows = await clientsHealth(sysCtx(ws, ownerId)).catch(() => []);
  let n = 0;
  for (const r of rows.filter((x) => x.health.level === "risk"))
    n += await notify({
      workspaceId: ws,
      type: "cliente.en_riesgo",
      title: `${r.name}: la relación está en riesgo`,
      body: r.health.reasons
        .slice(0, 2)
        .map((x) => x.text)
        .join(" · "),
      entityType: "client",
      entityId: r.clientId,
      dedupeKey: `cliente-riesgo:${r.clientId}:${today.slice(0, 7)}`,
    });
  return n;
}

/** Presupuestos enviados que vencen en 2 días sin respuesta: buen momento para hacer seguimiento. */
async function quotes(ws: string, today: string) {
  const q = schema.quote;
  const v = schema.quoteVersion;
  const rows = await getDb()
    .select({ id: q.id, number: q.number, title: q.title, client: schema.client.name, until: v.validUntil })
    .from(q)
    .innerJoin(v, eq(v.id, q.currentVersionId))
    .leftJoin(schema.client, eq(schema.client.id, q.clientId))
    .where(and(eq(q.workspaceId, ws), isNull(q.deletedAt), inArray(q.status, ["sent", "viewed"]), eq(v.validUntil, addDays(today, 2))));
  let n = 0;
  for (const x of rows)
    n += await notify({
      workspaceId: ws,
      type: "presupuesto.por_vencer",
      title: `El presupuesto ${x.number} vence en 2 días sin respuesta`,
      body: `${x.title}${x.client ? ` · ${x.client}` : ""}. Un mensaje corto de seguimiento suele destrabarlo.`,
      entityType: "quote",
      entityId: x.id,
      dedupeKey: `presupuesto-pronto:${x.id}:${x.until}`,
    });
  return n;
}

/** Todos los avisos del día para un espacio de trabajo. */
export async function awarenessForWorkspace(ws: string, ownerId: string, today = todayAR()) {
  return {
    tasks: await overdueTasks(ws, today),
    money: await moneySoon(ws, today),
    projects: await projects(ws, today),
    study: await study(ws, today),
    goals: await goals(ws, ownerId, today),
    clients: await clients(ws, ownerId, today),
    quotes: await quotes(ws, today),
  };
}

export async function awarenessDaily(today = todayAR()) {
  let total = 0;
  for (const { workspaceId, ownerId } of await workspacesWithOwner()) {
    const r = await awarenessForWorkspace(workspaceId, ownerId, today).catch((e) => {
      console.error("[avisos] falló un espacio", workspaceId, e);
      return null;
    });
    if (r) total += Object.values(r).reduce((a, b) => a + b, 0);
  }
  return { total };
}
