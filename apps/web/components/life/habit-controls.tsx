"use client";

import { Button } from "@agencyos/ui";
import { Check, Minus, Plus } from "lucide-react";
import { useOptimistic } from "react";
import { logHabitAction } from "@/app/(app)/vida/actions";
import { useAction } from "@/components/use-action";

/** Tilde grande (≥ 44 px) para marcar un hábito hecho; cambia al instante y vuelve si falla. */
export function HabitCheck({ id, name, done, day, size = "md" }: { id: string; name: string; done: boolean; day?: string; size?: "md" | "sm" }) {
  const { exec } = useAction();
  const [on, setOn] = useOptimistic(done);
  const dim = size === "sm" ? "size-11 md:size-9" : "size-11";
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={`${on ? "Desmarcar" : "Marcar"} «${name}»${day ? ` el ${day.split("-").reverse().join("/")}` : ""}`}
      onClick={() => exec(() => logHabitAction(id, { day }), { optimistic: () => setOn(!on) })}
      className={`grid ${dim} shrink-0 place-items-center rounded-full border-2 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
        on ? "border-success bg-success text-white" : "border-border-strong bg-surface text-transparent hover:border-success hover:text-success/50"
      }`}
    >
      <Check className="size-5" strokeWidth={3} aria-hidden />
    </button>
  );
}

/** Cantidad del día con meta («5 de 8 vasos»): botones − y + y el número. */
export function HabitCounter({ id, name, value, target, unit }: { id: string; name: string; value: number; target: number; unit: string | null }) {
  const { exec } = useAction();
  const [v, setV] = useOptimistic(value);
  const step = target >= 20 ? Math.max(1, Math.round(target / 10)) : 1;
  const set = (n: number) => {
    const next = Math.max(0, Math.round(n * 100) / 100);
    exec(() => logHabitAction(id, { value: String(next) }), { optimistic: () => setV(next) });
  };
  const met = v >= target;
  return (
    <div className="flex shrink-0 items-center gap-1" role="group" aria-label={`Cantidad de «${name}»`}>
      <Button variant="ghost" size="sm" className="size-11 p-0 md:size-9" aria-label={`Restar ${step}`} disabled={v <= 0} onClick={() => set(v - step)}>
        <Minus className="size-4" aria-hidden />
      </Button>
      <span className={`min-w-16 text-center font-mono text-[13px] tabular-nums ${met ? "font-semibold text-success" : "text-text"}`} aria-live="polite">
        {new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 }).format(v)}/{new Intl.NumberFormat("es-AR").format(target)}
        {unit ? <span className="sr-only"> {unit}</span> : null}
      </span>
      <Button variant="secondary" size="sm" className="size-11 p-0 md:size-9" aria-label={`Sumar ${step}`} onClick={() => set(v + step)}>
        <Plus className="size-4" aria-hidden />
      </Button>
    </div>
  );
}
