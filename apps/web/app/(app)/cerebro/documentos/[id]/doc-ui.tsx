"use client";

import { Button, Select } from "@agencyos/ui";
import { BellPlus, Check, Copy, NotebookPen, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useId, useState } from "react";
import { useAction } from "@/components/use-action";
import { toast } from "@/lib/toast";
import { documentReminderAction, documentToNoteAction, linkDocumentAction, rereadDocumentAction } from "../actions";

/** «Volver a leer» y «Guardar como nota». */
export function DocActions({ id, canNote }: { id: string; canNote: boolean }) {
  const { exec, pending } = useAction();
  const router = useRouter();
  return (
    <>
      {canNote ? (
        <Button
          variant="secondary"
          loading={pending}
          onClick={() =>
            exec(() => documentToNoteAction(id), {
              success: "Resumen guardado como nota",
              onDone: (noteId) => router.push(`/notas/${noteId}`),
            })
          }
        >
          <NotebookPen className="size-4" /> Guardar como nota
        </Button>
      ) : null}
      <Button variant="ghost" loading={pending} onClick={() => exec(() => rereadDocumentAction(id), { success: "Documento leído de nuevo" })}>
        <RefreshCw className="size-4" /> Volver a leer
      </Button>
    </>
  );
}

/** Copiar un dato (monto, CUIT…) con confirmación visible. */
export function CopyFact({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(false), 1600);
    return () => clearTimeout(t);
  }, [done]);
  return (
    <button
      type="button"
      className="grid size-11 shrink-0 place-items-center rounded-md text-text-muted hover:bg-surface-2 hover:text-text md:size-9"
      aria-label={`Copiar ${label}`}
      onClick={async () => {
        await navigator.clipboard.writeText(value);
        setDone(true);
        toast.success("Copiado");
      }}
    >
      {done ? <Check className="size-4 text-success" aria-hidden /> : <Copy className="size-4" aria-hidden />}
    </button>
  );
}

/** Crear una tarea para una fecha del documento (vencimiento, entrega, renovación…). */
export function ReminderButton({ id, date, label, past }: { id: string; date: string; label: string; past: boolean }) {
  const { exec, pending } = useAction();
  const [done, setDone] = useState(false);
  if (past) return <span className="px-2 text-[12px] text-text-faint">pasó</span>;
  return (
    <button
      type="button"
      disabled={pending || done}
      className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-md px-2 text-[13px] text-accent-text hover:bg-surface-2 disabled:opacity-60 md:min-h-9"
      aria-label={`Crear tarea para el ${label}`}
      onClick={() => exec(() => documentReminderAction(id, date), { success: `Tarea creada para el ${label}`, onDone: () => setDone(true) })}
    >
      {done ? <Check className="size-4" aria-hidden /> : <BellPlus className="size-4" aria-hidden />}
      {done ? "Agendada" : "Agendar"}
    </button>
  );
}

/** Cliente y proyecto del documento (aparece en su ficha y en su constelación del Cerebro). */
export function LinkDocForm({
  id,
  clientId,
  projectId,
  clients,
  projects,
}: {
  id: string;
  clientId: string | null;
  projectId: string | null;
  clients: { id: string; name: string }[];
  projects: { id: string; name: string }[];
}) {
  const [state, action, pending] = useActionState(linkDocumentAction.bind(null, id), null);
  const cid = useId();
  const pid = useId();
  useEffect(() => {
    if (!state) return;
    if (state.ok) toast.success("Guardado");
    else toast.error(state.error.message);
  }, [state]);
  return (
    <form action={action} className="flex flex-col gap-3" data-testid="doc-link-form">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={cid} className="text-[13px] font-medium text-text-muted">
          Cliente
        </label>
        <Select id={cid} name="clientId" defaultValue={clientId ?? ""}>
          <option value="">Sin cliente</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={pid} className="text-[13px] font-medium text-text-muted">
          Proyecto
        </label>
        <Select id={pid} name="projectId" defaultValue={projectId ?? ""}>
          <option value="">Sin proyecto</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </div>
      <Button type="submit" variant="secondary" loading={pending} className="h-11 md:h-10">
        Guardar
      </Button>
    </form>
  );
}
