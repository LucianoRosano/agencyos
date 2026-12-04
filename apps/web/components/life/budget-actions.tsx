"use client";

import { Button } from "@agencyos/ui";
import { Trash2 } from "lucide-react";
import { deleteBudgetAction, restoreBudgetAction } from "@/app/(app)/vida/actions";
import { useAction } from "@/components/use-action";

export function BudgetDelete({ id, category }: { id: string; category: string }) {
  const { exec } = useAction();
  return (
    <Button
      variant="ghost"
      size="sm"
      aria-label={`Quitar el tope de ${category}`}
      onClick={() =>
        confirm(`¿Quitar el tope de «${category}»?`) && exec(() => deleteBudgetAction(id), { success: "Tope quitado", undo: () => restoreBudgetAction(id) })
      }
    >
      <Trash2 className="size-4" aria-hidden />
    </Button>
  );
}
