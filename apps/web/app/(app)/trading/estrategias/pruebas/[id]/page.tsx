import { EXIT_LABEL, type GroupRow, type Metrics, type Trade } from "@agencyos/core/trading/backtest";
import { TF_LABEL, type TfKey } from "@agencyos/core/trading/candles";
import { SESSION_LABEL } from "@agencyos/core/trading/sessions";
import type { MonteCarlo, SensitivityRow, WalkForwardWindow } from "@agencyos/core/trading/validation";
import { getBacktest, instrumentsFor } from "@agencyos/modules/trading/queries";
import { Badge, BlockCard, PriceLine } from "@agencyos/ui";
import { ChartLine, FileText, ListOrdered, ShieldCheck, Split } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Money, SignedBars, Stat } from "@/components/trading/bits";
import { fmtAt, fmtNum } from "@/components/trading/fmt";
import { TradingHeader } from "@/components/trading/header";
import { MetricsGrid, Warnings } from "@/components/trading/metrics";
import { tradingCtx } from "@/components/trading/server";
import { TrashButton } from "@/components/trading/trading-buttons";

export const metadata = { title: "Informe de la prueba" };

type Validation = {
  oos?: { splitT: number; is: Metrics; oos: Metrics };
  walkForward?: { windows: WalkForwardWindow[]; oos: Metrics | null; efficiency: number | null; combos: number } | null;
  monteCarlo?: MonteCarlo | null;
  sensitivity?: { rows: SensitivityRow[]; stability: number | null } | null;
  byRegime?: { regime: string; n: number; winRate: number; pnl: number; expectancyR: number | null; reliable: boolean }[];
};
type Stored = Metrics & { breakdowns?: Record<string, GroupRow[]>; histogram?: { from: number; n: number }[] };

const BD_LABEL: Record<string, string> = {
  side: "Por dirección",
  reason: "Por motivo de salida",
  session: "Por sesión",
  weekday: "Por día de la semana",
  hour: "Por hora de entrada (AR)",
  month: "Por mes",
  year: "Por año",
};
const bdBars = (k: string, rows: GroupRow[]) =>
  rows.map((r) => ({
    label: `${k === "session" ? ((SESSION_LABEL as Record<string, string>)[r.key] ?? r.key) : k === "hour" ? `${r.key} h` : r.key} (${r.n})`,
    value: r.pnl,
    display: `${r.pnl >= 0 ? "+" : ""}${fmtNum(r.pnl)} · ${fmtNum(r.winRate, 0)} %`,
  }));

export default async function BacktestPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await tradingCtx();
  const { id } = await params;
  const [d, metas] = await Promise.all([getBacktest(ctx, id), instrumentsFor(ctx)]);
  if (!d) notFound();
  const b = d.backtest;
  const m = b.metrics as unknown as Stored;
  const v = (b.validation ?? null) as Validation | null;
  const trades = (b.trades ?? []) as unknown as Trade[];
  const label = metas.find((x) => x.key === b.instrument)?.label ?? b.instrument;
  const equity = (b.equity ?? []).map(([t, v]) => ({ t, v }));
  const oosDrop = v?.oos && v.oos.is.expectancyR != null && v.oos.oos.expectancyR != null ? v.oos.oos.expectancyR - v.oos.is.expectancyR : null;
  return (
    <div className="mx-auto max-w-[1400px]">
      <TradingHeader
        active="estrategias"
        title={`Prueba: ${d.strategy?.name ?? "reglas sueltas"}${b.version ? ` v${b.version}` : ""}`}
        description={`${label} · ${TF_LABEL[b.tf as TfKey] ?? b.tf} · ${fmtAt(b.fromTs)} a ${fmtAt(b.toTs)} · ${b.barCount} velas · calculada en ${fmtNum(b.durationMs / 1000, 1)} s`}
        actions={<TrashButton type="trading_backtest" id={b.id} what="la prueba" />}
      />
      {d.strategy ? (
        <p className="mb-4 text-[13px]">
          <Link href={`/trading/estrategias/${d.strategy.id}`} className="text-accent underline">
            Volver a la estrategia
          </Link>
        </p>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-2">
        <BlockCard icon={<ChartLine />} title="Resultado (todo el período, con costos)" className="lg:col-span-2">
          <MetricsGrid m={m} />
          <Warnings list={m.warnings ?? []} />
          {equity.length > 1 ? (
            <div className="mt-4">
              <PriceLine
                points={equity.map((p) => ({ day: new Date(p.t).toISOString().slice(0, 10), value: p.v }))}
                refs={[{ label: "Capital inicial", value: Number((b.exec as { capital?: number }).capital ?? equity[0]?.v ?? 0), tone: "muted" }]}
                format={(x) => fmtNum(x, 0)}
                label="Curva de capital"
                mainLabel="Capital"
              />
            </div>
          ) : null}
        </BlockCard>

        <BlockCard icon={<FileText />} title="Supuestos exactos">
          <ul className="flex list-disc flex-col gap-1 pl-5 text-[13px] text-text-muted">
            {b.assumptions.split("\n").map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
          <p className="mt-3 text-[12px] text-text-muted">
            Con estos supuestos, la misma versión y los mismos datos, la prueba da exactamente lo mismo. Datos futuros: no se usan (señal al cierre, entrada a
            la apertura siguiente).
          </p>
        </BlockCard>

        <BlockCard icon={<Split />} title="Fuera de muestra">
          {v?.oos ? (
            <>
              <p className="mb-2 text-[13px] text-text-muted">
                Primer 70 % (dentro de muestra) contra el 30 % final que no se usó para nada (desde {fmtAt(v.oos.splitT)}).
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <p className="mb-1 text-[13px] font-medium text-text">Dentro de muestra</p>
                  <MetricsGrid m={v.oos.is} compact />
                </div>
                <div>
                  <p className="mb-1 text-[13px] font-medium text-text">Fuera de muestra</p>
                  <MetricsGrid m={v.oos.oos} compact />
                </div>
              </div>
              {oosDrop != null && oosDrop < 0 && (v.oos.is.expectancyR ?? 0) > 0 ? (
                <p className="mt-2 text-[13px] text-warning">La esperanza cae {fmtNum(Math.abs(oosDrop))} R fuera de muestra: puede haber sobreajuste.</p>
              ) : null}
            </>
          ) : (
            <p className="text-sm text-text-muted">Esta prueba se corrió sin validación.</p>
          )}
        </BlockCard>

        {v ? (
          <BlockCard icon={<ShieldCheck />} title="Robustez" className="lg:col-span-2">
            <div className="grid gap-6 md:grid-cols-2">
              <div>
                <p className="text-[13px] font-medium text-text">Walk-forward</p>
                {v.walkForward?.oos ? (
                  <>
                    <div className="mt-1 grid grid-cols-2 gap-3 sm:grid-cols-3">
                      <Stat label="Operaciones fuera de muestra" value={fmtNum(v.walkForward.oos.trades, 0)} />
                      <Stat label="Resultado" value={<Money v={v.walkForward.oos.netProfit} />} />
                      <Stat label="Eficiencia" value={v.walkForward.efficiency == null ? "—" : `${fmtNum(v.walkForward.efficiency * 100, 0)} %`} />
                    </div>
                    <p className="mt-1 text-[12px] text-text-muted">
                      {v.walkForward.windows.length} ventanas, {v.walkForward.combos} combinaciones de parámetros por ventana. Eficiencia = resultado fuera de
                      muestra / promedio dentro de muestra.
                    </p>
                  </>
                ) : (
                  <p className="text-[13px] text-text-muted">Sin parámetros para optimizar o sin datos suficientes.</p>
                )}
              </div>
              <div>
                <p className="text-[13px] font-medium text-text">Monte Carlo (1000 corridas, reordenando operaciones)</p>
                {v.monteCarlo ? (
                  <div className="mt-1 grid grid-cols-2 gap-3 sm:grid-cols-3">
                    <Stat
                      label="Capital final (mediana)"
                      value={fmtNum(v.monteCarlo.finalP50, 0)}
                      hint={`5 %: ${fmtNum(v.monteCarlo.finalP5, 0)} · 95 %: ${fmtNum(v.monteCarlo.finalP95, 0)}`}
                    />
                    <Stat label="Caída máx. (95 %)" value={`${fmtNum(v.monteCarlo.ddP95, 1)} %`} hint={`mediana ${fmtNum(v.monteCarlo.ddP50, 1)} %`} />
                    <Stat
                      label={`Caídas ≥ ${v.monteCarlo.ruinPct} %`}
                      value={`${fmtNum(v.monteCarlo.ruinShare * 100, 1)} %`}
                      hint={`terminan perdiendo: ${fmtNum(v.monteCarlo.lossShare * 100, 1)} %`}
                    />
                  </div>
                ) : (
                  <p className="text-[13px] text-text-muted">Hacen falta al menos 10 operaciones.</p>
                )}
              </div>
              <div>
                <p className="text-[13px] font-medium text-text">Sensibilidad de parámetros</p>
                {v.sensitivity?.rows.length ? (
                  <>
                    <p className="mt-1 text-sm text-text">
                      Estabilidad: {v.sensitivity.stability == null ? "—" : `${fmtNum(v.sensitivity.stability * 100, 0)} %`} de las variantes siguen ganando.
                    </p>
                    <ul className="mt-1 text-[12px] text-text-muted">
                      {v.sensitivity.rows.slice(0, 24).map((r) => (
                        <li key={`${r.path}-${r.value}`} className={r.base ? "text-text" : undefined}>
                          {r.label} = {r.value}
                          {r.base ? " (actual)" : ""}: {r.trades} op. · {fmtNum(r.expectancyR)} R · PF {fmtNum(r.profitFactor)}
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <p className="text-[13px] text-text-muted">Sin parámetros numéricos para mover.</p>
                )}
              </div>
              <div>
                <p className="text-[13px] font-medium text-text">Por régimen de mercado al entrar</p>
                {v.byRegime?.length ? (
                  <ul className="mt-1 text-[13px]">
                    {v.byRegime.map((r) => (
                      <li key={r.regime} className="flex justify-between gap-2 border-b border-border py-1">
                        <span className="text-text">{r.regime}</span>
                        <span className={r.reliable ? "text-text" : "text-text-faint"}>
                          {r.n} op. · {r.pnl >= 0 ? "+" : ""}
                          {fmtNum(r.pnl)} · {fmtNum(r.expectancyR)} R{r.reliable ? "" : " · muestra chica"}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[13px] text-text-muted">Sin operaciones.</p>
                )}
              </div>
            </div>
          </BlockCard>
        ) : null}

        {m.breakdowns ? (
          <BlockCard icon={<ChartLine />} title="Cortes" className="lg:col-span-2">
            <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
              {Object.entries(m.breakdowns).map(([k, rows]) =>
                rows.length ? (
                  <div key={k}>
                    <p className="mb-2 text-[13px] font-medium text-text">{BD_LABEL[k] ?? k}</p>
                    <SignedBars data={bdBars(k, rows)} />
                  </div>
                ) : null,
              )}
              {m.histogram?.length ? (
                <div>
                  <p className="mb-2 text-[13px] font-medium text-text">Distribución de resultados (R)</p>
                  <SignedBars
                    data={m.histogram.map((h) => ({
                      label: `${h.from >= 0 ? "+" : ""}${fmtNum(h.from, 1)} R`,
                      value: h.from >= 0 ? h.n : -h.n,
                      display: String(h.n),
                    }))}
                  />
                </div>
              ) : null}
            </div>
          </BlockCard>
        ) : null}

        <BlockCard
          icon={<ListOrdered />}
          title={`Operaciones (${trades.length}${m.trades > trades.length ? ` de ${m.trades}` : ""})`}
          className="lg:col-span-2"
        >
          {trades.length ? (
            <ul className="flex flex-col divide-y divide-border text-[13px]">
              {trades
                .slice(-100)
                .reverse()
                .map((t) => (
                  <li key={`${t.entryT}-${t.side}`} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-1.5">
                    <Badge tone={t.side === "long" ? "success" : "danger"}>{t.side === "long" ? "Compra" : "Venta"}</Badge>
                    <span className="text-text-muted">
                      {fmtAt(t.entryT)} → {fmtAt(t.exitT)} · {fmtNum(t.entryPrice, 5)} → {fmtNum(t.exitPrice, 5)} · {EXIT_LABEL[t.reason]}
                      {t.ambiguous ? " · vela ambigua (se asumió el stop)" : ""}
                    </span>
                    <span className="ml-auto">
                      <Money v={t.pnl} />
                      {t.r != null ? <span className="ml-2 text-text-muted">{fmtNum(t.r)} R</span> : null}
                    </span>
                  </li>
                ))}
            </ul>
          ) : (
            <p className="text-sm text-text-muted">La estrategia no operó en este período.</p>
          )}
        </BlockCard>
      </div>
    </div>
  );
}
