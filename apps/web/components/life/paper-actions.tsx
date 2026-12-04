"use client";

import { Button } from "@agencyos/ui";
import { Check, Trash2, Undo2 } from "lucide-react";
import { completePaperAction, deletePaperAction, reopenPaperAction, restorePaperAction } from "@/app/(app)/vida/actions";
import { useAction } from "@/components/use-action";

export function PaperActions({ id, title, recurring, done }: { id: string; title: string; recurring: boolean; done?: boolean }) {
  const { exec } = useAction();
  if (done)
    return (
      <Button variant="ghost" size="sm" onClick={() => exec(() => reopenPaperAction(id), { success: "Vuelve a estar pendiente" })}>
        <Undo2 className="size-4" aria-hidden />
        Reabrir
      </Button>
    );
  return (
    <>
      {recurring ? (
        <Button variant="secondary" size="sm" onClick={() => exec(() => completePaperAction(id), { success: "Hecho: quedó agendado el próximo" })}>
          <Check className="size-4" aria-hidden />
          Hecho
        </Button>
      ) : null}
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Mandar «${title}» a la papelera`}
        onClick={() =>
          confirm(`¿Mandar «${title}» a la papelera?`) && exec(() => deletePaperAction(id), { success: "En la papelera", undo: () => restorePaperAction(id) })
        }
      >
        <Trash2 className="size-4" aria-hidden />
      </Button>
    </>
  );
}
