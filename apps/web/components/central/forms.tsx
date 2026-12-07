"use client";

import { Button, Sheet } from "@agencyos/ui";
import { FileDown, Pencil, Pin, PinOff, Play, RefreshCw, Search, Sparkles, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import {
  askCentralAction,
  collectResearchAction,
  createOpportunityAction,
  createResearchAction,
  deleteMemoryAction,
  deleteMissionAction,
  deleteOpportunityAction,
  deleteResearchAction,
  executeMissionAction,
  generateReportAction,
  opportunityStatusAction,
  pinMemoryAction,
  refreshMissionAction,
  rememberAction,
  restoreMemoryAction,
  restoreMissionAction,
  restoreOpportunityAction,
  restoreResearchAction,
  saveConclusionsAction,
  scanOpportunitiesAction,
  synthesizeResearchAction,
  updateMemoryAction,
  updateOpportunityAction,
  updatePlanAction,
} from "@/app/(app)/central/actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { CheckField, SelectField, TextAreaField, TextField } from "@/components/fields";
import { Trigger } from "@/components/life/form-bits";
import { useAction } from "@/components/use-action";
import { toast } from "@/lib/toast";

type Opt = { value: string; label: string };

// ——— Pedirle algo a la Central ———

export function AskCentral({ examples }: { examples?: string[] }) {
  return (
    <ActionForm action={askCentralAction} successMessage="Misión lista" redirectTo={(d) => `/central/misiones/${d.id}`} resetOnSuccess>
      <TextAreaField
        label="¿Qué necesitás?"
        name="request"
        required
        rows={3}
        maxLength={2000}
        placeholder="Ej.: ¿Cómo vienen las finanzas este mes y qué conviene priorizar? · Analizá BTC con el comité · Qué oportunidades hay en mis negocios"
        hint={
          examples?.length ? `La Central elige los agentes según el pedido. Probá: ${examples.join(" · ")}` : "La Central elige los agentes según el pedido."
        }
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CheckField label="Mostrarme el plan antes de ejecutar" name="plan" hint="Para elegir vos qué agentes intervienen." />
        <SubmitButton>
          <Sparkles className="size-4" aria-hidden />
          Pedir a la Central
        </SubmitButton>
      </div>
    </ActionForm>
  );
}

// ——— Misiones ———

export function MissionPlanForm({ id, groups, selected }: { id: string; groups: { department: string; agents: Opt[] }[]; selected: string[] }) {
  const router = useRouter();
  const { exec, pending } = useAction();
  return (
    <ActionForm action={updatePlanAction.bind(null, id)} successMessage="Plan guardado" onSuccess={() => router.refresh()}>
      <p className="text-[13px] text-text-muted">Elegí hasta 6 agentes. Los de IA solo corren si la clave está cargada y lo pedís vos.</p>
      <div className="grid gap-4 md:grid-cols-2">
        {groups.map((g) => (
          <fieldset key={g.department} className="flex flex-col">
            <legend className="mb-1 font-mono text-[11px] uppercase tracking-[0.04em] text-text-muted">{g.department}</legend>
            {g.agents.map((a) => (
              <label key={a.value} className="flex min-h-11 cursor-pointer items-center gap-3 text-[14px] md:min-h-9">
                <input
                  type="checkbox"
                  name="agents"
                  value={a.value}
                  defaultChecked={selected.includes(a.value)}
                  className="size-5 shrink-0 accent-[var(--accent)]"
                />
                <span>{a.label}</span>
              </label>
            ))}
          </fieldset>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <SubmitButton variant="secondary">Guardar plan</SubmitButton>
        <Button
          type="button"
          loading={pending}
          onClick={() => exec(() => executeMissionAction(id), { success: "Misión ejecutada", onDone: () => router.refresh() })}
        >
          <Play className="size-4" aria-hidden />
          Ejecutar
        </Button>
      </div>
    </ActionForm>
  );
}

export function MissionActions({ id, title, canRefresh }: { id: string; title: string; canRefresh: boolean }) {
  const router = useRouter();
  const { exec, pending } = useAction();
  return (
    <div className="flex flex-wrap gap-2">
      {canRefresh ? (
        <Button
          variant="secondary"
          size="sm"
          loading={pending}
          onClick={() => exec(() => refreshMissionAction(id), { success: "Revisado", onDone: () => router.refresh() })}
        >
          <RefreshCw className="size-4" aria-hidden />
          Ver si terminó la IA
        </Button>
      ) : null}
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Mandar la misión «${title}» a la papelera`}
        onClick={() =>
          confirm(`¿Mandar la misión «${title}» a la papelera?`) &&
          exec(() => deleteMissionAction(id), { success: "Misión en la papelera", undo: () => restoreMissionAction(id), redirectTo: "/central/misiones" })
        }
      >
        <Trash2 className="size-4" aria-hidden />
        Papelera
      </Button>
    </div>
  );
}

// ——— Memoria ———

export type MemoryValues = { id: string; scope: string; scopeRef: string | null; title: string; body: string; pinned: boolean; expiresOn: string | null };

export function MemorySheet({
  memory,
  scopes,
  departments,
  agents = [],
  projects,
  trigger,
}: {
  memory?: MemoryValues;
  scopes: (Opt & { hint: string })[];
  departments: Opt[];
  agents?: Opt[];
  projects: string[];
  trigger?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState(memory?.scope ?? scopes[0]?.value ?? "business");
  const hint = scopes.find((s) => s.value === scope)?.hint;
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      wide
      title={memory ? "Editar recuerdo" : "Nuevo recuerdo"}
      description="Algo que la Central y los agentes tienen que tener en cuenta. Si ya existe uno con el mismo título y alcance, se actualiza."
      trigger={trigger ?? <Trigger>Recordar algo</Trigger>}
    >
      <ActionForm
        action={memory ? updateMemoryAction.bind(null, memory.id) : rememberAction}
        successMessage={(d) => (memory ? "Recuerdo guardado" : d.updated ? "Ya existía: lo actualicé" : "Guardado en la memoria")}
        onSuccess={() => setOpen(false)}
      >
        <div className="grid gap-3 md:grid-cols-2">
          <SelectField label="Alcance" name="scope" value={scope} onChange={(e) => setScope(e.target.value)} options={scopes} hint={hint} />
          {scope === "department" ? (
            <SelectField label="Departamento" name="scopeRef" defaultValue={memory?.scopeRef ?? ""} options={departments} placeholder="Elegí uno" />
          ) : scope === "agent" ? (
            <SelectField label="Agente" name="scopeRef" defaultValue={memory?.scopeRef ?? ""} options={agents} placeholder="Elegí uno" />
          ) : scope === "project" ? (
            <>
              <TextField label="Proyecto o negocio" name="scopeRef" list="memory-projects" maxLength={80} defaultValue={memory?.scopeRef ?? ""} />
              <datalist id="memory-projects">
                {projects.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </>
          ) : (
            <TextField
              label="Vence (opcional)"
              name="expiresOn"
              type="date"
              defaultValue={memory?.expiresOn ?? ""}
              hint={scope === "task" ? "Si no ponés fecha, vence en 30 días." : "Después de esa fecha deja de usarse."}
            />
          )}
        </div>
        <TextField label="Título" name="title" required maxLength={160} defaultValue={memory?.title ?? ""} placeholder="Ej.: Margen mínimo de Librería Uno" />
        <TextAreaField
          label="Qué hay que recordar"
          name="body"
          required
          rows={5}
          maxLength={8000}
          defaultValue={memory?.body ?? ""}
          placeholder="Ej.: No vender por debajo del 35 % de margen salvo liquidaciones."
        />
        <CheckField label="Fijado (aparece primero)" name="pinned" defaultChecked={memory?.pinned} />
        <SubmitButton>{memory ? "Guardar" : "Recordar"}</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

export function MemoryActions({
  memory,
  scopes,
  departments,
  agents,
  projects,
}: {
  memory: MemoryValues;
  scopes: (Opt & { hint: string })[];
  departments: Opt[];
  agents?: Opt[];
  projects: string[];
}) {
  const { exec } = useAction();
  return (
    <div className="flex flex-wrap gap-1">
      <MemorySheet
        memory={memory}
        scopes={scopes}
        departments={departments}
        agents={agents}
        projects={projects}
        trigger={
          <Button variant="ghost" size="sm">
            <Pencil className="size-4" aria-hidden />
            Editar
          </Button>
        }
      />
      <Button
        variant="ghost"
        size="sm"
        onClick={() => exec(() => pinMemoryAction(memory.id, !memory.pinned), { success: memory.pinned ? "Desfijado" : "Fijado" })}
      >
        {memory.pinned ? <PinOff className="size-4" aria-hidden /> : <Pin className="size-4" aria-hidden />}
        {memory.pinned ? "Desfijar" : "Fijar"}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Mandar «${memory.title}» a la papelera`}
        onClick={() =>
          confirm(`¿Mandar «${memory.title}» a la papelera?`) &&
          exec(() => deleteMemoryAction(memory.id), { success: "Recuerdo en la papelera", undo: () => restoreMemoryAction(memory.id) })
        }
      >
        <Trash2 className="size-4" aria-hidden />
        Papelera
      </Button>
    </div>
  );
}

// ——— Oportunidades ———

export type OpportunityValues = {
  id: string;
  kind: string;
  title: string;
  description: string | null;
  rationale: string | null;
  potential: number;
  risks: string | null;
  costEstimate: string | null;
  nextSteps: string | null;
  sourceUrl: string | null;
  ventureId: string | null;
};

export function OpportunitySheet({
  opportunity,
  kinds,
  ventures,
  trigger,
}: {
  opportunity?: OpportunityValues;
  kinds: Opt[];
  ventures: Opt[];
  trigger?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const o = opportunity;
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      wide
      title={o ? "Editar oportunidad" : "Nueva oportunidad"}
      description="Una idea para evaluar: qué es, por qué podría funcionar, cuánto cuesta y qué riesgos tiene."
      trigger={trigger ?? <Trigger>Nueva oportunidad</Trigger>}
    >
      <ActionForm
        action={o ? updateOpportunityAction.bind(null, o.id) : createOpportunityAction}
        successMessage={o ? "Oportunidad guardada" : "Oportunidad agregada"}
        onSuccess={() => setOpen(false)}
      >
        <TextField label="Título" name="title" required maxLength={200} defaultValue={o?.title ?? ""} placeholder="Ej.: Vender kits escolares en marzo" />
        <div className="grid gap-3 md:grid-cols-3">
          <SelectField label="Tipo" name="kind" defaultValue={o?.kind ?? "negocio"} options={kinds} />
          <SelectField
            label="Potencial"
            name="potential"
            defaultValue={String(o?.potential ?? 3)}
            options={[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: `${n} de 5` }))}
          />
          {ventures.length ? (
            <SelectField label="Negocio (opcional)" name="ventureId" defaultValue={o?.ventureId ?? ""} options={ventures} placeholder="Ninguno" />
          ) : null}
        </div>
        <TextAreaField label="Descripción" name="description" rows={3} maxLength={4000} defaultValue={o?.description ?? ""} />
        <TextAreaField label="Por qué podría funcionar" name="rationale" rows={2} maxLength={2000} defaultValue={o?.rationale ?? ""} />
        <div className="grid gap-3 md:grid-cols-2">
          <TextAreaField label="Riesgos" name="risks" rows={2} maxLength={2000} defaultValue={o?.risks ?? ""} />
          <TextAreaField label="Próximos pasos" name="nextSteps" rows={2} maxLength={2000} defaultValue={o?.nextSteps ?? ""} />
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <TextField
            label="Costo estimado (opcional)"
            name="costEstimate"
            maxLength={300}
            defaultValue={o?.costEstimate ?? ""}
            placeholder="Ej.: $ 300.000 de stock inicial"
          />
          <TextField label="Enlace de la fuente (opcional)" name="sourceUrl" type="url" inputMode="url" maxLength={1000} defaultValue={o?.sourceUrl ?? ""} />
        </div>
        <SubmitButton>{o ? "Guardar" : "Agregar"}</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

export function OpportunityActions({
  opportunity,
  status,
  statuses,
  kinds,
  ventures,
  redirectOnDelete,
}: {
  opportunity: OpportunityValues;
  status: string;
  statuses: Opt[];
  kinds: Opt[];
  ventures: Opt[];
  redirectOnDelete?: string;
}) {
  const { exec, pending } = useAction();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="sr-only" htmlFor={`st-${opportunity.id}`}>
        Estado de «{opportunity.title}»
      </label>
      <select
        id={`st-${opportunity.id}`}
        value={status}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value;
          exec(() => opportunityStatusAction(opportunity.id, next), { success: `Estado: ${statuses.find((s) => s.value === next)?.label ?? next}` });
        }}
        className="h-11 rounded-md border border-border bg-surface px-3 text-base text-text md:h-9 md:text-sm"
      >
        {statuses.map((s) => (
          <option key={s.value} value={s.value}>
            {s.label}
          </option>
        ))}
      </select>
      <OpportunitySheet
        opportunity={opportunity}
        kinds={kinds}
        ventures={ventures}
        trigger={
          <Button variant="ghost" size="sm">
            <Pencil className="size-4" aria-hidden />
            Editar
          </Button>
        }
      />
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Mandar «${opportunity.title}» a la papelera`}
        onClick={() =>
          confirm(`¿Mandar «${opportunity.title}» a la papelera?`) &&
          exec(() => deleteOpportunityAction(opportunity.id), {
            success: "Oportunidad en la papelera",
            undo: () => restoreOpportunityAction(opportunity.id),
            redirectTo: redirectOnDelete,
          })
        }
      >
        <Trash2 className="size-4" aria-hidden />
        Papelera
      </Button>
    </div>
  );
}

export function ScanOpportunitiesButton() {
  const { exec, pending } = useAction();
  return (
    <Button
      variant="secondary"
      size="sm"
      loading={pending}
      onClick={() =>
        exec(() => scanOpportunitiesAction(), {
          onDone: (r) =>
            toast.success(
              r.added
                ? `Encontré ${r.added} oportunidad${r.added === 1 ? "" : "es"} nueva${r.added === 1 ? "" : "s"}`
                : "No hay oportunidades nuevas en tus datos",
            ),
        })
      }
    >
      <Search className="size-4" aria-hidden />
      Buscar en mis datos
    </Button>
  );
}

// ——— Investigaciones ———

export function ResearchForm({ kinds }: { kinds: Opt[] }) {
  return (
    <ActionForm action={createResearchAction} successMessage="Fuentes reunidas" redirectTo={(d) => `/central/investigaciones/${d.id}`} resetOnSuccess>
      <div className="grid gap-3 md:grid-cols-[1fr_200px]">
        <TextField label="Tema" name="topic" required maxLength={200} placeholder="Ej.: Litio en Argentina · Precios del papel · Agentes de IA para PyMEs" />
        <SelectField label="Tipo" name="kind" defaultValue="general" options={kinds} />
      </div>
      <div>
        <SubmitButton>
          <Search className="size-4" aria-hidden />
          Investigar
        </SubmitButton>
      </div>
    </ActionForm>
  );
}

export function ResearchActions({ id, topic, aiConfigured, hasSources }: { id: string; topic: string; aiConfigured: boolean; hasSources: boolean }) {
  const router = useRouter();
  const { exec, pending } = useAction();
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        variant="secondary"
        size="sm"
        loading={pending}
        onClick={() => exec(() => collectResearchAction(id), { success: "Fuentes actualizadas", onDone: () => router.refresh() })}
      >
        <RefreshCw className="size-4" aria-hidden />
        Volver a buscar
      </Button>
      {aiConfigured && hasSources ? (
        <Button
          size="sm"
          loading={pending}
          onClick={() => exec(() => synthesizeResearchAction(id), { success: "Pedí la síntesis al agente Research", onDone: () => router.refresh() })}
        >
          <Sparkles className="size-4" aria-hidden />
          Pedir síntesis
        </Button>
      ) : null}
      {hasSources ? (
        <Button variant="ghost" size="sm" asChild>
          <a href={`/central/investigaciones/${id}/pdf`} target="_blank" rel="noopener">
            <FileDown className="size-4" aria-hidden />
            PDF
          </a>
        </Button>
      ) : null}
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Mandar «${topic}» a la papelera`}
        onClick={() =>
          confirm(`¿Mandar la investigación «${topic}» a la papelera?`) &&
          exec(() => deleteResearchAction(id), {
            success: "Investigación en la papelera",
            undo: () => restoreResearchAction(id),
            redirectTo: "/central/investigaciones",
          })
        }
      >
        <Trash2 className="size-4" aria-hidden />
        Papelera
      </Button>
    </div>
  );
}

export function ConclusionsForm({ id, value }: { id: string; value: string | null }) {
  return (
    <ActionForm action={saveConclusionsAction.bind(null, id)} successMessage="Conclusiones guardadas">
      <TextAreaField
        label="Tus conclusiones"
        name="conclusionsMd"
        rows={6}
        maxLength={20000}
        defaultValue={value ?? ""}
        hint="Lo que sacás en limpio. Se suma al PDF. Acepta listas con «-»."
      />
      <div>
        <SubmitButton variant="secondary">Guardar conclusiones</SubmitButton>
      </div>
    </ActionForm>
  );
}

// ——— Informes ———

export function GenerateReportButtons({ kinds }: { kinds: Opt[] }) {
  const router = useRouter();
  const { exec, pending } = useAction();
  const [which, setWhich] = useState<string | null>(null);
  return (
    <div className="flex flex-wrap gap-2">
      {kinds.map((k) => (
        <Button
          key={k.value}
          variant={k.value === "daily" ? "primary" : "secondary"}
          size="sm"
          loading={pending && which === k.value}
          disabled={pending}
          onClick={() => {
            setWhich(k.value);
            exec(() => generateReportAction(k.value as "daily" | "weekly" | "monthly"), {
              success: `Informe ${k.label.toLowerCase()} listo`,
              onDone: (rid) => router.push(`/central/informes/${rid}`),
            });
          }}
        >
          Generar {k.label.toLowerCase()}
        </Button>
      ))}
    </div>
  );
}

export function PdfLink({ href, children = "PDF" }: { href: string; children?: ReactNode }) {
  return (
    <Button variant="secondary" size="sm" asChild>
      <Link href={href} target="_blank" prefetch={false}>
        <FileDown className="size-4" aria-hidden />
        {children}
      </Link>
    </Button>
  );
}
