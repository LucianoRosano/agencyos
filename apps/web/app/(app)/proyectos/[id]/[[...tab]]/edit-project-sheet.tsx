"use client";

import { L } from "@agencyos/core";
import { Button, Sheet } from "@agencyos/ui";
import { Pencil } from "lucide-react";
import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { SelectField, TextAreaField, TextField } from "@/components/fields";
import { updateProjectAction } from "../../actions";

type Opt = { value: string; label: string };
const opts = (m: Record<string, string>) => Object.entries(m).map(([value, label]) => ({ value, label }));

export function EditProjectSheet({
  id,
  spaces,
  clients,
  defaults,
}: {
  id: string;
  spaces: Opt[];
  clients: Opt[];
  defaults: Record<string, string | number | null>;
}) {
  const [open, setOpen] = useState(false);
  const v = (k: string) => (defaults[k] === null || defaults[k] === undefined ? "" : String(defaults[k]));
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title="Editar proyecto"
      wide
      trigger={
        <Button variant="secondary">
          <Pencil className="size-4" /> Editar
        </Button>
      }
    >
      <ActionForm action={updateProjectAction.bind(null, id)} successMessage="Proyecto actualizado" onSuccess={() => setOpen(false)}>
        <TextField label="Nombre" name="name" required defaultValue={v("name")} />
        <div className="grid gap-4 md:grid-cols-2">
          <SelectField label="Estado" name="status" defaultValue={v("status")} options={opts(L.projectStatus)} />
          <SelectField label="Tipo" name="kind" defaultValue={v("kind")} options={opts(L.projectKind)} />
          <SelectField label="Cliente" name="clientId" defaultValue={v("clientId")} placeholder="Sin cliente" options={clients} />
          <SelectField label="Espacio" name="spaceId" defaultValue={v("spaceId")} options={spaces} />
          <SelectField
            label="Prioridad"
            name="priority"
            defaultValue={v("priority")}
            options={[1, 2, 3, 4].map((p) => ({ value: String(p), label: L.priority[p] ?? "" }))}
          />
          <TextField label="Inicio" name="startDate" type="date" defaultValue={v("startDate")} />
          <TextField label="Fecha objetivo" name="targetDate" type="date" defaultValue={v("targetDate")} />
          <TextField label="Entrega real" name="deliveredDate" type="date" defaultValue={v("deliveredDate")} />
        </div>
        <TextField label="Objetivo en una frase" name="goal" defaultValue={v("goal")} maxLength={300} />
        <TextField label="Siguiente acción" name="nextAction" defaultValue={v("nextAction")} hint="Obligatoria si está en curso." />
        <TextAreaField label="Definición de terminado" name="definitionOfDone" defaultValue={v("definitionOfDone")} rows={3} />
        <TextAreaField label="Notas (Markdown)" name="notesMd" defaultValue={v("notesMd")} rows={8} className="font-mono" />
        <div className="flex justify-end">
          <SubmitButton>Guardar</SubmitButton>
        </div>
      </ActionForm>
    </Sheet>
  );
}
