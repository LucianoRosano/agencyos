import { assumptionsText, type ExecConfig } from "@agencyos/core/trading/backtest";
import { TF_LABEL, type TfKey } from "@agencyos/core/trading/candles";
import { type ArenaRow, type ScoreWeights, WEIGHT_LABEL } from "@agencyos/core/trading/validation";
import { getCompetition, instrumentsFor } from "@agencyos/modules/trading/queries";
import { Badge, BlockCard } from "@agencyos/ui";
import { FileText, Trophy } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Money, Stat } from "@/components/trading/bits";
import { fmtAt, fmtNum } from "@/components/trading/fmt";
import { TradingHeader } from "@/components/trading/header";
import { tradingCtx } from "@/components/trading/server";
import { TrashButton } from "@/components/trading/trading-buttons";

export const metadata = { title: "Competencia" };

const SORTS = {
  puntaje: { label: "Puntaje", get: (r: ArenaRow) => r.score ?? Number.NEGATIVE_INFINITY },
  neto: { label: "Resultado", get: (r: ArenaRow) => r.full.netProfit },
  caida: { label: "Menor caída", get: (r: ArenaRow) => -r.full.maxDrawdownPct },
  sharpe: { label: "Sharpe", get: (r: ArenaRow) => r.full.sharpe ?? Number.NEGATIVE_INFINITY },
  sortino: { label: "Sortino", get: (r: ArenaRow) => r.full.sortino ?? Number.NEGATIVE_INFINITY },
  pf: { label: "Profit factor", get: (r: ArenaRow) => r.full.profitFactor ?? Number.NEGATIVE_INFINITY },
  oos: { label: "Fuera de muestra", get: (r: ArenaRow) => r.oos.expectancyR ?? Number.NEGATIVE_INFINITY },
  exposicion: { label: "Menor exposición", get: (r: ArenaRow) => -r.full.exposurePct },
} as const;
type SortKey = keyof typeof SORTS;

export default async function CompetitionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ o?: string }> }) {
  const ctx = await tradingCtx();
  const { id } = await params;
  const sp = await searchParams;
  const [c, metas] = await Promise.all([getCompetition(ctx, id), instrumentsFor(ctx)]);
  if (!c) notFound();
  const sort: SortKey = sp.o && sp.o in SORTS ? (sp.o as SortKey) : "puntaje";
  const rows = [...((c.results ?? []) as unknown as ArenaRow[])].sort((a, b) => SORTS[sort].get(b) - SORTS[sort].get(a));
  const exec = c.exec as unknown as ExecConfig & { warnings?: string[] };
  const weights = c.weights as unknown as ScoreWeights;
  const label = metas.find((m) => m.key === c.instrument)?.label ?? c.instrument;
  return (
    <div className="mx-auto max-w-[1400px]">
      <TradingHeader
        active="arena"
        title={c.name}
        description={`${label} · ${TF_LABEL[c.tf as TfKey] ?? c.tf} · ${fmtAt(c.fromTs)} a ${fmtAt(c.toTs)} · mismos datos, costos y ejecución para todas`}
        actions={<TrashButton type="trading_competition" id={c.id} what="la competencia" />}
      />
      <nav aria-label="Ordenar por" className="mb-4 flex flex-wrap items-center gap-2">
        <span className="text-[13px] text-text-muted">Ordenar por:</span>
        {(Object.keys(SORTS) as SortKey[]).map((k) => (
          <Link
            key={k}
            href={k === "puntaje" ? `/trading/arena/${c.id}` : `/trading/arena/${c.id}?o=${k}`}
            aria-current={k === sort ? "page" : undefined}
            className={`inline-flex min-h-11 items-center rounded-full border px-3 text-[13px] ${k === sort ? "border-accent bg-accent-soft text-text" : "border-border text-text-muted hover:text-text"}`}
          >
            {SORTS[k].label}
          </Link>
        ))}
      </nav>
      <div className="grid gap-4 lg:grid-cols-3">
        <BlockCard icon={<Trophy />} title="Clasificación" className="lg:col-span-2">
          <ol className="flex flex-col divide-y divide-border">
            {rows.map((r, i) => (
              <li key={r.key} className="flex flex-col gap-2 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="w-6 font-mono text-sm text-text-muted">{i + 1}</span>
                  <Link href={`/trading/estrategias/${r.key}`} className="font-medium text-text hover:underline">
                    {r.name}
                  </Link>
                  <span className="ml-auto font-mono text-sm text-text">{r.score == null ? "—" : `${r.score} pts`}</span>
                </div>
                <div className="grid grid-cols-2 gap-3 pl-8 sm:grid-cols-4 lg:grid-cols-7">
                  <Stat label="Operaciones" value={fmtNum(r.full.trades, 0)} />
                  <Stat label="Resultado" value={<Money v={r.full.netProfit} />} />
                  <Stat label="Caída máx." value={`${fmtNum(r.full.maxDrawdownPct, 1)} %`} />
                  <Stat label="Sharpe / Sortino" value={`${fmtNum(r.full.sharpe)} / ${fmtNum(r.full.sortino)}`} />
                  <Stat label="Profit factor" value={fmtNum(r.full.profitFactor)} />
                  <Stat label="R dentro / fuera" value={`${fmtNum(r.is.expectancyR)} / ${fmtNum(r.oos.expectancyR)}`} />
                  <Stat label="Meses positivos" value={r.monthlyPositive == null ? "—" : `${fmtNum(r.monthlyPositive, 0)} %`} />
                </div>
                {r.flags.length ? (
                  <div className="flex flex-wrap gap-2 pl-8">
                    {r.flags.map((f) => (
                      <Badge key={f} tone="warning">
                        {f}
                      </Badge>
                    ))}
                  </div>
                ) : null}
              </li>
            ))}
          </ol>
          <p className="mt-3 text-[12px] text-text-muted">
            Puntaje 0 a 100: posición relativa en cada criterio, ponderada. Es una comparación entre estas estrategias en este período, no una nota absoluta ni
            una predicción.
          </p>
        </BlockCard>
        <BlockCard icon={<FileText />} title="Condiciones de la competencia">
          <ul className="flex list-disc flex-col gap-1 pl-5 text-[13px] text-text-muted">
            {assumptionsText(exec, `${label}, ${c.tf}`).map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
          {exec.warnings?.length ? (
            <ul className="mt-2 text-[13px] text-warning">
              {exec.warnings.map((w) => (
                <li key={w}>⚠ {w}</li>
              ))}
            </ul>
          ) : null}
          <p className="mt-3 text-[13px] font-medium text-text">Pesos usados</p>
          <ul className="text-[13px] text-text-muted">
            {(Object.keys(WEIGHT_LABEL) as (keyof ScoreWeights)[]).map((k) => (
              <li key={k}>
                {WEIGHT_LABEL[k]}: {weights[k] ?? "—"}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[12px] text-text-muted">
            Repetible: se guardaron la versión de cada estrategia, los datos y los costos. Calculada en {fmtNum(c.durationMs / 1000, 1)} s.
          </p>
        </BlockCard>
      </div>
    </div>
  );
}
