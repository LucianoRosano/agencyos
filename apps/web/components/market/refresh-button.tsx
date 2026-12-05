"use client";

import { Button } from "@agencyos/ui";
import { RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { refreshMarketAction } from "@/app/(app)/inversiones/actions";
import { useAction } from "@/components/use-action";
import { toast } from "@/lib/toast";

/** Baja ahora el historial del mercado (tarda unos segundos). */
export function RefreshMarketButton({ variant = "ghost" }: { variant?: "ghost" | "primary" | "secondary" }) {
  const { pending, exec } = useAction();
  const router = useRouter();
  return (
    <Button
      variant={variant}
      size="sm"
      disabled={pending}
      onClick={() =>
        exec(refreshMarketAction, {
          onDone: (r) => {
            if (r.errors) toast.error(`Se actualizaron ${r.symbols} símbolos; algunas fuentes no respondieron.`);
            else toast.success(`Mercado actualizado (${r.symbols} símbolos).`);
            router.refresh();
          },
        })
      }
    >
      <RefreshCw className={`size-4 ${pending ? "animate-spin" : ""}`} aria-hidden />
      {pending ? "Actualizando…" : "Actualizar mercado"}
    </Button>
  );
}
