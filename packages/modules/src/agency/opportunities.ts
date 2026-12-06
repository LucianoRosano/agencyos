import { assertCan, type Ctx, notFound, systemCtx, todayAR, validation } from "@agencyos/core";
import { recordEvent } from "@agencyos/core/events";
import { schema } from "@agencyos/db";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { clientsHealth } from "../crm/health";
import { getPortfolio } from "../invest/queries";
import { getDb, scoped } from "../shared/db";
import { competitionOverview, listVentures } from "../ventures/queries";

/**
 * Opportunity Scanner (docs/20 §5): detectores sobre TUS datos (precios de la competencia, cotizaciones de proveedores,
 * clientes, lista de seguimiento, ventas de tus negocios). No inventa mercados: lo que no sale de un dato queda como
 * oportunidad cargada a mano, desde una noticia o desde una investigación, con su fuente.
 */
export const OPPORTUNITY_KINDS = ["negocio", "producto", "mercado", "startup", "herramienta", "cliente", "inversion", "tendencia"] as const;
export const OPPORTUNITY_KIND_LABEL: Record<(typeof OPPORTUNITY_KINDS)[number], string> = {
  negocio: "Negocio",
  producto: "Producto",
  mercado: "Mercado",
  startup: "Startup",
  herramienta: "Herramienta",
  cliente: "Cliente",
  inversion: "Inversión",
  tendencia: "Tendencia",
};
export const OPPORTUNITY_STATUSES = ["nueva", "evaluando", "en_marcha", "hecha", "descartada"] as const;
export const OPPORTUNITY_STATUS_LABEL: Record<(typeof OPPORTUNITY_STATUSES)[number], string> = {
  nueva: "Nueva",
  evaluando: "Evaluando",
  en_marcha: "En marcha",
  hecha: "Hecha",
  descartada: "Descartada",
};
export const OPPORTUNITY_SOURCE_LABEL: Record<string, string> = {
  manual: "Cargada por vos",
  scanner: "Escáner (tus datos)",
  intel: "Noticia",
  research: "Investigación",
  mission: "Misión de la Central",
};

const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const optText = (max: number) => z.preprocess(blank, z.string().trim().max(max, `Hasta ${max} caracteres`).optional());

export const opportunityInput = z.object({
  kind: z.enum(OPPORTUNITY_KINDS, { error: "Elegí el tipo" }),
  title: z.string().trim().min(3, "Escribí un título").max(200, "Hasta 200 caracteres"),
  description: optText(4000),
  rationale: optText(2000),
  potential: z.preprocess((v) => (v === undefined || v === "" ? 3 : Number(v)), z.number().int().min(1, "Del 1 al 5").max(5, "Del 1 al 5")),
  risks: optText(2000),
  costEstimate: optText(300),
  nextSteps: optText(2000),
  sourceUrl: z.preprocess(blank, z.string().url("Enlace inválido").max(1000).optional()),
  ventureId: z.preprocess(blank, z.string().uuid().optional()),
});

type Detected = {
  key: string;
  kind: (typeof OPPORTUNITY_KINDS)[number];
  title: string;
  description: string;
  rationale: string;
  potential: number;
  risks?: string;
  nextSteps: string;
  ventureId?: string;
};

const fmt = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 2 });

/** Detectores. Cada uno devuelve oportunidades con una clave estable (para no repetirlas). */
export async function detectOpportunities(ctx: Ctx, today = todayAR()): Promise<Detected[]> {
  const out: Detected[] = [];
  const month = today.slice(0, 7);

  // 1. Precio por debajo de la competencia (margen para subir) — por negocio y producto.
  const comp = await competitionOverview(ctx);
  for (const v of comp) {
    for (const g of v.gaps) {
      if (g.position !== "barato" || g.ourPrice === null || g.avg === null || g.gapPct === null) continue;
      out.push({
        key: `precio-bajo:${v.venture.id}:${g.product.toLowerCase()}:${month}`,
        kind: "producto",
        title: `${g.product}: vendés ${Math.abs(Math.round(g.gapPct))} % más barato que la competencia (${v.venture.name})`,
        description: `Tu precio: ${fmt(g.ourPrice)}. Promedio de la competencia: ${fmt(g.avg)} (${g.competitors.length} relevados, el último el ${g.lastChecked}).`,
        rationale: "Si la calidad y el servicio son parecidos, hay margen para subir el precio sin quedar caro.",
        potential: Math.abs(g.gapPct) > 25 ? 4 : 3,
        risks: "Los precios relevados pueden estar desactualizados o no ser el mismo producto exacto.",
        nextSteps: "Verificar los precios de la competencia esta semana y probar una suba en una parte del catálogo.",
        ventureId: v.venture.id,
      });
    }
    // 2. Proveedor más barato.
    for (const b of v.best) {
      if (!b.best || b.savingPct === null || b.savingPct < 8 || b.quotes.length < 2) continue;
      out.push({
        key: `proveedor:${v.venture.id}:${b.product.toLowerCase()}:${b.best.name.toLowerCase()}`,
        kind: "producto",
        title: `${b.product}: ${b.best.name} cotiza ${Math.round(b.savingPct)} % abajo del promedio (${v.venture.name})`,
        description: `Mejor precio: ${fmt(b.best.price)} (${b.best.checkedOn}). Cotizaron ${b.quotes.length} proveedores.`,
        rationale: "Comprar más barato sube el margen sin tocar el precio de venta.",
        potential: b.savingPct > 20 ? 4 : 3,
        risks: "Revisar plazos de entrega, mínimos de compra y calidad antes de cambiar.",
        nextSteps: "Pedir condiciones por escrito y hacer una compra de prueba.",
        ventureId: v.venture.id,
      });
    }
  }

  // 3. Negocios que crecen fuerte contra el año pasado (escalar lo que funciona).
  const ventures = await listVentures(ctx, today);
  for (const v of ventures) {
    const s = v.summary;
    if (v.venture.status !== "activo" || !s.last || s.vsYearAgo === null || s.vsYearAgo < 25) continue;
    out.push({
      key: `crece:${v.venture.id}:${s.last.month}`,
      kind: "negocio",
      title: `${v.venture.name} vende ${Math.round(s.vsYearAgo)} % más que hace un año`,
      description: `Ventas de ${s.last.month}: ${fmt(s.last.sales)} ${v.venture.currency}.`,
      rationale: "Lo que ya funciona es lo más barato de hacer crecer: más stock de lo que rota, más publicidad donde ya convierte.",
      potential: 4,
      risks: "La suba puede ser inflación (si está en pesos) o un mes excepcional: compará también en unidades o pedidos.",
      nextSteps: "Ver qué productos explican la suba y reforzar stock y difusión de esos.",
      ventureId: v.venture.id,
    });
  }

  // 4. Clientes sanos sin proyecto en curso (proponer algo nuevo).
  const health = await clientsHealth(ctx).catch(() => []);
  const healthy = health.filter((c) => c.status === "active" && c.health.level === "healthy");
  if (healthy.length) {
    const active = await getDb()
      .select({ clientId: schema.project.clientId })
      .from(schema.project)
      .where(
        and(
          scoped(schema.project, ctx),
          inArray(
            schema.project.clientId,
            healthy.map((c) => c.clientId),
          ),
          sql`${schema.project.status} in ('idea', 'planning', 'in_progress', 'blocked', 'paused')`,
        ),
      );
    const busy = new Set(active.map((a) => a.clientId));
    for (const c of healthy.filter((c) => !busy.has(c.clientId)).slice(0, 10)) {
      out.push({
        key: `cliente-sano:${c.clientId}:${month}`,
        kind: "cliente",
        title: `${c.name}: buena relación y sin proyecto en curso`,
        description: c.health.good.slice(0, 3).join(" · ") || "Cliente activo con buena salud.",
        rationale: "Un cliente conforme es la venta más fácil: mantenimiento, SEO, una mejora o una tienda.",
        potential: 3,
        nextSteps: "Agendar una charla corta y llevar una propuesta concreta.",
      });
    }
  }

  // 5. Activos de tu lista de seguimiento que llegaron a tu precio de compra.
  const pf = await getPortfolio(ctx, { today }).catch(() => null);
  for (const a of pf?.alerts.filter((x) => x.kind === "buy") ?? []) {
    out.push({
      key: `compra:${a.assetId}:${month}`,
      kind: "inversion",
      title: `${a.symbol} llegó al precio al que querías comprar`,
      description: "Está en tu lista de seguimiento y el precio bajó a tu nivel de compra.",
      rationale: "Lo marcaste vos como precio atractivo. Antes de decidir, convocá al comité de inversión.",
      potential: 3,
      risks: "Que haya bajado puede tener un motivo: revisá noticias y el estudio del activo.",
      nextSteps: "Convocar al comité de inversión sobre este activo y respetar el tamaño de tus reglas.",
    });
  }
  return out;
}

/** Corre los detectores y guarda solo lo nuevo (clave única por espacio). */
export async function scanOpportunities(ctx: Ctx, today = todayAR()) {
  assertCan(ctx, "create", "agency");
  const found = await detectOpportunities(ctx, today);
  let added = 0;
  for (const d of found) {
    const res = await getDb().transaction(async (t) => {
      const [row] = await t
        .insert(schema.agencyOpportunity)
        .values({
          workspaceId: ctx.workspaceId,
          kind: d.kind,
          title: d.title.slice(0, 200),
          description: d.description,
          rationale: d.rationale,
          potential: d.potential,
          risks: d.risks ?? null,
          nextSteps: d.nextSteps,
          source: "scanner",
          sourceKey: d.key.slice(0, 300),
          ventureId: d.ventureId ?? null,
          createdBy: ctx.userId,
        })
        .onConflictDoNothing()
        .returning();
      if (row)
        await recordEvent(t, ctx, {
          type: "oportunidad.detectada",
          entityType: "agency_opportunity",
          entityId: row.id,
          summary: `Oportunidad detectada: ${row.title}`,
        });
      return row;
    });
    if (res) added++;
  }
  return { found: found.length, added };
}

/** Job diario: escanea todos los espacios. */
export async function scanAllOpportunities() {
  const spaces = await getDb().select({ id: schema.workspace.id }).from(schema.workspace);
  let added = 0;
  for (const w of spaces) added += (await scanOpportunities(systemCtx(w.id))).added;
  return { added };
}

export async function createOpportunity(ctx: Ctx, raw: unknown, origin: { source?: "manual" | "intel" | "research" | "mission"; sourceKey?: string } = {}) {
  assertCan(ctx, "create", "agency");
  const v = opportunityInput.parse(raw);
  if (v.ventureId) {
    const [ok] = await getDb()
      .select({ id: schema.venture.id })
      .from(schema.venture)
      .where(and(eq(schema.venture.id, v.ventureId), scoped(schema.venture, ctx)));
    if (!ok) throw validation("Ese negocio no existe", { ventureId: "Elegí un negocio tuyo" });
  }
  return getDb().transaction(async (t) => {
    if (origin.sourceKey) {
      const [dup] = await t
        .select()
        .from(schema.agencyOpportunity)
        .where(and(eq(schema.agencyOpportunity.workspaceId, ctx.workspaceId), eq(schema.agencyOpportunity.sourceKey, origin.sourceKey)));
      if (dup) return dup;
    }
    const [row] = await t
      .insert(schema.agencyOpportunity)
      .values({
        workspaceId: ctx.workspaceId,
        ...v,
        description: v.description ?? null,
        rationale: v.rationale ?? null,
        risks: v.risks ?? null,
        costEstimate: v.costEstimate ?? null,
        nextSteps: v.nextSteps ?? null,
        sourceUrl: v.sourceUrl ?? null,
        ventureId: v.ventureId ?? null,
        source: origin.source ?? "manual",
        sourceKey: origin.sourceKey ?? null,
        createdBy: ctx.userId,
      })
      .returning();
    if (!row) throw new Error("No se pudo guardar la oportunidad");
    await recordEvent(t, ctx, { type: "oportunidad.creada", entityType: "agency_opportunity", entityId: row.id, summary: `Nueva oportunidad: ${row.title}` });
    return row;
  });
}

/** Desde una noticia de Inteligencia: queda con su enlace y fuente. */
export async function opportunityFromIntel(ctx: Ctx, intelId: string) {
  assertCan(ctx, "create", "agency");
  const [it] = await getDb()
    .select()
    .from(schema.intelItem)
    .where(and(eq(schema.intelItem.id, intelId), eq(schema.intelItem.workspaceId, ctx.workspaceId)));
  if (!it) throw notFound("La noticia");
  const kind =
    it.channel === "ia" || it.channel === "tecnologia"
      ? "herramienta"
      : it.channel === "startups"
        ? "startup"
        : it.channel === "mercados"
          ? "inversion"
          : "tendencia";
  return createOpportunity(
    ctx,
    {
      kind,
      title: it.title.slice(0, 200),
      description: [it.summary, it.publisher ? `Fuente: ${it.publisher} (confiabilidad ${it.reliability}).` : null].filter(Boolean).join("\n\n"),
      sourceUrl: it.url,
      potential: 3,
      nextSteps: "Leer la nota completa y contrastarla con otra fuente antes de avanzar.",
    },
    { source: "intel", sourceKey: `intel:${it.id}` },
  );
}

export async function updateOpportunity(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "agency");
  const v = opportunityInput.parse(raw);
  return getDb().transaction(async (t) => {
    const [row] = await t
      .update(schema.agencyOpportunity)
      .set({
        ...v,
        description: v.description ?? null,
        rationale: v.rationale ?? null,
        risks: v.risks ?? null,
        costEstimate: v.costEstimate ?? null,
        nextSteps: v.nextSteps ?? null,
        sourceUrl: v.sourceUrl ?? null,
        ventureId: v.ventureId ?? null,
        updatedAt: new Date(),
      })
      .where(and(eq(schema.agencyOpportunity.id, id), scoped(schema.agencyOpportunity, ctx)))
      .returning();
    if (!row) throw notFound("La oportunidad");
    await recordEvent(t, ctx, {
      type: "oportunidad.actualizada",
      entityType: "agency_opportunity",
      entityId: id,
      summary: `Actualizó la oportunidad: ${row.title}`,
    });
    return row;
  });
}

export async function setOpportunityStatus(ctx: Ctx, id: string, status: string) {
  assertCan(ctx, "update", "agency");
  if (!(OPPORTUNITY_STATUSES as readonly string[]).includes(status)) throw validation("Estado inválido");
  return getDb().transaction(async (t) => {
    const [row] = await t
      .update(schema.agencyOpportunity)
      .set({ status, updatedAt: new Date() })
      .where(and(eq(schema.agencyOpportunity.id, id), scoped(schema.agencyOpportunity, ctx)))
      .returning();
    if (!row) throw notFound("La oportunidad");
    await recordEvent(t, ctx, {
      type: "oportunidad.estado",
      entityType: "agency_opportunity",
      entityId: id,
      summary: `Oportunidad «${row.title}»: ${OPPORTUNITY_STATUS_LABEL[status as keyof typeof OPPORTUNITY_STATUS_LABEL].toLowerCase()}`,
    });
    return row;
  });
}

export async function listOpportunities(ctx: Ctx, f: { status?: string; kind?: string; limit?: number } = {}) {
  assertCan(ctx, "read", "agency");
  const O = schema.agencyOpportunity;
  const open = !f.status || f.status === "abiertas";
  const rows = await getDb()
    .select({ o: O, venture: schema.venture.name })
    .from(O)
    .leftJoin(schema.venture, eq(schema.venture.id, O.ventureId))
    .where(
      and(
        scoped(O, ctx),
        open ? sql`${O.status} in ('nueva', 'evaluando', 'en_marcha')` : f.status === "todas" ? undefined : eq(O.status, f.status as string),
        f.kind && (OPPORTUNITY_KINDS as readonly string[]).includes(f.kind) ? eq(O.kind, f.kind) : undefined,
      ),
    )
    .orderBy(sql`case ${O.status} when 'nueva' then 0 when 'evaluando' then 1 when 'en_marcha' then 2 else 3 end`, desc(O.potential), desc(O.createdAt))
    .limit(f.limit ?? 100);
  const counts = await getDb()
    .select({ status: O.status, n: sql<number>`count(*)::int` })
    .from(O)
    .where(scoped(O, ctx))
    .groupBy(O.status)
    .orderBy(asc(O.status));
  return {
    rows: rows.map((r) => ({ ...r.o, ventureName: r.venture })),
    counts: Object.fromEntries(counts.map((c) => [c.status, c.n])) as Record<string, number>,
  };
}

export async function getOpportunity(ctx: Ctx, id: string) {
  assertCan(ctx, "read", "agency");
  const [r] = await getDb()
    .select({ o: schema.agencyOpportunity, venture: schema.venture.name })
    .from(schema.agencyOpportunity)
    .leftJoin(schema.venture, eq(schema.venture.id, schema.agencyOpportunity.ventureId))
    .where(and(eq(schema.agencyOpportunity.id, id), scoped(schema.agencyOpportunity, ctx)));
  return r ? { ...r.o, ventureName: r.venture } : null;
}
