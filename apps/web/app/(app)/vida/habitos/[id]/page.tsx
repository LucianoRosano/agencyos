import { addDays, dowShort, formatDate, LP, label, todayAR } from "@agencyos/core";
import { getHabit, listGoals } from "@agencyos/modules/life/queries";
import { BlockCard, PageHeader } from "@agencyos/ui";
import { CalendarCheck, Flame, History, Target } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Stat } from "@/components/invest/server";
import { HabitMenu } from "@/components/life/habit-actions";
import { HabitCheck, HabitCounter } from "@/components/life/habit-controls";
import { HabitHeatmap } from "@/components/life/habit-row";
import { AreaChip, LIFE_ACCENT, lifeCtx } from "@/components/life/server";

export const metadata = { title: "Hábito" };

export default async function HabitPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await lifeCtx();
  const today = todayAR();
  const [d, goals] = await Promise.all([getHabit(ctx, id, today), listGoals(ctx, today)]);
  if (!d) notFound();
  const h = d.habit;
  const s = h.stats;
  const byDay = new Map(s.heat.map((c) => [c.day, c]));
  const last7 = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const fmt = (n: number) => new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 }).format(n);

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        eyebrow={
          <Link href="/vida/habitos" className="hover:text-text">
            Personal · Vida · Hábitos
          </Link>
        }
        title={h.name}
        accent={LIFE_ACCENT}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <AreaChip area={h.area} />
            <span>{h.scheduleText}</span>
            <span>· {label(LP.habitMoment, h.moment)}</span>
            {h.paused ? <span>· En pausa</span> : null}
          </span>
        }
        actions={
          <HabitMenu
            paused={h.paused}
            goals={goals.filter((g) => g.status === "active").map((g) => ({ id: g.id, title: g.title }))}
            habit={{
              id: h.id,
              name: h.name,
              area: h.area,
              kind: h.kind,
              target: h.target,
              unit: h.unit,
              schedule: h.schedule,
              days: h.days,
              timesPerWeek: h.timesPerWeek,
              moment: h.moment,
              why: h.why,
              goalId: h.goalId,
            }}
          />
        }
      />

      {h.why ? <p className="mb-5 rounded-[var(--radius-card)] border-l-4 border-accent bg-surface p-4 text-[15px] italic leading-relaxed">«{h.why}»</p> : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat title="Racha" hint={s.unit === "semanas" ? "Semanas seguidas cumpliendo" : "Días seguidos"}>
          <span className="inline-flex items-center gap-1.5">
            <Flame className="size-5 text-warning" aria-hidden />
            {s.streak}
          </span>
        </Stat>
        <Stat title="Mejor racha">{s.best}</Stat>
        <Stat title="Últimos 30 días">{s.rate30 === null ? "—" : `${Math.round(s.rate30 * 100)} %`}</Stat>
        <Stat title="Esta semana" hint={h.schedule === "weekly" ? `Meta: ${h.timesPerWeek} veces` : undefined}>
          {s.weekCount}
        </Stat>
      </div>

      <BlockCard icon={<CalendarCheck />} title="Últimos 7 días" className="mt-5">
        {h.kind === "count" ? (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[14px]">Hoy</span>
              <HabitCounter id={h.id} name={h.name} value={s.todayValue} target={Number(h.target ?? 1)} unit={h.unit} />
            </div>
            <ul className="grid grid-cols-7 gap-1 text-center text-[11px]">
              {last7.map((day) => {
                const c = byDay.get(day);
                return (
                  <li key={day} className="flex flex-col items-center gap-1">
                    <span className="text-text-muted">{dowShort(day)}</span>
                    <span className={`font-mono tabular-nums ${c?.done ? "font-semibold text-success" : "text-text-muted"}`}>{fmt(c?.value ?? 0)}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : (
          <>
            <ul className="grid grid-cols-7 gap-1 text-center">
              {last7.map((day) => {
                const c = byDay.get(day);
                return (
                  <li key={day} className="flex flex-col items-center gap-1.5">
                    <span className="text-[11px] text-text-muted">{day === today ? "HOY" : dowShort(day)}</span>
                    <HabitCheck id={h.id} name={h.name} done={!!c?.done} day={day === today ? undefined : day} size="sm" />
                  </li>
                );
              })}
            </ul>
            <p className="mt-3 text-[12px] text-text-faint">¿Te olvidaste de marcar? Podés marcar hasta 7 días para atrás.</p>
          </>
        )}
      </BlockCard>

      <BlockCard icon={<History />} title="Últimas 12 semanas" className="mt-5">
        <HabitHeatmap h={h} />
      </BlockCard>

      {d.goal ? (
        <BlockCard icon={<Target />} title="Ayuda a tu meta" className="mt-5">
          <Link href="/vida/metas" className="text-[15px] text-accent hover:underline">
            {d.goal.title}
          </Link>
        </BlockCard>
      ) : null}

      <p className="mt-5 pb-4 text-[12px] text-text-faint">
        Empezaste el {formatDate(h.startDate)}. {d.logs.length ? `Registros de los últimos 60 días: ${d.logs.length}.` : ""}
      </p>
    </div>
  );
}
