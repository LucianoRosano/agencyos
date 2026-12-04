"use client";

import { LP } from "@agencyos/core";
import { Sheet } from "@agencyos/ui";
import { type ReactNode, useState } from "react";
import { createGoalAction, logGoalAction, updateGoalAction } from "@/app/(app)/vida/actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { SelectField, TextAreaField, TextField } from "@/components/fields";

import { areaOptions, Trigger, typed } from "./form-bits";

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
