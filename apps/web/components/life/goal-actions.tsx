"use client";

import { Button } from "@agencyos/ui";
import { CircleCheck, Pencil, RotateCcw, Trash2, X } from "lucide-react";
import { deleteGoalAction, goalStatusAction, restoreGoalAction, toggleStepAction } from "@/app/(app)/vida/actions";
import { useAction } from "@/components/use-action";
import { type GoalFormValues, GoalSheet } from "./goal-form";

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
