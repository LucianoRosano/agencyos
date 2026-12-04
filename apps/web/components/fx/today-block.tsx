import type { FxToday } from "@agencyos/modules/fx/queries";
import { BlockCard } from "@agencyos/ui";
import { DollarSign } from "lucide-react";
import Link from "next/link";
import { arrow, ars, pct } from "./format";

/** Bloque de Hoy: los dólares que más importan y la brecha. */
export function FxTodayBlock({ fx }: { fx: FxToday }) {
  return (
    <BlockCard
      icon={<DollarSign />}
      title="Dólar"
      action={
        <Link href="/divisas" className="inline-flex min-h-11 items-center text-[13px] text-accent hover:underline md:min-h-0">
          Qué conviene
        </Link>
      }
    >
      <ul className="grid grid-cols-2 gap-2">
        {fx.items.map((i) => (
          <li key={i.key}>
            <Link href={`/divisas/dolar/${i.slug}`} className="flex flex-col rounded-[var(--radius-control)] bg-surface-2 px-3 py-2 hover:bg-surface-2/70">
              <span className="text-[11px] text-text-muted">{i.name}</span>
              <span className="font-mono text-[15px] font-medium tabular-nums">{ars(i.sell)}</span>
              <span className="font-mono text-[11px] tabular-nums text-text-muted">
                <span aria-hidden>{arrow(i.d1)}</span> {pct(i.d1, { sign: true })}
                <span className="sr-only"> en el día</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {fx.gap !== null ? <p className="mt-2 text-[12px] text-text-muted">Brecha MEP–oficial: {pct(fx.gap, { sign: true })}</p> : null}
    </BlockCard>
  );
}
