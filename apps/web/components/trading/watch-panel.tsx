"use client";

import type { Result } from "@agencyos/core";
import { Button, cn, Select } from "@agencyos/ui";
import { NotebookPen, Plus, X } from "lucide-react";
import { useEffect, useState } from "react";
import { addToWatchlistAction, quotesAction, removeFromWatchlistAction, setWatchNoteAction } from "@/app/(app)/trading/actions";
import { useAction } from "@/components/use-action";
import { fmtAt, fmtCompact, fmtNum, fmtPctF, toneF } from "./fmt";
import type { InstrumentOption } from "./terminal";

export type WatchList = { id: string; name: string; items: { instrument: string; note: string | null }[] };
export type QuoteRow = {
  key: string;
  label: string;
  last: number | null;
  changePct: number | null;
  change: number | null;
  changeBasis: string;
  bid: number | null;
  ask: number | null;
  spread: number | null;
  volume: number | null;
  at: number | null;
  decimals: number;
  state: string | null;
  provider: string;
  priceType: string;
  error: string | null;
  stale: boolean;
};

const STATE: Record<string, string> = { abierto: "Abierto", cerrado: "Cerrado", pausa: "Pausa" };

/** Listas de seguimiento con cotización, variación, bid/ask y spread cuando la fuente los da, y notas por activo. */
export function WatchPanel({
  lists,
  activeKey,
  onPick,
  options,
}: {
  lists: WatchList[];
  activeKey: string | null;
  onPick: (k: string) => void;
  options: InstrumentOption[];
}) {
  const [all, setAll] = useState(lists);
  const [listId, setListId] = useState(lists[0]?.id ?? "");
  const [quotes, setQuotes] = useState<Record<string, QuoteRow>>({});
  const { exec } = useAction();
  const list = all.find((l) => l.id === listId) ?? null;
  const keys = list?.items.map((i) => i.instrument) ?? [];
  const keyStr = keys.join(",");

  useEffect(() => {
    if (!keyStr) return;
    let alive = true;
    const load = () =>
      (quotesAction(keyStr.split(",")) as Promise<Result<QuoteRow[]>>).then((r) => {
        if (alive && r.ok) setQuotes((q) => ({ ...q, ...Object.fromEntries(r.data.map((x) => [x.key, x])) }));
      });
    void load();
    const t = setInterval(() => document.visibilityState === "visible" && void load(), 30_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [keyStr]);

  if (!all.length)
    return (
      <p className="rounded-[var(--radius-card)] border border-border bg-surface p-3 text-sm text-text-muted">
        No tenés listas todavía. Creálas en{" "}
        <a className="underline" href="/trading/listas">
          Listas
        </a>
        .
      </p>
    );

  const patch = (fn: (l: WatchList) => WatchList) => setAll((a) => a.map((l) => (l.id === listId ? fn(l) : l)));
  return (
    <div className="flex flex-col gap-2 rounded-[var(--radius-card)] border border-border bg-surface p-2">
      <div className="flex items-center gap-2">
        <label htmlFor="wl" className="sr-only">
          Lista
        </label>
        <Select id="wl" value={listId} onChange={(e) => setListId(e.target.value)} className="h-9">
          {all.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name} ({l.items.length})
            </option>
          ))}
        </Select>
        <Button
          size="icon"
          variant="outline"
          aria-label="Agregar el activo del gráfico a esta lista"
          title="Agregar el activo del gráfico"
          disabled={!activeKey || keys.includes(activeKey ?? "")}
          onClick={() =>
            activeKey &&
            exec(() => addToWatchlistAction(listId, activeKey), {
              success: "Agregado a la lista",
              onDone: () => patch((l) => ({ ...l, items: [...l.items, { instrument: activeKey, note: null }] })),
            })
          }
        >
          <Plus className="size-4" aria-hidden />
        </Button>
      </div>
      {list?.items.length ? (
        <ul className="flex flex-col divide-y divide-border">
          {list.items.map((it) => {
            const q = quotes[it.instrument];
            const label = q?.label ?? options.find((o) => o.key === it.instrument)?.label ?? it.instrument;
            return (
              <li key={it.instrument} className={cn("py-1.5", it.instrument === activeKey && "bg-surface-2/60")}>
                <div className="flex items-start gap-1">
                  <button type="button" onClick={() => onPick(it.instrument)} className="min-h-11 min-w-0 flex-1 px-1 text-left">
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-[13px] font-medium">{label}</span>
                      <span className="font-mono text-[13px] tabular-nums">{q ? fmtNum(q.last, q.decimals) : "…"}</span>
                    </span>
                    <span className="flex items-center justify-between gap-2 text-[11px] text-text-muted">
                      <span className="truncate">
                        {q?.state ? `${STATE[q.state] ?? q.state} · ` : ""}
                        {q?.bid != null && q.ask != null
                          ? `${fmtNum(q.bid, q.decimals)} / ${fmtNum(q.ask, q.decimals)} · spread ${fmtNum(q.spread, q.decimals)}`
                          : q
                            ? fmtAt(q.at)
                            : ""}
                      </span>
                      <span className={cn("font-mono tabular-nums", toneF(q?.changePct))} title={q?.changeBasis}>
                        {fmtPctF(q?.changePct)}
                      </span>
                    </span>
                    {q?.volume != null ? <span className="block text-[11px] text-text-faint">Vol. {fmtCompact(q.volume)}</span> : null}
                    {q?.error ? <span className="block text-[11px] text-danger">{q.error}</span> : null}
                    {it.note ? <span className="mt-0.5 block text-[11px] text-text-muted italic">{it.note}</span> : null}
                  </button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Nota de ${label}`}
                    onClick={() => {
                      const note = window.prompt(`Nota para ${label}:`, it.note ?? "");
                      if (note === null) return;
                      exec(() => setWatchNoteAction(listId, it.instrument, note), {
                        onDone: () => patch((l) => ({ ...l, items: l.items.map((x) => (x.instrument === it.instrument ? { ...x, note: note || null } : x)) })),
                      });
                    }}
                  >
                    <NotebookPen className="size-4" aria-hidden />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Quitar ${label} de la lista`}
                    onClick={() =>
                      exec(() => removeFromWatchlistAction(listId, it.instrument), {
                        success: "Quitado de la lista",
                        onDone: () => patch((l) => ({ ...l, items: l.items.filter((x) => x.instrument !== it.instrument) })),
                        undo: async () => {
                          const r = await addToWatchlistAction(listId, it.instrument);
                          if (r.ok) patch((l) => ({ ...l, items: [...l.items, it] }));
                          return r;
                        },
                      })
                    }
                  >
                    <X className="size-4" aria-hidden />
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="p-2 text-[13px] text-text-muted">Lista vacía. Abrí un activo y tocá + para agregarlo.</p>
      )}
      <p className="px-1 text-[11px] text-text-faint">Cripto: en vivo (Binance). Forex e índices: último dato diario publicado, con su fecha.</p>
    </div>
  );
}
