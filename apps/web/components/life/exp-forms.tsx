"use client";

import { formatDate } from "@agencyos/core";
import { EXP_DURATION_LABEL, EXP_DURATIONS, EXP_KIND_LABEL, EXP_KINDS, TRIP_COST_KINDS, TRIP_COST_LABEL } from "@agencyos/core/experiences";
import { Button, Menu, MenuItem, Sheet } from "@agencyos/ui";
import { Ban, CircleCheck, EllipsisVertical, MapPin, Pencil, Plane, Plus, RotateCcw, Ticket, Trash2, Wallet, X } from "lucide-react";
import { type ReactNode, useOptimistic, useState } from "react";
import {
  addTripChecksAction,
  addTripCostAction,
  addTripStopAction,
  createExperienceAction,
  createTripAction,
  doneExperienceAction,
  expStatusAction,
  removeTripCheckAction,
  removeTripCostAction,
  removeTripStopAction,
  restoreExpAction,
  restoreExperienceAction,
  saveExpPrefsAction,
  toggleTripCheckAction,
  toggleTripCostAction,
  trashExpAction,
  tripMemoryAction,
  tripStatusAction,
  updateExperienceAction,
  updateTripAction,
} from "@/app/(app)/vida/exp-actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { CheckField, SelectField, TextAreaField, TextField } from "@/components/fields";
import { useAction } from "@/components/use-action";
import { Trigger, typed } from "./form-bits";

type Opt = { value: string; label: string };
const CURRENCIES: Opt[] = [
  { value: "ARS", label: "Pesos" },
  { value: "USD", label: "Dólares" },
];
const RATINGS: Opt[] = [
  { value: "5", label: "5 · Me encantó" },
  { value: "4", label: "4 · Muy bueno" },
  { value: "3", label: "3 · Estuvo bien" },
  { value: "2", label: "2 · Flojo" },
  { value: "1", label: "1 · No me gustó" },
];

function EditButton({ label }: { label: string }) {
  return (
    <Button variant="ghost" size="sm" aria-label={label}>
      <Pencil className="size-4" aria-hidden />
    </Button>
  );
}

// ---------------------------------------------------------------- plata para salidas

export function LeisureSheet({ value }: { value: string | null }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title="Plata para salidas"
      description="Lo que querés destinar por mes a salir y hacer cosas. Lo uso para recomendarte lo que entra; vacío, no filtro por precio."
      trigger={
        <Trigger variant="ghost" icon={<Wallet className="size-4" aria-hidden />}>
          {value ? "Cambiar" : "Definir"}
        </Trigger>
      }
    >
      <ActionForm action={saveExpPrefsAction} successMessage="Guardado" onSuccess={() => setOpen(false)}>
        <TextField label="Por mes, en pesos" name="leisureMonthly" id="exp-leisure" inputMode="decimal" defaultValue={typed(value)} placeholder="Ej.: 80.000" />
        <SubmitButton>Guardar</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

// ---------------------------------------------------------------- experiencias

export type ExpValues = {
  id: string;
  title: string;
  kind: string;
  place: string | null;
  link: string | null;
  cost: string | null;
  currency: string;
  durationMinutes: number | null;
  withWhom: string | null;
  plannedOn: string | null;
  tripId: string | null;
};

export function ExperienceSheet({ e, tripId, trigger, title }: { e?: ExpValues; tripId?: string; trigger?: ReactNode; title?: string }) {
  const [open, setOpen] = useState(false);
  const durations = EXP_DURATIONS.map((d) => ({ value: String(d), label: EXP_DURATION_LABEL[d] as string }));
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title={title ?? (e ? "Editar" : "Algo que quiero hacer")}
      description="Un lugar, una actividad, un show. Con cuánto sale y cuánto dura te digo cuándo entra."
      trigger={trigger ?? <Trigger icon={<Ticket className="size-4" aria-hidden />}>Quiero hacer</Trigger>}
    >
      <ActionForm
        key={e ? `${e.kind}-${e.currency}-${e.durationMinutes}` : "new"}
        action={e ? updateExperienceAction.bind(null, e.id) : createExperienceAction}
        successMessage="Anotado"
        onSuccess={() => setOpen(false)}
        resetOnSuccess={!e}
      >
        <TextField
          label="¿Qué?"
          name="title"
          id="exp-title"
          required
          maxLength={200}
          defaultValue={e?.title ?? ""}
          placeholder="Ej.: Kayak en el Delta, el bodegón de Boedo"
        />
        {tripId || e?.tripId ? <input type="hidden" name="tripId" value={tripId ?? e?.tripId ?? ""} /> : null}
        <div className="grid gap-3 md:grid-cols-2">
          <SelectField
            label="Tipo"
            name="kind"
            id="exp-kind"
            defaultValue={e?.kind ?? "outdoors"}
            options={EXP_KINDS.map((k) => ({ value: k, label: EXP_KIND_LABEL[k] }))}
          />
          <SelectField
            label="Cuánto dura (opcional)"
            name="durationMinutes"
            id="exp-duration"
            defaultValue={e?.durationMinutes ? String(e.durationMinutes) : ""}
            placeholder="No sé"
            options={durations}
          />
          <TextField label="Cuánto sale (opcional)" name="cost" id="exp-cost" inputMode="decimal" defaultValue={typed(e?.cost)} hint="0 si es gratis." />
          <SelectField label="Moneda" name="currency" id="exp-currency" defaultValue={e?.currency ?? "ARS"} options={CURRENCIES} />
          <TextField label="Dónde (opcional)" name="place" id="exp-place" maxLength={200} defaultValue={e?.place ?? ""} />
          <TextField label="Con quién (opcional)" name="withWhom" id="exp-with" maxLength={200} defaultValue={e?.withWhom ?? ""} />
          <TextField
            label="Fecha (opcional)"
            name="plannedOn"
            id="exp-date"
            type="date"
            defaultValue={e?.plannedOn ?? ""}
            hint="Con fecha pasa a «Con fecha»."
          />
          <TextField label="Enlace (opcional)" name="link" id="exp-link" inputMode="url" defaultValue={e?.link ?? ""} placeholder="https://…" />
        </div>
        <SubmitButton>Guardar</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

export function DoneSheet({ e, today }: { e: { id: string; title: string; cost: string | null }; today: string }) {
  const [open, setOpen] = useState(false);
  const { exec, pending } = useAction();
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title="¿Cómo estuvo?"
      description={`«${e.title}». El puntaje me sirve para recomendarte cosas parecidas; el recuerdo queda para vos.`}
      trigger={
        <Trigger variant="secondary" icon={<CircleCheck className="size-4" aria-hidden />}>
          Lo hice
        </Trigger>
      }
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(ev) => {
          ev.preventDefault();
          const fd = new FormData(ev.currentTarget);
          let prev: Parameters<typeof restoreExperienceAction>[1] | null = null;
          // Acción directa (no ActionForm): la fila pasa a «Recuerdos» y el formulario se desmonta antes de poder avisar.
          exec(() => doneExperienceAction(e.id, null, fd), {
            success: "¡Bien ahí!",
            onDone: (d) => {
              prev = (d as { previous: Parameters<typeof restoreExperienceAction>[1] }).previous;
              setOpen(false);
            },
            undo: () => (prev ? restoreExperienceAction(e.id, prev) : Promise.resolve({ ok: true as const, data: null })),
          });
        }}
      >
        <div className="grid gap-3 md:grid-cols-2">
          <SelectField label="Puntaje (opcional)" name="rating" id="done-rating" defaultValue="" placeholder="Sin puntaje" options={RATINGS} />
          <TextField label="Cuándo" name="doneOn" id="done-on" type="date" defaultValue={today} max={today} />
          <TextField label="Cuánto salió (opcional)" name="cost" id="done-cost" inputMode="decimal" defaultValue={typed(e.cost)} />
        </div>
        <TextAreaField
          label="Lo que te quedó (opcional)"
          name="memory"
          id="done-memory"
          rows={3}
          maxLength={4000}
          placeholder="Qué fue lo mejor, con quién, para repetir o no."
        />
        <Button type="submit" disabled={pending} className="self-start">
          Guardar
        </Button>
      </form>
    </Sheet>
  );
}

export function ExperienceActions({ e, today, done = false }: { e: ExpValues & { status: string }; today: string; done?: boolean }) {
  const { exec } = useAction();
  return (
    <div className="flex shrink-0 items-center gap-1">
      {done ? null : <DoneSheet e={e} today={today} />}
      <ExperienceSheet e={e} trigger={<EditButton label={`Editar «${e.title}»`} />} />
      <Menu
        trigger={
          <Button variant="ghost" size="sm" aria-label={`Más acciones de «${e.title}»`}>
            <EllipsisVertical className="size-4" aria-hidden />
          </Button>
        }
      >
        {done ? (
          <MenuItem
            icon={<RotateCcw />}
            onSelect={() => exec(() => expStatusAction(e.id, "wish"), { success: "De nuevo en la lista", undo: () => expStatusAction(e.id, "done") })}
          >
            Quiero repetirlo
          </MenuItem>
        ) : (
          <MenuItem
            icon={<Ban />}
            onSelect={() =>
              exec(() => expStatusAction(e.id, "dropped"), { success: "Descartado", undo: () => expStatusAction(e.id, e.status as "wish" | "planned") })
            }
          >
            Ya no me interesa
          </MenuItem>
        )}
        <MenuItem
          icon={<Trash2 />}
          danger
          onSelect={() =>
            confirm("¿Mandar a la papelera? Podés recuperarlo durante 30 días.") &&
            exec(() => trashExpAction("experience", e.id), { success: "En la papelera", undo: () => restoreExpAction("experience", e.id) })
          }
        >
          Mandar a la papelera
        </MenuItem>
      </Menu>
    </div>
  );
}

// ---------------------------------------------------------------- viajes

export type TripValues = {
  id: string;
  title: string;
  destination: string | null;
  startOn: string | null;
  endOn: string | null;
  budget: string | null;
  currency: string;
  note: string | null;
};

export function TripSheet({ t, trigger }: { t?: TripValues; trigger?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title={t ? "Editar el viaje" : "Viaje"}
      description="Con fechas y presupuesto: después sumás gastos, el itinerario y lo que hay que llevar. Nada se reserva ni se paga desde acá."
      trigger={
        trigger ?? (
          <Trigger variant="secondary" icon={<Plane className="size-4" aria-hidden />}>
            Viaje
          </Trigger>
        )
      }
    >
      <ActionForm
        key={t ? t.currency : "new"}
        action={t ? updateTripAction.bind(null, t.id) : createTripAction}
        successMessage={t ? "Guardado" : "Viaje creado"}
        onSuccess={() => setOpen(false)}
        redirectTo={t ? undefined : (d) => `/vida/experiencias/viajes/${(d as { id: string }).id}`}
      >
        <TextField label="Nombre" name="title" id="trip-title" required maxLength={160} defaultValue={t?.title ?? ""} placeholder="Ej.: Bariloche en enero" />
        <TextField label="Destino (opcional)" name="destination" id="trip-dest" maxLength={200} defaultValue={t?.destination ?? ""} />
        <div className="grid gap-3 md:grid-cols-2">
          <TextField label="Ida (opcional)" name="startOn" id="trip-start" type="date" defaultValue={t?.startOn ?? ""} />
          <TextField label="Vuelta (opcional)" name="endOn" id="trip-end" type="date" defaultValue={t?.endOn ?? ""} />
          <TextField label="Presupuesto (opcional)" name="budget" id="trip-budget" inputMode="decimal" defaultValue={typed(t?.budget)} />
          <SelectField label="Moneda" name="currency" id="trip-currency" defaultValue={t?.currency ?? "ARS"} options={CURRENCIES} />
        </div>
        <TextAreaField label="Nota (opcional)" name="note" id="trip-note" rows={2} maxLength={4000} defaultValue={t?.note ?? ""} />
        <SubmitButton>{t ? "Guardar" : "Crear"}</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

export function TripMenu({ t, status }: { t: TripValues; status: string }) {
  const { exec } = useAction();
  const set = (s: "idea" | "planning" | "booked" | "done" | "cancelled", msg: string) =>
    exec(() => tripStatusAction(t.id, s), { success: msg, undo: () => tripStatusAction(t.id, status as "idea") });
  return (
    <div className="flex shrink-0 gap-1">
      <TripSheet t={t} trigger={<EditButton label="Editar el viaje" />} />
      <Menu
        trigger={
          <Button variant="ghost" size="sm" aria-label="Más acciones del viaje">
            <EllipsisVertical className="size-4" aria-hidden />
          </Button>
        }
      >
        {status !== "booked" && status !== "done" ? (
          <MenuItem icon={<Ticket />} onSelect={() => set("booked", "Reservado")}>
            Ya está reservado
          </MenuItem>
        ) : null}
        {status !== "done" ? (
          <MenuItem icon={<CircleCheck />} onSelect={() => set("done", "¡Bienvenido de vuelta!")}>
            Ya volví
          </MenuItem>
        ) : null}
        {status !== "cancelled" && status !== "done" ? (
          <MenuItem icon={<Ban />} onSelect={() => set("cancelled", "Cancelado")}>
            Cancelarlo
          </MenuItem>
        ) : (
          <MenuItem icon={<RotateCcw />} onSelect={() => set("planning", "De nuevo en planes")}>
            Volver a planearlo
          </MenuItem>
        )}
        <MenuItem
          icon={<Trash2 />}
          danger
          onSelect={() =>
            confirm("¿Mandar el viaje a la papelera? Podés recuperarlo durante 30 días.") &&
            exec(() => trashExpAction("trip", t.id), {
              success: "En la papelera",
              undo: () => restoreExpAction("trip", t.id),
              redirectTo: "/vida/experiencias",
            })
          }
        >
          Mandar a la papelera
        </MenuItem>
      </Menu>
    </div>
  );
}

export function CostForm({ tripId }: { tripId: string }) {
  return (
    <ActionForm action={addTripCostAction.bind(null, tripId)} resetOnSuccess successMessage="Sumado" className="mt-3 gap-2">
      <TextField label="Gasto" name="concept" id="cost-concept" required maxLength={160} placeholder="Ej.: Pasajes" />
      <div className="grid grid-cols-2 gap-2">
        <SelectField
          label="Rubro"
          name="kind"
          id="cost-kind"
          defaultValue="transport"
          options={TRIP_COST_KINDS.map((k) => ({ value: k, label: TRIP_COST_LABEL[k] }))}
        />
        <TextField label="Monto" name="amount" id="cost-amount" required inputMode="decimal" />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CheckField label="Ya está pagado" name="paid" />
        <SubmitButton variant="secondary">Sumar gasto</SubmitButton>
      </div>
    </ActionForm>
  );
}

export function CostRow({ tripId, c, amount, kind }: { tripId: string; c: { id: string; concept: string; paid: boolean }; amount: string; kind: string }) {
  const { exec } = useAction();
  const [paid, setPaid] = useOptimistic(c.paid);
  return (
    <li className="flex min-h-12 items-center gap-2 border-b border-border py-1 last:border-0">
      <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3 text-[14px]">
        <input
          type="checkbox"
          className="size-5 shrink-0 accent-[var(--color-accent)]"
          checked={paid}
          aria-describedby={`cost-${c.id}`}
          onChange={() => exec(() => toggleTripCostAction(tripId, c.id), { optimistic: () => setPaid(!paid) })}
        />
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-text">{c.concept}</span>
          <span id={`cost-${c.id}`} className="text-[12px] text-text-faint">
            {kind} · {paid ? "pagado" : "a pagar"}
          </span>
        </span>
      </label>
      <span className="shrink-0 font-mono text-[13px] tabular-nums text-text">{amount}</span>
      <Button variant="ghost" size="sm" aria-label={`Quitar «${c.concept}»`} onClick={() => exec(() => removeTripCostAction(tripId, c.id))}>
        <X className="size-4" aria-hidden />
      </Button>
    </li>
  );
}

export function StopForm({ tripId, days }: { tripId: string; days: string[] }) {
  return (
    <ActionForm action={addTripStopAction.bind(null, tripId)} resetOnSuccess className="mt-3 gap-2">
      <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        {days.length ? (
          <SelectField
            label="Día"
            name="day"
            id="stop-day"
            defaultValue=""
            placeholder="Sin día"
            options={days.map((d, i) => ({ value: d, label: `Día ${i + 1} · ${formatDate(d)}` }))}
          />
        ) : (
          <TextField label="Día (opcional)" name="day" id="stop-day" type="date" />
        )}
        <TextField label="Qué" name="text" id="stop-text" required maxLength={500} placeholder="Ej.: Cerro Catedral a la mañana" />
      </div>
      <SubmitButton variant="secondary" className="self-start">
        <MapPin className="size-4" aria-hidden /> Sumar al itinerario
      </SubmitButton>
    </ActionForm>
  );
}

export function StopRow({ tripId, id, text }: { tripId: string; id: string; text: string }) {
  const { exec } = useAction();
  return (
    <li className="flex min-h-11 items-center gap-2">
      <span className="min-w-0 flex-1 text-[14px] text-text">{text}</span>
      <Button variant="ghost" size="sm" aria-label={`Quitar «${text}»`} onClick={() => exec(() => removeTripStopAction(tripId, id))}>
        <X className="size-4" aria-hidden />
      </Button>
    </li>
  );
}

export function ChecksForm({ tripId }: { tripId: string }) {
  return (
    <ActionForm action={addTripChecksAction.bind(null, tripId)} resetOnSuccess className="mt-3 gap-2">
      <TextAreaField
        label="Para llevar o hacer antes"
        name="text"
        id="check-text"
        rows={2}
        maxLength={4000}
        required
        placeholder={"Uno por línea:\nDocumento\nCargador"}
      />
      <SubmitButton variant="secondary" className="self-start">
        <Plus className="size-4" aria-hidden /> Sumar
      </SubmitButton>
    </ActionForm>
  );
}

export function CheckRow({ tripId, c }: { tripId: string; c: { id: string; text: string; done: boolean } }) {
  const { exec } = useAction();
  const [done, setDone] = useOptimistic(c.done);
  return (
    <li className="flex min-h-11 items-center gap-2 border-b border-border last:border-0">
      <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3 text-[14px]">
        <input
          type="checkbox"
          className="size-5 shrink-0 accent-[var(--color-accent)]"
          checked={done}
          onChange={() => exec(() => toggleTripCheckAction(tripId, c.id), { optimistic: () => setDone(!done) })}
        />
        <span className={`min-w-0 truncate ${done ? "text-text-faint line-through" : "text-text"}`}>{c.text}</span>
      </label>
      <Button variant="ghost" size="sm" aria-label={`Quitar «${c.text}»`} onClick={() => exec(() => removeTripCheckAction(tripId, c.id))}>
        <X className="size-4" aria-hidden />
      </Button>
    </li>
  );
}

export function TripMemoryForm({ tripId, rating, memory }: { tripId: string; rating: number | null; memory: string | null }) {
  return (
    <ActionForm action={tripMemoryAction.bind(null, tripId)} successMessage="Guardado" className="gap-3">
      <SelectField
        label="Puntaje (opcional)"
        name="rating"
        id="trip-rating"
        defaultValue={rating ? String(rating) : ""}
        placeholder="Sin puntaje"
        options={RATINGS}
      />
      <TextAreaField
        label="Lo que te quedó"
        name="memory"
        id="trip-memory"
        rows={4}
        maxLength={8000}
        defaultValue={memory ?? ""}
        placeholder="Lo mejor, lo que no repetirías, para la próxima."
      />
      <SubmitButton className="self-start">Guardar el recuerdo</SubmitButton>
    </ActionForm>
  );
}
