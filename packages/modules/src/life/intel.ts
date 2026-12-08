import { addDays, assertCan, type Ctx, can, notFound, todayAR, validation, zRequired } from "@agencyos/core";
import { recordEvent } from "@agencyos/core/events";
import { EXP_KIND_LABEL, type ExpKind, monthlyToSave } from "@agencyos/core/experiences";
import {
  BALANCE_DIMS,
  type BalanceDim,
  type BalanceWeights,
  balanceDims,
  balanceScore,
  buildBriefing,
  deriveFacts,
  FACT_CATEGORIES,
  FACT_STATUS,
  LIFE_MODULES,
  type LifeModule,
  type LifeSnapshot,
  type Opportunity,
  scanOpportunities,
  weeklyLifeReview,
} from "@agencyos/core/lifeintel";
import { schema } from "@agencyos/db";
import { and, asc, desc, eq, gte, inArray } from "drizzle-orm";
import { z } from "zod";
import { weekKey } from "../review/service";
import { getDb, scoped } from "../shared/db";
import { experiencesOverview, experiencesToday } from "./experiences";
import { healthOverview, healthToday } from "./health";
import { homeOverview, homeToday } from "./home";
import { journalStats } from "./journal";
import { learningOverview } from "./learning";
import { moneyOverview } from "./money";
import { dayView, weekView } from "./plan";
import { lifeOverview } from "./queries";

/**
 * Vida → Perfil, Oportunidades y Equilibrio (docs/22 · fases 9 a 11), más Privacidad (módulos que se apagan).
 * Todo se calcula al mirarlo, con tus datos reales: no hay nada corriendo en segundo plano para esto.
 */

const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

// ---------------------------------------------------------------- preferencias

const MODULES_KEY = "life_modules";
const OPP_KEY = "life_opp_feedback";
const BALANCE_KEY = "life_balance_prefs";

async function readPref(ctx: Ctx, key: string) {
  if (!ctx.userId) return undefined;
  const [row] = await getDb()
    .select({ value: schema.userPreference.value })
    .from(schema.userPreference)
    .where(and(eq(schema.userPreference.userId, ctx.userId), eq(schema.userPreference.key, key)));
  return row?.value;
}
async function writePref(ctx: Ctx, key: string, value: unknown) {
  if (!ctx.userId) throw validation("Sin usuario");
  await getDb()
    .insert(schema.userPreference)
    .values({ userId: ctx.userId, key, value })
    .onConflictDoUpdate({ target: [schema.userPreference.userId, schema.userPreference.key], set: { value, updatedAt: new Date() } });
}

/** Módulos prendidos (por defecto, todos). Salud además exige poder leer salud. */
export async function getLifeModules(ctx: Ctx): Promise<Record<LifeModule, boolean>> {
  assertCan(ctx, "read", "life");
  const v = ((await readPref(ctx, MODULES_KEY)) ?? {}) as Partial<Record<LifeModule, boolean>>;
  const out = Object.fromEntries(LIFE_MODULES.map((m) => [m, v[m] !== false])) as Record<LifeModule, boolean>;
  if (!can(ctx, "read", "health")) out.health = false;
  return out;
}

export async function saveLifeModules(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "life");
  const o = (raw ?? {}) as Record<string, unknown>;
  const value = Object.fromEntries(LIFE_MODULES.map((m) => [m, o[m] === "on" || o[m] === true || o[m] === "true"]));
  await writePref(ctx, MODULES_KEY, value);
  await getDb().transaction((t) =>
    recordEvent(t, ctx, { type: "vida.privacidad.modulos", entityType: "life", entityId: null, summary: "Cambió los módulos de Vida" }),
  );
  return value as Record<LifeModule, boolean>;
}

// ---------------------------------------------------------------- foto

/** Arma la foto con lo que hay en cada módulo prendido. Un módulo apagado no se lee. */
export async function lifeSnapshot(ctx: Ctx, today = todayAR()): Promise<LifeSnapshot> {
  assertCan(ctx, "read", "life");
  const enabled = await getLifeModules(ctx);
  const skip = Promise.resolve(null);
  const [week, day, life, journal, learning, money, health, home, exps] = await Promise.all([
    enabled.plan ? weekView(ctx, weekKey(today), today) : skip,
    enabled.plan ? dayView(ctx, today) : skip,
    enabled.habits || enabled.goals || enabled.people ? lifeOverview(ctx, today) : skip,
    enabled.journal ? journalStats(ctx, today) : skip,
    enabled.learning ? learningOverview(ctx) : skip,
    enabled.money ? moneyOverview(ctx, today).catch(() => null) : skip,
    enabled.health ? healthOverview(ctx, today) : skip,
    enabled.home ? homeOverview(ctx, today) : skip,
    enabled.experiences ? experiencesOverview(ctx, today) : skip,
  ]);
  const ahead = week?.days.filter((d) => d.day >= today) ?? [];
  const sleepVals = health?.trends.sleep.values.filter((v): v is number => v !== null) ?? [];
  return {
    today,
    enabled,
    week: week
      ? {
          overloaded: ahead.filter((d) => d.load.level === "sobrecargado").length,
          light: ahead.filter((d) => d.load.level === "liviano").length,
          restBroken: ahead.filter((d) => d.restBroken).length,
          days: week.days.length,
        }
      : null,
    habits: enabled.habits && life ? life.habits.map((h) => ({ name: h.name, rate30: h.stats.rate30, paused: h.paused })) : [],
    goals:
      enabled.goals && life
        ? life.goals.map((g) => ({
            id: g.id,
            title: g.title,
            pct: g.progress.pct === null ? null : Math.round(g.progress.pct * 100),
            onTrack: g.progress.onTrack,
            daysSinceUpdate: days(g.updatedAt.toISOString().slice(0, 10), today),
            status: g.status,
          }))
        : [],
    people: enabled.people && life ? life.people.map((p) => ({ id: p.id, name: p.name, contactIn: p.contactIn })) : [],
    journal: journal ? { entries30: journal.last30, streak: journal.streak } : null,
    learning: learning
      ? {
          skills: learning.skills.map((k) => ({
            id: k.id,
            title: k.title,
            status: k.status,
            daysSince: k.lastPracticedOn ? days(k.lastPracticedOn, today) : null,
          })),
          dueCards: learning.due,
        }
      : null,
    money: money
      ? {
          savings: money.savings.map((g) => ({ id: g.id, title: g.title, status: g.status, pace: g.pace.status, perMonth: g.pace.perMonth })),
          unusual: money.unusual.single.length + money.unusual.categories.length,
        }
      : null,
    health: health
      ? {
          sleepAvg: sleepVals.length ? Math.round((sleepVals.reduce((a, b) => a + b, 0) / sleepVals.length) * 10) / 10 : null,
          sleepDays: sleepVals.length,
          sleepTarget: health.targets.sleep ?? null,
          workoutsWeek: health.workoutsWeek,
          workoutsTarget: health.targets.workouts ?? null,
          loggedDays28: health.days.filter((d) => d.sleep !== null || d.steps !== null || d.workouts > 0 || d.water !== null).length,
          checkupsOverdue: health.checkups.filter((c) => !c.doneOn && c.dueOn && c.dueOn < today).map((c) => ({ id: c.id, title: c.title })),
        }
      : null,
    home: home
      ? {
          maintenanceOverdue: home.maintenance.filter((m) => m.due.status === "overdue").map((m) => ({ id: m.id, title: m.title, days: -(m.due.days ?? 0) })),
          warrantiesExpiring: home.items.filter((i) => i.warranty.status === "expiring").map((i) => ({ id: i.id, name: i.name, days: i.warranty.days ?? 0 })),
          repairsOpen: home.repairs.filter((r) => r.status !== "done").length,
        }
      : null,
    fun: exps
      ? {
          sinceLastFun: exps.sinceLastFun,
          doneLast90: exps.memories.filter((m) => m.doneOn && m.doneOn >= addDays(today, -90)).length,
          wishes: exps.wishes.length,
          recommendation: exps.recommendations[0]
            ? { id: exps.recommendations[0].id, title: exps.recommendations[0].title, day: exps.recommendations[0].day }
            : null,
          liked: exps.taste.liked.map((k) => EXP_KIND_LABEL[k.kind as ExpKind]?.toLowerCase() ?? k.kind),
        }
      : null,
    trips: exps
      ? exps.trips
          .filter((t) => t.status !== "done" && t.status !== "cancelled")
          .map((t) => ({
            id: t.id,
            title: t.title,
            daysUntil: t.daysUntil,
            toSaveMonthly: monthlyToSave(t.money.pending, t.startOn, today),
            over: t.money.over,
          }))
      : [],
    postponed: day ? day.postponed.map((p) => ({ title: p.title, count: p.postponeCount })) : [],
  };
}

// ---------------------------------------------------------------- perfil

/** Trae lo derivado al perfil como «sugerido». No pisa lo que validaste ni revive lo que descartaste. */
export async function syncDerivedFacts(ctx: Ctx, snap?: LifeSnapshot) {
  assertCan(ctx, "update", "life");
  const s = snap ?? (await lifeSnapshot(ctx));
  const facts = deriveFacts(s);
  if (!facts.length) return { added: 0, updated: 0 };
  const db = getDb();
  const F = schema.profileFact;
  const existing = await db
    .select()
    .from(F)
    .where(
      and(
        eq(F.workspaceId, ctx.workspaceId),
        inArray(
          F.key,
          facts.map((f) => f.key),
        ),
      ),
    );
  const byKey = new Map(existing.map((e) => [e.key, e]));
  let added = 0;
  let updated = 0;
  for (const f of facts) {
    const prev = byKey.get(f.key);
    if (!prev) {
      await db.insert(F).values({
        workspaceId: ctx.workspaceId,
        createdBy: ctx.actor.id,
        key: f.key,
        statement: f.statement,
        category: f.category,
        domain: f.domain,
        source: "derived",
        confidence: f.confidence,
        status: "suggested",
        evidence: f.evidence,
        observedOn: s.today,
      });
      added++;
    } else if (prev.status === "suggested" && !prev.deletedAt && (prev.statement !== f.statement || prev.evidence !== f.evidence)) {
      await db.update(F).set({ statement: f.statement, evidence: f.evidence, confidence: f.confidence, observedOn: s.today }).where(eq(F.id, prev.id));
      updated++;
    }
  }
  return { added, updated };
}

export const factInput = z.object({
  statement: zRequired(500, "Qué es cierto de vos"),
  category: z.enum(FACT_CATEGORIES).default("other"),
  domain: z.enum(LIFE_MODULES).default("plan"),
});

/** Algo que sabés de vos: entra validado (lo dijiste vos) con confianza 100. */
export async function addFact(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = factInput.parse(raw);
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.profileFact)
      .values({
        workspaceId: ctx.workspaceId,
        createdBy: ctx.actor.id,
        statement: v.statement,
        category: v.category,
        domain: v.domain,
        source: "manual",
        confidence: 100,
        status: "validated",
        observedOn: todayAR(),
        decidedAt: new Date(),
      })
      .returning();
    await recordEvent(t, ctx, { type: "vida.perfil.hecho", entityType: "profile_fact", entityId: row?.id ?? null, summary: "Sumó algo a su perfil" });
    return row;
  });
}

export async function updateFact(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = factInput.parse(raw);
  const [f] = await getDb()
    .select()
    .from(schema.profileFact)
    .where(and(scoped(schema.profileFact, ctx), eq(schema.profileFact.id, id)));
  if (!f) throw notFound("El dato");
  // Si lo corregís vos, pasa a ser tuyo y validado.
  const [row] = await getDb()
    .update(schema.profileFact)
    .set({ statement: v.statement, category: v.category, domain: v.domain, status: "validated", confidence: 100, decidedAt: new Date() })
    .where(eq(schema.profileFact.id, id))
    .returning();
  return row;
}

export async function setFactStatus(ctx: Ctx, id: string, status: (typeof FACT_STATUS)[number]) {
  assertCan(ctx, "update", "life");
  if (!FACT_STATUS.includes(status)) throw validation("Estado inválido");
  const [f] = await getDb()
    .select()
    .from(schema.profileFact)
    .where(and(scoped(schema.profileFact, ctx), eq(schema.profileFact.id, id)));
  if (!f) throw notFound("El dato");
  const [row] = await getDb()
    .update(schema.profileFact)
    .set({ status, decidedAt: status === "suggested" ? null : new Date() })
    .where(eq(schema.profileFact.id, id))
    .returning();
  return { row, previous: f.status as (typeof FACT_STATUS)[number] };
}

export async function profileView(ctx: Ctx) {
  assertCan(ctx, "read", "life");
  const snap = await lifeSnapshot(ctx);
  // Un agente de solo lectura ve lo que hay; traer lo derivado al perfil es escribir.
  const sync = can(ctx, "update", "life") ? await syncDerivedFacts(ctx, snap) : { added: 0, updated: 0 };
  const enabled = snap.enabled;
  const rows = await getDb()
    .select()
    .from(schema.profileFact)
    .where(scoped(schema.profileFact, ctx))
    .orderBy(asc(schema.profileFact.category), desc(schema.profileFact.confidence));
  const visible = rows.filter((r) => enabled[r.domain as LifeModule] !== false);
  return {
    enabled,
    sync,
    suggested: visible.filter((r) => r.status === "suggested"),
    validated: visible.filter((r) => r.status === "validated"),
    rejected: visible.filter((r) => r.status === "rejected"),
  };
}

// ---------------------------------------------------------------- oportunidades

type OppFeedback = Record<string, { until: string | null; dismissed: boolean }>;

async function oppFeedback(ctx: Ctx): Promise<OppFeedback> {
  return ((await readPref(ctx, OPP_KEY)) ?? {}) as OppFeedback;
}

export async function opportunitiesView(ctx: Ctx, today = todayAR(), snap?: LifeSnapshot) {
  assertCan(ctx, "read", "life");
  const [s, fb] = await Promise.all([snap ?? lifeSnapshot(ctx, today), oppFeedback(ctx)]);
  const all = scanOpportunities(s);
  const hidden = (o: Opportunity) => {
    const f = fb[o.key];
    return !!f && (f.dismissed || (f.until !== null && f.until > today));
  };
  return { today, items: all.filter((o) => !hidden(o)), hiddenCount: all.filter(hidden).length, enabled: s.enabled };
}

export const oppActionInput = z.object({ key: z.string().min(1).max(200), action: z.enum(["dismiss", "snooze", "restore"]) });

/** Descartar (no vuelve) o posponer 7 días una oportunidad. «Restore» la vuelve a mostrar. */
export async function opportunityFeedback(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = oppActionInput.parse(raw);
  const fb = await oppFeedback(ctx);
  if (v.action === "restore") delete fb[v.key];
  else fb[v.key] = { dismissed: v.action === "dismiss", until: v.action === "snooze" ? addDays(todayAR(), 7) : null };
  // Limpieza: no guardar más de 300 claves
  const keys = Object.keys(fb);
  if (keys.length > 300) for (const k of keys.slice(0, keys.length - 300)) delete fb[k];
  await writePref(ctx, OPP_KEY, fb);
  return { key: v.key, action: v.action };
}

export async function resetOpportunityFeedback(ctx: Ctx) {
  assertCan(ctx, "update", "life");
  await writePref(ctx, OPP_KEY, {});
  return { ok: true };
}

// ---------------------------------------------------------------- equilibrio

export type BalancePrefs = { weights: BalanceWeights; hidden: BalanceDim[] };

export async function getBalancePrefs(ctx: Ctx): Promise<BalancePrefs> {
  const v = ((await readPref(ctx, BALANCE_KEY)) ?? {}) as Partial<BalancePrefs>;
  const weights: BalanceWeights = {};
  for (const d of BALANCE_DIMS) {
    const w = Number(v.weights?.[d]);
    if (Number.isFinite(w) && w >= 0 && w <= 3) weights[d] = w;
  }
  return { weights, hidden: (v.hidden ?? []).filter((d): d is BalanceDim => (BALANCE_DIMS as readonly string[]).includes(d)) };
}

/** Pesos 0 a 3 por dimensión (0 = no cuenta) desde un formulario: `w_<dim>`. */
export async function saveBalancePrefs(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "life");
  const o = (raw ?? {}) as Record<string, unknown>;
  const weights: BalanceWeights = {};
  for (const d of BALANCE_DIMS) {
    const w = Number(o[`w_${d}`] ?? 1);
    if (!Number.isFinite(w) || w < 0 || w > 3) throw validation("Los pesos van de 0 a 3", { [`w_${d}`]: "De 0 a 3" });
    weights[d] = w;
  }
  const hidden = BALANCE_DIMS.filter((d) => weights[d] === 0);
  await writePref(ctx, BALANCE_KEY, { weights, hidden });
  return { weights, hidden };
}

export async function balanceView(ctx: Ctx, today = todayAR(), snap?: LifeSnapshot) {
  assertCan(ctx, "read", "life");
  const [s, prefs] = await Promise.all([snap ?? lifeSnapshot(ctx, today), getBalancePrefs(ctx)]);
  const dims = balanceDims(s);
  const total = balanceScore(dims, prefs.weights, prefs.hidden);
  const month = today.slice(0, 7);
  const db = getDb();
  const B = schema.lifeBalanceMonth;
  // Foto del mes: se actualiza al mirarlo; solo si hay al menos una dimensión con dato.
  if (dims.some((d) => d.score !== null) && can(ctx, "update", "life")) {
    const value = { score: total.score, dims: dims.map((d) => ({ dim: d.dim, score: d.score })), updatedAt: new Date() };
    await db
      .insert(B)
      .values({ workspaceId: ctx.workspaceId, month, ...value })
      .onConflictDoUpdate({ target: [B.workspaceId, B.month], set: value });
  }
  const history = await db
    .select()
    .from(B)
    .where(and(eq(B.workspaceId, ctx.workspaceId), gte(B.month, addDays(today, -365).slice(0, 7))))
    .orderBy(asc(B.month));
  return { today, dims, total, prefs, history, enabled: s.enabled };
}

/** Vida → Resumen inteligente: lo de las tres pantallas en una sola foto (para Mi día y el informe). */
export async function lifeIntelSummary(ctx: Ctx, today = todayAR()) {
  const snap = await lifeSnapshot(ctx, today);
  const [opps, bal] = await Promise.all([opportunitiesView(ctx, today, snap), balanceView(ctx, today, snap)]);
  return { opportunities: opps.items.slice(0, 3), balance: bal.total, dims: bal.dims };
}

// ---------------------------------------------------------------- revisión semanal de vida

/** Cierre de la semana: qué salió bien, qué pide atención y una pregunta. Se calcula al mirar. */
export async function weeklyLifeReviewView(ctx: Ctx, today = todayAR()) {
  assertCan(ctx, "read", "life");
  const snap = await lifeSnapshot(ctx, today);
  const b = await balanceView(ctx, today, snap);
  return weeklyLifeReview(snap, b.total);
}

// ---------------------------------------------------------------- briefing del día (Mi día)

/** Lo de fuera del trabajo para hoy (hogar, salidas, viaje, turnos, la mejor oportunidad), según los módulos prendidos. */
export async function dayBriefing(ctx: Ctx, today = todayAR()) {
  assertCan(ctx, "read", "life");
  const enabled = await getLifeModules(ctx);
  const skip = Promise.resolve(null);
  const [home, experiences, health, opps] = await Promise.all([
    enabled.home ? homeToday(ctx, today) : skip,
    enabled.experiences ? experiencesToday(ctx, today) : skip,
    enabled.health ? healthToday(ctx, today) : skip,
    opportunitiesView(ctx, today),
  ]);
  return buildBriefing({ today, enabled, home, experiences, health, opportunity: opps.items[0] ?? null });
}

// ---------------------------------------------------------------- privacidad: exportar

/** Todo lo personal en JSON (sin salud si no podés leerla; el diario y las notas de salud ya descifrados). */
export async function exportPersonal(ctx: Ctx) {
  assertCan(ctx, "read", "life");
  const db = getDb();
  const tables = {
    habitos: schema.habit,
    habitos_registro: schema.habitLog,
    metas: schema.lifeGoal,
    personas: schema.person,
    hogar_objetos: schema.homeItem,
    hogar_mantenimiento: schema.homeMaintenance,
    hogar_reparaciones: schema.homeRepair,
    proyectos_diy: schema.diyProject,
    experiencias: schema.experience,
    viajes: schema.trip,
    perfil: schema.profileFact,
    ahorro: schema.savingsGoal,
    ahorro_movimientos: schema.savingsMove,
    diario: schema.journalEntry,
    bienes: schema.lifeAsset,
    compras_planeadas: schema.plannedPurchase,
    habilidades: schema.learnSkill,
    decisiones: schema.lifeDecision,
    ...(can(ctx, "read", "health") ? { salud_registro: schema.healthLog, salud_objetivos: schema.healthTarget, salud_chequeos: schema.healthCheckup } : {}),
  };
  const out: Record<string, unknown> = { exportado: new Date().toISOString(), aviso: "Datos personales de AGENCYOS. Guardalo en un lugar seguro." };
  for (const [name, table] of Object.entries(tables)) {
    // biome-ignore lint/suspicious/noExplicitAny: tablas con workspace_id y papelera
    const t = table as any;
    out[name] = await db.select().from(t).where(scoped(t, ctx));
  }
  await db.transaction((t) =>
    recordEvent(t, ctx, { type: "vida.privacidad.exportar", entityType: "life", entityId: null, summary: "Exportó sus datos personales" }),
  );
  return out;
}
