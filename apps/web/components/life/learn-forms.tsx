"use client";

import { MISTAKE_CAUSE_LABEL, MISTAKE_CAUSES, RESOURCE_KIND_LABEL, RESOURCE_KINDS, SKILL_LEVELS } from "@agencyos/core/learning";
import { Button, Menu, MenuItem, Sheet } from "@agencyos/ui";
import { Check, CircleCheck, CirclePause, CirclePlay, EllipsisVertical, Pause, Pencil, Play, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useOptimistic, useState } from "react";
import {
  addResourceAction,
  addStepAction,
  createCardAction,
  createExamAction,
  createMistakeAction,
  createSkillAction,
  createUnitsAction,
  deleteCardAction,
  deleteExamAction,
  deleteMistakeAction,
  deleteSkillAction,
  deleteUnitAction,
  logPracticeAction,
  practiceTaskAction,
  removeResourceAction,
  removeStepAction,
  resolveMistakeAction,
  restoreCardAction,
  restoreExamAction,
  restoreMistakeAction,
  restoreSkillAction,
  restoreUnitAction,
  setSkillStatusAction,
  setUnitStatusAction,
  suspendCardAction,
  toggleResourceAction,
  toggleStepAction,
  updateCardAction,
  updateSkillAction,
  updateUnitAction,
} from "@/app/(app)/vida/learn-actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { SelectField, TextAreaField, TextField } from "@/components/fields";
import { useAction } from "@/components/use-action";
import { Trigger } from "./form-bits";

type Opt = { value: string; label: string };
const LEVELS: Opt[] = SKILL_LEVELS.map((l, i) => ({ value: String(i), label: `${i} · ${l}` }));
const TARGETS = LEVELS.slice(1);
const KINDS: Opt[] = RESOURCE_KINDS.map((k) => ({ value: k, label: RESOURCE_KIND_LABEL[k] }));
const CAUSES: Opt[] = MISTAKE_CAUSES.map((c) => ({ value: c, label: MISTAKE_CAUSE_LABEL[c] }));
const confirmTrash = (what: string) => confirm(`¿Mandar ${what} a la papelera? Podés recuperarlo durante 30 días.`);

// ---------------------------------------------------------------- habilidades

export type SkillValues = { id: string; title: string; why: string | null; level: number; target: number; goalId: string | null };

export function SkillSheet({ skill, goals, trigger }: { skill?: SkillValues; goals: Opt[]; trigger?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title={skill ? "Editar la habilidad" : "Nueva habilidad"}
      description="Algo que querés aprender o mejorar: un idioma, programar, cocinar, electrónica."
      trigger={trigger ?? <Trigger icon={<Plus className="size-4" aria-hidden />}>Nueva habilidad</Trigger>}
    >
      <ActionForm
        key={skill ? `${skill.level}-${skill.target}-${skill.goalId}` : "new"}
        action={skill ? updateSkillAction.bind(null, skill.id) : createSkillAction}
        successMessage={skill ? "Guardado" : "Habilidad creada"}
        onSuccess={() => setOpen(false)}
        redirectTo={skill ? undefined : (r) => `/vida/aprender/${(r as { id: string }).id}`}
      >
        <TextField
          label="¿Qué querés aprender?"
          name="title"
          id="skill-title"
          required
          maxLength={160}
          defaultValue={skill?.title ?? ""}
          placeholder="Ej.: Inglés para hablar en reuniones"
        />
        <div className="grid gap-3 md:grid-cols-2">
          <SelectField label="Tu nivel hoy" name="level" id="skill-level" defaultValue={String(skill?.level ?? 0)} options={LEVELS} />
          <SelectField label="Hasta dónde querés llegar" name="target" id="skill-target" defaultValue={String(skill?.target ?? 3)} options={TARGETS} />
        </div>
        <TextAreaField
          label="Para qué (opcional)"
          name="why"
          id="skill-why"
          rows={2}
          maxLength={1000}
          defaultValue={skill?.why ?? ""}
          hint="Cuando cueste, esto es lo que te va a sostener."
        />
        {goals.length ? (
          <SelectField label="Meta de Vida (opcional)" name="goalId" id="skill-goal" defaultValue={skill?.goalId ?? ""} placeholder="Ninguna" options={goals} />
        ) : null}
        {skill ? null : (
          <TextAreaField
            label="Plan (opcional)"
            name="steps"
            id="skill-steps"
            rows={4}
            maxLength={5000}
            placeholder={"Un paso por línea, por ejemplo:\nTerminar el curso básico\nLeer un libro corto\nUna conversación de 30 min por semana"}
          />
        )}
        <SubmitButton>{skill ? "Guardar" : "Crear"}</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

export function SkillMenu({ skill, status, goals }: { skill: SkillValues; status: string; goals: Opt[] }) {
  const { exec } = useAction();
  const router = useRouter();
  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => exec(() => logPracticeAction(skill.id), { success: "Anotado: practicaste hoy" })}>
        <Check className="size-4" aria-hidden /> Practiqué hoy
      </Button>
      <SkillSheet
        skill={skill}
        goals={goals}
        trigger={
          <Trigger variant="secondary" icon={<Pencil className="size-4" aria-hidden />}>
            Editar
          </Trigger>
        }
      />
      <Menu
        trigger={
          <Button variant="ghost" size="sm" aria-label="Más acciones">
            <EllipsisVertical className="size-4" aria-hidden />
          </Button>
        }
      >
        {status !== "done" ? (
          <MenuItem icon={<CircleCheck />} onSelect={() => exec(() => setSkillStatusAction(skill.id, "done"), { success: "¡Lograda!" })}>
            La logré
          </MenuItem>
        ) : null}
        {status === "active" ? (
          <MenuItem icon={<CirclePause />} onSelect={() => exec(() => setSkillStatusAction(skill.id, "paused"), { success: "En pausa" })}>
            Pausar
          </MenuItem>
        ) : (
          <MenuItem icon={<CirclePlay />} onSelect={() => exec(() => setSkillStatusAction(skill.id, "active"), { success: "De nuevo en marcha" })}>
            Seguir aprendiendo
          </MenuItem>
        )}
        <MenuItem
          icon={<Trash2 />}
          danger
          onSelect={() =>
            confirmTrash("esta habilidad") &&
            exec(() => deleteSkillAction(skill.id), {
              success: "En la papelera",
              undo: () => restoreSkillAction(skill.id),
              onDone: () => router.push("/vida/aprender"),
            })
          }
        >
          Mandar a la papelera
        </MenuItem>
      </Menu>
    </>
  );
}

export function StepToggle({ skillId, step }: { skillId: string; step: { id: string; title: string; done: boolean } }) {
  const { exec } = useAction();
  const [done, setDone] = useOptimistic(step.done);
  return (
    <li className="flex min-h-11 items-center gap-2 border-b border-border last:border-0">
      <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-3 text-[14px]">
        <input
          type="checkbox"
          className="size-5 accent-[var(--color-accent)]"
          checked={done}
          onChange={() => exec(() => toggleStepAction(skillId, step.id), { optimistic: () => setDone(!done) })}
        />
        <span className={done ? "text-text-faint line-through" : "text-text"}>{step.title}</span>
      </label>
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Quitar el paso «${step.title}»`}
        onClick={() => exec(() => removeStepAction(skillId, step.id), { success: "Paso quitado" })}
      >
        <X className="size-4" aria-hidden />
      </Button>
    </li>
  );
}

export function AddStepForm({ skillId }: { skillId: string }) {
  return (
    <ActionForm action={addStepAction.bind(null, skillId)} resetOnSuccess className="mt-3 flex items-end gap-2">
      <div className="min-w-0 flex-1">
        <TextField label="Nuevo paso" name="title" id="step-title" maxLength={200} required placeholder="Ej.: Terminar el módulo 2" />
      </div>
      <SubmitButton variant="secondary">Sumar</SubmitButton>
    </ActionForm>
  );
}

export function ResourceRow({ skillId, r }: { skillId: string; r: { id: string; title: string; url?: string; kind: string; done: boolean } }) {
  const { exec } = useAction();
  const [done, setDone] = useOptimistic(r.done);
  return (
    <li className="flex min-h-11 items-center gap-2 border-b border-border last:border-0">
      <input
        type="checkbox"
        className="size-5 shrink-0 accent-[var(--color-accent)]"
        checked={done}
        aria-label={`Terminé «${r.title}»`}
        onChange={() => exec(() => toggleResourceAction(skillId, r.id), { optimistic: () => setDone(!done) })}
      />
      <span className="min-w-0 flex-1 text-[14px]">
        {r.url ? (
          <a
            href={r.url}
            target="_blank"
            rel="noopener noreferrer"
            className={`underline-offset-2 hover:underline ${done ? "text-text-faint line-through" : "text-text"}`}
          >
            {r.title}
          </a>
        ) : (
          <span className={done ? "text-text-faint line-through" : "text-text"}>{r.title}</span>
        )}
        <span className="ml-2 font-mono text-[11px] uppercase tracking-[0.04em] text-text-faint">
          {RESOURCE_KIND_LABEL[r.kind as keyof typeof RESOURCE_KIND_LABEL] ?? r.kind}
        </span>
      </span>
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Quitar «${r.title}»`}
        onClick={() => exec(() => removeResourceAction(skillId, r.id), { success: "Recurso quitado" })}
      >
        <X className="size-4" aria-hidden />
      </Button>
    </li>
  );
}

export function ResourceSheet({ skillId }: { skillId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title="Sumar un recurso"
      description="Un curso, libro, video o artículo que vas a usar."
      trigger={
        <Trigger variant="secondary" icon={<Plus className="size-4" aria-hidden />}>
          Recurso
        </Trigger>
      }
    >
      <ActionForm action={addResourceAction.bind(null, skillId)} successMessage="Recurso sumado" onSuccess={() => setOpen(false)}>
        <TextField label="Nombre" name="title" id="resource-title" required maxLength={200} />
        <div className="grid gap-3 md:grid-cols-2">
          <SelectField label="Tipo" name="kind" id="resource-kind" defaultValue="curso" options={KINDS} />
          <TextField label="Enlace (opcional)" name="url" id="resource-url" type="url" inputMode="url" maxLength={500} placeholder="https://" />
        </div>
        <SubmitButton>Sumar</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

export function PracticeSheet({ skillId, skillTitle, projects }: { skillId: string; skillTitle: string; projects: Opt[] }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title="Proyecto práctico"
      description={`Una tarea real para usar «${skillTitle}». Queda en Tareas (y en el proyecto si elegís uno) y vinculada acá.`}
      trigger={
        <Trigger variant="secondary" icon={<Plus className="size-4" aria-hidden />}>
          Práctica
        </Trigger>
      }
    >
      <ActionForm action={practiceTaskAction.bind(null, skillId)} successMessage="Práctica creada como tarea" onSuccess={() => setOpen(false)}>
        <TextField
          label="¿Qué vas a hacer?"
          name="title"
          id="practice-title"
          required
          maxLength={200}
          placeholder="Ej.: Armar un circuito con un sensor de temperatura"
        />
        <div className="grid gap-3 md:grid-cols-2">
          {projects.length ? (
            <SelectField label="Proyecto (opcional)" name="projectId" id="practice-project" defaultValue="" placeholder="Ninguno" options={projects} />
          ) : null}
          <TextField label="Para cuándo (opcional)" name="dueDate" id="practice-date" type="date" />
        </div>
        <SubmitButton>Crear tarea</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

// ---------------------------------------------------------------- unidades

export function UnitsSheet({ owner, hasUnits }: { owner: string; hasUnits: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title="Sumar unidades"
      description="Una por línea. Podés pegar el programa de la materia o el índice del curso."
      trigger={
        <Trigger variant={hasUnits ? "secondary" : "primary"} icon={<Plus className="size-4" aria-hidden />}>
          Unidades
        </Trigger>
      }
    >
      <ActionForm action={createUnitsAction} successMessage="Unidades sumadas" onSuccess={() => setOpen(false)}>
        <input type="hidden" name="owner" value={owner} />
        <TextAreaField
          label="Unidades"
          name="titles"
          id="units-titles"
          required
          rows={7}
          maxLength={5000}
          placeholder={"1. Límites\n2. Derivadas\n3. Integrales"}
        />
        <SubmitButton>Sumar</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

const UNIT_NEXT: Record<string, { status: string; label: string }> = {
  pending: { status: "studying", label: "Empezar" },
  studying: { status: "done", label: "Lista" },
  done: { status: "studying", label: "Volver a estudiar" },
};

export function UnitActions({ unit }: { unit: { id: string; title: string; status: string } }) {
  const { exec, pending } = useAction();
  const [open, setOpen] = useState(false);
  const next = UNIT_NEXT[unit.status] ?? UNIT_NEXT.pending;
  return (
    <div className="flex shrink-0 items-center gap-1">
      <Button
        variant="ghost"
        size="sm"
        disabled={pending}
        aria-label={`${next?.label} «${unit.title}»`}
        onClick={() => exec(() => setUnitStatusAction(unit.id, unit.title, next?.status ?? "studying"))}
      >
        {unit.status === "studying" ? (
          <Check className="size-4" aria-hidden />
        ) : unit.status === "done" ? (
          <RotateCcw className="size-4" aria-hidden />
        ) : (
          <Play className="size-4" aria-hidden />
        )}
        <span className="hidden md:inline">{next?.label}</span>
      </Button>
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title="Editar la unidad"
        trigger={
          <Button variant="ghost" size="sm" aria-label={`Editar «${unit.title}»`}>
            <Pencil className="size-4" aria-hidden />
          </Button>
        }
      >
        <ActionForm action={updateUnitAction.bind(null, unit.id)} successMessage="Guardado" onSuccess={() => setOpen(false)}>
          <TextField label="Nombre" name="title" id={`unit-title-${unit.id}`} required maxLength={200} defaultValue={unit.title} />
          <SelectField
            label="Estado"
            name="status"
            id={`unit-status-${unit.id}`}
            defaultValue={unit.status}
            options={[
              { value: "pending", label: "Sin empezar" },
              { value: "studying", label: "Estudiando" },
              { value: "done", label: "Lista" },
            ]}
          />
          <SubmitButton>Guardar</SubmitButton>
        </ActionForm>
      </Sheet>
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Mandar «${unit.title}» a la papelera`}
        onClick={() =>
          confirmTrash("esta unidad") && exec(() => deleteUnitAction(unit.id), { success: "En la papelera", undo: () => restoreUnitAction(unit.id) })
        }
      >
        <Trash2 className="size-4" aria-hidden />
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------- tarjetas

export type CardValues = { id: string; unitId: string | null; kind: string; front: string; back: string; suspended: boolean };

export function CardSheet({ owner, units, card, trigger }: { owner: string; units: Opt[]; card?: CardValues; trigger?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [again, setAgain] = useState(0);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title={card ? "Editar la tarjeta" : "Nueva tarjeta"}
      description="Una pregunta que te podrían tomar y su respuesta. Cuanto más corta, mejor se repasa."
      trigger={trigger ?? <Trigger icon={<Plus className="size-4" aria-hidden />}>Tarjeta</Trigger>}
    >
      <ActionForm
        key={again}
        action={card ? updateCardAction.bind(null, card.id) : createCardAction}
        successMessage={card ? "Guardado" : "Tarjeta creada"}
        onSuccess={() => (card ? setOpen(false) : setAgain((n) => n + 1))}
      >
        <input type="hidden" name="owner" value={owner} />
        <div className="grid gap-3 md:grid-cols-2">
          {units.length ? (
            <SelectField label="Unidad" name="unitId" id="card-unit" defaultValue={card?.unitId ?? ""} placeholder="Sin unidad" options={units} />
          ) : null}
          <SelectField
            label="Tipo"
            name="kind"
            id="card-kind"
            defaultValue={card?.kind ?? "card"}
            options={[
              { value: "card", label: "Pregunta y respuesta" },
              { value: "exercise", label: "Ejercicio y resolución" },
            ]}
          />
        </div>
        <TextAreaField label="Pregunta" name="front" id="card-front" required rows={3} maxLength={4000} defaultValue={card?.front ?? ""} />
        <TextAreaField label="Respuesta" name="back" id="card-back" required rows={4} maxLength={8000} defaultValue={card?.back ?? ""} />
        <SubmitButton>{card ? "Guardar" : "Crear y seguir"}</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

export function CardActions({ owner, units, card }: { owner: string; units: Opt[]; card: CardValues }) {
  const { exec } = useAction();
  const short = card.front.length > 40 ? `${card.front.slice(0, 40)}…` : card.front;
  return (
    <div className="flex shrink-0 gap-1">
      <CardSheet
        owner={owner}
        units={units}
        card={card}
        trigger={
          <Button variant="ghost" size="sm" aria-label={`Editar «${short}»`}>
            <Pencil className="size-4" aria-hidden />
          </Button>
        }
      />
      <Button
        variant="ghost"
        size="sm"
        aria-label={card.suspended ? `Volver a repasar «${short}»` : `Dejar de repasar «${short}»`}
        onClick={() => exec(() => suspendCardAction(card.id, !card.suspended), { success: card.suspended ? "Vuelve al repaso" : "Ya no se repasa" })}
      >
        {card.suspended ? <Play className="size-4" aria-hidden /> : <Pause className="size-4" aria-hidden />}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Mandar «${short}» a la papelera`}
        onClick={() =>
          confirmTrash("esta tarjeta") && exec(() => deleteCardAction(card.id), { success: "En la papelera", undo: () => restoreCardAction(card.id) })
        }
      >
        <Trash2 className="size-4" aria-hidden />
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------- simulacros y errores

export function ExamSheet({ owner, units, cards }: { owner: string; units: Opt[]; cards: number }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title="Simulacro"
      description="Con tus tarjetas: la mitad entre las que más te cuestan y el resto al azar. Vos decidís si la sabías."
      trigger={
        <Trigger variant="secondary" disabled={cards < 3} title={cards < 3 ? "Hacen falta al menos 3 tarjetas" : undefined}>
          Simulacro
        </Trigger>
      }
    >
      <ActionForm action={createExamAction} onSuccess={() => setOpen(false)} redirectTo={(r) => `/vida/aprender/simulacros/${(r as { id: string }).id}`}>
        <input type="hidden" name="owner" value={owner} />
        <div className="grid gap-3 md:grid-cols-2">
          <TextField
            label="Preguntas"
            name="questions"
            id="exam-questions"
            type="number"
            inputMode="numeric"
            min={3}
            max={50}
            defaultValue={String(Math.min(10, cards))}
            required
          />
          <TextField
            label="Minutos (opcional)"
            name="minutes"
            id="exam-minutes"
            type="number"
            inputMode="numeric"
            min={5}
            max={240}
            hint="Te muestro el tiempo que pasó."
          />
        </div>
        {units.length ? <SelectField label="Unidad" name="unitId" id="exam-unit" defaultValue="" placeholder="Todas" options={units} /> : null}
        <SubmitButton>Empezar</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

export function ExamTrash({ id }: { id: string }) {
  const { exec } = useAction();
  return (
    <Button
      variant="ghost"
      size="sm"
      aria-label="Mandar el simulacro a la papelera"
      onClick={() => confirmTrash("este simulacro") && exec(() => deleteExamAction(id), { success: "En la papelera", undo: () => restoreExamAction(id) })}
    >
      <Trash2 className="size-4" aria-hidden />
    </Button>
  );
}

export function MistakeSheet({
  owner,
  units,
  cardId,
  unitId,
  source = "manual",
  defaultWhat = "",
  trigger,
}: {
  owner: string;
  units: Opt[];
  cardId?: string;
  unitId?: string | null;
  source?: "manual" | "exam" | "review";
  defaultWhat?: string;
  trigger?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const idp = cardId ? `mistake-${cardId.slice(0, 8)}` : "mistake";
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title="Anotar un error"
      description="Qué te salió mal y por qué. Si se repite, te aviso con un consejo."
      trigger={
        trigger ?? (
          <Trigger variant="secondary" icon={<Plus className="size-4" aria-hidden />}>
            Error
          </Trigger>
        )
      }
    >
      <ActionForm action={createMistakeAction} successMessage="Error anotado" onSuccess={() => setOpen(false)}>
        <input type="hidden" name="owner" value={owner} />
        <input type="hidden" name="source" value={source} />
        {cardId ? <input type="hidden" name="cardId" value={cardId} /> : null}
        <TextAreaField label="¿Qué te salió mal?" name="what" id={`${idp}-what`} required rows={2} maxLength={1000} defaultValue={defaultWhat} />
        <div className="grid gap-3 md:grid-cols-2">
          <SelectField label="¿Por qué?" name="cause" id={`${idp}-cause`} defaultValue="concepto" options={CAUSES} />
          {units.length && !cardId ? (
            <SelectField label="Unidad" name="unitId" id={`${idp}-unit`} defaultValue={unitId ?? ""} placeholder="Sin unidad" options={units} />
          ) : null}
        </div>
        <TextAreaField label="Cómo lo corregís (opcional)" name="fix" id={`${idp}-fix`} rows={2} maxLength={1000} />
        <SubmitButton>Anotar</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

export function MistakeActions({ id, resolved, what }: { id: string; resolved: boolean; what: string }) {
  const { exec } = useAction();
  const short = what.length > 40 ? `${what.slice(0, 40)}…` : what;
  return (
    <div className="flex shrink-0 gap-1">
      <Button
        variant="ghost"
        size="sm"
        aria-label={resolved ? `Volver a abrir «${short}»` : `Ya lo resolví: «${short}»`}
        onClick={() =>
          exec(() => resolveMistakeAction(id, !resolved), {
            success: resolved ? "Abierto de nuevo" : "Resuelto",
            undo: () => resolveMistakeAction(id, resolved),
          })
        }
      >
        {resolved ? <RotateCcw className="size-4" aria-hidden /> : <Check className="size-4" aria-hidden />}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Mandar «${short}» a la papelera`}
        onClick={() => confirmTrash("este error") && exec(() => deleteMistakeAction(id), { success: "En la papelera", undo: () => restoreMistakeAction(id) })}
      >
        <Trash2 className="size-4" aria-hidden />
      </Button>
    </div>
  );
}
