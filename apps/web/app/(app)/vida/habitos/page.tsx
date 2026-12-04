import { HABIT_MOMENTS, LP } from "@agencyos/core";
import { listGoals, listHabits } from "@agencyos/modules/life/queries";
import { BlockCard, Card, EmptyState } from "@agencyos/ui";
import { Moon, Pause, Repeat, Sun, Sunrise, Sunset } from "lucide-react";
import { HabitIdeas } from "@/components/life/habit-actions";
import { HabitSheet } from "@/components/life/habit-form";
import { HabitRow } from "@/components/life/habit-row";
import { LifeHeader, lifeCtx } from "@/components/life/server";

export const metadata = { title: "Hábitos" };

const MOMENT_TITLE: Record<string, string> = {
  morning: "Rutina de la mañana",
  afternoon: "Rutina de la tarde",
  evening: "Rutina de la noche",
  any: "En cualquier momento",
};
const MOMENT_ICON: Record<string, React.ReactNode> = { morning: <Sunrise />, afternoon: <Sun />, evening: <Moon />, any: <Sunset /> };

export default async function HabitosPage() {
  const ctx = await lifeCtx();
  const [habits, goals] = await Promise.all([listHabits(ctx), listGoals(ctx)]);
  const active = habits.filter((h) => !h.paused);
  const paused = habits.filter((h) => h.paused);
  const goalOpts = goals.filter((g) => g.status === "active").map((g) => ({ id: g.id, title: g.title }));
  const due = active.filter((h) => h.stats.dueToday);
  const done = due.filter((h) => h.stats.doneToday).length;

  return (
    <div className="mx-auto max-w-5xl">
      <LifeHeader
        active="habitos"
        title="Hábitos"
        description={
          habits.length
            ? `Hoy: ${done} de ${due.length} hechos. Marcalos al hacerlos; la racha no se corta hasta mañana.`
            : "Lo que querés hacer seguido, agrupado en rutinas."
        }
        actions={<HabitSheet goals={goalOpts} />}
      />

      {!habits.length ? (
        <Card>
          <EmptyState
            icon={<Repeat />}
            title="Empezá con uno o dos hábitos"
            description="Elegí algo chico que puedas hacer hoy. Cada día lo marcás con un toque y ves tu racha. Tocá una idea para agregarla, o creá el tuyo."
            action={
              <div className="flex flex-col items-center gap-4">
                <HabitIdeas existing={[]} />
                <HabitSheet goals={goalOpts} />
              </div>
            }
          />
        </Card>
      ) : (
        <div className="flex flex-col gap-5">
          {HABIT_MOMENTS.map((m) => {
            const list = active.filter((h) => h.moment === m);
            if (!list.length) return null;
            const d = list.filter((h) => h.stats.dueToday);
            return (
              <BlockCard
                key={m}
                icon={MOMENT_ICON[m]}
                title={MOMENT_TITLE[m] ?? LP.habitMoment[m]}
                action={
                  <span className="font-mono text-[12px] tabular-nums text-text-muted">{`${d.filter((h) => h.stats.doneToday).length}/${d.length} hoy`}</span>
                }
              >
                <ul className="flex flex-col divide-y divide-border">
                  {list.map((h) => (
                    <HabitRow key={h.id} h={h} />
                  ))}
                </ul>
              </BlockCard>
            );
          })}
          {paused.length ? (
            <BlockCard icon={<Pause />} title="En pausa">
              <ul className="flex flex-col gap-1 text-[14px] text-text-muted">
                {paused.map((h) => (
                  <li key={h.id}>
                    <a href={`/vida/habitos/${h.id}`} className="inline-flex min-h-11 items-center hover:text-accent md:min-h-8">
                      {h.name}
                    </a>
                  </li>
                ))}
              </ul>
            </BlockCard>
          ) : null}
          <BlockCard icon={<Repeat />} title="Ideas para sumar">
            <HabitIdeas existing={habits.map((h) => h.name)} />
            <p className="mt-3 text-[12px] text-text-faint">Tip: sumá uno nuevo recién cuando el anterior te salga casi sin pensar (2 a 4 semanas).</p>
          </BlockCard>
        </div>
      )}
    </div>
  );
}
