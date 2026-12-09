import { TF_LABEL, type TfKey } from "@agencyos/core/trading/candles";
import type { ArenaRow } from "@agencyos/core/trading/validation";
import { instrumentsFor, listCompetitions, listStrategies } from "@agencyos/modules/trading/queries";
import { BlockCard, EmptyState } from "@agencyos/ui";
import { History, Swords } from "lucide-react";
import Link from "next/link";
import { ArenaForm } from "@/components/trading/arena-form";
import { fmtAt } from "@/components/trading/fmt";
import { TradingHeader } from "@/components/trading/header";
import { tradingCtx } from "@/components/trading/server";

export const metadata = { title: "Arena de estrategias" };

export default async function ArenaPage() {
  const ctx = await tradingCtx();
  const [list, strategies, metas] = await Promise.all([listCompetitions(ctx), listStrategies(ctx), instrumentsFor(ctx)]);
  const label = new Map(metas.map((m) => [m.key, m.label]));
  const instruments = metas.filter((m) => m.kind !== "macro").map((m) => ({ key: m.key, label: m.label, group: m.group, tfs: m.tfs }));
  const usable = strategies.filter((s) => s.status !== "descartada");
  return (
    <div className="mx-auto max-w-[1400px]">
      <TradingHeader
        active="arena"
        title="Arena de estrategias"
        description="Varias estrategias con exactamente los mismos datos, período, costos y ejecución. Gana la más robusta, no la que más ganó en el pasado."
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <BlockCard icon={<Swords />} title="Nueva competencia">
          {usable.length >= 2 ? (
            <ArenaForm instruments={instruments} strategies={usable.map((s) => ({ id: s.id, name: s.name, version: s.currentVersion }))} />
          ) : (
            <EmptyState
              compact
              icon={<Swords />}
              title="Hacen falta al menos 2 estrategias"
              description="Creá estrategias desde plantillas o con el constructor."
              action={
                <Link href="/trading/estrategias" className="underline">
                  Ir a Estrategias
                </Link>
              }
            />
          )}
        </BlockCard>
        <BlockCard icon={<History />} title={`Competencias (${list.length})`}>
          {list.length ? (
            <ul className="flex flex-col divide-y divide-border">
              {list.map((c) => {
                const rows = (c.results ?? []) as unknown as ArenaRow[];
                const top = rows.find((r) => r.score != null);
                return (
                  <li key={c.id} className="flex flex-col py-2">
                    <Link href={`/trading/arena/${c.id}`} className="font-medium text-text hover:underline">
                      {c.name}
                    </Link>
                    <span className="text-[12px] text-text-muted">
                      {label.get(c.instrument) ?? c.instrument} · {TF_LABEL[c.tf as TfKey] ?? c.tf} · {rows.length} estrategias · {fmtAt(c.createdAt)}
                      {top ? ` · primera: ${top.name} (${top.score})` : ""}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-text-muted">Todavía no hiciste competir estrategias.</p>
          )}
        </BlockCard>
      </div>
    </div>
  );
}
