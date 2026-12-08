import { addDays, todayAR } from "@agencyos/core";
import { LOAD_LABEL, minutesText } from "@agencyos/core/lifeplan";
import { dayBriefing } from "@agencyos/modules/life/intel";
import { decisionsDue } from "@agencyos/modules/life/journal";
import { dueCount } from "@agencyos/modules/life/learning";
import { BLOCK_KIND_LABEL, BLOCK_KINDS, dayView, EVENT_KIND_LABEL, EVENT_KINDS, REPEAT_LABEL, REPEATS } from "@agencyos/modules/life/plan";
import { todayLife } from "@agencyos/modules/life/queries";
import { Badge, BlockCard, Card, Progress } from "@agencyos/ui";
import { AlertTriangle, BookOpenCheck, CalendarClock, ChevronLeft, ChevronRight, Hourglass, ListChecks, Scale, Sparkles } from "lucide-react";
import Link from "next/link";
import { BriefingBlock } from "@/components/life/briefing";
import {
  AddPriorityForm,
  BlockSheet,
  CloseDaySheet,
  DayHeaderForm,
  EventSheet,
  PriorityItem,
  RemoveBlockButton,
  ReopenDayButton,
  SuggestionActions,
} from "@/components/life/plan-forms";
import { LifeHeader, lifeCtx, longDay, shortDay } from "@/components/life/server";
import { LifeTodayBlock } from "@/components/life/today-block";

export const metadata = { title: "Mi día" };

const SOURCE_LABEL: Record<string, string> = { event: "Compromiso", class: "Clase", assessment: "Evaluación", task: "Tarea", block: "Bloque" };
const LOAD_TONE = { liviano: "success", normal: "info", lleno: "warning", sobrecargado: "danger" } as const;
const kindLabel = (kind: string) => EVENT_KIND_LABEL[kind as keyof typeof EVENT_KIND_LABEL] ?? BLOCK_KIND_LABEL[kind as keyof typeof BLOCK_KIND_LABEL] ?? "";

export default async function MiDiaPage({ searchParams }: { searchParams: Promise<{ dia?: string }> }) {
  const sp = await searchParams;
  const ctx = await lifeCtx();
  const today = todayAR();
  const day = sp.dia && /^\d{4}-\d{2}-\d{2}$/.test(sp.dia) ? sp.dia : today;
  const [v, life, due, cards, briefing] = await Promise.all([
    dayView(ctx, day),
    day === today ? todayLife(ctx, today) : null,
    day === today ? decisionsDue(ctx, today) : Promise.resolve([]),
    day === today ? dueCount(ctx) : Promise.resolve(0),
    day === today ? dayBriefing(ctx, today) : Promise.resolve([]),
  ]);
  const kinds = EVENT_KINDS.map((k) => ({ value: k, label: EVENT_KIND_LABEL[k] }));
  const repeats = REPEATS.map((r) => ({ value: r, label: REPEAT_LABEL[r] }));
  const blockKinds = BLOCK_KINDS.map((k) => ({ value: k, label: BLOCK_KIND_LABEL[k] }));
  const priorities = v.plan?.priorities ?? [];
  const done = priorities.filter((p) => p.done).length;
  const closed = Boolean(v.plan?.closedAt);
  const timeline = [
    ...v.items.map((i) => ({ ...i, blockId: null as string | null })),
    ...v.blocks.map((b) => ({
      id: `block:${b.id}`,
      title: b.title,
      day,
      start: b.start,
      end: b.end,
      kind: b.kind,
      source: "block" as const,
      href: undefined,
      location: null,
      blockId: b.id,
    })),
  ].sort((a, b) => ((a.start ?? "") < (b.start ?? "") ? -1 : (a.start ?? "") > (b.start ?? "") ? 1 : 0));
  const conflictIds = new Set(v.conflicts.flatMap((c) => [c.a.id, c.b.id]));
  const loadPct = Math.min(100, Math.round(v.load.ratio * 100));

  return (
    <div className="mx-auto max-w-5xl">
      <LifeHeader
        active="dia"
        title={v.isToday ? "Mi día" : `Plan del ${shortDay(day)}`}
        description={<span className="first-letter:uppercase">{longDay(day)}</span>}
        actions={
          <div className="flex flex-wrap gap-2">
            <EventSheet day={day} kinds={kinds} repeats={repeats} />
            {closed ? <ReopenDayButton day={day} /> : <CloseDaySheet day={day} pending={priorities.filter((p) => !p.done && p.kind === "task").length} />}
          </div>
        }
      />
      <nav aria-label="Cambiar de día" className="mb-4 flex flex-wrap items-center gap-2 text-[13px]">
        <Link
          href={`/vida/dia?dia=${addDays(day, -1)}`}
          className="inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-text-muted hover:bg-surface-2 hover:text-text"
        >
          <ChevronLeft className="size-4" aria-hidden />
          {shortDay(addDays(day, -1))}
        </Link>
        {day !== today ? (
          <Link href="/vida/dia" className="inline-flex min-h-11 items-center rounded-md px-2 font-medium text-accent hover:bg-surface-2">
            Hoy
          </Link>
        ) : null}
        <Link
          href={`/vida/dia?dia=${addDays(day, 1)}`}
          className="inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-text-muted hover:bg-surface-2 hover:text-text"
        >
          {shortDay(addDays(day, 1))}
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      </nav>

      {closed ? (
        <Card className="mb-5 border-success/40 p-4 text-[14px] md:p-5">
          Día cerrado: lo calificaste {v.plan?.rating}/5{v.plan?.closingNote ? ` — «${v.plan.closingNote}»` : ""}.
        </Card>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <BlockCard icon={<ListChecks />} title={`Prioridades (${priorities.length} de ${v.prefs.maxPriorities})`}>
            {priorities.length ? (
              <>
                <Progress
                  value={(done / priorities.length) * 100}
                  tone={done === priorities.length ? "success" : "gradient"}
                  label={`Prioridades hechas: ${done} de ${priorities.length}`}
                  className="mb-1"
                />
                <ul className="flex flex-col divide-y divide-border">
                  {priorities.map((p) => (
                    <PriorityItem key={p.id} day={day} id={p.id} title={p.title} done={p.done} href={p.taskId ? `/tareas/${p.taskId}` : undefined} />
                  ))}
                </ul>
              </>
            ) : (
              <p className="text-[14px] text-text-muted">
                Elegí pocas cosas que hagan que el día valga la pena. Abajo tenés sugerencias con el motivo de cada una.
              </p>
            )}
            {priorities.length < v.prefs.maxPriorities && !closed ? (
              <div className="mt-3">
                <AddPriorityForm day={day} />
              </div>
            ) : null}
            {v.suggestions.length && priorities.length < v.prefs.maxPriorities && !closed ? (
              <div className="mt-4">
                <p className="mb-1 flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.14em] text-text-faint">
                  <Sparkles className="size-3.5" aria-hidden />
                  Sugeridas
                </p>
                <ul className="flex flex-col divide-y divide-border">
                  {v.suggestions.map((s) => (
                    <li key={s.taskId} className="flex flex-col gap-2 py-2.5 md:flex-row md:items-center md:justify-between md:gap-3">
                      <span className="min-w-0">
                        <Link href={`/tareas/${s.taskId}`} className="font-medium hover:underline">
                          {s.title}
                        </Link>
                        <span className="block text-[12px] text-text-muted">
                          {s.reasons.map((r) => r.text).join(" · ")}
                          {s.projectName ? ` · ${s.projectName}` : ""}
                        </span>
                      </span>
                      <SuggestionActions day={day} taskId={s.taskId} title={s.title} reasons={s.reasons.map((r) => r.kind)} />
                    </li>
                  ))}
                </ul>
                {v.learned ? (
                  <p className="mt-1 text-[12px] text-text-faint">
                    El orden ya tiene en cuenta lo que sumaste y descartaste antes (en Ajustes podés hacer que lo olvide).
                  </p>
                ) : null}
              </div>
            ) : null}
          </BlockCard>

          <BlockCard
            icon={<CalendarClock />}
            title="Agenda"
            action={!closed ? <BlockSheet day={day} kinds={blockKinds} defaultStart={v.free[0]?.start} /> : undefined}
          >
            {v.conflicts.length ? (
              <p role="alert" className="mb-3 flex items-start gap-2 rounded-md border border-danger/40 p-3 text-[13px]">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
                <span>{v.conflicts.map((c) => `«${c.a.title}» y «${c.b.title}» se pisan ${minutesText(c.minutes)}`).join(". ")}. Mové uno de los dos.</span>
              </p>
            ) : null}
            {timeline.length ? (
              <ul className="flex flex-col divide-y divide-border">
                {timeline.map((i) => (
                  <li key={i.id} className="flex min-h-12 items-center gap-3 py-2">
                    <span className="w-[92px] shrink-0 font-mono text-[12px] tabular-nums text-text-muted">
                      {i.start ? `${i.start}${i.end ? `–${i.end}` : ""}` : "Todo el día"}
                    </span>
                    <span className="min-w-0 flex-1">
                      {i.href ? (
                        <Link href={i.href} className="font-medium hover:underline">
                          {i.title}
                        </Link>
                      ) : (
                        <span className="font-medium">{i.title}</span>
                      )}
                      <span className="block text-[12px] text-text-muted">
                        {SOURCE_LABEL[i.source] ?? ""}
                        {kindLabel(i.kind) ? ` · ${kindLabel(i.kind)}` : ""}
                        {i.location ? ` · ${i.location}` : ""}
                      </span>
                    </span>
                    {conflictIds.has(i.id) ? <Badge tone="danger">Choca</Badge> : null}
                    {i.blockId && !closed ? <RemoveBlockButton day={day} id={i.blockId} title={i.title} /> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[14px] text-text-muted">Nada agendado. Si tenés turnos, salidas o clases, agendalos y te aviso si algo se pisa.</p>
            )}
            {v.free.length ? (
              <p className="mt-3 text-[13px] text-text-muted">
                <span className="font-medium text-text">Huecos libres: </span>
                {v.free.map((f) => `${f.start}–${f.end} (${minutesText(f.minutes)})`).join(" · ")}
              </p>
            ) : (
              <p className="mt-3 text-[13px] text-text-muted">No quedan huecos de media hora o más {v.isToday ? "en lo que queda del día" : "ese día"}.</p>
            )}
          </BlockCard>

          {v.dueTasks.length ? (
            <BlockCard icon={<ListChecks />} title={`Tareas que vencen${v.isToday ? " hoy o ya vencieron" : " ese día"} (${v.dueTasks.length})`}>
              <ul className="flex flex-col divide-y divide-border">
                {v.dueTasks.slice(0, 12).map((t) => (
                  <li key={t.id} className="flex min-h-11 items-center justify-between gap-3 py-1.5">
                    <Link href={`/tareas/${t.id}`} className="min-w-0 truncate hover:underline">
                      {t.title}
                    </Link>
                    <span className="shrink-0 text-[12px] text-text-muted">{t.spaceName}</span>
                  </li>
                ))}
              </ul>
              {v.dueTasks.length > 12 ? (
                <Link href="/tareas" className="mt-2 inline-flex min-h-11 items-center text-[13px] text-accent hover:underline">
                  Ver las {v.dueTasks.length} en Tareas
                </Link>
              ) : null}
            </BlockCard>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <Card className="p-4 md:p-5">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="font-medium">Carga del día</span>
              <Badge tone={LOAD_TONE[v.load.level]}>{LOAD_LABEL[v.load.level]}</Badge>
            </div>
            <Progress
              value={loadPct}
              tone={v.load.level === "sobrecargado" ? "danger" : v.load.level === "lleno" ? "warning" : "gradient"}
              label={`Carga del día: ${loadPct} %`}
            />
            <dl className="mt-3 grid grid-cols-3 gap-2 text-[12px]">
              <div>
                <dt className="text-text-muted">Agendado</dt>
                <dd className="font-medium tabular-nums">{minutesText(v.load.committedMinutes)}</dd>
              </div>
              <div>
                <dt className="text-text-muted">Tareas</dt>
                <dd className="font-medium tabular-nums">{minutesText(v.load.taskMinutes)}</dd>
              </div>
              <div>
                <dt className="text-text-muted">Sin ocupar</dt>
                <dd className="font-medium tabular-nums">{minutesText(v.load.freeMinutes)}</dd>
              </div>
            </dl>
            <p className="mt-2 text-[12px] text-text-faint">
              Sobre {minutesText(v.load.capacityMinutes)} útiles de tu día ({v.prefs.dayStart}–{v.prefs.dayEnd}, dejando lugar para comer y moverte).
              {v.load.level === "sobrecargado" ? " No entra todo: elegí qué pasar a otro día; no es para apretar." : ""}
            </p>
            {!closed ? (
              <div className="mt-4 border-t border-border pt-4">
                <DayHeaderForm
                  key={`${day}:${v.plan?.intention ?? ""}:${v.plan?.energy ?? ""}`}
                  day={day}
                  intention={v.plan?.intention ?? null}
                  energy={v.plan?.energy ?? null}
                />
              </div>
            ) : null}
          </Card>

          {life ? <LifeTodayBlock life={life} /> : null}

          <BriefingBlock items={briefing} />

          {cards ? (
            <Card className="flex flex-wrap items-center gap-3 p-4">
              <BookOpenCheck className="size-5 shrink-0 text-text-muted" aria-hidden />
              <p className="min-w-0 flex-1 text-[14px] text-text">
                {cards} {cards === 1 ? "tarjeta para repasar" : "tarjetas para repasar"}{" "}
                <span className="text-text-muted">· unos minutos hoy ahorran horas antes del examen</span>
              </p>
              <Link href="/vida/aprender/repasar" className="inline-flex min-h-11 items-center text-[14px] font-medium text-accent-2 hover:underline">
                Repasar
              </Link>
            </Card>
          ) : null}

          {due.length ? (
            <BlockCard icon={<Scale />} title="Decisiones para revisar">
              <ul className="flex flex-col divide-y divide-border">
                {due.map((d) => (
                  <li key={d.id} className="flex min-h-11 items-center py-1.5">
                    <Link href={`/vida/decisiones/${d.id}`} className="hover:underline">
                      {d.title}
                    </Link>
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-[12px] text-text-faint">Mirar cómo salió lo que decidiste es la forma más barata de decidir mejor.</p>
            </BlockCard>
          ) : null}

          {v.postponed.length ? (
            <BlockCard icon={<Hourglass />} title="Lo venís pateando">
              <ul className="flex flex-col divide-y divide-border">
                {v.postponed.map((t) => (
                  <li key={t.id} className="flex flex-col gap-0.5 py-2.5">
                    <Link href={`/tareas/${t.id}`} className="font-medium hover:underline">
                      {t.title}
                    </Link>
                    <span className="text-[12px] text-text-muted">
                      Pospuesta {t.postponeCount} veces. {t.advice}
                    </span>
                  </li>
                ))}
              </ul>
            </BlockCard>
          ) : null}

          {v.upcoming.length ? (
            <BlockCard
              icon={<CalendarClock />}
              title="Próximos días"
              action={
                <Link href="/vida/semana" className="inline-flex min-h-11 items-center text-[13px] text-accent hover:underline md:min-h-0">
                  Ver la semana
                </Link>
              }
            >
              <ul className="flex flex-col divide-y divide-border">
                {v.upcoming.map((i) => (
                  <li key={i.id} className="flex min-h-11 items-center gap-3 py-1.5 text-[13px]">
                    <span className="w-[72px] shrink-0 text-text-muted">{shortDay(i.day)}</span>
                    <span className="min-w-0 flex-1 truncate">{i.title}</span>
                    <span className="shrink-0 font-mono text-[12px] tabular-nums text-text-muted">{i.start ?? ""}</span>
                  </li>
                ))}
              </ul>
            </BlockCard>
          ) : null}
        </div>
      </div>
    </div>
  );
}
