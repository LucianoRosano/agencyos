"use client";

import { Button, Menu, MenuItem, MenuSeparator } from "@agencyos/ui";
import { Pause, Pencil, Play, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { deleteHabitAction, pauseHabitAction, quickHabitAction, restoreHabitAction } from "@/app/(app)/vida/actions";
import { useAction } from "@/components/use-action";
import { type HabitFormValues, HabitSheet } from "./habit-form";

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
