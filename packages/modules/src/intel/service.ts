import { assertCan, type Ctx, systemCtx, validation } from "@agencyos/core";
import { recordEvent } from "@agencyos/core/events";
import { schema } from "@agencyos/db";
import { and, asc, eq, isNull, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../shared/db";
import { CHANNEL_FEEDS, CHANNEL_KEYS, type ChannelKey, type Feed, fetchFeed, hashUrl, intelDisabled, type RawItem, reliabilityOf, scoreItem } from "./sources";

/**
 * Inteligencia (docs/20 §4): trae noticias y alertas de fuentes públicas por canal, las puntúa según tus temas y las
 * guarda con fecha, fuente y confiabilidad. Tus temas viven en `workspace.settings.intel`.
 */
export type IntelSettings = { keywords: string[]; topics: string[] };

export async function getIntelSettings(ctx: Ctx): Promise<IntelSettings> {
  assertCan(ctx, "read", "agency");
  const [w] = await getDb().select({ settings: schema.workspace.settings }).from(schema.workspace).where(eq(schema.workspace.id, ctx.workspaceId));
  const s = ((w?.settings ?? {}) as { intel?: Partial<IntelSettings> }).intel ?? {};
  return { keywords: s.keywords ?? [], topics: s.topics ?? [] };
}

const list = (max: number) =>
  z.preprocess(
    (v) =>
      String(v ?? "")
        .split(/[\n,]/)
        .map((s) => s.trim())
        .filter(Boolean),
    z.array(z.string().max(80, "Cada tema, hasta 80 caracteres")).max(max, `Hasta ${max}`),
  );

export async function saveIntelSettings(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "agency");
  const v = z.object({ keywords: list(40), topics: list(12) }).parse(raw);
  const keywords = [...new Set(v.keywords)];
  const topics = [...new Set(v.topics)];
  await getDb().transaction(async (t) => {
    const [w] = await t.select().from(schema.workspace).where(eq(schema.workspace.id, ctx.workspaceId)).for("update");
    if (!w) throw validation("Espacio inexistente");
    await t
      .update(schema.workspace)
      .set({ settings: { ...w.settings, intel: { keywords, topics } } as typeof w.settings })
      .where(eq(schema.workspace.id, ctx.workspaceId));
    await recordEvent(t, ctx, {
      type: "inteligencia.temas",
      entityType: "workspace",
      entityId: ctx.workspaceId,
      summary: "Actualizó los temas de inteligencia",
    });
  });
  return { keywords, topics };
}

/** Lo que usás (para marcar «Te afecta»): WordPress, PHP y plugins de tus sitios monitoreados. */
async function yourStack(workspaceId: string) {
  const db = getDb();
  const [envs, integ] = await Promise.all([
    db
      .select({ wp: schema.siteEnvironment.wpVersion, php: schema.siteEnvironment.phpVersion })
      .from(schema.siteEnvironment)
      .where(and(eq(schema.siteEnvironment.workspaceId, workspaceId), isNull(schema.siteEnvironment.deletedAt))),
    db
      .select({ config: schema.integration.config })
      .from(schema.integration)
      .where(and(eq(schema.integration.workspaceId, workspaceId), eq(schema.integration.provider, "wordpress"), isNull(schema.integration.deletedAt))),
  ]);
  const names = new Set<string>();
  if (envs.some((e) => e.wp)) names.add("wordpress");
  if (envs.some((e) => e.php)) names.add("php");
  for (const i of integ) {
    for (const p of ((i.config as { plugins?: { name?: string }[] }).plugins ?? []) as { name?: string }[]) {
      if (p.name && p.name.length >= 4) names.add(p.name.toLowerCase());
    }
  }
  return [...names];
}

function affects(item: RawItem, stack: string[]): string | null {
  if (!item.meta?.product) return null;
  const hay = `${item.meta.vendor} ${item.meta.product}`.toLowerCase();
  const hit = stack.find((s) => hay.includes(s) || (s.length >= 6 && s.includes(item.meta?.product?.toLowerCase() ?? "\u0000")));
  return hit ? `Usás ${hit === "wordpress" ? "WordPress" : hit === "php" ? "PHP" : `el plugin «${hit}»`} en tus sitios` : null;
}

/** Trae todos los canales de un espacio. Una fuente caída no frena a las demás. */
export async function refreshIntel(workspaceId: string, opts: { channels?: ChannelKey[] } = {}) {
  if (intelDisabled()) return { added: 0, errors: ["Fuentes desactivadas en este entorno"] };
  const ctx = systemCtx(workspaceId);
  const settings = await getIntelSettings(ctx);
  const ventures = await getDb()
    .select({ name: schema.venture.name })
    .from(schema.venture)
    .where(and(eq(schema.venture.workspaceId, workspaceId), isNull(schema.venture.deletedAt)));
  const keywords = [...new Set([...settings.keywords, ...ventures.map((v) => v.name)])];
  const stack = await yourStack(workspaceId);
  const channels = opts.channels ?? CHANNEL_KEYS;
  let added = 0;
  const errors: string[] = [];
  for (const ch of channels) {
    const feeds: Feed[] = ch === "mercados" ? settings.topics.map((q) => ({ kind: "news", query: q })) : CHANNEL_FEEDS[ch];
    for (const feed of feeds) {
      let items: RawItem[];
      try {
        items = await fetchFeed(feed);
      } catch (e) {
        errors.push(`${ch}: ${e instanceof Error ? e.message : String(e)}`);
        continue;
      }
      for (const it of items) {
        if (!it.title || !/^https?:\/\//.test(it.url)) continue;
        const rel = reliabilityOf(it.publisher, it.url);
        const aff = affects(it, stack);
        const { score, matched } = scoreItem(it, keywords, rel.level, Boolean(aff));
        const res = await getDb()
          .insert(schema.intelItem)
          .values({
            workspaceId,
            channel: ch,
            title: it.title.slice(0, 400),
            url: it.url.slice(0, 1000),
            urlHash: hashUrl(it.url),
            publisher: it.publisher?.slice(0, 120) ?? null,
            publishedAt: it.publishedAt && !Number.isNaN(it.publishedAt.getTime()) ? it.publishedAt : null,
            summary: it.summary?.slice(0, 800) ?? null,
            reliability: rel.level,
            score,
            matched,
            affectsYou: aff,
          })
          .onConflictDoNothing()
          .returning({ id: schema.intelItem.id });
        added += res.length;
      }
    }
  }
  return { added, errors };
}

/** Job: todos los espacios con dueño; borra lo viejo no guardado (60 días). */
export async function refreshAllIntel() {
  const spaces = await getDb().select({ id: schema.workspace.id }).from(schema.workspace);
  let added = 0;
  const errors: string[] = [];
  for (const w of spaces) {
    const r = await refreshIntel(w.id);
    added += r.added;
    errors.push(...r.errors);
  }
  await getDb()
    .delete(schema.intelItem)
    .where(and(isNull(schema.intelItem.savedAt), lt(schema.intelItem.fetchedAt, sql`now() - interval '60 days'`)));
  return { added, errors: errors.slice(0, 10) };
}

export async function refreshIntelNow(ctx: Ctx, channel?: string) {
  assertCan(ctx, "update", "agency");
  const ch = channel && (CHANNEL_KEYS as string[]).includes(channel) ? [channel as ChannelKey] : undefined;
  return refreshIntel(ctx.workspaceId, { channels: ch });
}

async function setFlag(ctx: Ctx, id: string, set: Partial<{ savedAt: Date | null; dismissedAt: Date | null }>) {
  assertCan(ctx, "update", "agency");
  const [row] = await getDb()
    .update(schema.intelItem)
    .set(set)
    .where(and(eq(schema.intelItem.id, id), eq(schema.intelItem.workspaceId, ctx.workspaceId)))
    .returning();
  if (!row) throw validation("La noticia ya no está.");
  return row;
}
export const saveIntelItem = (ctx: Ctx, id: string, saved: boolean) => setFlag(ctx, id, { savedAt: saved ? new Date() : null });
export const dismissIntelItem = (ctx: Ctx, id: string, dismissed: boolean) => setFlag(ctx, id, { dismissedAt: dismissed ? new Date() : null });

/** Lo más relevante (sin descartar) de los últimos días, para Hoy, la Central y los informes. */
export async function topIntel(ctx: Ctx, opts: { channel?: string; days?: number; limit?: number; q?: string } = {}) {
  assertCan(ctx, "read", "agency");
  const I = schema.intelItem;
  const q = opts.q?.trim();
  return getDb()
    .select()
    .from(I)
    .where(
      and(
        eq(I.workspaceId, ctx.workspaceId),
        isNull(I.dismissedAt),
        opts.channel ? eq(I.channel, opts.channel) : undefined,
        sql`coalesce(${I.publishedAt}, ${I.fetchedAt}) >= now() - make_interval(days => ${opts.days ?? 7})`,
        q ? sql`(${I.title} ilike ${`%${q}%`} or coalesce(${I.summary}, '') ilike ${`%${q}%`})` : undefined,
      ),
    )
    .orderBy(sql`${I.score} desc`, sql`coalesce(${I.publishedAt}, ${I.fetchedAt}) desc`)
    .limit(opts.limit ?? 10);
}

/** Lista de un canal con filtros (pantalla Inteligencia). */
export async function listIntel(ctx: Ctx, opts: { channel?: string; view?: "todo" | "guardadas" | "te_afecta"; q?: string; limit?: number } = {}) {
  assertCan(ctx, "read", "agency");
  const I = schema.intelItem;
  const q = opts.q?.trim();
  const rows = await getDb()
    .select()
    .from(I)
    .where(
      and(
        eq(I.workspaceId, ctx.workspaceId),
        opts.channel ? eq(I.channel, opts.channel) : undefined,
        opts.view === "guardadas" ? sql`${I.savedAt} is not null` : isNull(I.dismissedAt),
        opts.view === "te_afecta" ? sql`${I.affectsYou} is not null` : undefined,
        q ? sql`(${I.title} ilike ${`%${q}%`} or coalesce(${I.summary}, '') ilike ${`%${q}%`})` : undefined,
      ),
    )
    .orderBy(sql`coalesce(${I.publishedAt}, ${I.fetchedAt}) desc`, sql`${I.score} desc`)
    .limit(opts.limit ?? 60);
  const counts = await getDb()
    .select({ channel: I.channel, n: sql<number>`count(*)::int`, affects: sql<number>`count(${I.affectsYou})::int` })
    .from(I)
    .where(and(eq(I.workspaceId, ctx.workspaceId), isNull(I.dismissedAt), sql`${I.fetchedAt} >= now() - interval '7 days'`))
    .groupBy(I.channel)
    .orderBy(asc(I.channel));
  const [last] = await getDb()
    .select({ at: sql<Date | null>`max(${I.fetchedAt})` })
    .from(I)
    .where(eq(I.workspaceId, ctx.workspaceId));
  return { rows, counts, lastFetch: last?.at ?? null };
}
