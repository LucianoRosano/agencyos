"use client";

import { Button, Sheet } from "@agencyos/ui";
import { ArrowRight, Check, Clock, Pencil, Plus, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import {
  acceptSuggestionAction,
  addBigAction,
  addBlockAction,
  addPriorityAction,
  closeDayAction,
  createEventAction,
  dayHeaderAction,
  deleteEventAction,
  dismissSuggestionAction,
  moveTaskAction,
  removeBigAction,
  removeBlockAction,
  removePriorityAction,
  reopenDayAction,
  resetFeedbackAction,
  restoreEventAction,
  savePrefsAction,
  saveWeekAction,
  toggleBigAction,
  togglePriorityAction,
  updateEventAction,
  weekReviewAction,
} from "@/app/(app)/vida/plan-actions";
import { ActionForm, SubmitButton, useFieldError } from "@/components/action-form";
import { CheckField, SelectField, TextAreaField, TextField } from "@/components/fields";
import { useAction } from "@/components/use-action";
import { Trigger } from "./form-bits";

type Opt = { value: string; label: string };

const DAY_NAMES: [number, string][] = [
  [1, "Lun"],
  [2, "Mar"],
  [3, "Mié"],
  [4, "Jue"],
  [5, "Vie"],
  [6, "Sáb"],
  [0, "Dom"],
];

/** Días de la semana como fichas para tildar (mismo diseño que en Hábitos). */
export function WeekdayPicker({ name, legend, defaultDays }: { name: string; legend: string; defaultDays: number[] }) {
  const error = useFieldError(name);
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-[13px] font-medium text-text-muted">{legend}</legend>
      <div className="flex flex-wrap gap-1.5">
        {DAY_NAMES.map(([d, n]) => (
          <label
            key={d}
            className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-full border border-border px-2 text-[13px] has-[:checked]:border-accent has-[:checked]:bg-accent-soft has-[:checked]:font-medium has-[:checked]:text-text has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent md:min-h-9 md:min-w-9"
          >
            <input type="checkbox" name={name} value={d} defaultChecked={defaultDays.includes(d)} className="sr-only" />
            {n}
          </label>
        ))}
      </div>
      {error ? (
        <p role="alert" className="text-[13px] text-danger">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

// ---------------------------------------------------------------- compromisos

export type EventValues = {
  id: string;
  title: string;
  day: string;
  startTime: string | null;
  endTime: string | null;
  kind: string;
  location: string | null;
  notes: string | null;
  repeat: string;
  repeatUntil: string | null;
};

export function EventSheet({ event, day, kinds, repeats, trigger }: { event?: EventValues; day: string; kinds: Opt[]; repeats: Opt[]; trigger?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [repeat, setRepeat] = useState(event?.repeat ?? "none");
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title={event ? "Editar compromiso" : "Nuevo compromiso"}
      description="Turnos, salidas, clases, trámites: lo que tiene día y, si querés, horario. Con horario se detectan choques."
      trigger={trigger ?? <Trigger icon={<Plus className="size-4" aria-hidden />}>Agendar</Trigger>}
    >
      <ActionForm
        action={event ? updateEventAction.bind(null, event.id) : createEventAction}
        successMessage={event ? "Guardado" : "Agendado"}
        onSuccess={() => setOpen(false)}
      >
        <TextField label="Qué es" name="title" required maxLength={200} defaultValue={event?.title ?? ""} placeholder="Ej.: Turno con el dentista" />
        <div className="grid gap-3 md:grid-cols-3">
          <TextField label="Día" name="day" type="date" required defaultValue={event?.day ?? day} />
          <TextField label="Desde (opcional)" name="startTime" type="time" defaultValue={event?.startTime ?? ""} hint="Sin hora = todo el día." />
          <TextField label="Hasta (opcional)" name="endTime" type="time" defaultValue={event?.endTime ?? ""} />
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <SelectField label="Tipo" name="kind" defaultValue={event?.kind ?? "personal"} options={kinds} />
          <TextField label="Dónde (opcional)" name="location" maxLength={200} defaultValue={event?.location ?? ""} />
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <SelectField label="¿Se repite?" name="repeat" defaultValue={repeat} options={repeats} onChange={(e) => setRepeat(e.currentTarget.value)} />
          {repeat !== "none" ? <TextField label="Hasta (opcional)" name="repeatUntil" type="date" defaultValue={event?.repeatUntil ?? ""} /> : null}
        </div>
        <TextAreaField label="Notas (opcional)" name="notes" rows={2} maxLength={2000} defaultValue={event?.notes ?? ""} />
        <SubmitButton>{event ? "Guardar" : "Agendar"}</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

export function EventActions({ event, kinds, repeats }: { event: EventValues; kinds: Opt[]; repeats: Opt[] }) {
  const { exec } = useAction();
  return (
    <div className="flex shrink-0 gap-1">
      <EventSheet
        event={event}
        day={event.day}
        kinds={kinds}
        repeats={repeats}
        trigger={
          <Button variant="ghost" size="sm" aria-label={`Editar «${event.title}»`}>
            <Pencil className="size-4" aria-hidden />
          </Button>
        }
      />
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Mandar «${event.title}» a la papelera`}
        onClick={() =>
          confirm(event.repeat !== "none" ? `¿Mandar «${event.title}» y todas sus repeticiones a la papelera?` : `¿Mandar «${event.title}» a la papelera?`) &&
          exec(() => deleteEventAction(event.id), { success: "En la papelera", undo: () => restoreEventAction(event.id) })
        }
      >
        <Trash2 className="size-4" aria-hidden />
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------- mi día

export function DayHeaderForm({ day, intention, energy }: { day: string; intention: string | null; energy: number | null }) {
  return (
    <ActionForm action={dayHeaderAction.bind(null, day)} successMessage="Guardado">
      <div className="grid gap-3 md:grid-cols-[1fr_180px]">
        <TextField
          label="Intención del día"
          name="intention"
          maxLength={300}
          defaultValue={intention ?? ""}
          placeholder="Ej.: Terminar lo del seguro y cenar tranquilo"
          hint="Una frase: cómo querés que sea el día, no una lista."
        />
        <SelectField
          label="Energía"
          name="energy"
          defaultValue={energy ? String(energy) : ""}
          placeholder="Sin anotar"
          options={[
            { value: "1", label: "1 · Muy baja" },
            { value: "2", label: "2 · Baja" },
            { value: "3", label: "3 · Normal" },
            { value: "4", label: "4 · Buena" },
            { value: "5", label: "5 · Excelente" },
          ]}
        />
      </div>
      <SubmitButton variant="secondary">Guardar</SubmitButton>
    </ActionForm>
  );
}

export function PriorityItem({ day, id, title, done, href }: { day: string; id: string; title: string; done: boolean; href?: string }) {
  const { exec, pending } = useAction();
  return (
    <li className="flex min-h-12 items-center gap-3 py-1.5">
      <button
        type="button"
        disabled={pending}
        onClick={() => exec(() => togglePriorityAction(day, id), { success: done ? "Reabierta" : "¡Hecha!" })}
        aria-pressed={done}
        aria-label={done ? `Marcar «${title}» como pendiente` : `Marcar «${title}» como hecha`}
        className="flex size-11 shrink-0 items-center justify-center rounded-full md:size-9"
      >
        <span
          className={`flex size-6 items-center justify-center rounded-full border-2 ${done ? "border-success bg-success text-white" : "border-border-strong"}`}
        >
          {done ? <Check className="size-4" aria-hidden /> : null}
        </span>
      </button>
      <span className={`min-w-0 flex-1 ${done ? "text-text-muted line-through" : ""}`}>
        {href ? (
          <a href={href} className="hover:underline">
            {title}
          </a>
        ) : (
          title
        )}
      </span>
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Sacar «${title}» de las prioridades`}
        onClick={() => exec(() => removePriorityAction(day, id), { success: "Sacada de las prioridades" })}
      >
        <X className="size-4" aria-hidden />
      </Button>
    </li>
  );
}

export function AddPriorityForm({ day }: { day: string }) {
  return (
    <ActionForm action={addPriorityAction.bind(null, day)} successMessage="Prioridad agregada" resetOnSuccess>
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <TextField label="Agregar una prioridad" name="title" id="priority-title" maxLength={200} placeholder="Ej.: Caminar 30 minutos" />
        </div>
        <SubmitButton variant="secondary" aria-label="Agregar la prioridad">
          <Plus className="size-4" aria-hidden />
        </SubmitButton>
      </div>
    </ActionForm>
  );
}

export function SuggestionActions({ day, taskId, title, reasons }: { day: string; taskId: string; title: string; reasons: string[] }) {
  const { exec, pending } = useAction();
  return (
    <div className="flex shrink-0 gap-1">
      <Button
        variant="secondary"
        size="sm"
        loading={pending}
        aria-label={`Sumar «${title}» a las prioridades`}
        onClick={() => exec(() => acceptSuggestionAction(day, taskId, reasons), { success: "Sumada a tus prioridades" })}
      >
        <Plus className="size-4" aria-hidden />
        Sumar
      </Button>
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Hoy no: «${title}»`}
        onClick={() => exec(() => dismissSuggestionAction(day, taskId, reasons), { success: "Hoy no te la sugiero más" })}
      >
        Hoy no
      </Button>
    </div>
  );
}

export function BlockSheet({ day, kinds, defaultStart }: { day: string; kinds: Opt[]; defaultStart?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title="Reservar un bloque"
      description="Tiempo para algo concreto: foco, estudio, trámites o descanso. También vale reservar tiempo libre."
      trigger={
        <Trigger variant="secondary" icon={<Clock className="size-4" aria-hidden />}>
          Reservar tiempo
        </Trigger>
      }
    >
      <ActionForm action={addBlockAction.bind(null, day)} successMessage="Bloque reservado" onSuccess={() => setOpen(false)}>
        <TextField label="Para qué" name="title" required maxLength={120} placeholder="Ej.: Estudiar Álgebra" />
        <div className="grid gap-3 md:grid-cols-3">
          <TextField label="Desde" name="start" type="time" required defaultValue={defaultStart ?? ""} />
          <TextField label="Hasta" name="end" type="time" required />
          <SelectField label="Tipo" name="kind" defaultValue="focus" options={kinds} />
        </div>
        <SubmitButton>Reservar</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

export function RemoveBlockButton({ day, id, title }: { day: string; id: string; title: string }) {
  const { exec } = useAction();
  return (
    <Button
      variant="ghost"
      size="sm"
      aria-label={`Quitar el bloque «${title}»`}
      onClick={() => exec(() => removeBlockAction(day, id), { success: "Bloque quitado" })}
    >
      <X className="size-4" aria-hidden />
    </Button>
  );
}

export function CloseDaySheet({ day, pending }: { day: string; pending: number }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title="Cerrar el día"
      description="Un minuto para mirar cómo fue. Sirve para ver patrones con el tiempo, no para juzgarte."
      trigger={<Trigger variant="secondary">Cerrar el día</Trigger>}
    >
      <ActionForm action={closeDayAction.bind(null, day)} successMessage="Día cerrado" onSuccess={() => setOpen(false)}>
        <SelectField
          label="¿Cómo fue el día?"
          name="rating"
          required
          placeholder="Elegí"
          options={[
            { value: "1", label: "1 · Muy difícil" },
            { value: "2", label: "2 · Pesado" },
            { value: "3", label: "3 · Normal" },
            { value: "4", label: "4 · Bueno" },
            { value: "5", label: "5 · Muy bueno" },
          ]}
        />
        <TextAreaField label="Una línea (opcional)" name="closingNote" rows={2} maxLength={1000} placeholder="Qué pasó, qué te dejó" />
        {pending ? (
          <CheckField
            label={`Pasar a mañana ${pending === 1 ? "la prioridad que quedó" : `las ${pending} prioridades que quedaron`}`}
            name="carry"
            hint="Cuenta como posponerlas. Si ya no importan, mejor sacarlas."
          />
        ) : null}
        <SubmitButton>Cerrar el día</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

export function ReopenDayButton({ day }: { day: string }) {
  const { exec } = useAction();
  return (
    <Button variant="ghost" size="sm" onClick={() => exec(() => reopenDayAction(day), { success: "Día reabierto" })}>
      Reabrir
    </Button>
  );
}

// ---------------------------------------------------------------- semana

export function WeekForm({ week, focus, restDays }: { week: string; focus: string | null; restDays: number[] }) {
  return (
    <ActionForm action={saveWeekAction.bind(null, week)} successMessage="Semana guardada">
      <TextField
        label="Foco de la semana"
        name="focus"
        maxLength={300}
        defaultValue={focus ?? ""}
        placeholder="Ej.: Llegar bien al parcial sin dejar de entrenar"
      />
      <WeekdayPicker name="restDays" legend="Días para cuidar como descanso" defaultDays={restDays} />
      <SubmitButton variant="secondary">Guardar</SubmitButton>
    </ActionForm>
  );
}

export function AddBigForm({ week }: { week: string }) {
  return (
    <ActionForm action={addBigAction.bind(null, week)} successMessage="Agregado" resetOnSuccess>
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <TextField label="Algo grande para esta semana" name="title" id="big-title" maxLength={200} placeholder="Ej.: Entregar el TP de Bases de datos" />
        </div>
        <SubmitButton variant="secondary" aria-label="Agregar a las 3 grandes">
          <Plus className="size-4" aria-hidden />
        </SubmitButton>
      </div>
    </ActionForm>
  );
}

export function BigItem({ week, id, title, done }: { week: string; id: string; title: string; done: boolean }) {
  const { exec, pending } = useAction();
  return (
    <li className="flex min-h-12 items-center gap-3 py-1.5">
      <button
        type="button"
        disabled={pending}
        onClick={() => exec(() => toggleBigAction(week, id), { success: done ? "Reabierto" : "¡Cumplido!" })}
        aria-pressed={done}
        aria-label={done ? `Marcar «${title}» como pendiente` : `Marcar «${title}» como cumplido`}
        className="flex size-11 shrink-0 items-center justify-center rounded-full md:size-9"
      >
        <span
          className={`flex size-6 items-center justify-center rounded-full border-2 ${done ? "border-success bg-success text-white" : "border-border-strong"}`}
        >
          {done ? <Check className="size-4" aria-hidden /> : null}
        </span>
      </button>
      <span className={`min-w-0 flex-1 ${done ? "text-text-muted line-through" : ""}`}>{title}</span>
      <Button variant="ghost" size="sm" aria-label={`Quitar «${title}»`} onClick={() => exec(() => removeBigAction(week, id), { success: "Quitado" })}>
        <X className="size-4" aria-hidden />
      </Button>
    </li>
  );
}

export function MoveTaskButton({ taskId, title, to, toLabel }: { taskId: string; title: string; to: string; toLabel: string }) {
  const { exec, pending } = useAction();
  const router = useRouter();
  return (
    <Button
      variant="secondary"
      size="sm"
      loading={pending}
      aria-label={`Mover «${title}» al ${toLabel}`}
      onClick={() => exec(() => moveTaskAction(taskId, to), { success: `Movida al ${toLabel}`, onDone: () => router.refresh() })}
    >
      <ArrowRight className="size-4" aria-hidden />
      Mover
    </Button>
  );
}

export function WeekReviewForm({
  week,
  fields,
  values,
}: {
  week: string;
  fields: readonly { key: string; label: string }[];
  values: Record<string, string | number>;
}) {
  const scale: Opt[] = [
    { value: "1", label: "1 · Muy mal" },
    { value: "2", label: "2 · Mal" },
    { value: "3", label: "3 · Normal" },
    { value: "4", label: "4 · Bien" },
    { value: "5", label: "5 · Muy bien" },
  ];
  return (
    <ActionForm action={weekReviewAction.bind(null, week)} successMessage="Revisión guardada">
      {fields.map((f) => (
        <TextAreaField key={f.key} label={f.label} name={f.key} rows={2} maxLength={2000} defaultValue={String(values[f.key] ?? "")} />
      ))}
      <div className="grid gap-3 md:grid-cols-2">
        <SelectField
          label="Energía de la semana"
          name="energy"
          defaultValue={values.energy ? String(values.energy) : ""}
          placeholder="Sin anotar"
          options={scale}
        />
        <SelectField
          label="Equilibrio entre trabajo y vida"
          name="balance"
          defaultValue={values.balance ? String(values.balance) : ""}
          placeholder="Sin anotar"
          options={scale}
        />
      </div>
      <SubmitButton>Guardar la revisión</SubmitButton>
    </ActionForm>
  );
}

// ---------------------------------------------------------------- ajustes

export function PrefsForm({
  prefs,
}: {
  prefs: { dayStart: string; dayEnd: string; maxPriorities: number; bufferMinutes: number; defaultTaskMinutes: number; restDays: number[]; sleepHours: number };
}) {
  return (
    <ActionForm action={savePrefsAction} successMessage="Ajustes guardados">
      <div className="grid gap-3 md:grid-cols-2">
        <TextField label="Tu día empieza" name="dayStart" type="time" required defaultValue={prefs.dayStart} />
        <TextField
          label="Tu día termina"
          name="dayEnd"
          type="time"
          required
          defaultValue={prefs.dayEnd}
          hint="Lo de afuera no cuenta como tiempo disponible."
        />
        <SelectField
          label="Prioridades por día"
          name="maxPriorities"
          defaultValue={String(prefs.maxPriorities)}
          options={[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: String(n) }))}
          hint="Pocas y hechas rinden más que muchas."
        />
        <SelectField
          label="Margen entre compromisos"
          name="bufferMinutes"
          defaultValue={String(prefs.bufferMinutes)}
          options={[0, 5, 10, 15, 20, 30, 45, 60].map((n) => ({ value: String(n), label: `${n} min` }))}
        />
        <SelectField
          label="Una tarea sin estimar lleva"
          name="defaultTaskMinutes"
          defaultValue={String(prefs.defaultTaskMinutes)}
          options={[15, 30, 45, 60, 90].map((n) => ({ value: String(n), label: `${n} min` }))}
        />
      </div>
      <WeekdayPicker name="restDays" legend="Días de descanso habituales" defaultDays={prefs.restDays} />
      <SubmitButton>Guardar</SubmitButton>
    </ActionForm>
  );
}

export function ResetFeedbackButton({ count }: { count: number }) {
  const { exec } = useAction();
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={!count}
      onClick={() =>
        confirm("¿Olvidar lo que aprendí de tus respuestas a las sugerencias? Vuelven los pesos de siempre.") &&
        exec(() => resetFeedbackAction(), { success: "Listo: empiezo de cero" })
      }
    >
      Olvidar lo aprendido
    </Button>
  );
}
