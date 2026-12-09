import { CHALLENGE_BY_KEY, LEVEL_LABEL } from "@agencyos/core/trading/academy";
import type { TfKey } from "@agencyos/core/trading/candles";
import { instrumentMeta } from "@agencyos/modules/trading/data";
import { replayView } from "@agencyos/modules/trading/sim";
import { Badge, BlockCard } from "@agencyos/ui";
import { CheckCircle2, Flag, ListChecks, XCircle } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Money, SIDE_LABEL_SHORT, Stat } from "@/components/trading/bits";
import { fmtAt, fmtNum } from "@/components/trading/fmt";
import { TradingHeader } from "@/components/trading/header";
import { ReplayPlayer } from "@/components/trading/replay";
import { tradingCtx } from "@/components/trading/server";

export const metadata = { title: "Repaso" };

type Summary = {
  trades: number;
  closed: number;
  net: number;
  returnPct: number;
  maxDrawdownPct: number;
  winRate: number | null;
  avgR: number | null;
  withoutStop: number;
  planRate: number | null;
};
type ChallengeOut = { name: string; passed: boolean; summary: string; criteria: { label: string; ok: boolean; detail: string }[] };

export default async function ReplayPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await tradingCtx();
  const { id } = await params;
  const v = await replayView(ctx, id).catch(() => null);
  if (!v) notFound();
  const meta = await instrumentMeta(v.replay.instrument, ctx.workspaceId);
  if (!meta) notFound();
  const done = v.replay.status === "terminada";
  const challenge = v.replay.challenge ? CHALLENGE_BY_KEY.get(v.replay.challenge) : undefined;
  const result = (v.replay.result ?? null) as { summary?: Summary; challenge?: ChallengeOut | null } | null;
  const trades = v.trades.map((t) => ({
    id: t.id,
    side: t.side as "long" | "short",
    openedAt: t.openedAt.getTime(),
    closedAt: t.closedAt?.getTime() ?? null,
    entry: t.entry,
    exit: t.exit,
    stop: t.stop,
    target: t.target,
    qty: t.qty,
    pnl: t.pnl == null ? null : Number(t.pnl) - Number(t.fees),
    r: t.r,
    status: t.status,
  }));
  return (
    <div className="mx-auto max-w-[1400px]">
      <TradingHeader
        active="repaso"
        title={`Repaso · ${meta.label}`}
        description={
          <>
            Velas de {meta.label} hasta el momento simulado; el resto queda oculto.{" "}
            <Link href="/trading/repaso" className="underline">
              Volver a los repasos
            </Link>
          </>
        }
      />
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3 rounded-[var(--radius-card)] border border-border bg-surface p-4 sm:grid-cols-4">
          <Stat label="Capital inicial" value={fmtNum(Number(v.account?.initialCapital ?? 0))} />
          <Stat label="Saldo" value={fmtNum(v.state?.balance ?? Number(v.account?.initialCapital ?? 0))} />
          <Stat label="Realizado" value={<Money v={v.state?.realized ?? 0} />} />
          <Stat label="Operaciones" value={fmtNum(v.trades.length, 0)} />
        </div>

        {challenge ? (
          <BlockCard icon={<Flag />} title={`Desafío: ${challenge.name}`}>
            <div className="flex flex-col gap-2 text-[13px]">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="accent">{LEVEL_LABEL[challenge.level]}</Badge>
                <span className="text-text">{challenge.goal}</span>
              </div>
              <ul className="list-disc pl-5 text-text-muted">
                {challenge.rules.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </div>
          </BlockCard>
        ) : null}

        <ReplayPlayer
          id={v.replay.id}
          label={meta.label}
          tf={v.replay.tf as TfKey}
          candles={v.candles}
          decimals={meta.decimals}
          hasVolume={meta.hasVolume}
          hasRange={meta.hasRange}
          trades={trades}
          pendingOrders={v.orders.map((o) => ({ id: o.id, side: o.side, type: o.type, qty: o.qty, price: o.price }))}
          allowBack={v.replay.allowBack}
          left={v.left}
          done={done}
        />

        {done && result ? (
          <BlockCard icon={<ListChecks />} title="Resultado">
            {result.summary ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Stat label="Neto" value={<Money v={result.summary.net} />} />
                <Stat label="Rendimiento" value={`${fmtNum(result.summary.returnPct)} %`} />
                <Stat label="Caída máxima" value={`${fmtNum(result.summary.maxDrawdownPct)} %`} />
                <Stat label="Aciertos" value={result.summary.winRate == null ? "—" : `${fmtNum(result.summary.winRate, 0)} %`} />
                <Stat label="R promedio" value={result.summary.avgR == null ? "—" : fmtNum(result.summary.avgR)} />
                <Stat label="Sin stop" value={fmtNum(result.summary.withoutStop, 0)} />
                <Stat label="Siguió el plan" value={result.summary.planRate == null ? "Sin marcar" : `${fmtNum(result.summary.planRate, 0)} %`} />
                <Stat label="Cerradas" value={`${fmtNum(result.summary.closed, 0)} de ${fmtNum(result.summary.trades, 0)}`} />
              </div>
            ) : null}
            {result.challenge ? (
              <div className="mt-4 flex flex-col gap-2">
                <p className="flex items-center gap-2 text-sm font-medium text-text">
                  {result.challenge.passed ? (
                    <CheckCircle2 className="size-4 text-success" aria-hidden />
                  ) : (
                    <XCircle className="size-4 text-danger" aria-hidden />
                  )}
                  {result.challenge.name}: {result.challenge.summary}
                </p>
                <ul className="flex flex-col gap-1 text-[13px]">
                  {result.challenge.criteria.map((c) => (
                    <li key={c.label} className="flex flex-wrap gap-2">
                      <span className={c.ok ? "text-success" : "text-danger"}>{c.ok ? "Cumplido" : "No cumplido"}</span>
                      <span className="text-text">{c.label}</span>
                      <span className="text-text-muted">{c.detail}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <p className="mt-3 text-[12px] text-text-muted">
              Las operaciones quedan en el{" "}
              <Link href="/trading/diario?f=replay" className="underline">
                diario
              </Link>
              , separadas de papel y de las reales. Se mide el proceso (riesgo, stop, plan), no solo la ganancia.
            </p>
          </BlockCard>
        ) : null}

        {v.trades.length ? (
          <BlockCard icon={<ListChecks />} title="Operaciones del repaso">
            <ul className="flex flex-col gap-2 text-[13px]">
              {trades.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center gap-2 rounded-[var(--radius-control)] border border-border p-2">
                  <span className="font-medium text-text">{SIDE_LABEL_SHORT[t.side]}</span>
                  <span className="font-mono tabular-nums">
                    {fmtNum(t.qty)} @ {fmtNum(t.entry, meta.decimals)}
                    {t.exit != null ? ` → ${fmtNum(t.exit, meta.decimals)}` : ""}
                  </span>
                  <span className="text-text-muted">{fmtAt(t.openedAt)}</span>
                  <span className="ml-auto">
                    {t.status === "abierta" ? <Badge tone="info">Abierta</Badge> : <Money v={t.pnl} />}
                    {t.r != null ? <span className="ml-2 font-mono text-text-muted">{fmtNum(t.r)} R</span> : null}
                  </span>
                </li>
              ))}
            </ul>
          </BlockCard>
        ) : null}
      </div>
    </div>
  );
}
