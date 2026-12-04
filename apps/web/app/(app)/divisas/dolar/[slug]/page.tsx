import { dollarBySlug, formatDate, monthYearName } from "@agencyos/core";
import { dollarDetail, isRange, RANGE_DAYS } from "@agencyos/modules/fx/queries";
import { Badge, BlockCard, Card, EmptyState, PriceLine } from "@agencyos/ui";
import { ArrowLeft, BookOpen, ChartLine, CircleCheck, CircleMinus, History, Scale } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ars, pct } from "@/components/fx/format";
import { Chip, FxFootnote, FxHeader, fxCtx, Move, Stat } from "@/components/fx/server";

const RANGE_LABEL = { "1m": "1 mes", "3m": "3 meses", "1a": "1 año", "5a": "5 años", todo: "Todo" } as const;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const d = dollarBySlug((await params).slug);
  return { title: d ? `Dólar ${d.name}` : "Dólar" };
}

export default async function DolarPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ r?: string }> }) {
  const ctx = await fxCtx();
  const info = dollarBySlug((await params).slug);
  if (!info) notFound();
  const sp = await searchParams;
  const range = isRange(sp.r) ? sp.r : "1a";
  const d = await dollarDetail(ctx, info.key, range);
  const gapPoints = d.gapLine
    // Redondeada a 0,1 punto: el ruido de los centavos no es un cambio de brecha.
    .map((g, i) => (g === null ? null : { day: d.points[i]?.day ?? "", value: Math.round(g * 10) / 10 }))
    .filter((p): p is { day: string; value: number } => p !== null);

  return (
    <div className="mx-auto max-w-5xl">
      <FxHeader
        active="dolares"
        title={`Dólar ${info.name}`}
        description={info.short}
        actions={
          <Link
            href="/divisas/dolares"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-[var(--radius-control)] border border-border bg-surface px-3 text-[13px] hover:border-border-strong md:min-h-9"
          >
            <ArrowLeft className="size-4" aria-hidden />
            Todos los dólares
          </Link>
        }
      />
      {d.now === null ? (
        <Card>
          <EmptyState
            icon={<ChartLine />}
            title="Todavía no hay cotizaciones de este dólar"
            description="Se traen solas varias veces por día. Mientras, podés leer cómo funciona en la lista de dólares."
            action={
              <Link href="/divisas/dolares" className="inline-flex min-h-11 items-center text-[14px] font-medium text-accent hover:underline">
                Ver todos los dólares
              </Link>
            }
          />
        </Card>
      ) : (
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat title="Venta" hint={d.day ? formatDate(d.day) : undefined}>
              {ars(d.sell ?? d.now)}
            </Stat>
            <Stat title="Compra" hint={d.spread !== null ? `diferencia ${pct(d.spread)}` : undefined}>
              {ars(d.buy)}
            </Stat>
            <Stat title="En el día">
              <Move v={d.changes.d1} />
            </Stat>
            <Stat title={info.key === "tarjeta" ? "Sobre el oficial" : "Brecha"}>{info.key === "oficial" ? "—" : pct(d.gap, { sign: true })}</Stat>
          </div>

          <BlockCard icon={<ChartLine />} title="Cómo viene">
            <div className="no-scrollbar -mx-1 mb-3 flex gap-2 overflow-x-auto px-1" role="group" aria-label="Período">
              {(Object.keys(RANGE_DAYS) as (keyof typeof RANGE_DAYS)[]).map((r) => (
                <Chip key={r} href={`/divisas/dolar/${info.slug}?r=${r}`} active={r === range}>
                  {RANGE_LABEL[r]}
                </Chip>
              ))}
            </div>
            <PriceLine points={d.points} format={(v) => ars(v)} label={`Dólar ${info.name} en pesos, ${RANGE_LABEL[range]}`} />
            <ul className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-5" aria-label="Variaciones">
              {(
                [
                  ["7 días", d.changes.d7],
                  ["30 días", d.changes.d30],
                  ["1 año", d.changes.d365],
                  ["En el año", d.changes.ytd],
                ] as const
              ).map(([l, v]) => (
                <li key={l} className="flex flex-col rounded-[var(--radius-control)] bg-surface-2 px-2.5 py-2">
                  <span className="text-[11px] text-text-muted">{l}</span>
                  <span className="text-[14px] font-medium">
                    <Move v={v} />
                  </span>
                </li>
              ))}
              <li className="col-span-2 flex flex-col rounded-[var(--radius-control)] bg-surface-2 px-2.5 py-2 md:col-span-1">
                <span className="text-[11px] text-text-muted">Máx. / mín. del período</span>
                <span className="font-mono text-[13px] tabular-nums">
                  {ars(d.max?.value)} / {ars(d.min?.value)}
                </span>
              </li>
            </ul>
          </BlockCard>

          {gapPoints.length > 2 ? (
            <BlockCard icon={<Scale />} title={info.key === "tarjeta" ? "Cuánto más que el oficial" : "Brecha con el oficial"}>
              <PriceLine
                points={gapPoints}
                refs={[{ label: "Sin brecha", value: 0, tone: "muted" }]}
                format={(v) => pct(v)}
                label={`Brecha del dólar ${info.name} con el oficial, en porcentaje`}
              />
              <p className="mt-3 text-[13px] text-text-muted">
                {info.key === "tarjeta"
                  ? "Son las percepciones de impuestos que se suman al oficial cuando pagás en pesos un gasto en dólares."
                  : "Cuando la brecha sube, más gente paga de más para salir del oficial: suele anticipar presión sobre el dólar. Cuando baja, hay calma."}
              </p>
            </BlockCard>
          ) : null}

          {d.real || d.vsInflation ? (
            <BlockCard icon={<History />} title="Caro o barato contra su historia">
              <div className="grid gap-3 md:grid-cols-3">
                {d.vsInflation ? (
                  <Stat title="Últimos 12 meses" hint={`hasta ${monthYearName(d.vsInflation.month)}`}>
                    <span className="text-[15px] md:text-[17px]">
                      Dólar {pct(d.vsInflation.dollarPct, { sign: true })} · precios {pct(d.vsInflation.inflationPct, { sign: true })}
                    </span>
                  </Stat>
                ) : null}
                {d.real ? (
                  <>
                    <Stat title="En pesos de hoy" hint={`contra su promedio desde ${monthYearName(d.real.since)}`}>
                      {pct(d.real.vsAverage, { sign: true, decimals: 0 })}
                    </Stat>
                    <Stat title="Hace un año costaba" hint="llevado a pesos de hoy">
                      {ars(d.real.yearAgoToday, { round: true })}
                    </Stat>
                  </>
                ) : null}
              </div>
              {d.real ? (
                <p className="mt-3 text-[14px] leading-relaxed text-text-muted">
                  Descontando la inflación, el dólar {info.name} estuvo más barato que hoy en el <strong className="text-text">{d.real.percentile} %</strong> de
                  los meses desde {monthYearName(d.real.since)}. El momento más barato fue {monthYearName(d.real.cheapest.month)} y el más caro{" "}
                  {monthYearName(d.real.priciest.month)} (inflación hasta {monthYearName(d.real.inflationUntil)}).
                </p>
              ) : null}
            </BlockCard>
          ) : null}

          <div className="grid gap-5 md:grid-cols-2">
            <BlockCard icon={<BookOpen />} title="Qué es y cómo se consigue">
              <p className="text-[14px] leading-relaxed">{info.what}</p>
              <p className="mt-2 text-[14px] leading-relaxed text-text-muted">{info.how}</p>
              <p className="mt-2 text-[14px] leading-relaxed text-text-muted">
                <span className="font-medium text-text">Qué cuesta: </span>
                {info.costs}
              </p>
              {!info.legal ? (
                <p className="mt-3">
                  <Badge tone="warning">Informal: no queda registrado</Badge>
                </p>
              ) : null}
            </BlockCard>
            <BlockCard icon={<Scale />} title="A favor y en contra">
              <ul className="flex flex-col gap-2">
                {info.pros.map((p) => (
                  <li key={p} className="flex gap-2 text-[14px]">
                    <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-label="A favor" />
                    {p}
                  </li>
                ))}
                {info.cons.map((p) => (
                  <li key={p} className="flex gap-2 text-[14px]">
                    <CircleMinus className="mt-0.5 size-4 shrink-0 text-danger" aria-label="En contra" />
                    {p}
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-[13px] text-text-muted">
                <span className="font-medium text-text">Sirve para: </span>
                {info.useFor}
              </p>
            </BlockCard>
          </div>
        </div>
      )}
      <FxFootnote day={d.day} />
    </div>
  );
}
