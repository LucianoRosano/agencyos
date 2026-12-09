import { MARKET_STATE_LABEL } from "@agencyos/core/trading/sessions";
import { instrumentsFor, listWatchlists, quotes } from "@agencyos/modules/trading/queries";
import { BlockCard, cn, EmptyState } from "@agencyos/ui";
import { ListPlus, ListTree } from "lucide-react";
import Link from "next/link";
import { quoteWhen, terminalHref } from "@/components/trading/bits";
import { fmtCompact, fmtNum, fmtPctF, providerLabel, toneF } from "@/components/trading/fmt";
import { TradingHeader } from "@/components/trading/header";
import { AddToListForm, CreateWatchlistForm, RemoveFromListButton, RenameWatchlistForm, SuggestedListsButton, WatchNote } from "@/components/trading/lists";
import { tradingCtx } from "@/components/trading/server";
import { TrashButton } from "@/components/trading/trading-buttons";

export const metadata = { title: "Listas de seguimiento" };

export default async function ListsPage() {
  const ctx = await tradingCtx();
  const [lists, metas] = await Promise.all([listWatchlists(ctx), instrumentsFor(ctx)]);
  const keys = [...new Set(lists.flatMap((l) => l.items.map((i) => i.instrument)))].slice(0, 60);
  const qs = await quotes(ctx, keys);
  const q = new Map(qs.map((x) => [x.key, x]));
  const label = new Map(metas.map((m) => [m.key, m.label]));
  const options = metas.map((m) => ({ key: m.key, label: m.label, group: m.group }));
  return (
    <div className="mx-auto max-w-[1400px]">
      <TradingHeader
        active="listas"
        title="Listas de seguimiento"
        description="Las mismas listas aparecen en el terminal y en el Panel. Cada precio dice de qué proveedor sale y de cuándo es."
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <BlockCard icon={<ListPlus />} title="Nueva lista" className="lg:col-span-2">
          <div className="flex flex-col gap-3">
            <CreateWatchlistForm />
            <div className="flex flex-wrap items-center gap-3">
              <SuggestedListsButton />
              <span className="text-[12px] text-text-muted">Forex principales, índices, materias primas y cripto, con los activos que tienen datos.</span>
            </div>
          </div>
        </BlockCard>

        {lists.length ? (
          lists.map((l) => (
            <BlockCard
              key={l.id}
              icon={<ListTree />}
              title={`${l.name} (${l.items.length})`}
              action={<TrashButton type="trading_watchlist" id={l.id} what={`la lista ${l.name}`} compact />}
            >
              {l.items.length ? (
                <ul className="mb-4 flex flex-col divide-y divide-border">
                  {l.items.map((it) => {
                    const x = q.get(it.instrument);
                    const name = label.get(it.instrument) ?? it.instrument;
                    return (
                      <li key={it.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                        <Link href={terminalHref(it.instrument)} className="min-w-0 flex-1 truncate text-sm font-medium text-text hover:underline">
                          {name}
                        </Link>
                        <span className="font-mono text-sm tabular-nums text-text">{fmtNum(x?.last, x?.decimals ?? 2)}</span>
                        <span className={cn("w-20 text-right font-mono text-[13px] tabular-nums", toneF(x?.changePct))}>{fmtPctF(x?.changePct)}</span>
                        <span className="hidden w-24 text-right font-mono text-[12px] tabular-nums text-text-muted sm:inline">
                          {x?.change == null ? "—" : `${x.change > 0 ? "+" : ""}${fmtNum(x.change, x.decimals)}`}
                        </span>
                        <RemoveFromListButton id={l.id} instrument={it.instrument} label={name} />
                        <span className="w-full text-[11px] text-text-muted">
                          {x ? (
                            <>
                              {providerLabel(x.provider)} · {x.delay} · {quoteWhen(x)}
                              {x.state ? ` · ${MARKET_STATE_LABEL[x.state]}` : ""}
                              {x.bid != null && x.ask != null ? ` · compra ${fmtNum(x.bid, x.decimals)} / venta ${fmtNum(x.ask, x.decimals)}` : ""}
                              {x.spread != null ? ` · spread ${fmtNum(x.spread, x.decimals)}` : ""}
                              {x.volume != null ? ` · vol. ${fmtCompact(x.volume)}` : ""}
                              {x.error ? <span className="text-danger"> · sin datos: {x.error}</span> : null}
                            </>
                          ) : (
                            "Sin cotización"
                          )}
                        </span>
                        <WatchNote id={l.id} instrument={it.instrument} note={it.note} />
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="mb-4 text-sm text-text-muted">Lista vacía. Agregá activos abajo o desde el terminal.</p>
              )}
              <div className="flex flex-col gap-3">
                <AddToListForm id={l.id} options={options} existing={l.items.map((i) => i.instrument)} />
                <details>
                  <summary className="flex min-h-11 cursor-pointer items-center text-[13px] text-accent">Renombrar</summary>
                  <RenameWatchlistForm id={l.id} name={l.name} />
                </details>
              </div>
            </BlockCard>
          ))
        ) : (
          <BlockCard icon={<ListTree />} title="Tus listas" className="lg:col-span-2">
            <EmptyState compact icon={<ListTree />} title="Todavía no tenés listas" description="Creá una o empezá con las sugeridas." />
          </BlockCard>
        )}
      </div>
    </div>
  );
}
