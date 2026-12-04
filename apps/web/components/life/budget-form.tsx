"use client";
import { Sheet } from "@agencyos/ui";
import { type ReactNode, useState } from "react";
import { setBudgetAction } from "@/app/(app)/vida/actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { SelectField, TextField } from "@/components/fields";

import { Trigger, typed } from "./form-bits";

export function BudgetSheet({
  categories,
  trigger,
  categoryId,
  amount,
  currency,
}: {
  categories: { id: string; name: string; ledger: string }[];
  trigger?: ReactNode;
  categoryId?: string;
  amount?: string;
  currency?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title={categoryId && amount ? "Cambiar tope" : "Ponerle tope a un gasto"}
      description="Cuánto querés gastar por mes en una categoría. Te avisamos al 80 % y al pasarte."
      trigger={trigger ?? <Trigger>Ponerle tope a un gasto</Trigger>}
    >
      <ActionForm action={setBudgetAction} successMessage="Tope guardado" onSuccess={() => setOpen(false)}>
        <SelectField
          label="Categoría de gasto"
          name="categoryId"
          defaultValue={categoryId ?? ""}
          placeholder="Elegí una"
          required
          options={categories.map((c) => ({ value: c.id, label: c.ledger ? `${c.name} · ${c.ledger}` : c.name }))}
        />
        <div className="grid grid-cols-[1fr_120px] gap-3">
          <TextField label="Tope por mes" name="amount" inputMode="decimal" required defaultValue={amount ? typed(amount) : ""} placeholder="150.000" />
          <SelectField
            label="Moneda"
            name="currency"
            defaultValue={currency ?? "ARS"}
            options={[
              { value: "ARS", label: "Pesos" },
              { value: "USD", label: "Dólares" },
            ]}
          />
        </div>
        <SubmitButton>Guardar</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}
