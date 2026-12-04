"use client";

import { addMonths, LP, todayAR } from "@agencyos/core";
import { Button, Menu, MenuItem } from "@agencyos/ui";
import { Download, Trash2 } from "lucide-react";
import { useState } from "react";
import { deleteEvalAction, recordOutcomeAction, restoreEvalAction, setChoiceAction } from "@/app/(app)/conviene/actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { TextAreaField, TextField } from "@/components/fields";
import { useAction } from "@/components/use-action";

function Chips({ name, options, value, onChange }: { name: string; options: [string, string][]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={name === "choice" ? "Qué decidiste" : "Cómo salió"}>
      {options.map(([v, l]) => (
        <label
          key={v}
          className={`flex min-h-11 cursor-pointer items-center rounded-[10px] border px-3 text-[14px] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent md:min-h-9 md:text-[13px] ${value === v ? "border-accent bg-accent-soft text-text" : "border-border text-text-muted"}`}
        >
          <input type="radio" name={name} value={v} checked={value === v} onChange={() => onChange(v)} className="sr-only" />
          {l}
        </label>
      ))}
    </div>
  );
}

/** Qué decidiste y cuándo mirar cómo salió. */
export function ChoiceForm({ id, choice, reviewOn }: { id: string; choice: string; reviewOn: string | null }) {
  const [value, setValue] = useState(choice);
  const today = todayAR();
  return (
    <ActionForm action={setChoiceAction.bind(null, id)} successMessage="Decisión guardada" className="gap-3">
      <Chips name="choice" options={Object.entries(LP.decisionChoice)} value={value} onChange={setValue} />
      {value !== "pending" ? (
        <TextField
          label="Revisar cómo salió el"
          name="reviewOn"
          type="date"
          min={today}
          defaultValue={reviewOn ?? (value === "yes" ? addMonths(today, 3) : "")}
          hint="Ese día te llega un aviso para anotar cómo salió."
          className="md:max-w-60 [&_input]:text-base md:[&_input]:text-sm"
        />
      ) : null}
      <div>
        <SubmitButton variant="secondary">Guardar</SubmitButton>
      </div>
    </ActionForm>
  );
}

/** Cómo salió y qué aprendiste. */
export function OutcomeForm({ id, outcome, learned }: { id: string; outcome: string | null; learned: string | null }) {
  const [value, setValue] = useState(outcome ?? "");
  return (
    <ActionForm action={recordOutcomeAction.bind(null, id)} successMessage="Aprendizaje guardado" className="gap-3">
      <Chips name="outcome" options={Object.entries(LP.decisionOutcome)} value={value} onChange={setValue} />
      <TextAreaField
        label="¿Qué aprendiste?"
        name="learnedMd"
        rows={3}
        maxLength={5000}
        defaultValue={learned ?? ""}
        placeholder="Qué calculaste bien, qué no, qué harías distinto la próxima."
      />
      <div>
        <SubmitButton variant="secondary">Guardar aprendizaje</SubmitButton>
      </div>
    </ActionForm>
  );
}

/** Descargar el PDF y mandar a la papelera (con «Deshacer»). */
export function EvalActions({ id, title }: { id: string; title: string }) {
  const { exec } = useAction();
  return (
    <>
      <Button asChild variant="secondary" size="sm">
        <a href={`/conviene/${id}/pdf`} download>
          <Download className="size-4" aria-hidden />
          Descargar PDF
        </a>
      </Button>
      <Menu
        trigger={
          <Button variant="ghost" size="sm" aria-label={`Más acciones de «${title}»`}>
            Más
          </Button>
        }
      >
        <MenuItem
          danger
          icon={<Trash2 />}
          onSelect={() =>
            confirm(`¿Mandar «${title}» a la papelera? La podés recuperar.`) &&
            exec(() => deleteEvalAction(id), { success: "Evaluación en la papelera", undo: () => restoreEvalAction(id), redirectTo: "/conviene" })
          }
        >
          Mandar a la papelera
        </MenuItem>
      </Menu>
    </>
  );
}
