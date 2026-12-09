"use client";

import { Button, Field, Input, Select } from "@agencyos/ui";
import { Plus, Sparkles, X } from "lucide-react";
import { useState } from "react";
import {
  addToWatchlistAction,
  createSuggestedWatchlistsAction,
  createWatchlistAction,
  removeFromWatchlistAction,
  renameWatchlistAction,
  setWatchNoteAction,
} from "@/app/(app)/trading/actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { TextField } from "@/components/fields";
import { useAction } from "@/components/use-action";

type Opt = { key: string; label: string; group: string };

export function CreateWatchlistForm() {
  return (
    <ActionForm action={createWatchlistAction} successMessage="Lista creada" resetOnSuccess className="flex flex-wrap items-end gap-3">
      <TextField id="wl-name" label="Nombre de la lista" name="name" required maxLength={60} placeholder="Operaciones potenciales" className="min-w-0 flex-1" />
      <SubmitButton>Crear lista</SubmitButton>
    </ActionForm>
  );
}

export function SuggestedListsButton() {
  const { exec, pending } = useAction();
  return (
    <Button variant="secondary" loading={pending} onClick={() => exec(() => createSuggestedWatchlistsAction(), { success: "Listas sugeridas creadas" })}>
      <Sparkles /> Crear listas sugeridas
    </Button>
  );
}

export function RenameWatchlistForm({ id, name }: { id: string; name: string }) {
  return (
    <ActionForm action={renameWatchlistAction.bind(null, id)} successMessage="Lista renombrada" className="flex flex-wrap items-end gap-3">
      <TextField id={`rn-${id}`} label="Nombre" name="name" defaultValue={name} required maxLength={60} className="min-w-0 flex-1" />
      <SubmitButton>Renombrar</SubmitButton>
    </ActionForm>
  );
}

export function AddToListForm({ id, options, existing }: { id: string; options: Opt[]; existing: string[] }) {
  const free = options.filter((o) => !existing.includes(o.key));
  const [key, setKey] = useState(free[0]?.key ?? "");
  const { exec, pending } = useAction();
  if (!free.length) return null;
  const groups = [...new Set(free.map((o) => o.group))];
  return (
    <div className="flex flex-wrap items-end gap-3">
      <Field label="Agregar activo" name={`add-${id}`} className="min-w-0 flex-1">
        <Select id={`add-${id}`} value={key} onChange={(e) => setKey(e.target.value)}>
          {groups.map((g) => (
            <optgroup key={g} label={g}>
              {free
                .filter((o) => o.group === g)
                .map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.label}
                  </option>
                ))}
            </optgroup>
          ))}
        </Select>
      </Field>
      <Button variant="secondary" loading={pending} disabled={!key} onClick={() => exec(() => addToWatchlistAction(id, key), { success: "Activo agregado" })}>
        <Plus /> Agregar
      </Button>
    </div>
  );
}

export function RemoveFromListButton({ id, instrument, label }: { id: string; instrument: string; label: string }) {
  const { exec, pending } = useAction();
  return (
    <Button
      size="sm"
      variant="ghost"
      loading={pending}
      aria-label={`Quitar ${label} de la lista`}
      onClick={() =>
        exec(() => removeFromWatchlistAction(id, instrument), { success: "Quitado de la lista", undo: () => addToWatchlistAction(id, instrument) })
      }
    >
      <X />
    </Button>
  );
}

export function WatchNote({ id, instrument, note }: { id: string; instrument: string; note: string | null }) {
  const [v, setV] = useState(note ?? "");
  const { exec, pending } = useAction();
  const dirty = v !== (note ?? "");
  return (
    <div className="flex w-full items-center gap-2">
      <label htmlFor={`nt-${id}-${instrument}`} className="sr-only">
        Nota
      </label>
      <Input
        id={`nt-${id}-${instrument}`}
        value={v}
        maxLength={300}
        placeholder="Nota (por qué lo sigo, niveles, ideas)"
        onChange={(e) => setV(e.target.value)}
        className="h-10 min-w-0 flex-1"
      />
      {dirty ? (
        <Button size="sm" variant="secondary" loading={pending} onClick={() => exec(() => setWatchNoteAction(id, instrument, v), { success: "Nota guardada" })}>
          Guardar
        </Button>
      ) : null}
    </div>
  );
}
