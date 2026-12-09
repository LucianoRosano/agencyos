import { instrumentsFor, journalView } from "@agencyos/modules/trading/queries";
import { Badge, BlockCard, EmptyState } from "@agencyos/ui";
import { BookOpen, ChartBar, NotebookPen, PlusCircle, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { Money, SIDE_LABEL_SHORT, SignedBars, SourceBadge, Stat, terminalHref } from "@/components/trading/bits";
import { fmtAt, fmtNum } from "@/components/trading/fmt";
import { TradingHeader } from "@/components/trading/header";
import { CloseManualForm, JournalEditForm, ManualTradeForm } from "@/components/trading/journal";
import { tradingCtx } from "@/components/trading/server";

export const metadata = { title: "Diario de trading" };

const FILTERS = [
  { key: "todas", label: "Todas" },
  { key: "paper", label: "Papel" },
  { key: "replay", label: "Repaso" },
  { key: "manual", label: "Reales (cargadas a mano)" },
] as const;
type F = (typeof FILTERS)[number]["key"];

type Row = { key: string; n: number; pnl: number; winRate: number; avgR: number | null };
const bars = (rows: Row[]) =>
  rows.slice(0, 8).map((r) => ({ label: `${r.key} (${r.n})`, value: r.pnl, display: `${r.pnl >= 0 ? "+" : ""}${fmtNum(r.pnl)} · ${fmtNum(r.winRate, 0)} %` }));

export default async function JournalPage({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const ctx = await tradingCtx();
  const sp = await searchParams;
  const f: F = FILTERS.some((x) => x.key === sp.f) ? (sp.f as F) : "todas";
  const [d, metas] = await Promise.all([journalView(ctx, { source: f }), instrumentsFor(ctx)]);
  const label = new Map(metas.map((m) => [m.key, m.label]));
  const s = d.stats;
  const statsNote =
    f === "todas"
      ? "Las estadísticas de «Todas» usan solo operaciones simuladas: el dinero real nunca se mezcla con el ficticio. Filtrá «Reales» para ver las tuyas."
      : f === "manual"
        ? "Estadísticas de tus operaciones reales cargadas a mano."
        : null;
  return (
    <div className="mx-auto max-w-[1400px]">
      <TradingHeader
        active="diario"
        title="Diario de trading"
        description="Cada operación con su motivo, errores y cómo estabas. Sirve para ver patrones en tu registro, no para diagnosticarte."
      />
      <nav aria-label="Filtrar operaciones" className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((x) => (
          <Link
            key={x.key}
            href={x.key === "todas" ? "/trading/diario" : `/trading/diario?f=${x.key}`}
            aria-current={f === x.key ? "page" : undefined}
            className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm ${f === x.key ? "border-accent bg-accent-soft text-text" : "border-border text-text-muted hover:text-text"}`}
          >
            {x.label}
            {x.key !== "todas" ? <span className="ml-1.5 text-text-faint">{d.counts[x.key]}</span> : null}
          </Link>
        ))}
      </nav>

      <div className="grid gap-4 lg:grid-cols-2">
        <BlockCard icon={<ChartBar />} title="Estadísticas" className="lg:col-span-2">
          {s.n ? (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
                <Stat label="Cerradas" value={fmtNum(s.n, 0)} hint={s.open ? `${s.open} abiertas` : undefined} />
                <Stat label="Resultado" value={<Money v={s.net} />} />
                <Stat label="Aciertos" value={s.winRate == null ? "—" : `${fmtNum(s.winRate, 0)} %`} />
                <Stat label="Profit factor" value={fmtNum(s.profitFactor)} />
                <Stat label="Esperanza por operación" value={<Money v={s.expectancy} />} />
                <Stat label="R promedio" value={fmtNum(s.avgR)} />
                <Stat label="Caída máxima" value={fmtNum(s.maxDrawdown)} />
                <Stat label="Cumplí el plan" value={s.planRate == null ? "—" : `${fmtNum(s.planRate, 0)} %`} />
              </div>
              {s.n < 30 ? <p className="mt-3 text-[12px] text-warning">Con menos de 30 operaciones cerradas, estas cifras dependen mucho del azar.</p> : null}
              {statsNote ? <p className="mt-2 text-[12px] text-text-muted">{statsNote}</p> : null}
              <div className="mt-4 grid gap-6 md:grid-cols-2 xl:grid-cols-3">
                {(
                  [
                    ["Por estrategia", s.byStrategy],
                    ["Por activo", s.bySymbol],
                    ["Por sesión", s.bySession],
                    ["Por día de la semana", s.byWeekday],
                    ["Por hora de entrada (Argentina)", s.byHour],
                    ["Por cómo estabas", s.byEmotion],
                  ] as const
                ).map(([t, rows]) =>
                  rows.length ? (
                    <div key={t}>
                      <p className="mb-2 text-[13px] font-medium text-text">{t}</p>
                      <SignedBars data={bars(rows as Row[])} />
                    </div>
                  ) : null,
                )}
              </div>
              {s.mistakes.length ? (
                <div className="mt-4">
                  <p className="mb-2 text-[13px] font-medium text-text">Errores más frecuentes</p>
                  <ul className="flex flex-wrap gap-2">
                    {s.mistakes.map((m) => (
                      <li key={m.key}>
                        <Badge tone="warning">
                          {m.key} · {m.n}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </>
          ) : (
            <EmptyState
              compact
              icon={<ChartBar />}
              title="Todavía no hay operaciones cerradas"
              description="Operá en papel o en un repaso del pasado, o cargá tus operaciones reales."
              action={
                <Link href="/trading/papel" className="underline">
                  Ir a Papel
                </Link>
              }
            />
          )}
        </BlockCard>

        <BlockCard icon={<TriangleAlert />} title="Patrones en tu registro">
          {d.patterns.length ? (
            <ul className="flex flex-col gap-4">
              {d.patterns.map((p) => (
                <li key={p.key}>
                  <p className="font-medium text-text">{p.title}</p>
                  <p className="text-sm text-text-muted">{p.text}</p>
                  {p.evidence.length ? (
                    <details className="mt-1 text-[12px] text-text-muted">
                      <summary className="cursor-pointer py-2">Ver evidencia ({p.evidence.length})</summary>
                      <ul className="list-disc pl-5">
                        {p.evidence.slice(0, 20).map((e) => (
                          <li key={e}>{e}</li>
                        ))}
                      </ul>
                    </details>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-text-muted">
              No se ve ningún patrón con los datos que hay. Se buscan: días con demasiadas operaciones, entrar enseguida después de una pérdida con más riesgo,
              operar fuera de tu horario, cambiar de estrategia seguido y cómo te va después de dos pérdidas.
            </p>
          )}
        </BlockCard>

        <BlockCard icon={<PlusCircle />} title="Cargar una operación real">
          <p className="mb-3 text-sm text-text-muted">
            Para anotar lo que operaste en tu bróker. AGENCYOS no opera con dinero real: solo lo registra, separado de lo simulado.
          </p>
          <details className="rounded-[var(--radius-control)] border border-border p-3">
            <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium text-text">
              <NotebookPen className="size-4" /> Nueva operación real
            </summary>
            <div className="mt-3">
              <ManualTradeForm instruments={metas.map((m) => ({ key: m.key, label: m.label, group: m.group }))} />
            </div>
          </details>
        </BlockCard>

        <BlockCard icon={<BookOpen />} title={`Operaciones (${d.trades.length})`} className="lg:col-span-2">
          {d.trades.length ? (
            <ul className="flex flex-col divide-y divide-border">
              {d.trades.slice(0, 200).map((t) => (
                <li key={t.id} className="py-3">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <SourceBadge source={t.source} />
                    <Link href={terminalHref(t.instrument, t.tf ?? undefined)} className="font-medium text-text hover:underline">
                      {label.get(t.instrument) ?? t.instrument}
                    </Link>
                    <Badge tone={t.side === "long" ? "success" : "danger"}>{SIDE_LABEL_SHORT[t.side]}</Badge>
                    {t.status === "abierta" ? <Badge tone="info">Abierta</Badge> : null}
                    <span className="ml-auto">
                      {t.pnl == null ? <span className="text-text-muted">—</span> : <Money v={Number(t.pnl) - Number(t.fees)} />}
                      {t.r != null ? <span className="ml-2 text-[12px] text-text-muted">{fmtNum(t.r)} R</span> : null}
                    </span>
                  </div>
                  <p className="mt-1 text-[12px] text-text-muted">
                    {fmtAt(t.openedAt)}
                    {t.closedAt ? ` → ${fmtAt(t.closedAt)}` : ""} · {fmtNum(t.qty, 2)} @ {fmtNum(t.entry, 5)}
                    {t.exit != null ? ` → ${fmtNum(t.exit, 5)}` : ""} · stop {fmtNum(t.stop, 5)} · objetivo {fmtNum(t.target, 5)}
                    {t.strategyName ? ` · ${t.strategyName}` : ""}
                    {t.tf ? ` · ${t.tf}` : ""}
                    {t.mistakes.length ? ` · ${t.mistakes.length} error${t.mistakes.length === 1 ? "" : "es"}` : ""}
                  </p>
                  {t.entryReason ? <p className="mt-1 text-[13px] text-text">«{t.entryReason}»</p> : null}
                  <details className="mt-1">
                    <summary className="flex min-h-11 cursor-pointer items-center text-[13px] text-accent">Completar diario</summary>
                    <div className="mt-2 flex flex-col gap-4">
                      {t.source === "manual" && t.status === "abierta" ? <CloseManualForm id={t.id} /> : null}
                      <JournalEditForm
                        id={t.id}
                        v={{
                          entryReason: t.entryReason,
                          exitReason: t.exitReason,
                          emotion: t.emotion,
                          confidence: t.confidence,
                          planFollowed: t.planFollowed,
                          mistakes: t.mistakes,
                          notes: t.notes,
                        }}
                      />
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-text-muted">No hay operaciones con este filtro.</p>
          )}
          <p className="mt-3 text-[12px] text-text-muted">Las operaciones nunca se borran: el diario es tu registro completo.</p>
        </BlockCard>
      </div>
    </div>
  );
}
