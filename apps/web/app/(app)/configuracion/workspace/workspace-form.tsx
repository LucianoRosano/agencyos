"use client";

import { ActionForm, SubmitButton } from "@/components/action-form";
import { TextAreaField, TextField } from "@/components/fields";
import { saveWorkspaceAction } from "../actions";

export function WorkspaceForm({ s, usedMb }: { s: Record<string, unknown>; usedMb?: number }) {
  const v = (k: string) => (s[k] === undefined || s[k] === null ? "" : String(s[k]));
  return (
    <ActionForm action={saveWorkspaceAction} successMessage="Datos guardados">
      <div className="grid gap-4 md:grid-cols-2">
        <TextField
          label="Nombre del negocio"
          name="agencyName"
          defaultValue={v("agencyName")}
          placeholder="Ej.: Estudio Norte"
          hint="Es lo que ven tus clientes en presupuestos, constancias y el portal."
        />
        <TextField
          label="A qué se dedica (opcional)"
          name="agencyTagline"
          defaultValue={v("agencyTagline")}
          placeholder="Ej.: Diseño y desarrollo web"
          hint="Una frase corta que va debajo del nombre."
        />
        <TextField
          label="Persona de contacto"
          name="contactName"
          autoComplete="name"
          defaultValue={v("contactName")}
          hint="Los textos para clientes dicen «Escribile a…» con este nombre."
        />
        <TextField label="Email de contacto" name="agencyEmail" type="email" autoComplete="email" defaultValue={v("agencyEmail")} />
        <TextField label="WhatsApp / teléfono" name="agencyPhone" type="tel" autoComplete="tel" defaultValue={v("agencyPhone")} placeholder="11 1234-5678" />
        <TextField label="Sitio web" name="agencyWebsite" defaultValue={v("agencyWebsite")} placeholder="tunegocio.com.ar" />
        <TextField label="Ciudad" name="agencyCity" defaultValue={v("agencyCity")} placeholder="Ej.: Rosario, Santa Fe" />
      </div>
      <TextAreaField label="Pie de los presupuestos (opcional)" name="quoteFooter" defaultValue={v("quoteFooter")} rows={2} />
      <div className="grid gap-4 md:grid-cols-2">
        <TextField label="Días sin actividad para marcar «frenado»" name="stalledDays" type="number" min={3} max={90} defaultValue={v("stalledDays") || "14"} />
        <TextField
          label="Límite sugerido de proyectos activos"
          name="maxActiveProjects"
          type="number"
          min={1}
          max={50}
          defaultValue={v("maxActiveProjects") || "8"}
        />
        <TextField
          label="Horas de trabajo por día hábil"
          name="dailyCapacityHours"
          type="number"
          min={1}
          max={16}
          defaultValue={v("dailyCapacityHours") || "6"}
          hint="Se usa en Tareas para mostrar la carga de la semana contra tu capacidad."
        />
        <TextField
          label="Cuota de la Biblioteca (MB)"
          name="storageQuotaMb"
          type="number"
          min={100}
          max={1000000}
          defaultValue={v("storageQuotaMb") || "5000"}
          hint={usedMb !== undefined ? `En uso: ${usedMb.toLocaleString("es-AR")} MB. Bajarla no borra archivos; solo frena las subidas nuevas.` : undefined}
        />
      </div>
      <SubmitButton className="self-start">Guardar</SubmitButton>
    </ActionForm>
  );
}
