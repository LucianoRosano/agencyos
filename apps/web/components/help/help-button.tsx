"use client";

import { CircleHelp } from "lucide-react";
import { usePathname } from "next/navigation";
import { type ComponentType, useCallback, useState } from "react";

type SheetProps = { path: string; enabled: string[]; role: string; onClose: () => void };

/** Botón «?» de la barra: explica la pantalla actual. La hoja y los textos se descargan recién al tocarlo. */
export function HelpButton({ enabled, role, className }: { enabled: string[]; role: string; className?: string }) {
  const path = usePathname();
  const [Sheet, setSheet] = useState<ComponentType<SheetProps> | null>(null);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <button
        type="button"
        aria-label="Ayuda de esta pantalla"
        title="Ayuda de esta pantalla"
        onClick={() =>
          void import("./help-sheet").then((m) => {
            setSheet(() => m.HelpSheet);
            setOpen(true);
          })
        }
        className={`grid size-10 place-items-center rounded-[9px] border border-border bg-surface text-text-muted hover:text-text ${className ?? ""}`}
      >
        <CircleHelp className="size-[18px]" />
      </button>
      {open && Sheet ? <Sheet path={path} enabled={enabled} role={role} onClose={close} /> : null}
    </>
  );
}
