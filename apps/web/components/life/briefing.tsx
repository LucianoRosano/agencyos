import type { BriefingItem } from "@agencyos/core/lifeintel";
import { BlockCard } from "@agencyos/ui";
import { Compass, HeartPulse, House, Mountain, Sun } from "lucide-react";
import Link from "next/link";

const ICON = {
  health: HeartPulse,
  experiences: Mountain,
  home: House,
  opportunity: Compass,
} as const;

/** Mi día → lo de fuera del trabajo para tener a la vista hoy. Solo se muestra si hay algo. */
export function BriefingBlock({ items }: { items: BriefingItem[] }) {
  if (!items.length) return null;
  return (
    <BlockCard icon={<Sun />} title="Fuera del trabajo">
      <ul className="flex flex-col divide-y divide-border">
        {items.map((x) => {
          const Icon = ICON[x.domain as keyof typeof ICON] ?? Compass;
          return (
            <li key={x.key} className="flex items-start gap-3 py-2 first:pt-0 last:pb-0">
              <Icon className="mt-0.5 size-4 shrink-0 text-text-muted" aria-hidden />
              <div className="min-w-0 flex-1">
                <Link href={x.href} className="inline-flex min-h-6 items-center text-[14px] font-medium hover:text-accent">
                  {x.text}
                </Link>
                <p className="text-[12px] text-text-muted">{x.detail}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </BlockCard>
  );
}
