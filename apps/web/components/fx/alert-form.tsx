"use client";

import { Button, Sheet } from "@agencyos/ui";
import { BellPlus, Trash2 } from "lucide-react";
import { type ComponentProps, type ReactNode, useState } from "react";
import { createFxAlertAction, deleteFxAlertAction, restoreFxAlertAction } from "@/app/(app)/divisas/actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { SelectField, TextField } from "@/components/fields";
import { useAction } from "@/components/use-action";

export const ALERT_SOURCE_OPTIONS = [
  { value: "oficial", label: "Dólar oficial" },
  { value: "bolsa", label: "Dólar MEP" },
  { value: "blue", label: "Dólar blue" },
  { value: "contadoconliqui", label: "Dólar CCL" },
  { value: "cripto", label: "Dólar cripto" },
  { value: "tarjeta", label: "Dólar tarjeta" },
  { value: "mayorista", label: "Dólar mayorista" },
  { value: "eur", label: "Euro (bancos)" },
  { value: "brl", label: "Real (bancos)" },
];
export const ALERT_KIND_OPTIONS = [
  { value: "above", label: "Pasa arriba de un precio" },
  { value: "below", label: "Baja de un precio" },
  { value: "move", label: "Se mueve más de un % en el día" },
  { value: "gap", label: "La brecha con el oficial pasa un %" },
];

function Trigger(props: ComponentProps<typeof Button>) {
  return (
    <Button size="sm" {...props}>
      <BellPlus className="size-4" aria-hidden />
      Nueva alerta
    </Button>
  );
}

export function FxAlertSheet({ trigger, source }: { trigger?: ReactNode; source?: string }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState("above");
  const isPct = kind === "move" || kind === "gap";
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title="Nueva alerta"
      description="Te avisamos una vez por día cuando se cumpla (en la campana, y por push o email si lo tenés activado)."
      trigger={trigger ?? <Trigger />}
    >
      <ActionForm action={createFxAlertAction} successMessage="Alerta creada" onSuccess={() => setOpen(false)}>
        <SelectField label="Qué cotización" name="source" defaultValue={source ?? "blue"} required options={ALERT_SOURCE_OPTIONS} />
        <SelectField label="Avisame cuando" name="kind" value={kind} onChange={(e) => setKind(e.target.value)} required options={ALERT_KIND_OPTIONS} />
        <TextField
          label={isPct ? "Porcentaje" : "Precio en pesos"}
          name="threshold"
          inputMode="decimal"
          required
          placeholder={isPct ? "3" : "1.700"}
          hint={isPct ? "Por ejemplo 3 para «3 %»." : "Lo que cuesta un dólar (precio de venta)."}
        />
        <TextField label="Nota (opcional)" name="note" placeholder="Para qué la querés: «comprar para el viaje»" />
        <SubmitButton>Crear alerta</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

export function FxAlertDelete({ id, label }: { id: string; label: string }) {
  const { exec } = useAction();
  return (
    <Button
      variant="ghost"
      size="sm"
      aria-label={`Borrar la alerta: ${label}`}
      onClick={() =>
        confirm(`¿Borrar la alerta «${label}»?`) && exec(() => deleteFxAlertAction(id), { success: "Alerta borrada", undo: () => restoreFxAlertAction(id) })
      }
    >
      <Trash2 className="size-4" aria-hidden />
    </Button>
  );
}
