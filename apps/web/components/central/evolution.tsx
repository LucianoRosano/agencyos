"use client";

import { Button, Sheet } from "@agencyos/ui";
import { PackageSearch, Pencil, Plus, RefreshCw, ScrollText, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import {
  addImprovementAction,
  checkDependenciesAction,
  deleteRadarAction,
  improvementStatusAction,
  restoreRadarAction,
  scanEvolutionAction,
  upsertRadarAction,
  weeklyEvolutionReportAction,
} from "@/app/(app)/central/actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { SelectField, TextAreaField, TextField } from "@/components/fields";
import { Trigger } from "@/components/life/form-bits";
import { useAction } from "@/components/use-action";

type Opt = { value: string; label: string };

/** Revisar ahora: mide el sistema y actualiza las propuestas (lo mismo que hace el worker cada día). */
export function EvolutionActions() {
  const router = useRouter();
  const scan = useAction();
  const report = useAction();
  const deps = useAction();
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        size="sm"
        loading={scan.pending}
        onClick={() => scan.exec(() => scanEvolutionAction(), { success: "Revisión hecha", onDone: () => router.refresh() })}
      >
        <RefreshCw className="size-4" aria-hidden />
        Revisar ahora
      </Button>
      <Button
        size="sm"
        variant="secondary"
        loading={deps.pending}
        onClick={() => deps.exec(() => checkDependenciesAction(), { success: "Dependencias revisadas", onDone: () => router.refresh() })}
      >
        <PackageSearch className="size-4" aria-hidden />
        Revisar dependencias
      </Button>
      <Button
        size="sm"
        variant="secondary"
        loading={report.pending}
        onClick={() => report.exec(() => weeklyEvolutionReportAction(), { success: "Informe semanal armado", onDone: () => router.refresh() })}
      >
        <ScrollText className="size-4" aria-hidden />
        Armar informe semanal
      </Button>
    </div>
  );
}

/** Cambiar el estado de una propuesta. Aprobar, rechazar o postergar lo decide solo una persona. */
export function ImprovementStatusForm({ id, status, options }: { id: string; status: string; options: Opt[] }) {
  const router = useRouter();
  const [next, setNext] = useState(status);
  return (
    <ActionForm action={improvementStatusAction.bind(null, id)} successMessage="Estado actualizado" onSuccess={() => router.refresh()}>
      <SelectField label="Estado" name="status" options={options} defaultValue={status} onChange={(e) => setNext(e.currentTarget.value)} />
      {next === "deferred" ? <TextField label="Revisar de nuevo el" name="reviewAt" type="date" required /> : null}
      <TextAreaField
        label={next === "rejected" ? "Por qué la rechazás" : "Nota de la decisión"}
        name="note"
        rows={2}
        maxLength={2000}
        required={next === "rejected"}
        hint={next === "rejected" ? "No se vuelve a proponer salvo que cambien los datos." : undefined}
      />
      <TextAreaField
        label="Qué aprendimos"
        name="learnings"
        rows={2}
        maxLength={4000}
        hint="Queda en la memoria de la evolución: qué funcionó, qué no y qué revisar."
      />
      <SubmitButton>Guardar</SubmitButton>
    </ActionForm>
  );
}

export function NewImprovement() {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      wide
      title="Proponer una mejora"
      description="Algo que notaste o querés que el sistema haga mejor. Sigue el mismo camino que las detectadas: se propone, decidís vos y se verifica."
      trigger={
        <Trigger variant="secondary" icon={<Plus className="size-4" aria-hidden />}>
          Proponer mejora
        </Trigger>
      }
    >
      <ActionForm action={addImprovementAction} successMessage="Propuesta guardada" redirectTo={(d) => `/central/evolucion/${d.id}`}>
        <TextField label="Título" name="title" required maxLength={200} />
        <TextField label="Área" name="area" required maxLength={80} placeholder="Ej.: Trading, Vida, Finanzas, Infraestructura" />
        <TextAreaField label="Problema o necesidad" name="problem" required rows={3} maxLength={4000} />
        <TextAreaField label="Mejora propuesta" name="proposal" required rows={3} maxLength={4000} />
        <TextAreaField label="Beneficio esperado" name="benefit" rows={2} maxLength={1000} />
        <TextField label="Costo estimado" name="cost" maxLength={500} placeholder="Ej.: sin costo · USD 10/mes · 2 días de trabajo" />
        <TextAreaField label="Cómo verificar que funcionó" name="verification" rows={2} maxLength={1000} />
        <div className="grid gap-4 md:grid-cols-2">
          <SelectField
            label="Prioridad"
            name="priority"
            defaultValue="3"
            options={[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: n === 1 ? "1 (máxima)" : n === 5 ? "5 (mínima)" : String(n) }))}
          />
          <SelectField
            label="Complejidad"
            name="complexity"
            defaultValue="media"
            options={[
              { value: "baja", label: "Baja" },
              { value: "media", label: "Media" },
              { value: "alta", label: "Alta" },
            ]}
          />
        </div>
        <SubmitButton>Guardar</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

export type RadarItemForm = {
  id?: string;
  name?: string;
  category?: string;
  ring?: string;
  description?: string;
  url?: string | null;
  docsUrl?: string | null;
  repoUrl?: string | null;
  license?: string | null;
  price?: string | null;
  maintenance?: string | null;
  compatibility?: string | null;
  benefits?: string | null;
  limitations?: string | null;
  risks?: string | null;
  alternatives?: string | null;
  recommendation?: string | null;
};

export function RadarForm({ item, rings, trigger }: { item?: RadarItemForm; rings: Opt[]; trigger?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const i = item ?? {};
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      wide
      title={item?.id ? `Editar «${item.name}»` : "Agregar al radar"}
      description="Herramienta, modelo, API o servicio a evaluar. Anotá estabilidad, licencia, costo y utilidad real: lo nuevo no es mejor por ser nuevo."
      trigger={
        trigger ?? (
          <Trigger icon={<Plus className="size-4" aria-hidden />} variant="secondary">
            Agregar tecnología
          </Trigger>
        )
      }
    >
      <ActionForm
        action={upsertRadarAction}
        successMessage="Radar actualizado"
        onSuccess={() => {
          setOpen(false);
          router.refresh();
        }}
      >
        {i.id ? <input type="hidden" name="id" value={i.id} /> : null}
        <div className="grid gap-4 md:grid-cols-2">
          <TextField label="Nombre" name="name" required maxLength={120} defaultValue={i.name} />
          <TextField
            label="Categoría"
            name="category"
            required
            maxLength={80}
            defaultValue={i.category}
            placeholder="Ej.: Modelo de IA, Base de datos, API de datos"
          />
        </div>
        <SelectField label="Recomendación" name="ring" options={rings} defaultValue={i.ring ?? "assess"} />
        <TextAreaField label="Descripción" name="description" rows={2} maxLength={2000} defaultValue={i.description} />
        <div className="grid gap-4 md:grid-cols-3">
          <TextField label="Página oficial" name="url" type="url" defaultValue={i.url ?? ""} />
          <TextField label="Documentación" name="docsUrl" type="url" defaultValue={i.docsUrl ?? ""} />
          <TextField label="Repositorio" name="repoUrl" type="url" defaultValue={i.repoUrl ?? ""} />
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <TextField label="Licencia" name="license" maxLength={120} defaultValue={i.license ?? ""} />
          <TextField label="Precio" name="price" maxLength={200} defaultValue={i.price ?? ""} />
          <TextField label="Mantenimiento" name="maintenance" maxLength={300} defaultValue={i.maintenance ?? ""} />
        </div>
        <TextAreaField label="Compatibilidad con AGENCYOS" name="compatibility" rows={2} maxLength={1000} defaultValue={i.compatibility ?? ""} />
        <TextAreaField label="Beneficios" name="benefits" rows={2} maxLength={2000} defaultValue={i.benefits ?? ""} />
        <TextAreaField label="Limitaciones" name="limitations" rows={2} maxLength={2000} defaultValue={i.limitations ?? ""} />
        <TextAreaField label="Riesgos" name="risks" rows={2} maxLength={2000} defaultValue={i.risks ?? ""} />
        <TextField label="Alternativas" name="alternatives" maxLength={1000} defaultValue={i.alternatives ?? ""} />
        <TextAreaField label="Recomendación final" name="recommendation" rows={2} maxLength={2000} defaultValue={i.recommendation ?? ""} />
        <SubmitButton>Guardar</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

export function RadarRowActions({ item, rings }: { item: RadarItemForm & { id: string }; rings: Opt[] }) {
  const { exec, pending } = useAction();
  const router = useRouter();
  return (
    <div className="flex gap-1">
      <RadarForm
        item={item}
        rings={rings}
        trigger={
          <Button variant="ghost" size="sm" aria-label={`Editar ${item.name}`}>
            <Pencil className="size-4" aria-hidden />
          </Button>
        }
      />
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Quitar ${item.name} del radar`}
        loading={pending}
        onClick={() => {
          if (!confirm(`¿Quitar «${item.name}» del radar?`)) return;
          exec(() => deleteRadarAction(item.id), { success: "Quitada del radar", undo: () => restoreRadarAction(item.id), onDone: () => router.refresh() });
        }}
      >
        <Trash2 className="size-4" aria-hidden />
      </Button>
    </div>
  );
}
