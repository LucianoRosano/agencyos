"use client";

import { Button } from "@agencyos/ui";
import { Save, Trash2 } from "lucide-react";
import { deleteSimulationAction, restoreSimulationAction, saveSimulationAction } from "@/app/(app)/central/simulador/actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { TextAreaField, TextField } from "@/components/fields";
import { useAction } from "@/components/use-action";

/** Guarda en el historial la simulación que se está viendo (con los mismos datos del formulario). */
export function SaveSimulationForm({ values }: { values: Record<string, string> }) {
  return (
    <ActionForm action={saveSimulationAction} successMessage="Simulación guardada" redirectTo={(d) => `/central/simulador/${(d as { id: string }).id}`}>
      {Object.entries(values).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <TextField label="Nombre" name="name" required maxLength={120} placeholder="Ej.: Subir 10 % los precios" />
        <TextAreaField label="Notas (opcional)" name="notes" rows={1} maxLength={2000} />
      </div>
      <SubmitButton variant="secondary">
        <Save className="size-4" aria-hidden />
        Guardar para comparar
      </SubmitButton>
    </ActionForm>
  );
}

export function SimulationTrash({ id, name }: { id: string; name: string }) {
  const { exec } = useAction();
  return (
    <Button
      variant="ghost"
      size="sm"
      aria-label={`Mandar la simulación «${name}» a la papelera`}
      onClick={() =>
        confirm(`¿Mandar la simulación «${name}» a la papelera?`) &&
        exec(() => deleteSimulationAction(id), {
          success: "Simulación en la papelera",
          undo: () => restoreSimulationAction(id),
          redirectTo: "/central/simulador",
        })
      }
    >
      <Trash2 className="size-4" aria-hidden />
      Papelera
    </Button>
  );
}
