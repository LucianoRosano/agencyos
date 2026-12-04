"use client";

import { HABIT_MOMENTS, LP } from "@agencyos/core";
import { Sheet } from "@agencyos/ui";
import { type ReactNode, useState } from "react";
import { createHabitAction, updateHabitAction } from "@/app/(app)/vida/actions";
import { ActionForm, SubmitButton, useFieldError } from "@/components/action-form";
import { SelectField, TextAreaField, TextField } from "@/components/fields";

import { areaOptions, Trigger, typed } from "./form-bits";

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
