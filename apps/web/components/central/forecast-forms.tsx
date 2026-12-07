"use client";

import { Button } from "@agencyos/ui";
import { Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { saveForecastAction } from "@/app/(app)/central/predicciones/actions";
import { useAction } from "@/components/use-action";
import { toast } from "@/lib/toast";

export function SaveForecastButton({ ventureId, subject, horizon }: { ventureId: string; subject: string; horizon: number }) {
  const router = useRouter();
  const { exec, pending } = useAction();
  return (
    <Button
      variant="secondary"
      size="sm"
      loading={pending}
      onClick={() =>
        exec(() => saveForecastAction(ventureId, subject, horizon), {
          onDone: (d) => {
            if (d.saved) toast.success("Guardado: cuando lleguen esos meses vas a ver cuánto acertó");
            else toast.error("No hay datos suficientes para guardar el pronóstico");
            router.refresh();
          },
        })
      }
    >
      <Save className="size-4" aria-hidden />
      Guardar para medir la precisión
    </Button>
  );
}
