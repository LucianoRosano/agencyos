"use client";

import { Button, Sheet } from "@agencyos/ui";
import { Pencil, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import {
  addOptionAction,
  createDecisionAction,
  createEntryAction,
  decideAction,
  deleteDecisionAction,
  deleteEntryAction,
  removeOptionAction,
  reopenDecisionAction,
  restoreDecisionAction,
  restoreEntryAction,
  reviewDecisionAction,
  updateDecisionAction,
  updateEntryAction,
  updateOptionAction,
} from "@/app/(app)/vida/journal-actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { SelectField, TextAreaField, TextField } from "@/components/fields";
import { useAction } from "@/components/use-action";
import { Trigger } from "./form-bits";

type Opt = { value: string; label: string };

const MOOD: Opt[] = [
  { value: "1", label: "1 · Muy mal" },
  { value: "2", label: "2 · Mal" },
  { value: "3", label: "3 · Normal" },
  { value: "4", label: "4 · Bien" },
  { value: "5", label: "5 · Muy bien" },
];
const ENERGY: Opt[] = [
  { value: "1", label: "1 · Sin energía" },
  { value: "2", label: "2 · Baja" },
  { value: "3", label: "3 · Normal" },
  { value: "4", label: "4 · Buena" },
  { value: "5", label: "5 · A full" },
];

// ---------------------------------------------------------------- diario

export type EntryValues = {
  id: string;
  day: string;
  kind: string;
  prompt: string | null;
  body: string;
  mood: number | null;
  energy: number | null;
  tags: string[];
};
export type Prompts = { reflection: string; gratitude: string; lesson: string };

export function EntrySheet({
  entry,
  day,
  prompts,
  kinds,
  defaultKind = "free",
  trigger,
}: {
  entry?: EntryValues;
  day: string;
  prompts: Prompts;
  kinds: Opt[];
  defaultKind?: string;
  trigger?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState(entry?.kind ?? defaultKind);
  const prompt = entry?.prompt && entry.kind === kind ? entry.prompt : kind === "free" ? "" : prompts[kind as keyof Prompts];
  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setKind(entry?.kind ?? defaultKind);
      }}
      title={entry ? "Editar entrada" : "Escribir en el diario"}
      description="Solo lo ves vos y queda cifrado. No hace falta que esté bien escrito."
      trigger={trigger ?? <Trigger icon={<Plus className="size-4" aria-hidden />}>Escribir</Trigger>}
    >
      <ActionForm
        action={entry ? updateEntryAction.bind(null, entry.id) : createEntryAction}
        successMessage={entry ? "Guardado" : "Anotado en tu diario"}
        onSuccess={() => setOpen(false)}
      >
        <div className="grid gap-3 md:grid-cols-2">
          <SelectField label="Tipo" name="kind" id="entry-kind" defaultValue={kind} options={kinds} onChange={(e) => setKind(e.currentTarget.value)} />
          <TextField label="Día" name="day" id="entry-day" type="date" required defaultValue={entry?.day ?? day} />
        </div>
        {prompt ? (
          <p className="rounded-md border border-border bg-surface-2 p-3 text-[14px]">
            {prompt}
            <input type="hidden" name="prompt" value={prompt} />
          </p>
        ) : null}
        <TextAreaField label="Lo que quieras escribir" name="body" id="entry-body" required rows={7} maxLength={20000} defaultValue={entry?.body ?? ""} />
        <div className="grid gap-3 md:grid-cols-2">
          <SelectField
            label="Ánimo (opcional)"
            name="mood"
            id="entry-mood"
            defaultValue={entry?.mood ? String(entry.mood) : ""}
            placeholder="Sin anotar"
            options={MOOD}
          />
          <SelectField
            label="Energía (opcional)"
            name="energy"
            id="entry-energy"
            defaultValue={entry?.energy ? String(entry.energy) : ""}
            placeholder="Sin anotar"
            options={ENERGY}
          />
        </div>
        <TextField
          label="Etiquetas (opcional)"
          name="tags"
          id="entry-tags"
          maxLength={300}
          defaultValue={entry?.tags.join(", ") ?? ""}
          placeholder="Ej.: familia, facultad, gimnasio"
          hint="Separadas por coma. Con el tiempo te muestro cómo se relacionan con tu ánimo."
        />
        <SubmitButton>{entry ? "Guardar" : "Anotar"}</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

export function EntryActions({ entry, prompts, kinds }: { entry: EntryValues; prompts: Prompts; kinds: Opt[] }) {
  const { exec } = useAction();
  return (
    <div className="flex shrink-0 gap-1">
      <EntrySheet
        entry={entry}
        day={entry.day}
        prompts={prompts}
        kinds={kinds}
        trigger={
          <Button variant="ghost" size="sm" aria-label={`Editar la entrada del ${entry.day.split("-").reverse().join("/")}`}>
            <Pencil className="size-4" aria-hidden />
          </Button>
        }
      />
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Mandar a la papelera la entrada del ${entry.day.split("-").reverse().join("/")}`}
        onClick={() =>
          confirm("¿Mandar esta entrada a la papelera? Podés recuperarla durante 30 días.") &&
          exec(() => deleteEntryAction(entry.id), { success: "En la papelera", undo: () => restoreEntryAction(entry.id) })
        }
      >
        <Trash2 className="size-4" aria-hidden />
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------- decisiones

export function DecisionSheet({ areas, decision }: { areas: Opt[]; decision?: { id: string; title: string; area: string | null; context: string } }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title={decision ? "Editar la decisión" : "Nueva decisión"}
      description="Algo que tenés que decidir en tu vida. El contexto y las opciones quedan cifrados."
      trigger={
        decision ? (
          <Trigger variant="secondary" icon={<Pencil className="size-4" aria-hidden />}>
            Editar
          </Trigger>
        ) : (
          <Trigger icon={<Plus className="size-4" aria-hidden />}>Nueva decisión</Trigger>
        )
      }
    >
      <ActionForm
        action={decision ? updateDecisionAction.bind(null, decision.id) : createDecisionAction}
        successMessage={decision ? "Guardado" : "Decisión anotada"}
        onSuccess={() => setOpen(false)}
        redirectTo={decision ? undefined : (r) => `/vida/decisiones/${(r as { id: string }).id}`}
      >
        <TextField
          label="¿Qué tenés que decidir?"
          name="title"
          id="decision-title"
          required
          maxLength={200}
          defaultValue={decision?.title ?? ""}
          placeholder="Ej.: ¿Cambio de trabajo este año?"
        />
        <SelectField label="Área (opcional)" name="area" id="decision-area" defaultValue={decision?.area ?? ""} placeholder="Sin área" options={areas} />
        <TextAreaField
          label="Contexto (opcional)"
          name="context"
          id="decision-context"
          rows={3}
          maxLength={5000}
          defaultValue={decision?.context ?? ""}
          hint="Qué está en juego, qué te importa, qué te preocupa."
        />
        {decision ? null : (
          <TextAreaField
            label="Opciones (opcional)"
            name="options"
            id="decision-options"
            rows={3}
            maxLength={2000}
            placeholder={"Una por línea. Ej.:\nQuedarme\nCambiar"}
            hint="Después les sumás pros y contras."
          />
        )}
        <SubmitButton>{decision ? "Guardar" : "Anotar"}</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

export function AddOptionForm({ id }: { id: string }) {
  return (
    <ActionForm action={addOptionAction.bind(null, id)} successMessage="Opción agregada" resetOnSuccess>
      <TextField label="Otra opción" name="title" id="option-title" required maxLength={200} placeholder="Ej.: Probar tres meses antes de decidir" />
      <div className="grid gap-3 md:grid-cols-2">
        <TextAreaField label="A favor (opcional)" name="pros" id="option-pros" rows={2} maxLength={2000} />
        <TextAreaField label="En contra (opcional)" name="cons" id="option-cons" rows={2} maxLength={2000} />
      </div>
      <SubmitButton variant="secondary">Agregar la opción</SubmitButton>
    </ActionForm>
  );
}

export function OptionActions({ id, option, editable }: { id: string; option: { id: string; title: string; pros: string; cons: string }; editable: boolean }) {
  const [open, setOpen] = useState(false);
  const { exec } = useAction();
  return (
    <div className="flex shrink-0 gap-1">
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title="Editar la opción"
        trigger={
          <Button variant="ghost" size="sm" aria-label={`Editar la opción «${option.title}»`}>
            <Pencil className="size-4" aria-hidden />
          </Button>
        }
      >
        <ActionForm action={updateOptionAction.bind(null, id, option.id)} successMessage="Guardado" onSuccess={() => setOpen(false)}>
          <TextField label="Opción" name="title" id="edit-option-title" required maxLength={200} defaultValue={option.title} />
          <TextAreaField label="A favor" name="pros" id="edit-option-pros" rows={3} maxLength={2000} defaultValue={option.pros} />
          <TextAreaField label="En contra" name="cons" id="edit-option-cons" rows={3} maxLength={2000} defaultValue={option.cons} />
          <SubmitButton>Guardar</SubmitButton>
        </ActionForm>
      </Sheet>
      {editable ? (
        <Button
          variant="ghost"
          size="sm"
          aria-label={`Quitar la opción «${option.title}»`}
          onClick={() => confirm(`¿Quitar «${option.title}»?`) && exec(() => removeOptionAction(id, option.id), { success: "Opción quitada" })}
        >
          <X className="size-4" aria-hidden />
        </Button>
      ) : null}
    </div>
  );
}

export function DecideForm({ id, options, today, reviewDefault }: { id: string; options: Opt[]; today: string; reviewDefault: string }) {
  return (
    <ActionForm action={decideAction.bind(null, id)} successMessage="Decisión tomada: te la recuerdo para revisarla">
      <SelectField label="Elijo" name="chosen" id="decide-chosen" required placeholder="Elegí una opción" options={options} />
      <TextAreaField label="¿Por qué? (opcional)" name="reasoning" id="decide-reasoning" rows={3} maxLength={5000} />
      <TextAreaField
        label="¿Qué esperás que pase?"
        name="expected"
        id="decide-expected"
        required
        rows={2}
        maxLength={2000}
        hint="Concreto y comprobable: así, al revisarla, aprendés de verdad."
      />
      <div className="grid gap-3 md:grid-cols-3">
        <SelectField
          label="¿Qué tan seguro estás?"
          name="confidence"
          id="decide-confidence"
          required
          placeholder="Elegí"
          options={[
            { value: "1", label: "1 · Nada seguro" },
            { value: "2", label: "2 · Poco seguro" },
            { value: "3", label: "3 · Más o menos" },
            { value: "4", label: "4 · Bastante seguro" },
            { value: "5", label: "5 · Muy seguro" },
          ]}
        />
        <TextField label="Decidida el" name="decidedOn" id="decide-on" type="date" required defaultValue={today} />
        <TextField label="Revisarla el" name="reviewOn" id="decide-review" type="date" required defaultValue={reviewDefault} />
      </div>
      <SubmitButton>Decidir</SubmitButton>
    </ActionForm>
  );
}

export function ReviewDecisionForm({ id }: { id: string }) {
  return (
    <ActionForm action={reviewDecisionAction.bind(null, id)} successMessage="Revisión guardada">
      <SelectField
        label="¿Cómo salió frente a lo que esperabas?"
        name="outcomeRating"
        id="review-rating"
        required
        placeholder="Elegí"
        options={[
          { value: "1", label: "1 · Mucho peor" },
          { value: "2", label: "2 · Peor" },
          { value: "3", label: "3 · Como esperaba" },
          { value: "4", label: "4 · Mejor" },
          { value: "5", label: "5 · Mucho mejor" },
        ]}
      />
      <TextAreaField label="¿Qué pasó?" name="outcome" id="review-outcome" required rows={3} maxLength={5000} />
      <TextAreaField label="¿Qué aprendiste para la próxima? (opcional)" name="lesson" id="review-lesson" rows={2} maxLength={2000} />
      <SubmitButton>Guardar la revisión</SubmitButton>
    </ActionForm>
  );
}

export function DecisionMenu({ id, title, canReopen }: { id: string; title: string; canReopen: boolean }) {
  const { exec } = useAction();
  const router = useRouter();
  return (
    <div className="flex gap-1">
      {canReopen ? (
        <Button
          variant="ghost"
          size="sm"
          onClick={() =>
            confirm("¿Volver a pensarla? Se borra lo que elegiste (las opciones y el contexto quedan).") &&
            exec(() => reopenDecisionAction(id), { success: "La volviste a abrir" })
          }
        >
          <RotateCcw className="size-4" aria-hidden />
          Volver a pensarla
        </Button>
      ) : null}
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Mandar «${title}» a la papelera`}
        onClick={() =>
          confirm(`¿Mandar «${title}» a la papelera?`) &&
          exec(() => deleteDecisionAction(id), {
            success: "En la papelera",
            undo: () => restoreDecisionAction(id),
            onDone: () => router.push("/vida/decisiones"),
          })
        }
      >
        <Trash2 className="size-4" aria-hidden />
      </Button>
    </div>
  );
}
