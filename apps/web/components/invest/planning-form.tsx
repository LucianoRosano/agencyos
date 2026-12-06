"use client";

import { setPlanningAction } from "@/app/(app)/inversiones/actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { TextField } from "@/components/fields";

export type PlanningField = { name: string; label: string; value: number | null; hint?: string; placeholder?: string };

/** Formulario chico de tus reglas (riesgo por operación, tope, gasto mensual, tasa de retiro…). */
export function PlanningForm({ fields, submit = "Guardar" }: { fields: PlanningField[]; submit?: string }) {
  return (
    <ActionForm action={setPlanningAction} successMessage="Guardado">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {fields.map((f) => (
          <TextField
            key={f.name}
            label={f.label}
            name={f.name}
            hint={f.hint}
            inputMode="decimal"
            autoComplete="off"
            placeholder={f.placeholder}
            defaultValue={f.value === null ? "" : String(f.value).replace(".", ",")}
          />
        ))}
      </div>
      <div className="flex justify-end">
        <SubmitButton>{submit}</SubmitButton>
      </div>
    </ActionForm>
  );
}
