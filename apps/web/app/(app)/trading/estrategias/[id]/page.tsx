import { type Cond, OP_LABEL, type Operand, type StrategySpec } from "@agencyos/core/trading/backtest";
import { TF_LABEL, type TfKey } from "@agencyos/core/trading/candles";
import { INDICATOR_BY_KEY } from "@agencyos/core/trading/indicators";
import { getStrategy, instrumentsFor } from "@agencyos/modules/trading/queries";
import { Badge, BlockCard } from "@agencyos/ui";
import { FlaskConical, GitBranch, History, ListChecks } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Money, STRATEGY_STATUS_LABEL, STRATEGY_STATUS_TONE } from "@/components/trading/bits";
import { fmtAt, fmtNum } from "@/components/trading/fmt";
import { TradingHeader } from "@/components/trading/header";
import { tradingCtx } from "@/components/trading/server";
import { NewVersionForm, RunBacktestForm, StrategyStatusButtons } from "@/components/trading/strategy-forms";
import { TrashButton } from "@/components/trading/trading-buttons";

export const metadata = { title: "Estrategia" };

const PRICE: Record<string, string> = { o: "apertura", h: "máximo", l: "mínimo", c: "cierre" };
function opText(o: Operand): string {
  if (o.k === "price") return PRICE[o.f] ?? o.f;
  if (o.k === "value") return fmtNum(o.v, Number.isInteger(o.v) ? 0 : 2);
  const def = INDICATOR_BY_KEY.get(o.ind);
  const out = def?.outputs.find((x) => x.key === o.out);
  const params = Object.values(o.params ?? {}).join(", ");
  return `${def?.label ?? o.ind}${params ? ` (${params})` : ""}${def && def.outputs.length > 1 ? ` · ${out?.label ?? o.out}` : ""}`;
}
const condText = (c: Cond) => `${opText(c.a)} ${OP_LABEL[c.op]} ${opText(c.b)}`;
const stopText = (s: StrategySpec["stop"] | StrategySpec["target"]) =>
  !s ? "ninguno" : s.kind === "atr" ? `${s.mult} × ATR(${s.n})` : s.kind === "points" ? `${s.v} puntos` : s.kind === "pct" ? `${s.v} %` : `${s.v} R`;

function SpecSummary({ s }: { s: StrategySpec }) {
  const block = (t: string, list: Cond[], join: string) =>
    list.length ? (
      <div>
        <p className="text-[13px] font-medium text-text">{t}</p>
        <ul className="text-[13px] text-text-muted">
          {list.map((c, i) => (
            <li key={`${t}-${condText(c)}`}>
              {i > 0 ? `${join} ` : ""}
              {condText(c)}
            </li>
          ))}
        </ul>
      </div>
    ) : null;
  return (
    <div className="flex flex-col gap-2">
      {block("Compra si", s.longEntry, "y")}
      {block("Venta en corto si", s.shortEntry, "y")}
      {block("Sale de la compra si", s.longExit, "o")}
      {block("Sale del corto si", s.shortExit, "o")}
      <p className="text-[13px] text-text-muted">
        Stop {stopText(s.stop)} · objetivo {stopText(s.target)}
        {s.trail ? ` · stop que acompaña ${s.trail.mult} × ATR` : ""}
        {s.maxBars ? ` · máximo ${s.maxBars} velas` : ""} · tamaño {s.sizing.kind === "risk" ? `${s.sizing.pct} % de riesgo` : `${s.sizing.qty} fijo`}
        {s.trendFilter ? ` · solo a favor de la EMA ${s.trendFilter.n}` : ""}
        {s.volFilter ? ` · ATR entre percentil ${s.volFilter.min ?? 0} y ${s.volFilter.max ?? 100}` : ""}
        {s.sessions.length ? ` · entra de ${s.sessions.map((x) => `${x.from} a ${x.to}`).join(", ")} (AR)` : ""}
        {s.weekdays ? ` · días ${s.weekdays.map((d) => ["", "lu", "ma", "mi", "ju", "vi", "sá", "do"][d]).join(", ")}` : ""}
      </p>
    </div>
  );
}

export default async function StrategyPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await tradingCtx();
  const { id } = await params;
  const [d, metas] = await Promise.all([getStrategy(ctx, id), instrumentsFor(ctx)]);
  if (!d) notFound();
  const s = d.strategy;
  const cur = d.versions.find((v) => v.version === s.currentVersion);
  const spec = cur?.spec as unknown as StrategySpec | undefined;
  const label = new Map(metas.map((m) => [m.key, m.label]));
  const instruments = metas.filter((m) => m.kind !== "macro").map((m) => ({ key: m.key, label: m.label, group: m.group, tfs: m.tfs }));
  return (
    <div className="mx-auto max-w-[1400px]">
      <TradingHeader
        active="estrategias"
        title={s.name}
        description={s.description ?? undefined}
        actions={<TrashButton type="trading_strategy" id={s.id} what={`la estrategia ${s.name}`} />}
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Badge tone={STRATEGY_STATUS_TONE[s.status] ?? "neutral"}>{STRATEGY_STATUS_LABEL[s.status] ?? s.status}</Badge>
        <span className="text-[13px] text-text-muted">
          Versión {s.currentVersion} · {label.get(s.instrument) ?? s.instrument} · {TF_LABEL[s.tf as TfKey] ?? s.tf}
          {d.journalTrades ? ` · ${d.journalTrades} operaciones en el diario` : ""}
        </span>
        <Link href="/trading/estrategias" className="ml-auto text-[13px] text-accent underline">
          Volver a la biblioteca
        </Link>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <BlockCard icon={<ListChecks />} title={`Reglas (versión ${s.currentVersion})`}>
          {spec ? <SpecSummary s={spec} /> : <p className="text-sm text-text-muted">Sin reglas.</p>}
          <div className="mt-4">
            <p className="mb-2 text-[12px] text-text-muted">Estado (lo decidís vos; «validada» exige una prueba fuera de muestra de esta versión):</p>
            <StrategyStatusButtons id={s.id} status={s.status} />
          </div>
        </BlockCard>

        <BlockCard icon={<FlaskConical />} title="Probar">
          <RunBacktestForm strategyId={s.id} version={s.currentVersion} instruments={instruments} defKey={s.instrument} defTf={s.tf} />
        </BlockCard>

        <BlockCard icon={<History />} title={`Pruebas (${d.tests.length})`} className="lg:col-span-2">
          {d.tests.length ? (
            <ul className="flex flex-col divide-y divide-border">
              {d.tests.map((t) => {
                const m = t.metrics as { netProfit: number; profitFactor: number | null; trades: number; maxDrawdownPct: number; expectancyR: number | null };
                return (
                  <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
                    <Link href={`/trading/estrategias/pruebas/${t.id}`} className="font-medium text-text hover:underline">
                      v{t.version} · {label.get(t.instrument) ?? t.instrument} · {TF_LABEL[t.tf as TfKey] ?? t.tf}
                    </Link>
                    {t.hasValidation ? <Badge tone="info">Con validación</Badge> : null}
                    <span className="ml-auto">
                      <Money v={m.netProfit} /> · PF {fmtNum(m.profitFactor)} · {m.trades} op. · caída {fmtNum(m.maxDrawdownPct, 1)} %
                    </span>
                    <span className="w-full text-[12px] text-text-muted">
                      {fmtAt(t.fromTs)} a {fmtAt(t.toTs)} · probada {fmtAt(t.createdAt)}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-text-muted">Todavía no la probaste.</p>
          )}
        </BlockCard>

        <BlockCard icon={<GitBranch />} title={`Versiones (${d.versions.length})`} className="lg:col-span-2">
          <ul className="mb-4 flex flex-col divide-y divide-border text-[13px]">
            {d.versions.map((v) => (
              <li key={v.id} className="py-2">
                <details>
                  <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-2">
                    <span className="font-medium text-text">Versión {v.version}</span>
                    {v.version === s.currentVersion ? <Badge tone="accent">Actual</Badge> : null}
                    <span className="text-text-muted">
                      {fmtAt(v.createdAt)}
                      {v.note ? ` · ${v.note}` : ""}
                    </span>
                  </summary>
                  <div className="pb-2">
                    <SpecSummary s={v.spec as unknown as StrategySpec} />
                  </div>
                </details>
              </li>
            ))}
          </ul>
          {spec ? (
            <details>
              <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-accent">Editar reglas (crea una versión nueva)</summary>
              <div className="mt-3">
                <NewVersionForm id={s.id} spec={spec} />
              </div>
            </details>
          ) : null}
          <p className="mt-2 text-[12px] text-text-muted">Las versiones anteriores no se modifican nunca: se pueden comparar y volver a probar.</p>
        </BlockCard>
      </div>
    </div>
  );
}
