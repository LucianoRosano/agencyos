"use client";

import { Button, Sheet } from "@agencyos/ui";
import { Flag } from "lucide-react";
import { useState } from "react";
import { setMonthGoalsAction } from "@/app/(app)/negocio/actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { TextField } from "@/components/fields";

export type GoalValues = { cashArs: string | null; cashUsd: string | null; newClients: number | null; deliveredProjects: number | null };

/** Muestra un monto guardado («3000000.00») como se escribe en Argentina («3.000.000»). */
const asTyped = (v: string | null) => {
  if (!v) return "";
  const [int = "0", dec = "00"] = v.split(".");
  const withDots = int.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return dec === "00" ? withDots : `${withDots},${dec}`;
};

export function GoalsSheet({ month, monthLabel, values, defined }: { month: string; monthLabel: string; values: GoalValues; defined: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title="Metas del mes"
      description={`Para ${monthLabel}. Dejá vacío lo que no quieras medir; el avance se compara con los días hábiles que pasaron (feriados incluidos).`}
      trigger={
        <Button variant={defined ? "ghost" : "secondary"}>
          <Flag className="size-4" /> {defined ? "Cambiar metas" : "Definir metas"}
        </Button>
      }
    >
      <ActionForm action={setMonthGoalsAction} successMessage="Metas guardadas" onSuccess={() => setOpen(false)}>
        <input type="hidden" name="month" value={month} />
        <TextField label="Cobros del mes en ARS" name="cashArs" inputMode="decimal" defaultValue={asTyped(values.cashArs)} placeholder="Ej.: 3.000.000" />
        <TextField label="Cobros del mes en USD" name="cashUsd" inputMode="decimal" defaultValue={asTyped(values.cashUsd)} placeholder="Ej.: 1.500" />
        <div className="grid grid-cols-2 gap-3">
          <TextField label="Clientes nuevos" name="newClients" inputMode="numeric" defaultValue={values.newClients ?? ""} placeholder="Ej.: 2" />
          <TextField
            label="Proyectos entregados"
            name="deliveredProjects"
            inputMode="numeric"
            defaultValue={values.deliveredProjects ?? ""}
            placeholder="Ej.: 3"
          />
        </div>
        <p className="text-[12px] text-text-muted">
          Cobros: ingresos registrados en Finanzas. Clientes nuevos: altas y prospectos que pasaron a activos. Entregados: proyectos con fecha de entrega en el
          mes.
        </p>
        <div className="flex justify-end">
          <SubmitButton>Guardar metas</SubmitButton>
        </div>
      </ActionForm>
    </Sheet>
  );
}
