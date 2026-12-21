"use client";

import { BlockCard, Progress } from "@agencyos/ui";
import { CheckCircle2, ChevronRight, Circle, Rocket } from "lucide-react";
import Link from "next/link";
import { hideFirstStepsAction, showFirstStepsAction } from "@/app/(app)/bienvenida/actions";
import { useAction } from "@/components/use-action";

type Step = { key: string; title: string; detail: string; href: string; done: boolean };

/** «Primeros pasos» en Hoy: se tildan solos con los datos reales; se puede ocultar (y volver a mostrar desde Ayuda). */
export function FirstSteps({ data }: { data: { steps: Step[]; done: number; total: number } }) {
  const { exec, pending } = useAction();
  const next = data.steps.find((s) => !s.done);
  return (
    <BlockCard
      icon={<Rocket />}
      title="Primeros pasos"
      className="mb-4"
      action={
        <button
          type="button"
          disabled={pending}
          onClick={() => exec(() => hideFirstStepsAction(), { success: "Oculto. Lo volvés a ver desde Ayuda.", undo: () => showFirstStepsAction() })}
          className="-my-2 inline-flex min-h-11 items-center rounded-full px-3 text-[13px] text-text-muted hover:text-text"
        >
          Ocultar
        </button>
      }
    >
      <div className="mb-3 flex items-center gap-3">
        <Progress value={(data.done / Math.max(1, data.total)) * 100} label={`Primeros pasos: ${data.done} de ${data.total}`} className="flex-1" />
        <span className="font-mono text-[12px] text-text-muted">
          {data.done} de {data.total}
        </span>
      </div>
      <ul className="grid gap-1.5 md:grid-cols-2">
        {data.steps.map((s) => (
          <li key={s.key}>
            <Link
              href={s.href}
              className={
                s.key === next?.key
                  ? "flex min-h-11 items-start gap-3 rounded-[10px] border border-accent bg-accent-soft p-3"
                  : "flex min-h-11 items-start gap-3 rounded-[10px] border border-border p-3 hover:border-border-strong"
              }
            >
              {s.done ? (
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
              ) : (
                <Circle className="mt-0.5 size-4 shrink-0 text-text-faint" aria-hidden />
              )}
              <span className="min-w-0 flex-1">
                <span className={s.done ? "block text-[14px] text-text-muted line-through" : "block text-[14px] font-medium text-text"}>
                  {s.title}
                  <span className="sr-only">{s.done ? " (hecho)" : " (pendiente)"}</span>
                </span>
                {s.done ? null : <span className="block text-[12px] text-text-muted">{s.detail}</span>}
              </span>
              {s.done ? null : <ChevronRight className="mt-0.5 size-4 shrink-0 text-text-faint" aria-hidden />}
            </Link>
          </li>
        ))}
      </ul>
    </BlockCard>
  );
}
