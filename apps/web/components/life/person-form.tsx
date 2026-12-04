"use client";

import { LP } from "@agencyos/core";
import { Sheet } from "@agencyos/ui";
import { type ReactNode, useState } from "react";
import { createPersonAction, updatePersonAction } from "@/app/(app)/vida/actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { SelectField, TextAreaField, TextField } from "@/components/fields";

import { Trigger } from "./form-bits";

export type PersonFormValues = {
  id: string;
  name: string;
  relation: string;
  birthDay: number | null;
  birthMonth: number | null;
  birthYear: number | null;
  contactEveryDays: number | null;
  phone: string | null;
  email: string | null;
  giftIdeas: string | null;
  notesMd: string | null;
};

const pad = (n: number) => String(n).padStart(2, "0");

export function PersonSheet({ person, trigger }: { person?: PersonFormValues; trigger?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const bd = person?.birthDay && person.birthMonth ? `${pad(person.birthDay)}/${pad(person.birthMonth)}${person.birthYear ? `/${person.birthYear}` : ""}` : "";
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title={person ? `Editar a ${person.name}` : "Agregar una persona"}
      description="Familia y amigos: su cumpleaños y cada cuánto querés hablar."
      trigger={trigger ?? <Trigger>Agregar persona</Trigger>}
    >
      <ActionForm
        action={person ? updatePersonAction.bind(null, person.id) : createPersonAction}
        successMessage={person ? "Guardado" : "Persona agregada"}
        onSuccess={() => setOpen(false)}
      >
        <TextField label="Nombre" name="name" required maxLength={80} defaultValue={person?.name ?? ""} placeholder="Ej.: Mamá, Sofi, Juan" />
        <div className="grid gap-3 md:grid-cols-2">
          <SelectField
            label="Vínculo"
            name="relation"
            defaultValue={person?.relation ?? "friend"}
            options={Object.entries(LP.personRelation).map(([value, label]) => ({ value, label }))}
          />
          <TextField
            label="Cumpleaños (opcional)"
            name="birthday"
            inputMode="numeric"
            defaultValue={bd}
            placeholder="dd/mm o dd/mm/aaaa"
            hint="Con el año te decimos cuántos cumple."
          />
          <SelectField
            label="¿Cada cuánto querés hablar?"
            name="contactEveryDays"
            defaultValue={person?.contactEveryDays ? String(person.contactEveryDays) : ""}
            placeholder="Sin recordatorio"
            options={[
              { value: "3", label: "Cada 3 días" },
              { value: "7", label: "Cada semana" },
              { value: "14", label: "Cada 2 semanas" },
              { value: "30", label: "Cada mes" },
              { value: "90", label: "Cada 3 meses" },
              { value: "180", label: "Cada 6 meses" },
            ]}
          />
          <TextField
            label="Teléfono (opcional)"
            name="phone"
            type="tel"
            inputMode="tel"
            maxLength={30}
            defaultValue={person?.phone ?? ""}
            placeholder="11 2345-6789"
          />
        </div>
        <TextField label="Email (opcional)" name="email" type="email" maxLength={120} defaultValue={person?.email ?? ""} />
        <TextAreaField
          label="Ideas de regalo (opcional)"
          name="giftIdeas"
          maxLength={1000}
          rows={2}
          defaultValue={person?.giftIdeas ?? ""}
          placeholder="Lo que te comentó que quería"
        />
        <TextAreaField
          label="Notas (opcional)"
          name="notesMd"
          maxLength={3000}
          rows={2}
          defaultValue={person?.notesMd ?? ""}
          placeholder="Gustos, nombres de los hijos, cosas para preguntarle"
        />
        <SubmitButton>{person ? "Guardar" : "Agregar"}</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}
