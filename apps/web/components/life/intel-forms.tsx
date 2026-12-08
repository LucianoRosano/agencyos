"use client";

import {
  BALANCE_DIMS,
  BALANCE_LABEL,
  type BalanceWeights,
  FACT_CATEGORIES,
  FACT_CATEGORY_LABEL,
  LIFE_MODULE_LABEL,
  LIFE_MODULES,
  type LifeModule,
} from "@agencyos/core/lifeintel";
import { Button, Input, Sheet } from "@agencyos/ui";
import { Check, Clock, Download, Pencil, Plus, RotateCcw, X } from "lucide-react";
import { type ReactNode, useState } from "react";
import {
  addFactAction,
  factStatusAction,
  oppAction,
  resetOppAction,
  saveBalancePrefsAction,
  saveLifeModulesAction,
  updateFactAction,
} from "@/app/(app)/vida/intel-actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { CheckField, SelectField, TextAreaField } from "@/components/fields";
import { useAction } from "@/components/use-action";
import { toast } from "@/lib/toast";
import { Trigger } from "./form-bits";

// ---------------------------------------------------------------- perfil

type FactValues = { id: string; statement: string; category: string; domain: string };

export function FactSheet({ f, trigger }: { f?: FactValues; trigger?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title={f ? "Corregir" : "Algo que es cierto de vos"}
      description={
        f ? "Si lo corregís, queda como dato tuyo y validado." : "Lo que escribís vos entra validado. Sirve para que las sugerencias te conozcan mejor."
      }
      trigger={trigger ?? <Trigger icon={<Plus className="size-4" aria-hidden />}>Agregar</Trigger>}
    >
      <ActionForm
        key={f ? `${f.category}-${f.domain}` : "new"}
        action={f ? updateFactAction.bind(null, f.id) : addFactAction}
        successMessage="Guardado"
        onSuccess={() => setOpen(false)}
        resetOnSuccess={!f}
      >
        <TextAreaField
          label="Qué"
          name="statement"
          id="fact-statement"
          rows={2}
          maxLength={500}
          required
          defaultValue={f?.statement ?? ""}
          placeholder="Ej.: Rindo mejor a la mañana; los domingos son para la familia."
        />
        <div className="grid gap-3 md:grid-cols-2">
          <SelectField
            label="Tipo"
            name="category"
            id="fact-category"
            defaultValue={f?.category ?? "preference"}
            options={FACT_CATEGORIES.map((c) => ({ value: c, label: FACT_CATEGORY_LABEL[c] }))}
          />
          <SelectField
            label="Área"
            name="domain"
            id="fact-domain"
            defaultValue={f?.domain ?? "plan"}
            options={LIFE_MODULES.map((m) => ({ value: m, label: LIFE_MODULE_LABEL[m] }))}
          />
        </div>
        <SubmitButton>Guardar</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

export function FactActions({ f, status }: { f: FactValues; status: string }) {
  const { exec } = useAction();
  const set = (s: "suggested" | "validated" | "rejected", msg: string) =>
    exec(() => factStatusAction(f.id, s), { success: msg, undo: () => factStatusAction(f.id, status as "suggested") });
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-1">
      {status === "suggested" ? (
        <>
          <Button variant="secondary" size="sm" onClick={() => set("validated", "Validado")}>
            <Check className="size-4" aria-hidden /> Es cierto
          </Button>
          <Button variant="ghost" size="sm" onClick={() => set("rejected", "Descartado")}>
            <X className="size-4" aria-hidden /> No
          </Button>
        </>
      ) : status === "validated" ? (
        <>
          <FactSheet
            f={f}
            trigger={
              <Button variant="ghost" size="sm" aria-label="Corregir">
                <Pencil className="size-4" aria-hidden />
              </Button>
            }
          />
          <Button variant="ghost" size="sm" onClick={() => set("rejected", "Descartado")}>
            Ya no es así
          </Button>
        </>
      ) : (
        <Button variant="ghost" size="sm" onClick={() => set("suggested", "Lo vuelvo a sugerir")}>
          <RotateCcw className="size-4" aria-hidden /> Recuperar
        </Button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- oportunidades

export function OppActions({ k, title }: { k: string; title: string }) {
  const { exec } = useAction();
  return (
    <div className="flex shrink-0 flex-wrap gap-1">
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Posponer «${title}» una semana`}
        onClick={() => exec(() => oppAction(k, "snooze"), { success: "Te lo recuerdo en 7 días", undo: () => oppAction(k, "restore") })}
      >
        <Clock className="size-4" aria-hidden /> En una semana
      </Button>
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Descartar «${title}»`}
        onClick={() => exec(() => oppAction(k, "dismiss"), { success: "Descartada", undo: () => oppAction(k, "restore") })}
      >
        <X className="size-4" aria-hidden /> No me sirve
      </Button>
    </div>
  );
}

export function ResetOppButton({ count }: { count: number }) {
  const { exec } = useAction();
  if (!count) return null;
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={() => confirm("¿Volver a mostrar todas las oportunidades que descartaste o pospusiste?") && exec(() => resetOppAction(), { success: "Listo" })}
    >
      <RotateCcw className="size-4" aria-hidden /> Mostrar las {count} ocultas
    </Button>
  );
}

// ---------------------------------------------------------------- equilibrio

const WEIGHTS = [
  { value: "0", label: "No cuenta" },
  { value: "1", label: "Normal" },
  { value: "2", label: "Importa más" },
  { value: "3", label: "Lo más importante" },
];

export function BalanceWeightsForm({ weights }: { weights: BalanceWeights }) {
  return (
    <ActionForm action={saveBalancePrefsAction} successMessage="Guardado" className="gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        {BALANCE_DIMS.map((d) => (
          <SelectField key={d} label={BALANCE_LABEL[d]} name={`w_${d}`} id={`w-${d}`} defaultValue={String(weights[d] ?? 1)} options={WEIGHTS} />
        ))}
      </div>
      <SubmitButton className="self-start">Guardar pesos</SubmitButton>
    </ActionForm>
  );
}

// ---------------------------------------------------------------- privacidad

export function ModulesForm({ enabled, canHealth }: { enabled: Record<LifeModule, boolean>; canHealth: boolean }) {
  return (
    <ActionForm action={saveLifeModulesAction} successMessage="Guardado" className="gap-2">
      <div className="grid gap-x-4 sm:grid-cols-2">
        {LIFE_MODULES.filter((m) => m !== "health" || canHealth).map((m) => (
          <CheckField key={m} label={LIFE_MODULE_LABEL[m]} name={m} defaultChecked={enabled[m]} />
        ))}
      </div>
      <SubmitButton className="self-start">Guardar módulos</SubmitButton>
    </ActionForm>
  );
}

export function ExportLifeButton() {
  const [pw, setPw] = useState("");
  const [pending, setPending] = useState(false);
  return (
    <form
      className="flex flex-col gap-2 md:max-w-md md:flex-row"
      onSubmit={async (e) => {
        e.preventDefault();
        setPending(true);
        const res = await fetch("/api/vida/exportar", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ password: pw }),
        });
        setPending(false);
        if (!res.ok) return toast.error(res.status === 403 ? "Contraseña incorrecta" : "No se pudo exportar");
        const blob = await res.blob();
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `vida-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(a.href);
        setPw("");
        toast.success("Descargado");
      }}
    >
      <Input type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Confirmá tu contraseña" aria-label="Contraseña" required />
      <Button type="submit" variant="secondary" loading={pending}>
        <Download className="size-4" aria-hidden /> Exportar mis datos
      </Button>
    </form>
  );
}
