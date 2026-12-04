"use client";

import { Button } from "@agencyos/ui";
import { Check, MessageCircle, Pencil, Trash2 } from "lucide-react";
import { contactedAction, deletePersonAction, restorePersonAction } from "@/app/(app)/vida/actions";
import { useAction } from "@/components/use-action";
import { type PersonFormValues, PersonSheet } from "./person-form";

const waLink = (phone: string) => {
  const digits = phone.replace(/\D/g, "");
  const full = digits.startsWith("54") ? digits : `549${digits.replace(/^0/, "").replace(/^15/, "")}`;
  return `https://wa.me/${full}`;
};

export function PersonActions({ person }: { person: PersonFormValues }) {
  const { exec } = useAction();
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="secondary" size="sm" onClick={() => exec(() => contactedAction(person.id), { success: `Anotado: hablaste con ${person.name}` })}>
        <Check className="size-4" aria-hidden />
        Hablamos hoy
      </Button>
      {person.phone ? (
        <Button asChild variant="ghost" size="sm">
          <a href={waLink(person.phone)} target="_blank" rel="noopener noreferrer">
            <MessageCircle className="size-4" aria-hidden />
            WhatsApp
          </a>
        </Button>
      ) : null}
      <PersonSheet
        person={person}
        trigger={
          <Button variant="ghost" size="sm" aria-label={`Editar a ${person.name}`}>
            <Pencil className="size-4" aria-hidden />
          </Button>
        }
      />
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Mandar a ${person.name} a la papelera`}
        onClick={() =>
          confirm(`¿Mandar a ${person.name} a la papelera?`) &&
          exec(() => deletePersonAction(person.id), { success: "En la papelera", undo: () => restorePersonAction(person.id) })
        }
      >
        <Trash2 className="size-4" aria-hidden />
      </Button>
    </div>
  );
}
