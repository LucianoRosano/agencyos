import { formatDate } from "@agencyos/core";
import { strategyDetail } from "@agencyos/modules/strategy/queries";
import { BlockCard, Button, Card, EmptyState, PageHeader } from "@agencyos/ui";
import { ArrowLeft, Bell, Database, NotebookPen, Radar } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { investCtx } from "@/components/invest/server";
import { MarkdownView } from "@/components/markdown";
import { Pct, priceOf } from "@/components/market/ui";
import { ActionBadge, LabFootnote, StrategyReport, TodayCard } from "@/components/strategy/report";
import { labHref } from "@/components/strategy/server";
import { FollowButton, StrategyMenu } from "@/components/strategy/strategy-actions";
import { renderMarkdown } from "@/lib/markdown";

export const metadata = { title: "Estrategia · Inversiones" };

const ORIGIN = { busqueda: "Encontrada por la búsqueda", plantilla: "Clásica", manual: "Armada por vos" } as const;

export default async function StrategyPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await investCtx();
  const { id } = await params;
  const d = await strategyDetail(ctx, id);
  if (!d) notFound();
  const a = d.analysis;
  return (
    <div className="mx-auto max-w-6xl">
      <Link href="/inversiones/estrategias" className="mb-3 inline-flex min-h-11 items-center gap-1.5 text-[13px] text-text-muted hover:text-text md:min-h-0">
        <ArrowLeft className="size-4" aria-hidden /> Estrategias
      </Link>
      <PageHeader
        eyebrow={`${ORIGIN[d.origin as keyof typeof ORIGIN] ?? "Estrategia"} · ${d.symbolLabel}`}
        title={d.name}
        description={
          <>
            Medida en {d.unit === "ARS" ? "pesos" : "dólares"}, con {d.costPct.toLocaleString("es-AR", { maximumFractionDigits: 3 })} % de costo en cada compra
            y venta.{d.testedAt ? ` Probada el ${formatDate(d.testedAt)}.` : ""}
          </>
        }
        accent="#4F7A52"
        actions={
          <>
            <FollowButton id={d.id} following={d.following} />
            <StrategyMenu id={d.id} name={d.name} notesMd={d.notesMd} costPct={d.costPct} />
          </>
        }
      />

      {a.ok ? (
        <div className="flex flex-col gap-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <TodayCard
              today={a.today}
              unit={a.unit}
              extra={
                d.following ? (
                  <span className="inline-flex items-center gap-1 text-[12px] text-accent">
                    <Bell className="size-3.5" aria-hidden /> Te avisamos
                  </span>
                ) : null
              }
            />
            <BlockCard icon={<Radar />} title={d.following ? `Desde que la seguís (${formatDate(d.followSince)})` : "Seguirla"}>
              {d.following ? (
                <div className="flex flex-col gap-3 text-[14px]">
                  {d.live ? (
                    <p>
                      Operando con sus señales: <Pct f={d.live.strategy} label="la estrategia" />. Comprando y quedándote:{" "}
                      <Pct f={d.live.buyHold} label="comprar y quedarse" />.
                    </p>
                  ) : (
                    <p className="text-text-muted">Todavía no hay cierres nuevos desde que la seguís. Mañana empieza la cuenta.</p>
                  )}
                  {d.signals.length ? (
                    <ul className="flex flex-col divide-y divide-border text-[13px]">
                      {d.signals.slice(0, 8).map((s) => (
                        <li key={`${s.day}-${s.action}`} className="flex items-center justify-between gap-3 py-1.5">
                          <span>{formatDate(s.day)}</span>
                          <span className="flex items-center gap-2">
                            <span className="font-mono tabular-nums text-text-muted">{priceOf(s.price, d.unit)}</span>
                            <ActionBadge action={s.action} />
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[13px] text-text-muted">Sin señales todavía: cuando diga comprar o vender, te llega un aviso y queda anotado acá.</p>
                  )}
                </div>
              ) : (
                <p className="text-[14px] leading-relaxed text-text-muted">
                  Si la seguís, cada día hábil miramos el cierre y te avisamos cuando diga comprar o vender. Nunca opera sola: vos decidís. Es la mejor forma de
                  probarla «en papel» antes de poner plata.
                </p>
              )}
            </BlockCard>
          </div>
          {d.notesMd ? (
            <BlockCard icon={<NotebookPen />} title="Tus notas">
              <MarkdownView html={renderMarkdown(d.notesMd)} />
            </BlockCard>
          ) : null}
          <StrategyReport a={a} symbolLabel={d.symbolLabel} />
        </div>
      ) : (
        <Card className="p-4">
          <EmptyState
            icon={<Database />}
            title="No se puede probar ahora"
            description={a.reason}
            action={
              <Button asChild variant="secondary">
                <Link href={labHref.home}>Volver a Estrategias</Link>
              </Button>
            }
          />
        </Card>
      )}
      <LabFootnote />
    </div>
  );
}
