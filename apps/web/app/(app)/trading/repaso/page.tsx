import { CHALLENGES, LEVEL_LABEL } from "@agencyos/core/trading/academy";
import { instrumentsFor, listReplays } from "@agencyos/modules/trading/queries";
import { Badge, BlockCard, EmptyState } from "@agencyos/ui";
import { History, PlayCircle } from "lucide-react";
import Link from "next/link";
import { fmtAt, fmtNum } from "@/components/trading/fmt";
import { TradingHeader } from "@/components/trading/header";
import { StartReplayForm } from "@/components/trading/replay";
import { tradingCtx } from "@/components/trading/server";

export const metadata = { title: "Repaso del pasado" };

type Summary = { trades: number; net: number; returnPct: number; maxDrawdownPct: number };
type Result = { summary?: Summary; challenge?: { name: string; passed: boolean; summary: string } | null } | null;

export default async function ReplayListPage({ searchParams }: { searchParams: Promise<{ desafio?: string }> }) {
  const ctx = await tradingCtx();
  const sp = await searchParams;
  const [metas, replays] = await Promise.all([instrumentsFor(ctx), listReplays(ctx)]);
  const label = new Map(metas.map((m) => [m.key, m.label]));
  const instruments = metas.filter((m) => m.provider !== "fred" && m.kind !== "macro").map((m) => ({ key: m.key, label: m.label, group: m.group, tfs: m.tfs }));
  const challenges = CHALLENGES.map((c) => ({ key: c.key, name: c.name, level: LEVEL_LABEL[c.level], tfs: c.tfs }));
  const preset = CHALLENGES.some((c) => c.key === sp.desafio) ? sp.desafio : undefined;
  return (
    <div className="mx-auto max-w-[1400px]">
      <TradingHeader
        active="repaso"
        title="Repaso del pasado"
        description="Elegís un activo y una fecha, y las velas aparecen de a una. Lo que pasó después queda oculto, y los indicadores solo usan lo que ya se vio. Dinero ficticio."
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <BlockCard icon={<PlayCircle />} title="Nuevo repaso">
          {instruments.length ? (
            <StartReplayForm instruments={instruments} challenges={challenges} defaultChallenge={preset} />
          ) : (
            <EmptyState
              compact
              icon={<PlayCircle />}
              title="No hay activos con historia"
              description="Sincronizá datos o importá un CSV para poder repasar."
              action={
                <Link href="/trading/datos" className="underline">
                  Ir a Datos
                </Link>
              }
            />
          )}
          <p className="mt-3 text-[12px] text-text-muted">
            Hace falta la serie guardada en esa temporalidad y al menos 50 velas antes de la fecha elegida para tener contexto.
          </p>
        </BlockCard>
        <BlockCard icon={<History />} title="Tus repasos">
          {replays.length ? (
            <ul className="flex flex-col gap-2">
              {replays.map((r) => {
                const res = r.result as Result;
                return (
                  <li key={r.id}>
                    <Link
                      href={`/trading/repaso/${r.id}`}
                      className="flex min-h-11 flex-wrap items-center gap-2 rounded-[var(--radius-control)] border border-border p-3 text-[13px] hover:bg-surface-2"
                    >
                      <span className="font-medium text-text">
                        {label.get(r.instrument) ?? r.instrument} · {r.tf}
                      </span>
                      <Badge tone={r.status === "terminada" ? "neutral" : "info"}>{r.status === "terminada" ? "Terminado" : "En curso"}</Badge>
                      {res?.challenge ? <Badge tone={res.challenge.passed ? "success" : "warning"}>{res.challenge.name}</Badge> : null}
                      <span className="text-text-muted">Desde {fmtAt(r.startTs)}</span>
                      {res?.summary ? (
                        <span className="ml-auto font-mono tabular-nums text-text-muted">
                          {fmtNum(res.summary.trades, 0)} op. · {res.summary.net >= 0 ? "+" : ""}
                          {fmtNum(res.summary.net)}
                        </span>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState compact icon={<History />} title="Todavía no hiciste repasos" description="Empezá uno con el formulario." />
          )}
        </BlockCard>
      </div>
    </div>
  );
}
