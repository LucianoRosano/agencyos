"use client";

import { Button, Sheet } from "@agencyos/ui";
import { Check, CirclePause, CirclePlay, Flag, ListPlus, Play, RefreshCw, RotateCcw, Trash2, Wallet, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  activateObjectiveAction,
  addStepAction,
  advanceObjectiveAction,
  budgetObjectiveAction,
  cancelObjectiveAction,
  closeObjectiveAction,
  createObjectiveAction,
  decideStepAction,
  deleteObjectiveAction,
  kpiValueAction,
  pauseObjectiveAction,
  removeStepAction,
  replanObjectiveAction,
  restoreObjectiveAction,
  resumeObjectiveAction,
  retryStepAction,
  spendObjectiveAction,
} from "@/app/(app)/central/objetivos/actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { SelectField, TextAreaField, TextField } from "@/components/fields";
import { Trigger } from "@/components/life/form-bits";
import { useAction } from "@/components/use-action";
import { toast } from "@/lib/toast";

type Opt = { value: string; label: string };

// ——— Nuevo objetivo ———

export function NewObjectiveSheet({
  kinds,
  levels,
  metrics,
  ventures,
  parents,
  label = "Nuevo objetivo",
}: {
  kinds: Opt[];
  levels: (Opt & { hint: string })[];
  metrics: Opt[];
  ventures: Opt[];
  parents: Opt[];
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [level, setLevel] = useState("2");
  const [metric, setMetric] = useState("");
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      wide
      title="Nuevo objetivo"
      description="Escribí lo que querés lograr. La Central arma un plan para que lo revises: nada se ejecuta hasta que lo apruebes."
      trigger={<Trigger icon={<Flag className="size-4" aria-hidden />}>{label}</Trigger>}
    >
      <ActionForm action={createObjectiveAction} successMessage="Plan propuesto: revisalo y activalo" redirectTo={(d) => `/central/objetivos/${d.id}`}>
        <TextField label="Objetivo" name="title" required maxLength={200} placeholder="Ej.: Aumentar 20 % las ventas de la librería antes de marzo" />
        <TextAreaField
          label="Contexto (opcional)"
          name="descriptionMd"
          rows={3}
          maxLength={4000}
          hint="Lo que la Central tiene que saber: restricciones, ideas, qué ya probaste."
        />
        <div className="grid gap-3 md:grid-cols-2">
          <SelectField label="Tipo" name="kind" options={kinds} placeholder="Que lo deduzca la Central" />
          <SelectField
            label="Negocio"
            name="ventureId"
            options={ventures}
            placeholder="Ninguno"
            hint="Con un negocio, el plan mide, pronostica y simula con sus números reales."
          />
          <SelectField
            label="Autonomía"
            name="autonomyLevel"
            value={level}
            onChange={(e) => setLevel(e.target.value)}
            options={levels}
            hint={levels.find((l) => l.value === level)?.hint}
          />
          <TextField label="Fecha límite" name="dueOn" type="date" />
          <TextField label="Responsable (opcional)" name="owner" maxLength={120} />
          {parents.length ? <SelectField label="Es parte de (opcional)" name="parentId" options={parents} placeholder="Ninguno" /> : null}
        </div>
        <fieldset className="flex flex-col gap-3 rounded-md border border-border p-3">
          <legend className="px-1 font-mono text-[11px] uppercase tracking-[0.04em] text-text-muted">Indicador (opcional)</legend>
          <SelectField
            label="Cómo se mide"
            name="kpiMetric"
            value={metric}
            onChange={(e) => setMetric(e.target.value)}
            options={metrics}
            placeholder="Sin indicador"
          />
          {metric ? (
            <div className="grid gap-3 md:grid-cols-2">
              {metric === "manual" ? (
                <>
                  <TextField label="Nombre del indicador" name="kpiLabel" required maxLength={120} placeholder="Ej.: Clientes nuevos por mes" />
                  <TextField label="Unidad" name="kpiUnit" maxLength={20} placeholder="Ej.: clientes" />
                  <TextField label="Valor de partida" name="kpiBaseline" inputMode="decimal" />
                </>
              ) : null}
              <TextField
                label="Meta"
                name="kpiTarget"
                required
                inputMode="decimal"
                hint={metric === "manual" ? undefined : "El valor de partida se toma del último mes cerrado del negocio."}
              />
            </div>
          ) : null}
        </fieldset>
        <div className="grid gap-3 md:grid-cols-2">
          <TextField label="Presupuesto (opcional)" name="budget" inputMode="decimal" hint="Si se pasa, el objetivo se pausa solo." />
          <SelectField
            label="Moneda"
            name="currency"
            options={[
              { value: "ARS", label: "Pesos" },
              { value: "USD", label: "Dólares" },
            ]}
            hint="Con un negocio, se usa la suya."
          />
        </div>
        <SubmitButton>Proponer el plan</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

// ——— Acciones del objetivo ———

export function ObjectiveActions({ id, title, status }: { id: string; title: string; status: string }) {
  const router = useRouter();
  const { exec, pending } = useAction();
  const refresh = () => router.refresh();
  const open = ["draft", "active", "paused"].includes(status);
  return (
    <div className="flex flex-wrap gap-2">
      {status === "draft" ? (
        <>
          <Button
            size="sm"
            loading={pending}
            onClick={() => exec(() => activateObjectiveAction(id), { success: "Plan aprobado: el objetivo está en marcha", onDone: refresh })}
          >
            <Check className="size-4" aria-hidden />
            Aprobar el plan y activar
          </Button>
          <Button
            size="sm"
            variant="secondary"
            loading={pending}
            onClick={() =>
              confirm("¿Rehacer los pasos que no empezaron?") && exec(() => replanObjectiveAction(id), { success: "Plan rehecho", onDone: refresh })
            }
          >
            <RefreshCw className="size-4" aria-hidden />
            Rehacer el plan
          </Button>
        </>
      ) : null}
      {status === "active" ? (
        <>
          <Button
            size="sm"
            loading={pending}
            onClick={() =>
              exec(() => advanceObjectiveAction(id), {
                onDone: (r) => {
                  if (r.finished) toast.success("Plan completo");
                  else if (r.ran)
                    toast.success(`${r.ran} ${r.ran === 1 ? "paso hecho" : "pasos hechos"}${r.waiting ? ` · ${r.waiting} esperan tu decisión` : ""}`);
                  else toast.info(r.stoppedBy ?? (r.waiting ? "Hay pasos que esperan tu decisión" : "No hay pasos listos para avanzar"));
                  refresh();
                },
              })
            }
          >
            <Play className="size-4" aria-hidden />
            Avanzar
          </Button>
          <Button
            size="sm"
            variant="secondary"
            loading={pending}
            onClick={() => exec(() => pauseObjectiveAction(id), { success: "En pausa", onDone: refresh })}
          >
            <CirclePause className="size-4" aria-hidden />
            Pausar
          </Button>
        </>
      ) : null}
      {status === "paused" ? (
        <Button size="sm" loading={pending} onClick={() => exec(() => resumeObjectiveAction(id), { success: "Retomado", onDone: refresh })}>
          <CirclePlay className="size-4" aria-hidden />
          Retomar
        </Button>
      ) : null}
      {open && status !== "draft" ? <CloseObjectiveSheet id={id} /> : null}
      {open ? <CancelObjectiveSheet id={id} /> : null}
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Mandar el objetivo «${title}» a la papelera`}
        onClick={() =>
          confirm(`¿Mandar el objetivo «${title}» a la papelera?`) &&
          exec(() => deleteObjectiveAction(id), {
            success: "Objetivo en la papelera",
            undo: () => restoreObjectiveAction(id),
            redirectTo: "/central/objetivos",
          })
        }
      >
        <Trash2 className="size-4" aria-hidden />
        Papelera
      </Button>
    </div>
  );
}

function CloseObjectiveSheet({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title="Cerrar el objetivo"
      description="Dejá la conclusión: qué se logró y qué aprendiste. Queda en el historial."
      trigger={<Trigger variant="secondary">Cerrar</Trigger>}
    >
      <ActionForm action={closeObjectiveAction.bind(null, id)} successMessage="Objetivo cerrado" onSuccess={() => setOpen(false)}>
        <SelectField
          label="Resultado"
          name="outcome"
          options={[
            { value: "done", label: "Cumplido" },
            { value: "failed", label: "No se logró" },
          ]}
        />
        <TextAreaField label="Conclusión" name="resultMd" rows={4} maxLength={4000} />
        <SubmitButton>Cerrar el objetivo</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

function CancelObjectiveSheet({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title="Cancelar el objetivo"
      description="Los pasos pendientes se saltean. Las tareas que ya se crearon siguen en Tareas."
      trigger={<Trigger variant="ghost">Cancelar</Trigger>}
    >
      <ActionForm action={cancelObjectiveAction.bind(null, id)} successMessage="Objetivo cancelado" onSuccess={() => setOpen(false)}>
        <TextField label="Motivo (opcional)" name="reason" maxLength={300} />
        <SubmitButton variant="secondary">Cancelar el objetivo</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

// ——— Pasos ———

export function StepActions({ id, stepId, title, status }: { id: string; stepId: string; title: string; status: string }) {
  const router = useRouter();
  const { exec, pending } = useAction();
  const refresh = () => router.refresh();
  if (status === "waiting_approval")
    return (
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          loading={pending}
          aria-label={`Aprobar «${title}»`}
          onClick={() => exec(() => decideStepAction(id, stepId, "approve"), { success: "Aprobado", onDone: refresh })}
        >
          <Check className="size-4" aria-hidden />
          Aprobar
        </Button>
        <Button
          size="sm"
          variant="secondary"
          loading={pending}
          aria-label={`Rechazar «${title}»`}
          onClick={() => exec(() => decideStepAction(id, stepId, "reject"), { success: "Rechazado: el paso se saltea", onDone: refresh })}
        >
          <X className="size-4" aria-hidden />
          Rechazar
        </Button>
      </div>
    );
  if (status === "failed")
    return (
      <Button
        size="sm"
        variant="secondary"
        loading={pending}
        onClick={() => exec(() => retryStepAction(id, stepId), { success: "Listo para reintentar", onDone: refresh })}
      >
        <RotateCcw className="size-4" aria-hidden />
        Reintentar
      </Button>
    );
  if (status === "pending")
    return (
      <Button
        size="sm"
        variant="ghost"
        loading={pending}
        aria-label={`Quitar el paso «${title}»`}
        onClick={() => confirm(`¿Quitar el paso «${title}»?`) && exec(() => removeStepAction(id, stepId), { success: "Paso quitado", onDone: refresh })}
      >
        <Trash2 className="size-4" aria-hidden />
        Quitar
      </Button>
    );
  return null;
}

export function AddStepSheet({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title="Agregar un paso"
      description="Una tarea para alguien o una aprobación que querés dar vos antes de seguir."
      trigger={
        <Trigger variant="secondary" icon={<ListPlus className="size-4" aria-hidden />}>
          Agregar paso
        </Trigger>
      }
    >
      <ActionForm action={addStepAction.bind(null, id)} successMessage="Paso agregado" onSuccess={() => setOpen(false)}>
        <TextField label="Paso" name="title" required maxLength={200} />
        <SelectField
          label="Tipo"
          name="kind"
          options={[
            { value: "task", label: "Tarea (se crea en Tareas)" },
            { value: "approval", label: "Aprobación tuya" },
          ]}
        />
        <div className="grid gap-3 md:grid-cols-2">
          <TextField label="Responsable" name="owner" maxLength={120} />
          <TextField label="Para cuándo" name="dueOn" type="date" />
        </div>
        <TextAreaField label="Detalle" name="detailMd" rows={3} maxLength={2000} />
        <SubmitButton>Agregar</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

// ——— Indicadores y presupuesto ———

export function KpiValueForm({ id, kpiKey, label }: { id: string; kpiKey: string; label: string }) {
  return (
    <ActionForm action={kpiValueAction.bind(null, id)} successMessage="Indicador actualizado" resetOnSuccess className="flex-row flex-wrap items-end gap-2">
      <input type="hidden" name="key" value={kpiKey} />
      <TextField label={`Valor actual de «${label}»`} name="value" inputMode="decimal" className="min-w-0 flex-1" />
      <SubmitButton variant="secondary">Guardar</SubmitButton>
    </ActionForm>
  );
}

export function BudgetSheets({ id, budget }: { id: string; budget: string | null }) {
  const [openSpend, setOpenSpend] = useState(false);
  const [openBudget, setOpenBudget] = useState(false);
  return (
    <div className="flex flex-wrap gap-2">
      <Sheet
        open={openSpend}
        onOpenChange={setOpenSpend}
        title="Registrar un gasto"
        description="Lo que ya gastaste en este objetivo. AGENCYOS no paga nada: solo lleva la cuenta."
        trigger={
          <Trigger variant="secondary" icon={<Wallet className="size-4" aria-hidden />}>
            Registrar gasto
          </Trigger>
        }
      >
        <ActionForm
          action={spendObjectiveAction.bind(null, id)}
          successMessage={(d) => ((d as { paused: boolean }).paused ? "Gasto registrado: se pasó del presupuesto y quedó en pausa" : "Gasto registrado")}
          onSuccess={() => setOpenSpend(false)}
        >
          <TextField label="Monto" name="amount" required inputMode="decimal" />
          <TextField label="En qué se gastó" name="note" required maxLength={200} />
          <SubmitButton>Registrar</SubmitButton>
        </ActionForm>
      </Sheet>
      <Sheet
        open={openBudget}
        onOpenChange={setOpenBudget}
        title="Presupuesto"
        description="El tope de gasto del objetivo. Vacío = sin presupuesto."
        trigger={<Trigger variant="ghost">{budget ? "Cambiar presupuesto" : "Poner presupuesto"}</Trigger>}
      >
        <ActionForm action={budgetObjectiveAction.bind(null, id)} successMessage="Presupuesto guardado" onSuccess={() => setOpenBudget(false)}>
          <TextField label="Presupuesto" name="budget" inputMode="decimal" defaultValue={budget ? budget.replace(".", ",") : ""} />
          <SubmitButton>Guardar</SubmitButton>
        </ActionForm>
      </Sheet>
    </div>
  );
}
