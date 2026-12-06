import { addDays, assertCan, type Ctx, formatDate, notFound, type ReportDoc, systemCtx, todayAR } from "@agencyos/core";
import { recordEvent } from "@agencyos/core/events";
import { schema } from "@agencyos/db";
import { and, desc, eq, sql } from "drizzle-orm";
import { notify, onlyOwnersOf } from "../notifications/notify";
import { getDb } from "../shared/db";
import { reportBrand } from "../shared/report";
import { type EngineResult, runEngine, type Signal } from "./engines";
import { listOpportunities, OPPORTUNITY_KIND_LABEL } from "./opportunities";
import type { EngineKey } from "./registry";

/**
 * Informes de la Central (docs/20 §6): diario, semanal ejecutivo y mensual. Se arman con los motores (tus datos, sin IA),
 * se guardan con lo que mostraban ese día (para comparar después), se pueden imprimir en PDF y avisan con prioridad baja.
 */
export const REPORT_KINDS = ["daily", "weekly", "monthly"] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];
export const REPORT_KIND_LABEL: Record<ReportKind, string> = { daily: "Diario", weekly: "Semanal ejecutivo", monthly: "Mensual" };

export type ReportSection = { key: string; title: string; md: string; signal: Signal };
export type ReportData = { sections: ReportSection[]; signal: Signal; generatedAt: string };

const PLAN: Record<ReportKind, { key: EngineKey | "oportunidades_abiertas"; title: string }[]> = {
  daily: [
    { key: "prioridades", title: "Prioridades" },
    { key: "macro", title: "Mercado y dólar" },
    { key: "inteligencia", title: "Noticias que importan" },
    { key: "seguridad", title: "Seguridad" },
    { key: "oportunidades_abiertas", title: "Oportunidades abiertas" },
  ],
  weekly: [
    { key: "cfo", title: "Finanzas" },
    { key: "coo", title: "Operaciones" },
    { key: "negocios", title: "Tus negocios" },
    { key: "competencia", title: "Competencia y proveedores" },
    { key: "cartera", title: "Cartera" },
    { key: "objetivos", title: "Objetivos" },
    { key: "decisiones", title: "Decisiones" },
    { key: "oportunidades_abiertas", title: "Oportunidades" },
  ],
  monthly: [
    { key: "cfo", title: "Finanzas del mes" },
    { key: "negocios", title: "Tus negocios" },
    { key: "cartera", title: "Cartera" },
    { key: "objetivos", title: "Objetivos" },
    { key: "decisiones", title: "Decisiones y aprendizaje" },
    { key: "oportunidades_abiertas", title: "Oportunidades" },
  ],
};

/** Período de un informe: el día, el lunes de la semana o el mes anterior (el mensual se arma el 1.º). */
export function periodOf(kind: ReportKind, today: string): string {
  if (kind === "daily") return today;
  if (kind === "weekly") {
    const dow = new Date(`${today}T12:00:00Z`).getUTCDay();
    return addDays(today, -((dow + 6) % 7));
  }
  const [y, m] = today.split("-").map(Number) as [number, number];
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export function reportTitle(kind: ReportKind, period: string) {
  if (kind === "daily") return `Informe del ${formatDate(period)}`;
  if (kind === "weekly") return `Informe ejecutivo de la semana del ${formatDate(period)}`;
  const [y, m] = period.split("-").map(Number) as [number, number];
  return `Informe de ${MONTHS[m - 1]} de ${y}`;
}

async function openOpportunities(ctx: Ctx): Promise<EngineResult> {
  const { rows } = await listOpportunities(ctx, { limit: 6 });
  return {
    md: rows.length
      ? rows
          .map((o) => `- ${o.title} · ${OPPORTUNITY_KIND_LABEL[o.kind as keyof typeof OPPORTUNITY_KIND_LABEL] ?? o.kind}, potencial ${o.potential}/5`)
          .join("\n")
      : "- No hay oportunidades abiertas.",
    signal: rows.some((o) => o.status === "nueva") ? "atencion" : "info",
    data: {},
    links: [],
  };
}

const rank: Record<Signal, number> = { alerta: 0, atencion: 1, ok: 2, info: 3 };

/** Arma (o rearma) el informe del período y lo guarda. */
export async function generateReport(ctx: Ctx, kind: ReportKind, opts: { today?: string } = {}) {
  assertCan(ctx, "create", "agency");
  const today = opts.today ?? todayAR();
  const period = periodOf(kind, today);
  const sections: ReportSection[] = [];
  for (const p of PLAN[kind]) {
    try {
      const r = p.key === "oportunidades_abiertas" ? await openOpportunities(ctx) : await runEngine(ctx, p.key, { today });
      sections.push({ key: p.key, title: p.title, md: r.md.replace(/^#{1,3} .*\n?/, "").trim(), signal: r.signal });
    } catch (e) {
      sections.push({ key: p.key, title: p.title, md: `No se pudo armar esta parte: ${e instanceof Error ? e.message : String(e)}`, signal: "info" });
    }
  }
  const signal = sections.reduce<Signal>((w, s) => (rank[s.signal] < rank[w] ? s.signal : w), "info");
  const data: ReportData = { sections, signal, generatedAt: new Date().toISOString() };
  const title = reportTitle(kind, period);
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.agencyReport)
      .values({ workspaceId: ctx.workspaceId, kind, period, title, data: data as unknown as Record<string, unknown>, createdBy: ctx.userId })
      .onConflictDoUpdate({
        target: [schema.agencyReport.workspaceId, schema.agencyReport.kind, schema.agencyReport.period],
        set: { title, data: data as unknown as Record<string, unknown>, createdAt: new Date() },
      })
      .returning();
    if (!row) throw new Error("No se pudo guardar el informe");
    await recordEvent(t, ctx, { type: "central.informe", entityType: "workspace", entityId: ctx.workspaceId, summary: `Generó el ${title.toLowerCase()}` });
    return row;
  });
}

/** Job: genera el informe en todos los espacios y avisa a los dueños (prioridad baja). */
export async function generateAllReports(kind: ReportKind, today = todayAR()) {
  const spaces = await getDb().select({ id: schema.workspace.id }).from(schema.workspace);
  let made = 0;
  for (const w of spaces) {
    const users = await onlyOwnersOf(w.id);
    if (!users.length) continue;
    const row = await generateReport(systemCtx(w.id), kind, { today });
    made++;
    const d = row.data as unknown as ReportData;
    const alerts = d.sections.filter((s) => s.signal === "alerta").map((s) => s.title.toLowerCase());
    await notify({
      workspaceId: w.id,
      userIds: users,
      type: "central.informe",
      title: row.title,
      body: alerts.length ? `Para mirar: ${alerts.join(", ")}.` : "Sin alertas.",
      url: `/central/informes/${row.id}`,
      dedupeKey: `central:informe:${kind}:${row.period}`,
    });
  }
  return { made };
}

export async function listReports(ctx: Ctx, opts: { kind?: string; limit?: number } = {}) {
  assertCan(ctx, "read", "agency");
  const R = schema.agencyReport;
  const rows = await getDb()
    .select({ id: R.id, kind: R.kind, period: R.period, title: R.title, createdAt: R.createdAt, signal: sql<Signal>`${R.data}->>'signal'` })
    .from(R)
    .where(and(eq(R.workspaceId, ctx.workspaceId), opts.kind && (REPORT_KINDS as readonly string[]).includes(opts.kind) ? eq(R.kind, opts.kind) : undefined))
    .orderBy(desc(R.period), desc(R.createdAt))
    .limit(opts.limit ?? 60);
  return rows;
}

export async function getReport(ctx: Ctx, id: string) {
  assertCan(ctx, "read", "agency");
  const [r] = await getDb()
    .select()
    .from(schema.agencyReport)
    .where(and(eq(schema.agencyReport.id, id), eq(schema.agencyReport.workspaceId, ctx.workspaceId)));
  return r ? { ...r, kind: r.kind as ReportKind, data: r.data as unknown as ReportData } : null;
}

export async function latestReport(ctx: Ctx, kind: ReportKind) {
  assertCan(ctx, "read", "agency");
  const [r] = await getDb()
    .select()
    .from(schema.agencyReport)
    .where(and(eq(schema.agencyReport.workspaceId, ctx.workspaceId), eq(schema.agencyReport.kind, kind)))
    .orderBy(desc(schema.agencyReport.period))
    .limit(1);
  return r ? { ...r, kind: r.kind as ReportKind, data: r.data as unknown as ReportData } : null;
}

/** Markdown simple → bloques del PDF (viñetas como lista, lo demás como nota). Sin enlaces ni negritas. */
export function mdToBlocks(md: string): ReportDoc["sections"][number]["blocks"] {
  const clean = (s: string) =>
    s
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/_([^_]+)_/g, "$1")
      .trim();
  const blocks: ReportDoc["sections"][number]["blocks"] = [];
  let items: { title: string }[] = [];
  let para: string[] = [];
  const flush = () => {
    if (items.length) blocks.push({ type: "list", items });
    if (para.length) blocks.push({ type: "note", text: para.join(" ") });
    items = [];
    para = [];
  };
  for (const raw of md.split("\n")) {
    const line = raw.trim();
    if (!line || line === "---") {
      flush();
      continue;
    }
    if (/^#{1,6} /.test(line)) {
      flush();
      blocks.push({ type: "subtitle", text: clean(line.replace(/^#+ /, "")) });
    } else if (/^[-*] /.test(line)) {
      if (para.length) {
        blocks.push({ type: "note", text: para.join(" ") });
        para = [];
      }
      items.push({ title: clean(line.slice(2)) });
    } else {
      if (items.length) {
        blocks.push({ type: "list", items });
        items = [];
      }
      para.push(clean(line));
    }
  }
  flush();
  return blocks;
}

const SIGNAL_WORD: Record<Signal, string> = { alerta: "Alerta", atencion: "Para mirar", ok: "Bien", info: "Informativo" };

export async function agencyReportDoc(ctx: Ctx, id: string): Promise<ReportDoc> {
  const r = await getReport(ctx, id);
  if (!r) throw notFound("El informe");
  const brand = await reportBrand(ctx);
  return {
    brand,
    eyebrow: `Central · ${REPORT_KIND_LABEL[r.kind]}`,
    title: r.title,
    subtitle: `Generado el ${formatDate(r.createdAt.toISOString().slice(0, 10))} con tus datos (sin IA)`,
    generatedOn: r.createdAt.toISOString().slice(0, 10),
    facts: [
      { k: "Estado general", v: SIGNAL_WORD[r.data.signal], big: true },
      { k: "Alertas", v: String(r.data.sections.filter((s) => s.signal === "alerta").length), hl: true },
      { k: "Para mirar", v: String(r.data.sections.filter((s) => s.signal === "atencion").length) },
    ],
    sections: r.data.sections.map((s) => ({ title: `${s.title} · ${SIGNAL_WORD[s.signal]}`, blocks: mdToBlocks(s.md) })),
    closing: "Informe armado con los datos cargados en AGENCYOS y fuentes públicas. No es asesoramiento financiero ni contable.",
    short: r.title,
  };
}

export const agencyReportFileName = (kind: ReportKind, period: string) =>
  `informe-${kind === "daily" ? "diario" : kind === "weekly" ? "semanal" : "mensual"}-${period}.pdf`;
