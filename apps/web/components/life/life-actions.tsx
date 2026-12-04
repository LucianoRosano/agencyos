"use client";

import { Button, Menu, MenuItem, MenuSeparator } from "@agencyos/ui";
import { Check, CircleCheck, MessageCircle, Pause, Pencil, Play, Plus, RotateCcw, Trash2, Undo2, X } from "lucide-react";
import { useState } from "react";
import {
  completePaperAction,
  contactedAction,
  deleteBudgetAction,
  deleteGoalAction,
  deleteHabitAction,
  deletePaperAction,
  deletePersonAction,
  goalStatusAction,
  pauseHabitAction,
  quickHabitAction,
  reopenPaperAction,
  restoreBudgetAction,
  restoreGoalAction,
  restoreHabitAction,
  restorePaperAction,
  restorePersonAction,
  toggleStepAction,
} from "@/app/(app)/vida/actions";
import { useAction } from "@/components/use-action";
import { type GoalFormValues, GoalSheet, type HabitFormValues, HabitSheet, type PersonFormValues, PersonSheet } from "./life-forms";

/** Hábitos para empezar con un toque (se pueden editar después). */
export const HABIT_IDEAS: Record<string, string>[] = [
  { name: "Tomar agua", area: "health", kind: "count", target: "8", unit: "vasos", moment: "any" },
  { name: "Caminar 30 minutos", area: "health", moment: "afternoon" },
  { name: "Dormir 7 horas", area: "health", moment: "evening" },
  { name: "Leer", area: "learning", kind: "count", target: "20", unit: "páginas", moment: "evening" },
  { name: "Meditar 10 minutos", area: "mind", moment: "morning" },
  { name: "Anotar los gastos del día", area: "money", moment: "evening" },
  { name: "Planificar el día", area: "work", moment: "morning", schedule: "days", days: "1,2,3,4,5" },
  { name: "Entrenar", area: "health", schedule: "weekly", timesPerWeek: "3", moment: "any" },
  { name: "Ordenar 10 minutos", area: "home", moment: "evening" },
  { name: "Llamar a alguien que quiero", area: "relationships", schedule: "weekly", timesPerWeek: "2" },
];

export function HabitIdeas({ existing }: { existing: string[] }) {
  const { exec, pending } = useAction();
  const have = new Set(existing.map((n) => n.toLowerCase()));
  const ideas = HABIT_IDEAS.filter((i) => !have.has((i.name ?? "").toLowerCase()));
  if (!ideas.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {ideas.map((i) => (
        <button
          key={i.name}
          type="button"
          disabled={pending}
          onClick={() => exec(() => quickHabitAction(i), { success: `Agregado: ${i.name}` })}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-dashed border-border-strong px-3 text-[13px] text-text-muted hover:border-accent hover:text-accent disabled:opacity-60 md:min-h-9"
        >
          <Plus className="size-3.5" aria-hidden />
          {i.name}
        </button>
      ))}
    </div>
  );
}

export function HabitMenu({ habit, paused, goals }: { habit: HabitFormValues; paused: boolean; goals: { id: string; title: string }[] }) {
  const { exec } = useAction();
  const [edit, setEdit] = useState(false);
  return (
    <>
      <Menu
        trigger={
          <Button variant="secondary" size="sm" aria-label={`Más acciones de «${habit.name}»`}>
            Más
          </Button>
        }
      >
        <MenuItem icon={<Pencil />} onSelect={() => setEdit(true)}>
          Editar
        </MenuItem>
        <MenuItem
          icon={paused ? <Play /> : <Pause />}
          onSelect={() => exec(() => pauseHabitAction(habit.id, !paused), { success: paused ? "Hábito retomado" : "Hábito en pausa: no corta la racha" })}
        >
          {paused ? "Retomar" : "Pausar (vacaciones, enfermedad)"}
        </MenuItem>
        <MenuSeparator />
        <MenuItem
          danger
          icon={<Trash2 />}
          onSelect={() =>
            confirm(`¿Mandar «${habit.name}» a la papelera? Se guarda su historia por si lo recuperás.`) &&
            exec(() => deleteHabitAction(habit.id), {
              success: "Hábito en la papelera",
              undo: () => restoreHabitAction(habit.id),
              redirectTo: "/vida/habitos",
            })
          }
        >
          Mandar a la papelera
        </MenuItem>
      </Menu>
      <HabitSheet habit={habit} goals={goals} open={edit} onOpenChange={setEdit} trigger={<span hidden />} />
    </>
  );
}

export function GoalStep({ goalId, step }: { goalId: string; step: { id: string; text: string; done: boolean } }) {
  const { exec } = useAction();
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[14px] md:min-h-9">
      <input
        type="checkbox"
        defaultChecked={step.done}
        onChange={() => exec(() => toggleStepAction(goalId, step.id))}
        className="size-5 shrink-0 rounded border-border accent-[var(--success)]"
      />
      <span className={step.done ? "text-text-muted line-through" : ""}>{step.text}</span>
    </label>
  );
}

export function GoalMenu({ goal, status }: { goal: GoalFormValues; status: string }) {
  const { exec } = useAction();
  return (
    <div className="flex flex-wrap gap-2">
      <GoalSheet
        goal={goal}
        trigger={
          <Button variant="ghost" size="sm">
            <Pencil className="size-4" aria-hidden />
            Editar
          </Button>
        }
      />
      {status === "active" ? (
        <>
          <Button variant="ghost" size="sm" onClick={() => exec(() => goalStatusAction(goal.id, "done"), { success: "¡Meta lograda! 🎉" })}>
            <CircleCheck className="size-4" aria-hidden />
            La logré
          </Button>
          <Button variant="ghost" size="sm" onClick={() => exec(() => goalStatusAction(goal.id, "dropped"), { success: "Meta dejada de lado" })}>
            <X className="size-4" aria-hidden />
            Dejarla
          </Button>
        </>
      ) : (
        <Button variant="ghost" size="sm" onClick={() => exec(() => goalStatusAction(goal.id, "active"), { success: "Meta retomada" })}>
          <RotateCcw className="size-4" aria-hidden />
          Retomarla
        </Button>
      )}
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Mandar «${goal.title}» a la papelera`}
        onClick={() =>
          confirm(`¿Mandar «${goal.title}» a la papelera?`) &&
          exec(() => deleteGoalAction(goal.id), { success: "Meta en la papelera", undo: () => restoreGoalAction(goal.id) })
        }
      >
        <Trash2 className="size-4" aria-hidden />
      </Button>
    </div>
  );
}

const waLink = (phone: string) => {
  const digits = phone.replace(/\D/g, "");
  const full = digits.startsWith("54") ? digits : `549${digits.replace(/^0/, "").replace(/^15/, "")}`;
  return `https://wa.me/${full}`;
};

export function PersonActions({ person }: { person: PersonFormValues }) {
  const { exec } = useAction();
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="secondary" size="sm" onClick={() => exec(() => contactedAction(person.id), { success: `Anotado: hablaste con ${person.name}` })}>
        <Check className="size-4" aria-hidden />
        Hablamos hoy
      </Button>
      {person.phone ? (
        <Button asChild variant="ghost" size="sm">
          <a href={waLink(person.phone)} target="_blank" rel="noopener noreferrer">
            <MessageCircle className="size-4" aria-hidden />
            WhatsApp
          </a>
        </Button>
      ) : null}
      <PersonSheet
        person={person}
        trigger={
          <Button variant="ghost" size="sm" aria-label={`Editar a ${person.name}`}>
            <Pencil className="size-4" aria-hidden />
          </Button>
        }
      />
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Mandar a ${person.name} a la papelera`}
        onClick={() =>
          confirm(`¿Mandar a ${person.name} a la papelera?`) &&
          exec(() => deletePersonAction(person.id), { success: "En la papelera", undo: () => restorePersonAction(person.id) })
        }
      >
        <Trash2 className="size-4" aria-hidden />
      </Button>
    </div>
  );
}

export function PaperActions({ id, title, recurring, done }: { id: string; title: string; recurring: boolean; done?: boolean }) {
  const { exec } = useAction();
  if (done)
    return (
      <Button variant="ghost" size="sm" onClick={() => exec(() => reopenPaperAction(id), { success: "Vuelve a estar pendiente" })}>
        <Undo2 className="size-4" aria-hidden />
        Reabrir
      </Button>
    );
  return (
    <>
      {recurring ? (
        <Button variant="secondary" size="sm" onClick={() => exec(() => completePaperAction(id), { success: "Hecho: quedó agendado el próximo" })}>
          <Check className="size-4" aria-hidden />
          Hecho
        </Button>
      ) : null}
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Mandar «${title}» a la papelera`}
        onClick={() =>
          confirm(`¿Mandar «${title}» a la papelera?`) && exec(() => deletePaperAction(id), { success: "En la papelera", undo: () => restorePaperAction(id) })
        }
      >
        <Trash2 className="size-4" aria-hidden />
      </Button>
    </>
  );
}

export function BudgetDelete({ id, category }: { id: string; category: string }) {
  const { exec } = useAction();
  return (
    <Button
      variant="ghost"
      size="sm"
      aria-label={`Quitar el tope de ${category}`}
      onClick={() =>
        confirm(`¿Quitar el tope de «${category}»?`) && exec(() => deleteBudgetAction(id), { success: "Tope quitado", undo: () => restoreBudgetAction(id) })
      }
    >
      <Trash2 className="size-4" aria-hidden />
    </Button>
  );
}
