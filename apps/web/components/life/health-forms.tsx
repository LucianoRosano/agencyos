"use client";

import { CHECKUP_KIND_LABEL, CHECKUP_KINDS, WORKOUT_TYPES } from "@agencyos/core/health";
import { Button, Sheet } from "@agencyos/ui";
import { Check, Download, Dumbbell, FileUp, Pencil, Plus, RotateCcw, Target, Trash2 } from "lucide-react";
import { type ReactNode, useId, useState, useTransition } from "react";
import {
  addWorkoutAction,
  checkupDoneAction,
  createCheckupAction,
  deleteCheckupAction,
  deleteLogAction,
  importHealthAction,
  logDayAction,
  restoreCheckupAction,
  restoreLogAction,
  setTargetsAction,
  updateCheckupAction,
} from "@/app/(app)/vida/health-actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { SelectField, TextAreaField, TextField } from "@/components/fields";
import { useAction } from "@/components/use-action";
import { toast } from "@/lib/toast";
import { Trigger } from "./form-bits";

const SCALE = [
  { value: "1", label: "1 · Muy mal" },
  { value: "2", label: "2 · Mal" },
  { value: "3", label: "3 · Normal" },
  { value: "4", label: "4 · Bien" },
  { value: "5", label: "5 · Muy bien" },
];
const INTENSITY = [
  { value: "1", label: "1 · Muy suave" },
  { value: "2", label: "2 · Suave" },
  { value: "3", label: "3 · Moderado" },
  { value: "4", label: "4 · Fuerte" },
  { value: "5", label: "5 · Al máximo" },
];
const typed = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(v).replace(".", ","));

// ---------------------------------------------------------------- el día

export type DayValues = {
  sleep: number | null;
  sleepQuality: number | null;
  steps: number | null;
  water: number | null;
  weight: number | null;
  food: number | null;
};

export function DayForm({ today, values }: { today: string; values: DayValues }) {
  return (
    <ActionForm key={JSON.stringify(values)} action={logDayAction} successMessage="Anotado" className="grid gap-3 md:grid-cols-3">
      <TextField label="Día" name="day" id="h-day" type="date" defaultValue={today} max={today} />
      <TextField label="Horas de sueño" name="sleep" id="h-sleep" inputMode="decimal" defaultValue={typed(values.sleep)} placeholder="Ej.: 7,5" />
      <SelectField
        label="¿Cómo dormiste?"
        name="sleepQuality"
        id="h-sleepq"
        defaultValue={typed(values.sleepQuality)}
        placeholder="Sin anotar"
        options={SCALE}
      />
      <TextField label="Pasos" name="steps" id="h-steps" inputMode="numeric" defaultValue={typed(values.steps)} placeholder="Ej.: 8.000" />
      <TextField label="Agua (litros)" name="water" id="h-water" inputMode="decimal" defaultValue={typed(values.water)} placeholder="Ej.: 2" />
      <SelectField label="¿Cómo comiste?" name="food" id="h-food" defaultValue={typed(values.food)} placeholder="Sin anotar" options={SCALE} />
      <TextField label="Peso en kg (opcional)" name="weight" id="h-weight" inputMode="decimal" defaultValue={typed(values.weight)} />
      <div className="flex items-end md:col-span-2">
        <SubmitButton>Guardar el día</SubmitButton>
      </div>
    </ActionForm>
  );
}

// ---------------------------------------------------------------- entrenamientos

export function WorkoutSheet({ today }: { today: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title="Entrenamiento"
      description="Qué hiciste, cuánto tiempo y cómo te sentiste."
      trigger={<Trigger icon={<Dumbbell className="size-4" aria-hidden />}>Entrenamiento</Trigger>}
    >
      <ActionForm action={addWorkoutAction} successMessage="Entrenamiento anotado" onSuccess={() => setOpen(false)}>
        <div className="grid gap-3 md:grid-cols-2">
          <SelectField label="Qué hiciste" name="label" id="w-label" defaultValue="Caminar" options={WORKOUT_TYPES.map((t) => ({ value: t, label: t }))} />
          <TextField label="Día" name="day" id="w-day" type="date" defaultValue={today} max={today} />
          <TextField label="Minutos" name="minutes" id="w-minutes" required inputMode="numeric" />
          <TextField label="Distancia en km (opcional)" name="distance" id="w-distance" inputMode="decimal" />
        </div>
        <SelectField label="Intensidad (opcional)" name="intensity" id="w-intensity" placeholder="Sin anotar" options={INTENSITY} />
        <TextAreaField label="Nota (opcional, cifrada)" name="note" id="w-note" rows={2} maxLength={1000} />
        <SubmitButton>Anotar</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

export function WorkoutDelete({ id, label }: { id: string; label: string }) {
  const { exec } = useAction();
  return (
    <Button
      variant="ghost"
      size="sm"
      aria-label={`Mandar «${label}» a la papelera`}
      onClick={() =>
        confirm("¿Mandar este entrenamiento a la papelera? Podés recuperarlo durante 30 días.") &&
        exec(() => deleteLogAction(id), { success: "En la papelera", undo: () => restoreLogAction(id) })
      }
    >
      <Trash2 className="size-4" aria-hidden />
    </Button>
  );
}

// ---------------------------------------------------------------- objetivos

export function TargetsSheet({ values }: { values: { sleep?: number; steps?: number; workouts?: number; water?: number } }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title="Tus objetivos"
      description="Los tuyos, no los de una tabla. Dejá vacío lo que no quieras seguir."
      trigger={
        <Trigger variant="secondary" icon={<Target className="size-4" aria-hidden />}>
          Objetivos
        </Trigger>
      }
    >
      <ActionForm action={setTargetsAction} successMessage="Objetivos guardados" onSuccess={() => setOpen(false)}>
        <div className="grid gap-3 md:grid-cols-2">
          <TextField label="Horas de sueño por noche" name="sleep" id="t-sleep" inputMode="decimal" defaultValue={typed(values.sleep)} placeholder="Ej.: 7,5" />
          <TextField label="Pasos por día" name="steps" id="t-steps" inputMode="numeric" defaultValue={typed(values.steps)} placeholder="Ej.: 8000" />
          <TextField
            label="Entrenamientos por semana"
            name="workouts"
            id="t-workouts"
            inputMode="numeric"
            defaultValue={typed(values.workouts)}
            placeholder="Ej.: 3"
          />
          <TextField label="Litros de agua por día" name="water" id="t-water" inputMode="decimal" defaultValue={typed(values.water)} placeholder="Ej.: 2" />
        </div>
        <SubmitButton>Guardar</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

// ---------------------------------------------------------------- turnos y controles

export type CheckupValues = {
  id: string;
  title: string;
  kind: string;
  who: string | null;
  dueOn: string | null;
  at: string | null;
  everyMonths: number | null;
  note: string;
};

export function CheckupSheet({ checkup, trigger }: { checkup?: CheckupValues; trigger?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title={checkup ? "Editar" : "Turno o control"}
      description="Un turno con fecha, o un control que se repite (por ejemplo, el clínico una vez por año)."
      trigger={
        trigger ?? (
          <Trigger variant="secondary" icon={<Plus className="size-4" aria-hidden />}>
            Turno
          </Trigger>
        )
      }
    >
      <ActionForm
        key={checkup ? `${checkup.kind}-${checkup.everyMonths}` : "new"}
        action={checkup ? updateCheckupAction.bind(null, checkup.id) : createCheckupAction}
        successMessage="Guardado"
        onSuccess={() => setOpen(false)}
      >
        <TextField
          label="¿Qué?"
          name="title"
          id="c-title"
          required
          maxLength={160}
          defaultValue={checkup?.title ?? ""}
          placeholder="Ej.: Control clínico, dentista"
        />
        <div className="grid gap-3 md:grid-cols-2">
          <SelectField
            label="Tipo"
            name="kind"
            id="c-kind"
            defaultValue={checkup?.kind ?? "appointment"}
            options={CHECKUP_KINDS.map((k) => ({ value: k, label: CHECKUP_KIND_LABEL[k] }))}
          />
          <TextField label="Profesional o lugar (opcional)" name="who" id="c-who" maxLength={160} defaultValue={checkup?.who ?? ""} />
          <TextField label="Fecha (opcional)" name="dueOn" id="c-due" type="date" defaultValue={checkup?.dueOn ?? ""} />
          <TextField label="Hora (opcional)" name="at" id="c-at" type="time" defaultValue={checkup?.at?.slice(0, 5) ?? ""} />
        </div>
        <TextField
          label="Se repite cada (meses, opcional)"
          name="everyMonths"
          id="c-every"
          inputMode="numeric"
          defaultValue={checkup?.everyMonths ? String(checkup.everyMonths) : ""}
          hint="Al marcarlo como hecho, agendo el siguiente."
        />
        <TextAreaField label="Nota (opcional, cifrada)" name="note" id="c-note" rows={2} maxLength={2000} defaultValue={checkup?.note ?? ""} />
        <SubmitButton>Guardar</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

export function CheckupActions({ checkup, done }: { checkup: CheckupValues; done: boolean }) {
  const { exec } = useAction();
  return (
    <div className="flex shrink-0 gap-1">
      {done ? (
        <Button
          variant="ghost"
          size="sm"
          aria-label={`Volver «${checkup.title}» a pendiente`}
          onClick={() => exec(() => checkupDoneAction(checkup.id, false), { success: "Pendiente otra vez" })}
        >
          <RotateCcw className="size-4" aria-hidden />
        </Button>
      ) : (
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            let next: string | undefined;
            exec(() => checkupDoneAction(checkup.id, true), {
              success: checkup.everyMonths ? "Hecho · agendé el próximo" : "Hecho",
              onDone: (d) => {
                next = d.next ?? undefined;
              },
              undo: () => checkupDoneAction(checkup.id, false, next),
            });
          }}
        >
          <Check className="size-4" aria-hidden /> Fui
        </Button>
      )}
      <CheckupSheet
        checkup={checkup}
        trigger={
          <Button variant="ghost" size="sm" aria-label={`Editar «${checkup.title}»`}>
            <Pencil className="size-4" aria-hidden />
          </Button>
        }
      />
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Mandar «${checkup.title}» a la papelera`}
        onClick={() =>
          confirm("¿Mandar este turno a la papelera? Podés recuperarlo durante 30 días.") &&
          exec(() => deleteCheckupAction(checkup.id), { success: "En la papelera", undo: () => restoreCheckupAction(checkup.id) })
        }
      >
        <Trash2 className="size-4" aria-hidden />
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------- importar

const TEMPLATE = "fecha,tipo,valor,minutos,calidad,detalle\n2026-12-01,sueño,7.5,,4,\n2026-12-01,pasos,8200,,,\n2026-12-01,entrenamiento,5,40,3,Correr";

export function ImportSheet() {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [result, setResult] = useState<string | null>(null);
  const fileId = useId();
  function onFile(f: File | undefined) {
    if (!f) return;
    if (f.size > 1_900_000) {
      toast.error("El archivo es muy grande (máximo 1,9 MB). Exportá un período más corto.");
      return;
    }
    start(async () => {
      const text = await f.text();
      const r = await importHealthAction(text);
      if (!r.ok) {
        toast.error(r.error.message);
        setResult(null);
        return;
      }
      const d = r.data;
      setResult(
        `${d.inserted} ${d.inserted === 1 ? "dato nuevo" : "datos nuevos"}${d.duplicates ? ` · ${d.duplicates} ya estaban` : ""}${d.skipped ? ` · ${d.skipped} filas salteadas` : ""}.`,
      );
      toast.success("Importado");
    });
  }
  function downloadTemplate() {
    const url = URL.createObjectURL(new Blob([`﻿${TEMPLATE}\n`], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "salud-plantilla.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setResult(null);
      }}
      title="Importar datos"
      description="Un CSV con la plantilla, o el export de actividades de Strava o Garmin Connect. Lo repetido no se duplica."
      trigger={
        <Trigger variant="ghost" icon={<FileUp className="size-4" aria-hidden />}>
          Importar
        </Trigger>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-[14px] text-text-muted">
          Columnas: <code className="font-mono text-[13px] text-text">fecha, tipo, valor, minutos, calidad, detalle</code>. Tipos: sueño (horas), pasos,
          entrenamiento (km y minutos), agua (litros), peso (kg), comida (calidad 1 a 5). Apple Health no tiene conexión directa: ver Integraciones.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <label
            htmlFor={fileId}
            className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-[var(--radius-control)] border border-border bg-surface px-4 text-[14px] text-text hover:bg-surface-2"
          >
            <FileUp className="size-4 shrink-0" aria-hidden /> {pending ? "Importando…" : "Elegir archivo CSV"}
          </label>
          <input
            id={fileId}
            type="file"
            accept=".csv,text/csv,text/plain"
            className="sr-only"
            disabled={pending}
            onChange={(e) => onFile(e.target.files?.[0])}
          />
          <Button variant="ghost" className="h-11" onClick={downloadTemplate}>
            <Download className="size-4" aria-hidden /> Plantilla
          </Button>
        </div>
        {result ? (
          <p className="text-[14px] text-text" aria-live="polite">
            {result}
          </p>
        ) : null}
      </div>
    </Sheet>
  );
}
