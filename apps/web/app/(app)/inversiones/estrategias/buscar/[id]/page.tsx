import { formatDate } from "@agencyos/core";
import { STYLE_LABEL } from "@agencyos/core/strategy";
import { RISK_LABEL, type RiskLevel } from "@agencyos/core/strategy-lab";
import { searchDetail } from "@agencyos/modules/strategy/queries";
import { Button, Card, EmptyState, PageHeader, Progress } from "@agencyos/ui";
import { AlertTriangle, ArrowLeft, Microscope, SearchX, Sparkles } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { investCtx } from "@/components/invest/server";
import { pctF, toneOf } from "@/components/market/ui";
import { LabFootnote, RulesWords, TestList, VerdictBadge } from "@/components/strategy/report";
import { SaveCandidate } from "@/components/strategy/save-buttons";
import { labHref } from "@/components/strategy/server";

export const metadata = { title: "Estrategias encontradas · Inversiones" };

export default async function SearchResultsPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await investCtx();
  const { id } = await params;
  const d = await searchDetail(ctx, id);
  if (!d) notFound();
  const style = STYLE_LABEL[d.options.style as keyof typeof STYLE_LABEL] ?? d.options.style;
  const risk = RISK_LABEL[d.options.risk as RiskLevel] ?? d.options.risk;
  const secs = ((d.durationMs ?? 0) / 1000).toLocaleString("es-AR", { maximumFractionDigits: 1 });
  const trusted = d.results.filter((r) => r.snapshot.verdict === "robusta" || r.snapshot.verdict === "prometedora").length;
  return (
    <div className="mx-auto max-w-6xl">
      <Link href="/inversiones/estrategias" className="mb-3 inline-flex min-h-11 items-center gap-1.5 text-[13px] text-text-muted hover:text-text md:min-h-0">
        <ArrowLeft className="size-4" aria-hidden /> Estrategias
      </Link>
      <PageHeader
        eyebrow={`Búsqueda · ${style} · ${risk}`}
        title={`Estrategias para ${d.symbolLabel}`}
        description={
          <>
            Probó {d.evaluated.toLocaleString("es-AR")} reglas en {secs} s con los datos del {formatDate(d.fromDay)} al {formatDate(d.splitDay)} y comprobó las
            mejores con lo que pasó después (hasta el {formatDate(d.toDay)}). Están ordenadas por nota de confianza, no por cuánto ganaron, y la nota exige más
            porque se comparan varias.
          </>
        }
        accent="#4F7A52"
        actions={
          <Button asChild variant="secondary">
            <Link href={`${labHref.search}?s=${encodeURIComponent(d.symbol)}`}>
              <Sparkles className="size-4" aria-hidden /> Buscar de nuevo
            </Link>
          </Button>
        }
      />

      {d.results.length && !trusted ? (
        <Card className="mb-4 flex gap-3 border-warning/40 p-4">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden />
          <div className="text-[14px] leading-relaxed">
            <p className="font-medium">Ninguna pasó las pruebas de confianza, y eso también es una respuesta.</p>
            <p className="text-text-muted">
              Estas reglas se veían bien con los datos viejos pero no le ganaron de forma clara a comprar y quedarse (o al azar) con los datos que no vieron. En
              activos muy seguidos pasa seguido: comprar y quedarse es difícil de mejorar. Probá con otro estilo, otro activo o una clásica.
            </p>
          </div>
        </Card>
      ) : null}
      {d.results.length ? (
        <ol className="flex flex-col gap-4">
          {d.results.map((r, i) => {
            const s = r.snapshot;
            return (
              <li key={JSON.stringify(r.rules)}>
                <Card className="flex flex-col gap-4 p-4 md:p-5">
                  <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
                    <div className="min-w-0">
                      <p className="font-mono text-[11px] uppercase tracking-[0.04em] text-text-faint">
                        #{i + 1} · {STYLE_LABEL[r.style as keyof typeof STYLE_LABEL] ?? r.style}
                      </p>
                      <h2 className="text-[17px] font-semibold">{r.name}</h2>
                    </div>
                    <div className="flex w-full flex-col gap-1.5 md:w-56">
                      <VerdictBadge verdict={s.verdict} score={s.score} />
                      <Progress
                        value={s.score ?? 0}
                        label={`Confianza ${s.score ?? 0} de 100`}
                        tone={s.verdict === "robusta" ? "success" : s.verdict === "prometedora" ? "gradient" : s.verdict === "fragil" ? "warning" : "danger"}
                      />
                    </div>
                  </div>

                  <dl className="grid grid-cols-2 gap-3 text-[13px] md:grid-cols-4">
                    <div>
                      <dt className="text-text-muted">Por año</dt>
                      <dd className={`text-[17px] font-semibold tabular-nums ${toneOf(s.cagr)}`}>{pctF(s.cagr)}</dd>
                      <dd className="text-[12px] text-text-faint">Comprar y quedarse: {pctF(s.buyHold.cagr)}</dd>
                    </div>
                    <div>
                      <dt className="text-text-muted">Peor caída</dt>
                      <dd className="text-[17px] font-semibold tabular-nums">{pctF(s.maxDrawdown)}</dd>
                      <dd className="text-[12px] text-text-faint">Comprar y quedarse: {pctF(s.buyHold.maxDrawdown)}</dd>
                    </div>
                    <div>
                      <dt className="text-text-muted">Con datos que no vio</dt>
                      <dd className={`text-[17px] font-semibold tabular-nums ${toneOf(r.oos?.cagr)}`}>{r.oos ? `${pctF(r.oos.cagr)} / año` : "—"}</dd>
                      <dd className="text-[12px] text-text-faint">Buscando: {pctF(r.is.cagr)} / año</dd>
                    </div>
                    <div>
                      <dt className="text-text-muted">Operaciones</dt>
                      <dd className="text-[17px] font-semibold tabular-nums">{s.trades}</dd>
                      <dd className="text-[12px] text-text-faint">Ganadoras: {s.winRate === null ? "—" : `${Math.round(s.winRate * 100)} %`}</dd>
                    </div>
                  </dl>

                  <div className="grid gap-4 lg:grid-cols-2">
                    <RulesWords words={r.words} />
                    <details className="self-start rounded-md border border-border p-3">
                      <summary className="flex min-h-11 cursor-pointer items-center text-[13px] font-medium">
                        Cómo le fue en las {r.tests.length} pruebas
                      </summary>
                      <TestList tests={r.tests} />
                    </details>
                  </div>

                  {r.warnings.length ? (
                    <ul className="flex flex-col gap-1">
                      {r.warnings.map((w) => (
                        <li key={w} className="flex gap-2 text-[13px] text-warning">
                          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                          {w}
                        </li>
                      ))}
                    </ul>
                  ) : null}

                  <div className="flex flex-col gap-2 border-t border-border pt-3 sm:flex-row sm:items-center sm:justify-between">
                    <SaveCandidate searchId={d.id} index={i} />
                    <Button asChild variant="ghost">
                      <Link href={labHref.test({ s: d.symbol, u: d.unit, c: d.options.costPct, r: r.rules, fromSearch: true })}>
                        <Microscope className="size-4" aria-hidden /> Ver a fondo
                      </Link>
                    </Button>
                  </div>
                </Card>
              </li>
            );
          })}
        </ol>
      ) : (
        <Card className="p-4">
          <EmptyState
            icon={<SearchX />}
            title="No encontró reglas que pasen las pruebas"
            description="Pasa seguido y es una buena noticia: mejor nada que algo que funcionó por casualidad. Probá con otro estilo, más riesgo u otro activo."
            action={
              <Button asChild variant="primary">
                <Link href={`${labHref.search}?s=${encodeURIComponent(d.symbol)}`}>Probar otra búsqueda</Link>
              </Button>
            }
          />
        </Card>
      )}
      <LabFootnote />
    </div>
  );
}
