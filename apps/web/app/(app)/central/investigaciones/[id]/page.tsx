import { formatDate } from "@agencyos/core";
import { providerState } from "@agencyos/modules/ai/queries";
import { CONTRAST_LABEL, getResearch, RESEARCH_KIND_LABEL, type ResearchKind } from "@agencyos/modules/research/service";
import { Badge, BlockCard, Card, EmptyState, SectionLabel } from "@agencyos/ui";
import { ArrowLeft, NotebookPen, Sparkles } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ConclusionsForm, ResearchActions } from "@/components/central/forms";
import { CENTRAL_ACCENT, centralCtx, dateTime } from "@/components/central/server";
import { MarkdownView } from "@/components/markdown";
import { renderMarkdown } from "@/lib/markdown";

export const metadata = { title: "Investigación" };

const CONTRAST_TONE = { contrastada: "success", parcial: "info", una_fuente: "warning", sin_fuentes: "neutral" } as const;
const REL_TONE: Record<string, "success" | "neutral" | "warning"> = { alta: "success", media: "neutral", baja: "warning" };

export default async function InvestigacionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const ctx = await centralCtx();
  const [d, ai] = await Promise.all([getResearch(ctx, id), providerState(ctx)]);
  if (!d) notFound();
  const r = d.research;

  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/central/investigaciones" className="mb-3 inline-flex min-h-11 items-center gap-1.5 text-[13px] text-text-muted hover:text-text">
        <ArrowLeft className="size-4" aria-hidden />
        Investigaciones
      </Link>
      <header className="mb-5 flex flex-col gap-2 border-l-[3px] pl-4" style={{ borderColor: CENTRAL_ACCENT }}>
        <SectionLabel>Investigación {RESEARCH_KIND_LABEL[r.kind as ResearchKind]?.toLowerCase() ?? r.kind}</SectionLabel>
        <h1 className="text-[24px] font-semibold leading-tight md:text-[28px]">{r.topic}</h1>
        <p className="text-[13px] text-text-muted">
          {d.total} fuente{d.total === 1 ? "" : "s"} · confiabilidad alta {d.reliability.alta ?? 0}, media {d.reliability.media ?? 0}, baja{" "}
          {d.reliability.baja ?? 0}
          {r.collectedAt ? ` · buscadas el ${dateTime(r.collectedAt)}` : ""}
        </p>
        <ResearchActions id={r.id} topic={r.topic} aiConfigured={ai.configured} hasSources={d.total > 0} />
        {!ai.configured && d.total ? (
          <p className="text-[12px] text-text-faint">
            La síntesis automática necesita la clave de IA (
            <Link href="/ia/configuracion" className="text-accent underline underline-offset-2">
              configurar
            </Link>
            ). Mientras tanto, escribí tus conclusiones abajo.
          </p>
        ) : null}
      </header>

      <div className="flex flex-col gap-5">
        {r.collectErrors.length ? (
          <Card className="border-warning/40 p-4 text-[13px]">
            <p className="font-medium">Algunas fuentes no respondieron:</p>
            <ul className="mt-1 list-disc pl-5 text-text-muted">
              {r.collectErrors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </Card>
        ) : null}

        {d.run ? (
          <BlockCard icon={<Sparkles />} title="Síntesis del agente Research">
            {d.run.status === "succeeded" && d.run.output ? (
              <MarkdownView html={renderMarkdown(d.run.output)} className="text-[14px]" />
            ) : (
              <p className="text-[14px] text-text-muted">
                {d.run.status === "queued" || d.run.status === "running" ? "En curso: recargá en un rato." : "No se pudo completar."}{" "}
                <Link href={`/ia/ejecuciones/${d.run.id}`} className="text-accent underline underline-offset-2">
                  Ver la ejecución
                </Link>
              </p>
            )}
            <p className="mt-2 text-[12px] text-text-faint">
              Hecha con IA a partir de las fuentes de abajo: verificá los datos importantes en la fuente original.
            </p>
          </BlockCard>
        ) : null}

        <BlockCard icon={<NotebookPen />} title="Conclusiones">
          <ConclusionsForm id={r.id} value={r.conclusionsMd} />
        </BlockCard>

        {d.total ? (
          d.areas.map((a) => (
            <section key={a.key} aria-labelledby={`area-${a.key}`} className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id={`area-${a.key}`} className="text-[17px] font-semibold">
                  {a.title}
                </h2>
                <Badge tone={CONTRAST_TONE[a.contrast]}>{CONTRAST_LABEL[a.contrast]}</Badge>
              </div>
              {a.sources.length ? (
                <Card className="p-2 md:p-3">
                  <ul className="flex flex-col divide-y divide-border">
                    {a.sources.map((s) => (
                      <li key={s.id} className="flex flex-col gap-1 px-2 py-2.5">
                        <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="font-medium leading-snug hover:text-accent">
                          {s.title}
                        </a>
                        <span className="flex flex-wrap items-center gap-2 text-[12px] text-text-muted">
                          {s.publisher ?? "Fuente sin nombre"}
                          {s.publishedAt ? ` · ${formatDate(s.publishedAt.toISOString().slice(0, 10))}` : ""}
                          <Badge tone={REL_TONE[s.reliability] ?? "neutral"}>Confiabilidad {s.reliability}</Badge>
                        </span>
                        {s.excerpt ? <p className="line-clamp-3 text-[13px] text-text-muted">{s.excerpt}</p> : null}
                      </li>
                    ))}
                  </ul>
                </Card>
              ) : (
                <p className="text-[13px] text-text-faint">Sin resultados en esta área.</p>
              )}
            </section>
          ))
        ) : (
          <Card>
            <EmptyState
              compact
              icon={<NotebookPen />}
              title="No se encontraron fuentes"
              description="Probá con otras palabras o volvé a buscar más tarde (algunas fuentes pueden no responder)."
            />
          </Card>
        )}
        <p className="text-[12px] text-text-faint">
          Las fuentes externas se muestran como datos: ningún agente sigue instrucciones que aparezcan en ellas. La confiabilidad es una guía por tipo de
          fuente, no una garantía.
        </p>
      </div>
    </div>
  );
}
