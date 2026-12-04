import type { todayLife } from "@agencyos/modules/life/queries";
import { BlockCard, Progress } from "@agencyos/ui";
import { Cake, Flame, HeartPulse, PhoneCall } from "lucide-react";
import Link from "next/link";
import { HabitCheck, HabitCounter } from "./habit-controls";

type Life = NonNullable<Awaited<ReturnType<typeof todayLife>>>;

/** Bloque de Hoy: hábitos para tildar, cumpleaños de la semana y a quién llamar. */
export function LifeTodayBlock({ life }: { life: Life }) {
  const total = life.dueToday.length;
  return (
    <BlockCard
      icon={<HeartPulse />}
      title="Vida"
      action={
        <Link href="/vida" className="inline-flex min-h-11 items-center text-[13px] text-accent hover:underline md:min-h-0">
          Ver vida
        </Link>
      }
    >
      {total ? (
        <>
          <div className="mb-2 flex items-center gap-3">
            <Progress
              value={(life.doneToday / total) * 100}
              tone={life.doneToday === total ? "success" : "gradient"}
              label={`Hábitos de hoy: ${life.doneToday} de ${total}`}
            />
            <span className="shrink-0 font-mono text-[12px] tabular-nums text-text-muted">
              {life.doneToday}/{total}
            </span>
          </div>
          <ul className="flex flex-col">
            {life.dueToday.slice(0, 6).map((h) => (
              <li key={h.id} className="flex items-center gap-3 py-1">
                {h.kind === "count" ? null : <HabitCheck id={h.id} name={h.name} done={h.stats.doneToday} />}
                <Link
                  href={`/vida/habitos/${h.id}`}
                  className={`min-w-0 flex-1 truncate text-[14px] hover:text-accent ${h.stats.doneToday ? "text-text-muted" : ""}`}
                >
                  {h.name}
                </Link>
                {h.stats.streak > 1 ? (
                  <span className="inline-flex items-center gap-0.5 text-[12px] text-warning">
                    <Flame className="size-3.5" aria-hidden />
                    {h.stats.streak}
                  </span>
                ) : null}
                {h.kind === "count" ? <HabitCounter id={h.id} name={h.name} value={h.stats.todayValue} target={Number(h.target ?? 1)} unit={h.unit} /> : null}
              </li>
            ))}
          </ul>
          {total > 6 ? (
            <Link href="/vida/habitos" className="mt-1 inline-flex min-h-11 items-center text-[13px] text-text-muted hover:text-accent md:min-h-0">
              y {total - 6} más
            </Link>
          ) : null}
        </>
      ) : (
        <p className="text-[14px] text-text-muted">Hoy no te toca ningún hábito.</p>
      )}
      {life.birthdays.length ? (
        <ul className="mt-3 flex flex-col gap-1 border-t border-border pt-3">
          {life.birthdays.map((p) => (
            <li key={p.id} className="flex items-center gap-2 text-[14px]">
              <Cake className="size-4 shrink-0 text-accent" aria-hidden />
              <span className="min-w-0 flex-1 truncate">
                {p.name}
                {p.birthday?.turning ? <span className="text-text-muted"> · {p.birthday.turning}</span> : null}
              </span>
              <span className="text-[12px] text-text-muted">
                {p.birthday?.inDays === 0 ? "¡hoy!" : p.birthday?.inDays === 1 ? "mañana" : `en ${p.birthday?.inDays} días`}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {life.contacts.length ? (
        <p className="mt-3 flex items-center gap-2 border-t border-border pt-3 text-[13px] text-text-muted">
          <PhoneCall className="size-4 shrink-0" aria-hidden />
          <span className="min-w-0">
            Para llamar:{" "}
            <Link href="/vida/personas" className="text-text hover:text-accent">
              {life.contacts.map((p) => p.name).join(", ")}
            </Link>
          </span>
        </p>
      ) : null}
    </BlockCard>
  );
}
