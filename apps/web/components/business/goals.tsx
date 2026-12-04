import { type GoalStatus, L, label, monthName } from "@agencyos/core";
import type { MonthGoals } from "@agencyos/modules/business/goals";
import { Badge, BlockCard, EmptyState, Progress } from "@agencyos/ui";
import { Flag } from "lucide-react";
import Link from "next/link";
import { GoalsSheet } from "./goals-sheet";

const TONE: Record<GoalStatus, "success" | "gradient" | "warning" | "danger"> = { done: "success", ahead: "success", on_track: "gradient", behind: "warning" };
const BADGE: Record<GoalStatus, "success" | "neutral" | "warning"> = { done: "success", ahead: "success", on_track: "neutral", behind: "warning" };

export const goalsMonthLabel = (month: string) => `${monthName(Number(month.slice(5, 7))).toLowerCase()} ${month.slice(0, 4)}`;

/** Bloque «Metas del mes» de Negocio: avance real contra lo esperado según los días hábiles que pasaron. */
export function GoalsBlock({ goals }: { goals: MonthGoals }) {
  const { pace } = goals;
  const monthLabel = goalsMonthLabel(goals.month);
  return (
    <section data-testid="goals" aria-label="Metas del mes">
      <BlockCard
        icon={<Flag />}
        title={`Metas de ${monthLabel}`}
        action={goals.canEdit ? <GoalsSheet month={goals.month} monthLabel={monthLabel} values={goals.values} defined={goals.defined} /> : null}
      >
        {goals.items.length ? (
          <>
            <p className="mb-4 font-mono text-[12px] text-text-muted">
              Día hábil {pace.elapsed} de {pace.workdays} · a esta altura se esperaba el {pace.expectedPct}%
            </p>
            <ul className="grid gap-4 md:grid-cols-2">
              {goals.items.map((g) => (
                <li key={g.key} data-testid="goal" className="flex min-w-0 flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Link href={g.href} className="truncate text-[14px] font-medium hover:underline">
                      {g.label}
                    </Link>
                    <Badge tone={BADGE[g.status]}>{label(L.goalStatus, g.status)}</Badge>
                  </div>
                  <p className="font-mono text-[13px] tabular-nums">
                    <span className="text-[18px] text-text">{g.actualText}</span> <span className="text-text-muted">de {g.targetText}</span>
                    <span className="ml-2 text-text-muted">· {g.pct}%</span>
                  </p>
                  <Progress value={g.pct} tone={TONE[g.status]} label={`${g.label}: ${g.pct}% de la meta; a esta altura se esperaba ${pace.expectedPct}%`} />
                  {g.missingText ? <p className="text-[12px] text-text-muted">{g.missingText}</p> : <p className="text-[12px] text-success">¡Meta cumplida!</p>}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <EmptyState
            compact
            icon={<Flag />}
            title="Sin metas para este mes"
            description="Poné cuánto querés cobrar, cuántos clientes sumar y cuántos proyectos entregar: vas a ver si vas al día según los días hábiles que quedan."
          />
        )}
      </BlockCard>
    </section>
  );
}
