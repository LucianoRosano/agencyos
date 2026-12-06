import { formatDate } from "@agencyos/core";
import { getIntelSettings, listIntel } from "@agencyos/modules/intel/service";
import { CHANNELS } from "@agencyos/modules/intel/sources";
import { Badge, Button, Card, EmptyState, Input, PageHeader } from "@agencyos/ui";
import { Newspaper, Search, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { centralCtx, dateTime } from "@/components/central/server";
import { IntelItemActions, IntelTopicsSheet, RefreshIntelButton } from "@/components/intel/client";

export const metadata = { title: "Inteligencia" };

const ACCENT = "#2563EB";
const VIEWS = [
  { key: "todo", label: "Todo" },
  { key: "te_afecta", label: "Te afecta" },
  { key: "guardadas", label: "Guardadas" },
] as const;
const REL_TONE: Record<string, "success" | "neutral" | "warning"> = { alta: "success", media: "neutral", baja: "warning" };

export default async function InteligenciaPage({ searchParams }: { searchParams: Promise<{ canal?: string; ver?: string; q?: string }> }) {
  const sp = await searchParams;
  const channel = CHANNELS.find((c) => c.key === sp.canal);
  const view = VIEWS.find((v) => v.key === sp.ver)?.key ?? "todo";
  const q = sp.q?.trim().slice(0, 100) || undefined;
  const ctx = await centralCtx();
  const [data, settings] = await Promise.all([listIntel(ctx, { channel: channel?.key, view, q }), getIntelSettings(ctx)]);
  const countOf = (k: string) => data.counts.find((c) => c.channel === k)?.n ?? 0;
  const href = (o: { canal?: string; ver?: string }) => {
    const p = new URLSearchParams();
    const canal = "canal" in o ? o.canal : channel?.key;
    const ver = "ver" in o ? o.ver : view;
    if (canal) p.set("canal", canal);
    if (ver && ver !== "todo") p.set("ver", ver);
    if (q) p.set("q", q);
    const s = p.toString();
    return `/inteligencia${s ? `?${s}` : ""}`;
  };
  const pill = (active: boolean) =>
    `inline-flex min-h-9 items-center rounded-full border px-3 text-[13px] ${active ? "border-accent bg-accent-soft" : "border-border text-text-muted hover:text-text"}`;

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        eyebrow="Global & Market Intelligence"
        title="Inteligencia"
        description={
          channel
            ? `${channel.description} · ${channel.agent}`
            : `Noticias y alertas de fuentes públicas, con fecha, fuente y confiabilidad, ordenadas por lo que te importa.${data.lastFetch ? ` Última actualización: ${dateTime(new Date(data.lastFetch))}.` : ""}`
        }
        accent={ACCENT}
        actions={
          <div className="flex flex-wrap gap-2">
            <IntelTopicsSheet keywords={settings.keywords} topics={settings.topics} />
            <RefreshIntelButton channel={channel?.key} />
          </div>
        }
      />
      <nav aria-label="Canales" className="mb-3 flex flex-wrap gap-1.5">
        <Link href={href({ canal: undefined })} aria-current={!channel ? "page" : undefined} className={pill(!channel)}>
          Todos
        </Link>
        {CHANNELS.map((c) => (
          <Link key={c.key} href={href({ canal: c.key })} aria-current={channel?.key === c.key ? "page" : undefined} className={pill(channel?.key === c.key)}>
            {c.name}
            {countOf(c.key) ? <span className="ml-1 text-text-faint">· {countOf(c.key)}</span> : null}
          </Link>
        ))}
      </nav>
      <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <nav aria-label="Vista" className="flex flex-wrap gap-1.5">
          {VIEWS.map((v) => (
            <Link key={v.key} href={href({ ver: v.key })} aria-current={view === v.key ? "page" : undefined} className={pill(view === v.key)}>
              {v.label}
            </Link>
          ))}
        </nav>
        <form action="/inteligencia" className="flex gap-2" role="search">
          {channel ? <input type="hidden" name="canal" value={channel.key} /> : null}
          {view !== "todo" ? <input type="hidden" name="ver" value={view} /> : null}
          <label htmlFor="intelq" className="sr-only">
            Buscar noticias
          </label>
          <Input id="intelq" name="q" defaultValue={q ?? ""} placeholder="Buscar…" className="text-base md:w-56 md:text-sm" />
          <Button type="submit" variant="secondary" size="icon" aria-label="Buscar">
            <Search className="size-4" aria-hidden />
          </Button>
        </form>
      </div>

      {data.rows.length ? (
        <div className="flex flex-col gap-3">
          {data.rows.map((it) => {
            const ch = CHANNELS.find((c) => c.key === it.channel);
            const day = (it.publishedAt ?? it.fetchedAt).toISOString().slice(0, 10);
            return (
              <Card key={it.id} className={`flex flex-col gap-2 p-4 ${it.affectsYou ? "border-danger/40" : ""}`}>
                <div className="flex flex-wrap items-center gap-2 text-[12px] text-text-muted">
                  {!channel && ch ? <Badge tone="neutral">{ch.name}</Badge> : null}
                  <span>{it.publisher ?? "Fuente sin nombre"}</span>
                  <span>· {formatDate(day)}</span>
                  <Badge tone={REL_TONE[it.reliability] ?? "neutral"}>Confiabilidad {it.reliability}</Badge>
                  {it.score >= 60 ? <Badge tone="accent">Relevante</Badge> : null}
                </div>
                <a href={it.url} target="_blank" rel="noopener noreferrer nofollow" className="text-[16px] font-semibold leading-snug hover:text-accent">
                  {it.title}
                </a>
                {it.affectsYou ? (
                  <p className="flex items-center gap-1.5 text-[13px] font-medium text-danger">
                    <ShieldAlert className="size-4" aria-hidden />
                    Te afecta: {it.affectsYou}
                  </p>
                ) : null}
                {it.summary ? <p className="line-clamp-3 text-[14px] text-text-muted">{it.summary}</p> : null}
                {it.matched.length ? <p className="text-[12px] text-text-faint">Coincide con: {it.matched.join(", ")}</p> : null}
                <IntelItemActions id={it.id} title={it.title} saved={Boolean(it.savedAt)} dismissed={Boolean(it.dismissedAt)} />
              </Card>
            );
          })}
          <p className="text-[12px] text-text-faint">
            Las noticias son de terceros: se muestran como datos, con su fuente. Antes de decidir, leé la nota completa y contrastala con otra fuente.
          </p>
        </div>
      ) : (
        <Card>
          <EmptyState
            icon={<Newspaper />}
            title={q || view !== "todo" ? "Nada con ese filtro" : "Todavía no hay noticias"}
            description={
              q || view !== "todo"
                ? "Probá con otra búsqueda o mirá todo."
                : "Se actualizan solas dos veces por día. Cargá tus temas para que lo que te importa aparezca primero, o actualizá ahora."
            }
            action={q || view !== "todo" ? undefined : <RefreshIntelButton channel={channel?.key} />}
          />
        </Card>
      )}
    </div>
  );
}
