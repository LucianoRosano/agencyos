"use client";

import { History } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { agoText, RECENT_EVENT, type RecentItem, readRecent } from "@/lib/recent";

/** «Seguir donde estabas»: las últimas pantallas abiertas en este dispositivo. Si no hay ninguna, no se muestra. */
export function ContinueWhere({ workspaceId, max = 4 }: { workspaceId: string; max?: number }) {
  const [items, setItems] = useState<RecentItem[]>([]);
  useEffect(() => {
    const load = () => setItems(readRecent(workspaceId).slice(0, max));
    load();
    window.addEventListener(RECENT_EVENT, load);
    window.addEventListener("storage", load);
    return () => {
      window.removeEventListener(RECENT_EVENT, load);
      window.removeEventListener("storage", load);
    };
  }, [workspaceId, max]);
  if (!items.length) return null;
  return (
    <nav aria-label="Seguir donde estabas" className="mt-4 flex flex-col gap-1.5">
      <p className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.04em] text-text-muted">
        <History className="size-3.5" aria-hidden /> Seguir donde estabas
      </p>
      <ul className="flex flex-wrap gap-2">
        {items.map((i) => (
          <li key={i.href} className="min-w-0 max-w-full">
            <Link
              href={i.href}
              className="flex min-h-11 max-w-full items-center gap-2 rounded-[10px] border border-border bg-surface px-3 text-[14px] hover:border-border-strong md:min-h-9 md:text-[13px]"
            >
              <span className="truncate">{i.title}</span>
              <span className="shrink-0 text-[12px] text-text-muted">{agoText(i.at)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
