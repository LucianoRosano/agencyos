"use client";

import { Button, Sheet } from "@agencyos/ui";
import { CheckCheck, Pencil, Siren, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import {
  createIncidentAction,
  createRiskAction,
  deleteIncidentAction,
  deleteRiskAction,
  incidentFromSignalAction,
  incidentNoteAction,
  incidentStatusAction,
  postmortemAction,
  restoreIncidentAction,
  restoreRiskAction,
  reviewRiskAction,
  updateRiskAction,
} from "@/app/(app)/central/monitoreo/actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { SelectField, TextAreaField, TextField } from "@/components/fields";
import { Trigger } from "@/components/life/form-bits";
import { useAction } from "@/components/use-action";
import { toast } from "@/lib/toast";

type Opt = { value: string; label: string };

export type RiskValues = {
  id: string;
  title: string;
  description: string | null;
  category: string;
  probability: number;
  impact: number;
  status: string;
  ventureId: string | null;
  objectiveId: string | null;
  owner: string | null;
  mitigation: string | null;
  contingency: string | null;
  reviewOn: string | null;
};

export type RiskOptions = {
  categories: Opt[];
  statuses: Opt[];
  probability: Opt[];
  impact: Opt[];
  ventures: Opt[];
  objectives: Opt[];
};

// ——— Riesgos ———

export function RiskSheet({ risk, options, trigger }: { risk?: RiskValues; options: RiskOptions; trigger?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [p, setP] = useState(String(risk?.probability ?? 3));
  const [i, setI] = useState(String(risk?.impact ?? 3));
  const score = Number(p) * Number(i);
  const critical = score >= 15;
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      wide
      title={risk ? "Editar riesgo" : "Nuevo riesgo"}
      description="Qué puede salir mal, qué tan probable es, cuánto dolería y qué harías. Lo crítico necesita plan de contingencia."
      trigger={trigger ?? <Trigger>Registrar riesgo</Trigger>}
    >
      <ActionForm
        action={risk ? updateRiskAction.bind(null, risk.id) : createRiskAction}
        successMessage={risk ? "Riesgo guardado" : "Riesgo registrado"}
        onSuccess={() => setOpen(false)}
      >
        <TextField
          label="Riesgo"
          name="title"
          required
          maxLength={160}
          defaultValue={risk?.title ?? ""}
          placeholder="Ej.: Se corta el proveedor principal de papel"
        />
        <TextAreaField label="Descripción (opcional)" name="description" rows={2} maxLength={4000} defaultValue={risk?.description ?? ""} />
        <div className="grid gap-3 md:grid-cols-2">
          <SelectField label="Categoría" name="category" options={options.categories} defaultValue={risk?.category ?? ""} placeholder="Elegí una" required />
          <SelectField label="Estado" name="status" options={options.statuses} defaultValue={risk?.status ?? "abierto"} />
          <SelectField label="Probabilidad" name="probability" options={options.probability} value={p} onChange={(e) => setP(e.target.value)} />
          <SelectField
            label="Impacto"
            name="impact"
            options={options.impact}
            value={i}
            onChange={(e) => setI(e.target.value)}
            hint={`Puntaje ${score} de 25${critical ? ": crítico" : score >= 10 ? ": alto" : ""}`}
          />
          <SelectField label="Negocio (opcional)" name="ventureId" options={options.ventures} defaultValue={risk?.ventureId ?? ""} placeholder="Ninguno" />
          {options.objectives.length ? (
            <SelectField
              label="Objetivo (opcional)"
              name="objectiveId"
              options={options.objectives}
              defaultValue={risk?.objectiveId ?? ""}
              placeholder="Ninguno"
            />
          ) : null}
          <TextField label="Responsable (opcional)" name="owner" maxLength={120} defaultValue={risk?.owner ?? ""} />
          <TextField label="Próxima revisión" name="reviewOn" type="date" defaultValue={risk?.reviewOn ?? ""} />
        </div>
        <TextAreaField label="Cómo lo prevenís (mitigación)" name="mitigation" rows={2} maxLength={4000} defaultValue={risk?.mitigation ?? ""} />
        <TextAreaField
          label="Qué hacés si pasa (contingencia)"
          name="contingency"
          rows={2}
          maxLength={4000}
          required={critical}
          defaultValue={risk?.contingency ?? ""}
          hint={critical ? "Obligatorio en un riesgo crítico." : undefined}
        />
        <SubmitButton>{risk ? "Guardar" : "Registrar"}</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

export function RiskRowActions({ risk, options }: { risk: RiskValues; options: RiskOptions }) {
  const router = useRouter();
  const { exec, pending } = useAction();
  return (
    <div className="flex flex-wrap gap-2">
      <RiskSheet
        risk={risk}
        options={options}
        trigger={
          <Trigger variant="secondary" icon={<Pencil className="size-4" aria-hidden />} aria-label={`Editar «${risk.title}»`}>
            Editar
          </Trigger>
        }
      />
      <Button
        size="sm"
        variant="ghost"
        loading={pending}
        aria-label={`Marcar «${risk.title}» como revisado`}
        onClick={() => exec(() => reviewRiskAction(risk.id), { success: "Revisado: próxima revisión en 30 días", onDone: () => router.refresh() })}
      >
        <CheckCheck className="size-4" aria-hidden />
        Revisado
      </Button>
      <Button
        size="sm"
        variant="ghost"
        aria-label={`Mandar «${risk.title}» a la papelera`}
        onClick={() =>
          confirm(`¿Mandar el riesgo «${risk.title}» a la papelera?`) &&
          exec(() => deleteRiskAction(risk.id), { success: "Riesgo en la papelera", undo: () => restoreRiskAction(risk.id), onDone: () => router.refresh() })
        }
      >
        <Trash2 className="size-4" aria-hidden />
        Papelera
      </Button>
    </div>
  );
}

// ——— Incidentes ———

export function IncidentSheet({ severities, ventures, risks }: { severities: Opt[]; ventures: Opt[]; risks: Opt[] }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title="Abrir un incidente"
      description="Algo que ya pasó y hay que resolver. Se registra todo lo que se haga hasta cerrarlo."
      trigger={
        <Trigger variant="secondary" icon={<Siren className="size-4" aria-hidden />}>
          Abrir incidente
        </Trigger>
      }
    >
      <ActionForm action={createIncidentAction} successMessage="Incidente abierto" redirectTo={(d) => `/central/monitoreo/${(d as { id: string }).id}`}>
        <TextField label="Qué pasó" name="title" required maxLength={160} />
        <SelectField label="Gravedad" name="severity" options={severities} placeholder="Elegí una" required />
        <TextAreaField label="Detalle (opcional)" name="description" rows={3} maxLength={4000} />
        <TextAreaField label="Impacto (opcional)" name="impact" rows={2} maxLength={2000} hint="A quién afecta y cuánto." />
        <div className="grid gap-3 md:grid-cols-2">
          <SelectField label="Negocio (opcional)" name="ventureId" options={ventures} placeholder="Ninguno" />
          {risks.length ? <SelectField label="Riesgo relacionado (opcional)" name="riskId" options={risks} placeholder="Ninguno" /> : null}
        </div>
        <SubmitButton>Abrir</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

export function SignalIncidentButton({ signalKey, incidentId, title }: { signalKey: string; incidentId: string | null; title: string }) {
  const { exec, pending } = useAction();
  const router = useRouter();
  if (incidentId)
    return (
      <Link href={`/central/monitoreo/${incidentId}`} className="inline-flex min-h-11 items-center text-[13px] text-accent underline underline-offset-2">
        Ver incidente
      </Link>
    );
  return (
    <Button
      size="sm"
      variant="secondary"
      loading={pending}
      aria-label={`Abrir un incidente por «${title}»`}
      onClick={() =>
        exec(() => incidentFromSignalAction(signalKey), {
          onDone: (d) => {
            if (d.duplicate) toast.info("Ya había un incidente abierto por esto");
            else toast.success("Incidente abierto");
            router.push(`/central/monitoreo/${d.id}`);
          },
        })
      }
    >
      <Siren className="size-4" aria-hidden />
      Abrir incidente
    </Button>
  );
}

const NEXT: Record<string, { status: string; label: string }[]> = {
  abierto: [
    { status: "investigando", label: "Investigando" },
    { status: "mitigado", label: "Mitigado" },
    { status: "resuelto", label: "Resuelto" },
  ],
  investigando: [
    { status: "mitigado", label: "Mitigado" },
    { status: "resuelto", label: "Resuelto" },
  ],
  mitigado: [
    { status: "resuelto", label: "Resuelto" },
    { status: "investigando", label: "Volver a investigar" },
  ],
  resuelto: [{ status: "abierto", label: "Reabrir" }],
};

export function IncidentActions({ id, title, status }: { id: string; title: string; status: string }) {
  const router = useRouter();
  const { exec, pending } = useAction();
  return (
    <div className="flex flex-wrap gap-2">
      {(NEXT[status] ?? []).map((n, i) => (
        <Button
          key={n.status}
          size="sm"
          variant={i === 0 ? "primary" : "secondary"}
          loading={pending}
          onClick={() => exec(() => incidentStatusAction(id, n.status), { success: `Incidente: ${n.label.toLowerCase()}`, onDone: () => router.refresh() })}
        >
          {n.label}
        </Button>
      ))}
      <Button
        size="sm"
        variant="ghost"
        aria-label={`Mandar el incidente «${title}» a la papelera`}
        onClick={() =>
          confirm(`¿Mandar el incidente «${title}» a la papelera?`) &&
          exec(() => deleteIncidentAction(id), { success: "Incidente en la papelera", undo: () => restoreIncidentAction(id), redirectTo: "/central/monitoreo" })
        }
      >
        <Trash2 className="size-4" aria-hidden />
        Papelera
      </Button>
    </div>
  );
}

export function IncidentNoteForm({ id }: { id: string }) {
  return (
    <ActionForm action={incidentNoteAction.bind(null, id)} successMessage="Nota agregada" resetOnSuccess>
      <TextAreaField label="Qué se hizo o se supo" name="text" required rows={2} maxLength={2000} />
      <SubmitButton variant="secondary">Agregar a la bitácora</SubmitButton>
    </ActionForm>
  );
}

export function PostmortemForm({ id, values }: { id: string; values: { impact: string | null; rootCause: string | null; lessons: string | null } }) {
  return (
    <ActionForm action={postmortemAction.bind(null, id)} successMessage="Análisis guardado">
      <TextAreaField label="Impacto" name="impact" rows={2} maxLength={2000} defaultValue={values.impact ?? ""} />
      <TextAreaField
        label="Causa"
        name="rootCause"
        rows={3}
        maxLength={4000}
        defaultValue={values.rootCause ?? ""}
        hint="Obligatoria para marcarlo resuelto (aunque sea «no se sabe»)."
      />
      <TextAreaField label="Qué cambiamos para que no se repita" name="lessons" rows={3} maxLength={4000} defaultValue={values.lessons ?? ""} />
      <SubmitButton variant="secondary">Guardar el análisis</SubmitButton>
    </ActionForm>
  );
}
