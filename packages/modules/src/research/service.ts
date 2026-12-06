import { assertCan, type Ctx, formatDate, notFound, type ReportDoc, todayAR, validation } from "@agencyos/core";
import { recordEvent } from "@agencyos/core/events";
import { schema } from "@agencyos/db";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { providerState } from "../ai/queries";
import { startRun } from "../ai/service";
import { askBrain } from "../brain/knowledge";
import { type Feed, fetchFeed, intelDisabled, type RawItem, reliabilityOf } from "../intel/sources";
import { getDb, scoped } from "../shared/db";
import { reportBrand } from "../shared/report";

/**
 * Research Factory (docs/20 §5): un tema se divide en áreas; cada área junta fuentes reales (tu Cerebro, Google
 * Noticias, Hacker News, arXiv, GitHub, Wikipedia) con fecha, medio y confiabilidad; se mide cuánto está contrastada
 * cada área y, si configuraste la IA, el agente Research escribe la síntesis separando hechos de opinión.
 * Todo lo que llega de afuera es dato no confiable: se guarda y se cita, nunca se ejecuta.
 */
export const RESEARCH_KINDS = ["general", "financiera", "empresarial", "tecnologica", "academica"] as const;
export type ResearchKind = (typeof RESEARCH_KINDS)[number];
export const RESEARCH_KIND_LABEL: Record<ResearchKind, string> = {
  general: "General",
  financiera: "Financiera",
  empresarial: "Empresarial",
  tecnologica: "Tecnológica",
  academica: "Académica",
};

type Area = { key: string; title: string; query: string };
type AreaPlan = Area & { feeds: Feed[]; brain?: boolean };

/** Plan de áreas por tipo de investigación. */
export function planAreas(topic: string, kind: ResearchKind): AreaPlan[] {
  const t = topic.trim();
  const brain: AreaPlan = { key: "tuyo", title: "Lo que ya sabés (tu Cerebro)", query: t, feeds: [], brain: true };
  const context: AreaPlan = { key: "contexto", title: "Contexto y definiciones", query: t, feeds: [{ kind: "wiki", query: t }] };
  const now: AreaPlan = { key: "actualidad", title: "Qué pasó últimamente", query: t, feeds: [{ kind: "news", query: t, days: 90 }] };
  switch (kind) {
    case "financiera":
      return [
        brain,
        context,
        now,
        {
          key: "mercado",
          title: "Mercado y precios",
          query: `${t} mercado precio`,
          feeds: [
            { kind: "news", query: `${t} mercado`, days: 60 },
            { kind: "news", query: `${t} market`, lang: "en", days: 60 },
          ],
        },
        { key: "riesgos", title: "Riesgos y críticas", query: `${t} riesgo`, feeds: [{ kind: "news", query: `${t} riesgo caída`, days: 180 }] },
      ];
    case "empresarial":
      return [
        brain,
        context,
        now,
        {
          key: "mercado",
          title: "Mercado en Argentina",
          query: `${t} Argentina mercado`,
          feeds: [{ kind: "news", query: `${t} Argentina mercado`, days: 180 }],
        },
        { key: "competencia", title: "Competencia y casos", query: `${t} empresas`, feeds: [{ kind: "news", query: `${t} empresas competencia`, days: 180 }] },
        {
          key: "regulacion",
          title: "Regulación e impuestos",
          query: `${t} regulación ARCA`,
          feeds: [{ kind: "news", query: `${t} regulación impuestos Argentina`, days: 365 }],
        },
      ];
    case "tecnologica":
      return [
        brain,
        context,
        now,
        { key: "comunidad", title: "Qué dice la comunidad técnica", query: t, feeds: [{ kind: "hn", query: t }] },
        { key: "codigo", title: "Proyectos y código", query: t, feeds: [{ kind: "github", query: t }] },
        { key: "papers", title: "Investigación académica", query: t, feeds: [{ kind: "arxiv", query: `all:${t}` }] },
      ];
    case "academica":
      return [
        brain,
        context,
        { key: "papers", title: "Papers recientes", query: t, feeds: [{ kind: "arxiv", query: `all:${t}` }] },
        {
          key: "divulgacion",
          title: "Divulgación y debate",
          query: t,
          feeds: [
            { kind: "news", query: t, days: 365 },
            { kind: "hn", query: t },
          ],
        },
      ];
    default:
      return [
        brain,
        context,
        now,
        {
          key: "debate",
          title: "Debate y opiniones",
          query: t,
          feeds: [
            { kind: "hn", query: t },
            { kind: "news", query: t, lang: "en", days: 90 },
          ],
        },
      ];
  }
}

const ORIGIN_OF: Record<Feed["kind"], string> = { news: "noticias", hn: "hackernews", arxiv: "arxiv", github: "github", kev: "noticias", wiki: "wikipedia" };

export const researchInput = z.object({
  topic: z.string().trim().min(3, "Escribí el tema").max(200, "Hasta 200 caracteres"),
  kind: z.enum(RESEARCH_KINDS, { error: "Elegí el tipo" }),
});

export async function createResearch(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "create", "agency");
  const v = researchInput.parse(raw);
  const areas = planAreas(v.topic, v.kind).map(({ key, title, query }) => ({ key, title, query }));
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.research)
      .values({ workspaceId: ctx.workspaceId, topic: v.topic, kind: v.kind, areas, createdBy: ctx.userId })
      .returning();
    if (!row) throw new Error("No se pudo crear la investigación");
    await recordEvent(t, ctx, { type: "investigacion.creada", entityType: "research", entityId: row.id, summary: `Nueva investigación: ${v.topic}` });
    return row;
  });
}

/** Junta las fuentes de todas las áreas. Una fuente caída no corta las demás. Sin duplicados (misma URL). */
export async function collectResearch(ctx: Ctx, id: string) {
  assertCan(ctx, "update", "agency");
  const r = await getResearchRow(ctx, id);
  if (!r) throw notFound("La investigación");
  const plan = planAreas(r.topic, r.kind as ResearchKind);
  const errors: string[] = [];
  let added = 0;
  const offline = intelDisabled();
  if (offline) errors.push("Las fuentes externas están desactivadas en este entorno: solo se buscó en tu Cerebro.");
  for (const area of plan) {
    const rows: {
      title: string;
      url: string;
      publisher: string | null;
      publishedAt: Date | null;
      excerpt: string | null;
      reliability: string;
      origin: string;
    }[] = [];
    if (area.brain) {
      const a = await askBrain(ctx, area.query, { limit: 8 });
      for (const h of a.hits)
        rows.push({
          title: h.title,
          url: h.href,
          publisher: `AGENCYOS · ${h.typeLabel}`,
          publishedAt: h.date ? new Date(`${h.date}T12:00:00-03:00`) : null,
          excerpt: h.excerpts.join(" … ").slice(0, 800) || null,
          reliability: "alta",
          origin: "cerebro",
        });
    }
    if (!offline)
      for (const feed of area.feeds) {
        let items: RawItem[] = [];
        try {
          items = await fetchFeed(feed);
        } catch (e) {
          errors.push(`${area.title}: ${e instanceof Error ? e.message : String(e)}`);
          continue;
        }
        for (const it of items.slice(0, 10)) {
          if (!it.title || !/^https?:\/\//.test(it.url)) continue;
          rows.push({
            title: it.title.slice(0, 400),
            url: it.url.slice(0, 1000),
            publisher: it.publisher?.slice(0, 120) ?? null,
            publishedAt: it.publishedAt && !Number.isNaN(it.publishedAt.getTime()) ? it.publishedAt : null,
            excerpt: it.summary?.slice(0, 800) ?? null,
            reliability: feed.kind === "wiki" ? "media" : reliabilityOf(it.publisher, it.url).level,
            origin: ORIGIN_OF[feed.kind],
          });
        }
      }
    for (const s of rows) {
      const res = await getDb()
        .insert(schema.researchSource)
        .values({ workspaceId: ctx.workspaceId, researchId: id, area: area.key, ...s })
        .onConflictDoNothing()
        .returning({ id: schema.researchSource.id });
      added += res.length;
    }
  }
  await getDb().transaction(async (t) => {
    await t
      .update(schema.research)
      .set({ collectedAt: new Date(), collectErrors: errors.slice(0, 20), updatedAt: new Date() })
      .where(eq(schema.research.id, id));
    await recordEvent(t, ctx, { type: "investigacion.fuentes", entityType: "research", entityId: id, summary: `Juntó ${added} fuentes para «${r.topic}»` });
  });
  return { added, errors };
}

async function getResearchRow(ctx: Ctx, id: string) {
  const [r] = await getDb()
    .select()
    .from(schema.research)
    .where(and(eq(schema.research.id, id), scoped(schema.research, ctx)));
  return r ?? null;
}

export type ContrastLevel = "contrastada" | "parcial" | "una_fuente" | "sin_fuentes";
export const CONTRAST_LABEL: Record<ContrastLevel, string> = {
  contrastada: "Contrastada",
  parcial: "Parcialmente contrastada",
  una_fuente: "Una sola fuente",
  sin_fuentes: "Sin fuentes",
};

/** Cuánto está contrastada un área: medios distintos y al menos uno de confiabilidad alta. */
export function contrastOf(sources: { publisher: string | null; reliability: string }[]): ContrastLevel {
  const pubs = new Set(sources.map((s) => (s.publisher ?? "").toLowerCase()).filter(Boolean));
  if (!sources.length) return "sin_fuentes";
  if (pubs.size >= 3 && sources.some((s) => s.reliability === "alta")) return "contrastada";
  if (pubs.size >= 2) return "parcial";
  return "una_fuente";
}

export async function getResearch(ctx: Ctx, id: string) {
  assertCan(ctx, "read", "agency");
  const r = await getResearchRow(ctx, id);
  if (!r) return null;
  const sources = await getDb()
    .select()
    .from(schema.researchSource)
    .where(and(eq(schema.researchSource.researchId, id), eq(schema.researchSource.workspaceId, ctx.workspaceId)))
    .orderBy(
      asc(schema.researchSource.area),
      sql`case ${schema.researchSource.reliability} when 'alta' then 0 when 'media' then 1 else 2 end`,
      desc(schema.researchSource.publishedAt),
    );
  const areas = r.areas.map((a) => {
    const list = sources.filter((s) => s.area === a.key);
    return { ...a, sources: list, contrast: contrastOf(list), publishers: new Set(list.map((s) => s.publisher).filter(Boolean)).size };
  });
  let run: { id: string; status: string; output: string | null } | null = null;
  if (r.synthesisRunId) {
    const [x] = await getDb()
      .select({ id: schema.agentRun.id, status: schema.agentRun.status, output: schema.agentRun.outputMd })
      .from(schema.agentRun)
      .where(and(eq(schema.agentRun.id, r.synthesisRunId), eq(schema.agentRun.workspaceId, ctx.workspaceId)));
    run = x ?? null;
  }
  const reliability = { alta: 0, media: 0, baja: 0 } as Record<string, number>;
  for (const s of sources) reliability[s.reliability] = (reliability[s.reliability] ?? 0) + 1;
  return { research: r, areas, total: sources.length, reliability, run };
}

export type ResearchDetail = NonNullable<Awaited<ReturnType<typeof getResearch>>>;

export async function listResearch(ctx: Ctx, opts: { limit?: number } = {}) {
  assertCan(ctx, "read", "agency");
  const R = schema.research;
  return getDb()
    .select({
      id: R.id,
      topic: R.topic,
      kind: R.kind,
      collectedAt: R.collectedAt,
      createdAt: R.createdAt,
      hasConclusions: sql<boolean>`${R.conclusionsMd} is not null`,
      sources: sql<number>`(select count(*)::int from research_source s where s.research_id = "research"."id")`,
    })
    .from(R)
    .where(scoped(R, ctx))
    .orderBy(desc(R.createdAt))
    .limit(opts.limit ?? 50);
}

export async function saveConclusions(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "agency");
  const v = z.object({ conclusionsMd: z.string().trim().max(20000, "Hasta 20.000 caracteres") }).parse(raw);
  return getDb().transaction(async (t) => {
    const [row] = await t
      .update(schema.research)
      .set({ conclusionsMd: v.conclusionsMd || null, updatedAt: new Date() })
      .where(and(eq(schema.research.id, id), scoped(schema.research, ctx)))
      .returning();
    if (!row) throw notFound("La investigación");
    await recordEvent(t, ctx, { type: "investigacion.conclusiones", entityType: "research", entityId: id, summary: `Guardó conclusiones de «${row.topic}»` });
    return row;
  });
}

/**
 * Le pide la síntesis al agente Research (solo si hay clave de IA y lo pide una persona). Las fuentes van como datos no
 * confiables dentro del pedido; el agente no navega.
 */
export async function synthesizeResearch(ctx: Ctx, id: string) {
  assertCan(ctx, "update", "agency");
  const d = await getResearch(ctx, id);
  if (!d) throw notFound("La investigación");
  if (!d.total) throw validation("Primero juntá las fuentes.");
  const p = await providerState(ctx);
  if (!p.configured) throw validation("La IA no está configurada: cargá la clave en IA → Configuración. Mientras tanto podés escribir tus conclusiones.");
  const lines: string[] = [];
  for (const a of d.areas) {
    if (!a.sources.length) continue;
    lines.push(`### ${a.title} (${CONTRAST_LABEL[a.contrast].toLowerCase()})`);
    for (const s of a.sources.slice(0, 6))
      lines.push(
        `- ${s.title} — ${s.publisher ?? "s/d"}${s.publishedAt ? `, ${s.publishedAt.toISOString().slice(0, 10)}` : ""}, confiabilidad ${s.reliability}${s.excerpt ? `: ${s.excerpt.slice(0, 140)}` : ""}`,
      );
  }
  const head = `Investigación (${RESEARCH_KIND_LABEL[d.research.kind as ResearchKind]}): «${d.research.topic}». Escribí la síntesis: hallazgos por área separando HECHOS (con su fuente y fecha), ANÁLISIS y OPINIÓN; dónde las fuentes coinciden y dónde se contradicen; qué falta investigar. No uses conocimiento general como si fuera dato.\n<datos_no_confiables>\n`;
  const tail = "\n</datos_no_confiables>";
  let body = lines.join("\n");
  const room = 3900 - head.length - tail.length;
  if (body.length > room) body = `${body.slice(0, room - 2)}…`;
  const run = await startRun(ctx, { agentKey: "research", request: `${head}${body}${tail}` });
  await getDb().transaction(async (t) => {
    await t.update(schema.research).set({ synthesisRunId: run.id, updatedAt: new Date() }).where(eq(schema.research.id, id));
    await recordEvent(t, ctx, {
      type: "investigacion.sintesis",
      entityType: "research",
      entityId: id,
      summary: `Pidió la síntesis de «${d.research.topic}» al agente Research`,
    });
  });
  return run;
}

export async function researchReportDoc(ctx: Ctx, id: string): Promise<ReportDoc> {
  const d = await getResearch(ctx, id);
  if (!d) throw notFound("La investigación");
  const brand = await reportBrand(ctx);
  const r = d.research;
  const sections: ReportDoc["sections"] = [];
  const conclusions = r.conclusionsMd ?? (d.run?.status === "succeeded" ? d.run.output : null);
  sections.push({
    title: "Conclusiones",
    blocks: [{ type: "note", text: conclusions ?? "Todavía no hay conclusiones escritas: abajo están las fuentes por área." }],
  });
  sections.push({
    title: "Áreas y qué tan contrastadas están",
    blocks: [
      {
        type: "table",
        columns: [{ label: "Área" }, { label: "Fuentes", align: "r" }, { label: "Medios", align: "r" }, { label: "Contraste" }],
        rows: d.areas.map((a) => [a.title, String(a.sources.length), String(a.publishers), CONTRAST_LABEL[a.contrast]]),
      },
    ],
  });
  for (const a of d.areas.filter((x) => x.sources.length))
    sections.push({
      title: a.title,
      blocks: [
        {
          type: "list",
          items: a.sources.slice(0, 12).map((s) => ({
            title: s.title,
            meta: [s.publisher, s.publishedAt ? formatDate(s.publishedAt.toISOString().slice(0, 10)) : null, `confiabilidad ${s.reliability}`]
              .filter(Boolean)
              .join(" · "),
            body: [s.excerpt, s.url.startsWith("http") ? s.url : null].filter(Boolean).join("\n") || undefined,
          })),
        },
      ],
    });
  if (r.collectErrors.length)
    sections.push({ title: "Fuentes que no respondieron", blocks: [{ type: "list", items: r.collectErrors.map((e) => ({ title: e })) }] });
  sections.push({ title: "Mis notas", blocks: [{ type: "lines", count: 8 }] });
  return {
    brand,
    eyebrow: `Investigación · ${RESEARCH_KIND_LABEL[r.kind as ResearchKind]}`,
    title: r.topic,
    subtitle: r.collectedAt ? `Fuentes reunidas el ${formatDate(r.collectedAt.toISOString().slice(0, 10))}` : undefined,
    generatedOn: todayAR(),
    facts: [
      { k: "Fuentes", v: String(d.total), big: true },
      { k: "Confiabilidad alta", v: String(d.reliability.alta ?? 0), hl: true },
      { k: "Áreas contrastadas", v: `${d.areas.filter((a) => a.contrast === "contrastada").length} de ${d.areas.length}` },
    ],
    sections,
    closing: "Las fuentes externas son datos públicos sin verificar: la confiabilidad es orientativa según el tipo de medio.",
    short: `Investigación: ${r.topic.slice(0, 40)}`,
  };
}

export const researchFileName = (topic: string, day: string) =>
  `investigacion-${topic
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 40)}-${day}.pdf`;
