"use client";

import type { Result } from "@agencyos/core";
import { Button } from "@agencyos/ui";
import { Bookmark, Eye } from "lucide-react";
import { useRouter } from "next/navigation";
import { saveFromSearchAction, saveStrategyAction } from "@/app/(app)/inversiones/estrategias/actions";
import { useAction } from "@/components/use-action";

function Buttons({ save }: { save: (following: boolean) => Promise<Result<unknown>> }) {
  const { pending, exec } = useAction();
  const router = useRouter();
  const go = (following: boolean) =>
    exec(() => save(following), {
      success: following ? "Guardada: te avisamos cuando diga comprar o vender" : "Estrategia guardada",
      onDone: (row) => {
        const id = (row as { id?: string } | null)?.id;
        if (id) router.push(`/inversiones/estrategias/${id}`);
      },
    });
  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      <Button variant="primary" loading={pending} onClick={() => go(true)}>
        <Eye className="size-4" aria-hidden /> Guardar y seguir
      </Button>
      <Button variant="secondary" disabled={pending} onClick={() => go(false)}>
        <Bookmark className="size-4" aria-hidden /> Solo guardar
      </Button>
    </div>
  );
}

/** Guardar una candidata de una búsqueda. */
export function SaveCandidate({ searchId, index }: { searchId: string; index: number }) {
  return <Buttons save={(following) => saveFromSearchAction(searchId, index, following)} />;
}

/** Guardar unas reglas probadas (plantilla o armadas a mano). */
export function SaveRules(props: { name?: string; symbol: string; unit: string; costPct: string; rules: string; origin: "plantilla" | "manual" | "busqueda" }) {
  return <Buttons save={(following) => saveStrategyAction({ ...props, following })} />;
}
