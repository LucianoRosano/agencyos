"use client";

import { LIFE_AREAS, LP } from "@agencyos/core";
import { Sheet } from "@agencyos/ui";
import { type ReactNode, useState } from "react";
import { saveCheckAction } from "@/app/(app)/vida/actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { SelectField, TextAreaField } from "@/components/fields";

import { Trigger } from "./form-bits";

export function WheelSheet({ scores, trigger, month }: { scores?: Record<string, number>; trigger?: ReactNode; month: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      wide
      title="¿Cómo estás en cada área?"
      description="Del 1 (muy mal) al 10 (excelente). Sin pensarlo mucho: lo primero que sientas. Una vez por mes."
      trigger={trigger ?? <Trigger>Puntuar este mes</Trigger>}
    >
      <ActionForm action={saveCheckAction} successMessage="Rueda guardada" onSuccess={() => setOpen(false)}>
        <input type="hidden" name="month" value={month} />
        <div className="grid gap-3 md:grid-cols-2">
          {LIFE_AREAS.map((a) => (
            <SelectField
              key={a}
              label={LP.lifeArea[a]}
              name={a}
              required
              defaultValue={scores?.[a] ? String(scores[a]) : ""}
              placeholder="Elegí"
              options={Array.from({ length: 10 }, (_, i) => ({ value: String(10 - i), label: String(10 - i) }))}
            />
          ))}
        </div>
        <TextAreaField label="Una nota para vos (opcional)" name="note" maxLength={1000} rows={2} placeholder="Qué querés cambiar este mes" />
        <SubmitButton>Guardar</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}
