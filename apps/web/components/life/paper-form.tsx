"use client";

import { L, PERSONAL_REMINDER_KINDS } from "@agencyos/core";
import { Button, Sheet } from "@agencyos/ui";
import { type ReactNode, useState } from "react";
import { createPaperAction, renewPaperAction } from "@/app/(app)/vida/actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { SelectField, TextAreaField, TextField } from "@/components/fields";
import { Trigger } from "./form-bits";
import type { PaperPreset } from "./presets";

export function PaperSheet({ trigger, preset }: { trigger?: ReactNode; preset?: PaperPreset }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title={preset ? `Agregar: ${preset.title}` : "Nuevo papel o vencimiento"}
      description="Documentos, auto, salud, casa e impuestos: te avisamos antes de que venza."
      trigger={trigger ?? <Trigger>Agregar papel</Trigger>}
    >
      <ActionForm action={createPaperAction} successMessage="Papel agregado: te avisamos antes" onSuccess={() => setOpen(false)}>
        <TextField label="¿Qué vence?" name="title" required maxLength={200} defaultValue={preset?.title ?? ""} placeholder="Ej.: Pasaporte, VTV del Gol" />
        <div className="grid gap-3 md:grid-cols-2">
          <SelectField
            label="Tipo"
            name="kind"
            defaultValue={preset?.kind ?? "id_doc"}
            options={PERSONAL_REMINDER_KINDS.map((k) => ({ value: k, label: L.reminderKind[k] }))}
          />
          <TextField label="Vence el" name="dueDate" type="date" required />
          <SelectField
            label="Avisarme"
            name="notifyDaysBefore"
            defaultValue={String(preset?.notify ?? 30)}
            options={[7, 15, 30, 45, 60, 90, 120].map((d) => ({ value: String(d), label: `${d} días antes` }))}
          />
          <SelectField
            label="¿Se repite?"
            name="recurMonths"
            defaultValue={preset?.months ? String(preset.months) : ""}
            placeholder="No (lo renuevo y pongo la fecha nueva)"
            options={[
              { value: "1", label: "Todos los meses" },
              { value: "6", label: "Cada 6 meses" },
              { value: "12", label: "Todos los años" },
            ]}
          />
        </div>
        <TextAreaField
          label="Cómo se renueva (opcional)"
          name="notesMd"
          maxLength={5000}
          rows={3}
          placeholder="Turno en…, qué llevar, número de póliza, a quién llamar"
        />
        <SubmitButton>Agregar</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

export function RenewPaperSheet({ id, title }: { id: string; title: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title={`Renovaste: ${title}`}
      description="Poné la nueva fecha de vencimiento y te volvemos a avisar antes."
      trigger={
        <Button variant="secondary" size="sm">
          Lo renové
        </Button>
      }
    >
      <ActionForm action={renewPaperAction.bind(null, id)} successMessage="Listo: quedó la nueva fecha" onSuccess={() => setOpen(false)}>
        <TextField label="Nueva fecha de vencimiento" name="dueDate" type="date" required />
        <SubmitButton>Guardar</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}
