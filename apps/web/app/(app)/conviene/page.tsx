import { DECISION_KINDS, formatDate, LP, label } from "@agencyos/core";
import { evalLearning, listEvals } from "@agencyos/modules/decide/service";
import { BlockCard, Button, Card, EmptyState, PageHeader } from "@agencyos/ui";
import { GraduationCap, Plus, Scale } from "lucide-react";
import Link from "next/link";
import { evalCtx, VERDICT_BADGE } from "@/components/decide/server";

export const metadata = { title: "¿Conviene?" };

const TABS = [
  { key: "todas", label: "Todas" },
  { key: "pending", label: "Sin decidir" },
  { key: "decided", label: "Decididas" },
  { key: "review", label: "Para revisar" },
] as const;

export default async function ConvienePage({ searchParams }: { searchParams: Promise<{ ver?: string }> }) {
  const sp = await searchParams;
  const ctx = await evalCtx();
  const status = sp.ver === "pending" || sp.ver === "decided" || sp.ver === "review" ? sp.ver : undefined;
  const [rows, all, learning] = await Promise.all([listEvals(ctx, { status }), status ? listEvals(ctx) : null, evalLearning(ctx)]);
  const total = (all ?? rows).length;
  const reviewCount = (all ?? rows).filter(
    (r) => r.choice !== "pending" && !r.reviewedAt && r.reviewOn && r.reviewOn <= new Date().toISOString().slice(0, 10),
  ).length;

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow="Agencia · Decisiones"
        title="¿Conviene?"
        description="Antes de vender, comprar, pagar en cuotas o arrancar un negocio: cargá los números y te digo si conviene, por qué y qué pasa si sale peor. Después anotás cómo salió y aprendés."
        actions={
          <Button asChild variant="primary" size="sm">
            <Link href="/conviene/nueva">
              <Plus className="size-4" aria-hidden />
              Nueva evaluación
            </Link>
          </Button>
        }
      />
      {total === 0 ? (
        <Card>
          <EmptyState
            icon={<Scale />}
            title="Todavía no evaluaste nada"
            description="Elegí qué querés pensar. Son 2 minutos y queda guardado para revisarlo después."
            action={
              <div className="grid gap-2 sm:grid-cols-2">
                {DECISION_KINDS.map((k) => (
                  <Button key={k} asChild variant="secondary" size="sm">
                    <Link href={`/conviene/nueva?tipo=${k}`}>{LP.decisionKind[k]}</Link>
                  </Button>
                ))}
              </div>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
          <div className="min-w-0">
            <nav aria-label="Filtrar evaluaciones" className="mb-3 flex flex-wrap gap-1.5">
              {TABS.map((t) => {
                const active = (status ?? "todas") === t.key;
                return (
                  <Link
                    key={t.key}
                    href={t.key === "todas" ? "/conviene" : `/conviene?ver=${t.key}`}
                    aria-current={active ? "page" : undefined}
                    className={`flex min-h-11 items-center rounded-[10px] border px-3 text-[14px] md:min-h-9 md:text-[13px] ${active ? "border-accent bg-accent-soft text-text" : "border-border text-text-muted hover:text-text"}`}
                  >
                    {t.label}
                    {t.key === "review" && reviewCount ? ` (${reviewCount})` : ""}
                  </Link>
                );
              })}
            </nav>
            {rows.length ? (
              <ul className="flex flex-col gap-2">
                {rows.map((r) => {
                  const lvl = r.result.verdict.level;
                  return (
                    <li key={r.id}>
                      <Link
                        href={`/conviene/${r.id}`}
                        className="flex flex-col gap-1.5 rounded-[var(--radius-card)] border border-border bg-surface p-4 hover:border-border-strong focus-visible:outline-2 focus-visible:outline-accent"
                      >
                        <span className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-text">{r.title}</span>
                          <span className={`rounded-full border px-2 py-0.5 text-[12px] font-semibold ${VERDICT_BADGE[lvl]}`}>{r.result.verdict.title}</span>
                        </span>
                        <span className="text-[13px] text-text-muted">
                          {label(LP.decisionKindShort, r.kind)} · {label(LP.decisionChoice, r.choice)}
                          {r.outcome ? ` · ${label(LP.decisionOutcome, r.outcome).toLowerCase()}` : ""} · {formatDate(r.updatedAt.toISOString().slice(0, 10))}
                        </span>
                        <span className="line-clamp-2 text-[13px] text-text">{r.result.verdict.reasons[0]}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <Card>
                <EmptyState compact title="Nada en este filtro" description="Probá con «Todas»." />
              </Card>
            )}
          </div>
          <BlockCard icon={<GraduationCap />} title="Lo que vas aprendiendo">
            {learning.reviewed ? (
              <>
                <p className="text-[13px] text-text-muted">
                  De {learning.reviewed} decisiones revisadas: {learning.better} salieron mejor, {learning.asExpected} como esperabas y {learning.worse} peor.
                </p>
                {learning.lessons.length ? (
                  <ul className="mt-3 flex flex-col gap-2 text-[13px]">
                    {learning.lessons.map((l) => (
                      <li key={l.id} className="border-t border-border pt-2">
                        <Link href={`/conviene/${l.id}`} className="font-medium hover:text-accent">
                          {l.title}
                        </Link>
                        <p className="line-clamp-3 text-text-muted">{l.learned}</p>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </>
            ) : (
              <p className="text-[13px] text-text-muted">
                Cuando marques qué decidiste, te aviso el día para revisar cómo salió. Acá se juntan tus aprendizajes.
              </p>
            )}
          </BlockCard>
        </div>
      )}
    </div>
  );
}
