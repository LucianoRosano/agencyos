import { todayAR } from "@agencyos/core";
import { LOAD_LABEL, minutesText } from "@agencyos/core/lifeplan";
import { weeklyLifeReviewView } from "@agencyos/modules/life/intel";
import { WEEK_REVIEW_FIELDS, weekView } from "@agencyos/modules/life/plan";
import { Badge, BlockCard, Card } from "@agencyos/ui";
import { CalendarRange, ChevronLeft, ChevronRight, Compass, Lightbulb, MoveRight, NotebookPen, ScanSearch, Trophy } from "lucide-react";
import Link from "next/link";
import { AddBigForm, BigItem, MoveTaskButton, WeekForm, WeekReviewForm } from "@/components/life/plan-forms";
import { LifeHeader, lifeCtx, shortDay } from "@/components/life/server";

export const metadata = { title: "Semana" };

const LOAD_TONE = { liviano: "success", normal: "info", lleno: "warning", sobrecargado: "danger" } as const;

export default async function SemanaPage({ searchParams }: { searchParams: Promise<{ semana?: string }> }) {
  const sp = await searchParams;
  const ctx = await lifeCtx();
  const today = todayAR();
  const w = await weekView(ctx, sp.semana && /^\d{4}-W\d{2}$/.test(sp.semana) ? sp.semana : undefined, today);
  const bigs = w.plan?.bigThree ?? [];
  const totalUsed = w.days.reduce((s, d) => s + d.load.committedMinutes + d.load.taskMinutes, 0);
  const review = w.plan?.review ?? {};
  const reviewable = w.isCurrent || today > w.sunday;
  const lifeReview = w.isCurrent ? await weeklyLifeReviewView(ctx, today) : null;

  return (
    <div className="mx-auto max-w-5xl">
      <LifeHeader
        active="semana"
        title="Semana"
        description={`Del ${shortDay(w.monday)} al ${shortDay(w.sunday)}. Mirá la carga de cada día antes de que llegue.`}
      />
      <nav aria-label="Cambiar de semana" className="mb-4 flex flex-wrap items-center gap-2 text-[13px]">
        <Link
          href={`/vida/semana?semana=${w.prev}`}
          className="inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-text-muted hover:bg-surface-2 hover:text-text"
        >
          <ChevronLeft className="size-4" aria-hidden />
          Anterior
        </Link>
        {!w.isCurrent ? (
          <Link href="/vida/semana" className="inline-flex min-h-11 items-center rounded-md px-2 font-medium text-accent hover:bg-surface-2">
            Esta semana
          </Link>
        ) : null}
        <Link
          href={`/vida/semana?semana=${w.next}`}
          className="inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-text-muted hover:bg-surface-2 hover:text-text"
        >
          Siguiente
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      </nav>

      <div className="flex flex-col gap-5">
        {w.advice.length ? (
          <Card className="border-warning/40 p-4 md:p-5">
            <p className="mb-1 flex items-center gap-2 font-medium">
              <Lightbulb className="size-4 text-warning" aria-hidden />
              Para mirar
            </p>
            <ul className="flex list-disc flex-col gap-1 pl-5 text-[14px]">
              {w.advice.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </Card>
        ) : null}

        <BlockCard icon={<CalendarRange />} title={`Carga por día · ${minutesText(totalUsed)} en total`}>
          <ul className="grid gap-2 md:grid-cols-7">
            {w.days.map((d) => {
              const tasks = w.dayTasks[d.day] ?? [];
              const items = w.dayItems[d.day] ?? [];
              return (
                <li key={d.day} className={`flex min-w-0 flex-col gap-1.5 rounded-md border p-3 ${d.day === today ? "border-accent" : "border-border"}`}>
                  <Link href={`/vida/dia?dia=${d.day}`} className="flex items-center justify-between gap-2 font-medium hover:underline">
                    <span className="first-letter:uppercase">{shortDay(d.day)}</span>
                  </Link>
                  <div className="flex flex-wrap gap-1">
                    <Badge tone={LOAD_TONE[d.load.level]}>{LOAD_LABEL[d.load.level]}</Badge>
                    {d.isRest ? <Badge tone={d.restBroken ? "warning" : "success"}>{d.restBroken ? "Descanso pisado" : "Descanso"}</Badge> : null}
                    {d.conflicts.length ? <Badge tone="danger">Choques</Badge> : null}
                  </div>
                  <span className="text-[12px] text-text-muted">
                    {items.length} en agenda · {tasks.length} {tasks.length === 1 ? "tarea" : "tareas"}
                  </span>
                  {items.slice(0, 3).map((i) => (
                    <span key={i.id} className="truncate text-[12px]">
                      {i.start ? `${i.start} ` : ""}
                      {i.title}
                    </span>
                  ))}
                </li>
              );
            })}
          </ul>
        </BlockCard>

        {w.moves.length ? (
          <BlockCard icon={<MoveRight />} title="Para que entre: mover estas tareas">
            <ul className="flex flex-col divide-y divide-border">
              {w.moves.map((m) => (
                <li key={m.taskId} className="flex flex-col gap-2 py-2.5 md:flex-row md:items-center md:justify-between md:gap-3">
                  <span className="min-w-0">
                    <Link href={`/tareas/${m.taskId}`} className="font-medium hover:underline">
                      {m.title}
                    </Link>
                    <span className="block text-[12px] text-text-muted">
                      Del {shortDay(m.from)} al {shortDay(m.to)} · {m.reason}
                    </span>
                  </span>
                  <MoveTaskButton taskId={m.taskId} title={m.title} to={m.to} toLabel={shortDay(m.to)} />
                </li>
              ))}
            </ul>
          </BlockCard>
        ) : null}

        <div className="grid gap-5 lg:grid-cols-2">
          <BlockCard icon={<Trophy />} title="Las 3 grandes de la semana">
            {bigs.length ? (
              <ul className="flex flex-col divide-y divide-border">
                {bigs.map((b) => (
                  <BigItem key={b.id} week={w.week} id={b.id} title={b.title} done={b.done} />
                ))}
              </ul>
            ) : (
              <p className="text-[14px] text-text-muted">¿Qué haría que esta semana valga la pena? Máximo tres, a propósito.</p>
            )}
            {bigs.length < 3 ? (
              <div className="mt-3">
                <AddBigForm week={w.week} />
              </div>
            ) : null}
          </BlockCard>

          <BlockCard icon={<Compass />} title="Foco y descanso">
            <WeekForm
              key={`${w.week}:${w.plan?.focus ?? ""}:${(w.plan?.restDays ?? []).join(",")}`}
              week={w.week}
              focus={w.plan?.focus ?? null}
              restDays={w.plan?.restDays.length ? w.plan.restDays : w.prefs.restDays}
            />
          </BlockCard>
        </div>

        {lifeReview && (lifeReview.wins.length || lifeReview.attention.length) ? (
          <BlockCard icon={<ScanSearch />} title="Tu semana, con tus datos">
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <p className="mb-1.5 font-mono text-[11px] uppercase tracking-[0.14em] text-text-faint">Salió bien</p>
                {lifeReview.wins.length ? (
                  <ul className="flex list-disc flex-col gap-1 pl-5 text-[14px]">
                    {lifeReview.wins.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[14px] text-text-muted">Todavía no hay datos para decirlo.</p>
                )}
              </div>
              <div>
                <p className="mb-1.5 font-mono text-[11px] uppercase tracking-[0.14em] text-text-faint">Pide atención</p>
                {lifeReview.attention.length ? (
                  <ul className="flex list-disc flex-col gap-1 pl-5 text-[14px]">
                    {lifeReview.attention.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[14px] text-text-muted">Nada que marque tus datos.</p>
                )}
              </div>
            </div>
            <p className="mt-4 border-t border-border pt-3 text-[14px]">
              <span className="text-text-muted">Para pensar: </span>
              {lifeReview.question}
            </p>
          </BlockCard>
        ) : null}

        {reviewable ? (
          <BlockCard icon={<NotebookPen />} title={w.plan?.reviewedAt ? "Revisión de la semana (hecha)" : "Revisión de la semana"}>
            <p className="mb-3 text-[13px] text-text-muted">
              Cinco preguntas para mirar la semana con honestidad: qué funcionó, qué no y qué soltar. Lo que escribas alimenta los patrones de tu diario.
            </p>
            <WeekReviewForm key={`${w.week}:${JSON.stringify(review)}`} week={w.week} fields={WEEK_REVIEW_FIELDS} values={review} />
          </BlockCard>
        ) : null}
      </div>
    </div>
  );
}
