"use client";

import { HABIT_MOMENTS, L, LIFE_AREAS, LP, PERSONAL_REMINDER_KINDS } from "@agencyos/core";
import { Button, Sheet } from "@agencyos/ui";
import { type ReactNode, useState } from "react";
import {
  createGoalAction,
  createHabitAction,
  createPaperAction,
  createPersonAction,
  logGoalAction,
  renewPaperAction,
  saveCheckAction,
  setBudgetAction,
  updateGoalAction,
  updateHabitAction,
  updatePersonAction,
} from "@/app/(app)/vida/actions";
import { ActionForm, SubmitButton, useFieldError } from "@/components/action-form";
import { SelectField, TextAreaField, TextField } from "@/components/fields";

const areaOptions = LIFE_AREAS.map((a) => ({ value: a, label: LP.lifeArea[a] }));
const typed = (v: string | null | undefined) => (v === null || v === undefined || v === "" ? "" : String(Number(v)).replace(".", ","));

function Trigger({ children, variant = "primary", icon }: { children: ReactNode; variant?: "primary" | "secondary" | "ghost"; icon?: ReactNode }) {
  return (
    <Button variant={variant} size="sm">
      {icon}
      {children}
    </Button>
  );
}

// --- Hábitos ---

export type HabitFormValues = {
  id: string;
  name: string;
  area: string;
  kind: string;
  target: string | null;
  unit: string | null;
  schedule: string;
  days: number[];
  timesPerWeek: number | null;
  moment: string;
  why: string | null;
  goalId: string | null;
};

const DAY_NAMES: [number, string][] = [
  [1, "Lun"],
  [2, "Mar"],
  [3, "Mié"],
  [4, "Jue"],
  [5, "Vie"],
  [6, "Sáb"],
  [0, "Dom"],
];

function DaysPicker({ defaultDays }: { defaultDays: number[] }) {
  const error = useFieldError("days");
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-[13px] font-medium text-text-muted">¿Qué días?</legend>
      <div className="flex flex-wrap gap-1.5">
        {DAY_NAMES.map(([d, n]) => (
          <label
            key={d}
            className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-full border border-border px-2 text-[13px] has-[:checked]:border-accent has-[:checked]:bg-accent-soft has-[:checked]:text-accent md:min-h-9 md:min-w-9"
          >
            <input type="checkbox" name="days" value={d} defaultChecked={defaultDays.includes(d)} className="sr-only" />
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

export function HabitSheet({
  habit,
  goals,
  trigger,
  open: openProp,
  onOpenChange,
  preset,
}: {
  habit?: HabitFormValues;
  goals: { id: string; title: string }[];
  trigger?: ReactNode;
  open?: boolean;
  onOpenChange?: (v: boolean) => void;
  preset?: Partial<HabitFormValues>;
}) {
  const [own, setOwn] = useState(false);
  const open = openProp ?? own;
  const setOpen = onOpenChange ?? setOwn;
  const v = { ...preset, ...habit };
  const [kind, setKind] = useState(v.kind ?? "check");
  const [schedule, setSchedule] = useState(v.schedule ?? "daily");
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title={habit ? `Editar «${habit.name}»` : "Nuevo hábito"}
      description="Algo chico que querés hacer seguido. Mejor empezar fácil y sumar después."
      trigger={trigger ?? <Trigger>Nuevo hábito</Trigger>}
    >
      <ActionForm
        action={habit ? updateHabitAction.bind(null, habit.id) : createHabitAction}
        successMessage={habit ? "Hábito guardado" : "Hábito agregado: marcalo cada día"}
        onSuccess={() => setOpen(false)}
      >
        <TextField label="¿Qué hábito?" name="name" required maxLength={80} defaultValue={v.name ?? ""} placeholder="Ej.: Caminar 30 minutos, Leer, Meditar" />
        <div className="grid gap-3 md:grid-cols-2">
          <SelectField label="Área de tu vida" name="area" defaultValue={v.area ?? "health"} options={areaOptions} />
          <SelectField
            label="Momento del día (arma tus rutinas)"
            name="moment"
            defaultValue={v.moment ?? "any"}
            options={HABIT_MOMENTS.map((m) => ({ value: m, label: LP.habitMoment[m] }))}
          />
          <SelectField
            label="Cómo se marca"
            name="kind"
            value={kind}
            onChange={(e) => setKind(e.target.value)}
            options={Object.entries(LP.habitKind).map(([value, label]) => ({ value, label }))}
          />
          {kind === "count" ? (
            <div className="grid grid-cols-2 gap-3">
              <TextField label="Meta por día" name="target" inputMode="decimal" required defaultValue={typed(v.target)} placeholder="8" />
              <TextField label="Unidad" name="unit" maxLength={20} defaultValue={v.unit ?? ""} placeholder="vasos" />
            </div>
          ) : (
            <span className="hidden md:block" />
          )}
          <SelectField
            label="¿Cada cuánto?"
            name="schedule"
            value={schedule}
            onChange={(e) => setSchedule(e.target.value)}
            options={Object.entries(LP.habitSchedule).map(([value, label]) => ({ value, label }))}
          />
          {schedule === "weekly" ? (
            <TextField label="Veces por semana" name="timesPerWeek" type="number" min={1} max={7} required defaultValue={String(v.timesPerWeek ?? 3)} />
          ) : null}
        </div>
        {schedule === "days" ? <DaysPicker defaultDays={v.days ?? [1, 2, 3, 4, 5]} /> : null}
        <TextAreaField
          label="¿Para qué? (opcional)"
          name="why"
          maxLength={300}
          rows={2}
          defaultValue={v.why ?? ""}
          placeholder="Ej.: Para dormir mejor y tener energía a la tarde"
          hint="Leerlo en los días flojos ayuda a no largar."
        />
        {goals.length ? (
          <SelectField
            label="Ayuda a la meta (opcional)"
            name="goalId"
            defaultValue={v.goalId ?? ""}
            placeholder="Ninguna"
            options={goals.map((g) => ({ value: g.id, label: g.title }))}
          />
        ) : null}
        <SubmitButton>{habit ? "Guardar" : "Agregar hábito"}</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

// --- Metas ---

export type GoalFormValues = {
  id: string;
  title: string;
  area: string;
  why: string | null;
  horizon: string;
  dueDate: string | null;
  unit: string | null;
  startValue: string | null;
  targetValue: string | null;
  steps: { text: string }[];
  reviewOn: string | null;
};

export function GoalSheet({ goal, trigger }: { goal?: GoalFormValues; trigger?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"number" | "steps">(goal ? (goal.targetValue !== null ? "number" : "steps") : "number");
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      wide
      title={goal ? "Editar meta" : "Nueva meta"}
      description="Algo que querés lograr. Con un número para medir o con pasos."
      trigger={trigger ?? <Trigger>Nueva meta</Trigger>}
    >
      <ActionForm
        action={goal ? updateGoalAction.bind(null, goal.id) : createGoalAction}
        successMessage={goal ? "Meta guardada" : "Meta agregada"}
        onSuccess={() => setOpen(false)}
      >
        <TextField
          label="¿Qué querés lograr?"
          name="title"
          required
          maxLength={120}
          defaultValue={goal?.title ?? ""}
          placeholder="Ej.: Ahorrar para el viaje, Correr 10 km, Terminar el curso"
        />
        <div className="grid gap-3 md:grid-cols-3">
          <SelectField label="Área" name="area" defaultValue={goal?.area ?? "health"} options={areaOptions} />
          <SelectField
            label="Plazo"
            name="horizon"
            defaultValue={goal?.horizon ?? "year"}
            options={Object.entries(LP.goalHorizon).map(([value, label]) => ({ value, label }))}
          />
          <TextField label="Fecha límite (opcional)" name="dueDate" type="date" defaultValue={goal?.dueDate ?? ""} />
        </div>
        <TextAreaField
          label="¿Por qué es importante? (opcional)"
          name="why"
          maxLength={500}
          rows={2}
          defaultValue={goal?.why ?? ""}
          placeholder="Lo que va a cambiar cuando lo logres"
        />
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-2 text-[13px] font-medium text-text-muted">¿Cómo la medís?</legend>
          <div className="flex gap-2" role="radiogroup" aria-label="Cómo la medís">
            {(
              [
                ["number", "Con un número"],
                ["steps", "Con pasos"],
              ] as const
            ).map(([k, t]) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={mode === k}
                onClick={() => setMode(k)}
                className={`min-h-11 flex-1 rounded-[var(--radius-control)] border px-3 text-[13px] ${mode === k ? "border-accent bg-accent-soft text-accent" : "border-border"}`}
              >
                {t}
              </button>
            ))}
          </div>
          {mode === "number" ? (
            <div className="grid grid-cols-3 gap-3">
              <TextField label="Hoy" name="startValue" inputMode="decimal" defaultValue={typed(goal?.startValue)} placeholder="0" />
              <TextField label="Objetivo" name="targetValue" inputMode="decimal" required defaultValue={typed(goal?.targetValue)} placeholder="3.000" />
              <TextField label="Unidad" name="unit" maxLength={20} defaultValue={goal?.unit ?? ""} placeholder="US$, kg, libros" />
            </div>
          ) : null}
          <TextAreaField
            label={mode === "number" ? "Pasos (opcional, uno por línea)" : "Pasos (uno por línea)"}
            name="steps"
            rows={4}
            defaultValue={goal?.steps.map((s) => s.text).join("\n") ?? ""}
            placeholder={"Anotarme\nComprar el material\nTerminar el nivel 1"}
          />
        </fieldset>
        <TextField
          label="Revisarla el (opcional)"
          name="reviewOn"
          type="date"
          defaultValue={goal?.reviewOn ?? ""}
          hint="Ese día te avisamos para mirar cómo vas."
        />
        <SubmitButton>{goal ? "Guardar" : "Agregar meta"}</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

export function GoalProgressForm({ id, unit, current }: { id: string; unit: string | null; current: string | null }) {
  return (
    <ActionForm action={logGoalAction.bind(null, id)} successMessage="Avance anotado" className="flex-row items-end gap-2" resetOnSuccess>
      <TextField
        label={`Valor de hoy${unit ? ` (${unit})` : ""}`}
        name="value"
        inputMode="decimal"
        required
        placeholder={typed(current) || "0"}
        className="min-w-0 flex-1"
      />
      <SubmitButton variant="secondary">Anotar</SubmitButton>
    </ActionForm>
  );
}

// --- Personas ---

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

// --- Papeles ---

/** Papeles comunes con su aviso sugerido (para no arrancar de cero). */
export const PAPER_PRESETS: { title: string; kind: string; notify: number; months?: number }[] = [
  { title: "DNI", kind: "id_doc", notify: 60 },
  { title: "Pasaporte", kind: "id_doc", notify: 120 },
  { title: "Licencia de conducir", kind: "id_doc", notify: 45 },
  { title: "VTV", kind: "vehicle", notify: 30, months: 12 },
  { title: "Seguro del auto", kind: "vehicle", notify: 15, months: 12 },
  { title: "Patente", kind: "vehicle", notify: 7 },
  { title: "Prepaga / obra social", kind: "health", notify: 15, months: 12 },
  { title: "Chequeo médico anual", kind: "health", notify: 30, months: 12 },
  { title: "Contrato de alquiler", kind: "home", notify: 90 },
  { title: "Seguro del hogar", kind: "home", notify: 15, months: 12 },
  { title: "Ganancias / Bienes Personales", kind: "tax", notify: 30, months: 12 },
  { title: "Garantía de…", kind: "warranty", notify: 30 },
];

export function PaperSheet({ trigger, preset }: { trigger?: ReactNode; preset?: (typeof PAPER_PRESETS)[number] }) {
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

// --- Presupuesto ---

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

// --- Rueda de la vida ---

export function WheelSheet({ scores, trigger, month }: { scores?: Record<string, number>; trigger?: ReactNode; month: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      wide
      title="¿Cómo estás en cada área?"
      description="Del 1 (muy mal) al 10 (excelente). Sin pensarlo mucho: lo primero que sientas. Una vez por mes."
      trigger={trigger ?? <Trigger>Puntuar este mes</Trigger>}
    >
      <ActionForm action={saveCheckAction} successMessage="Rueda guardada" onSuccess={() => setOpen(false)}>
        <input type="hidden" name="month" value={month} />
        <div className="grid gap-3 md:grid-cols-2">
          {LIFE_AREAS.map((a) => (
            <SelectField
              key={a}
              label={LP.lifeArea[a]}
              name={a}
              required
              defaultValue={scores?.[a] ? String(scores[a]) : ""}
              placeholder="Elegí"
              options={Array.from({ length: 10 }, (_, i) => ({ value: String(10 - i), label: String(10 - i) }))}
            />
          ))}
        </div>
        <TextAreaField label="Una nota para vos (opcional)" name="note" maxLength={1000} rows={2} placeholder="Qué querés cambiar este mes" />
        <SubmitButton>Guardar</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}
