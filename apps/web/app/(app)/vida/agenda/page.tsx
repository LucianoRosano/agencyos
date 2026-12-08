import { addDays, todayAR } from "@agencyos/core";
import { agenda, EVENT_KIND_LABEL, EVENT_KINDS, listEventRows, REPEAT_LABEL, REPEATS } from "@agencyos/modules/life/plan";
import { Badge, BlockCard, Card, EmptyState } from "@agencyos/ui";
import { CalendarClock, CalendarPlus, Repeat } from "lucide-react";
import Link from "next/link";
import { EventActions, EventSheet } from "@/components/life/plan-forms";
import { LifeHeader, lifeCtx, longDay } from "@/components/life/server";

export const metadata = { title: "Agenda" };

const SOURCE_LABEL: Record<string, string> = { event: "Compromiso", class: "Clase", assessment: "Evaluación", task: "Tarea con hora" };

export default async function AgendaPage() {
  const ctx = await lifeCtx();
  const today = todayAR();
  const to = addDays(today, 30);
  const [items, rows] = await Promise.all([agenda(ctx, today, to), listEventRows(ctx, today, to)]);
  const kinds = EVENT_KINDS.map((k) => ({ value: k, label: EVENT_KIND_LABEL[k] }));
  const repeats = REPEATS.map((r) => ({ value: r, label: REPEAT_LABEL[r] }));
  const byId = new Map(rows.map((r) => [r.id, r]));
  const days = [...new Set(items.map((i) => i.day))];
  const recurring = rows.filter((r) => r.repeat !== "none");

  return (
    <div className="mx-auto max-w-4xl">
      <LifeHeader
        active="agenda"
        title="Agenda"
        description="Tus compromisos con día y hora de los próximos 30 días, junto con las clases, las evaluaciones y las tareas con hora."
        actions={<EventSheet day={today} kinds={kinds} repeats={repeats} />}
      />
      <div className="flex flex-col gap-5">
        {days.length ? (
          days.map((day) => (
            <BlockCard key={day} icon={<CalendarClock />} title={<span className="first-letter:uppercase">{longDay(day)}</span>}>
              <ul className="flex flex-col divide-y divide-border">
                {items
                  .filter((i) => i.day === day)
                  .map((i) => {
                    const row = i.source === "event" ? byId.get(i.id.split(":")[0] as string) : undefined;
                    return (
                      <li key={i.id} className="flex min-h-12 items-center gap-3 py-2">
                        <span className="w-[92px] shrink-0 font-mono text-[12px] tabular-nums text-text-muted">
                          {i.start ? `${i.start}${i.end ? `–${i.end}` : ""}` : "Todo el día"}
                        </span>
                        <span className="min-w-0 flex-1">
                          {i.href && i.source !== "event" ? (
                            <Link href={i.href} className="font-medium hover:underline">
                              {i.title}
                            </Link>
                          ) : (
                            <span className="font-medium">{i.title}</span>
                          )}
                          <span className="block text-[12px] text-text-muted">
                            {SOURCE_LABEL[i.source] ?? ""}
                            {i.source === "event" ? ` · ${EVENT_KIND_LABEL[i.kind as keyof typeof EVENT_KIND_LABEL] ?? ""}` : ""}
                            {i.location ? ` · ${i.location}` : ""}
                            {row && row.repeat !== "none" ? ` · ${REPEAT_LABEL[row.repeat as keyof typeof REPEAT_LABEL]}` : ""}
                          </span>
                        </span>
                        {row ? (
                          <EventActions
                            kinds={kinds}
                            repeats={repeats}
                            event={{
                              id: row.id,
                              title: row.title,
                              day: row.day,
                              startTime: row.startTime,
                              endTime: row.endTime,
                              kind: row.kind,
                              location: row.location,
                              notes: row.notes,
                              repeat: row.repeat,
                              repeatUntil: row.repeatUntil,
                            }}
                          />
                        ) : null}
                      </li>
                    );
                  })}
              </ul>
            </BlockCard>
          ))
        ) : (
          <Card>
            <EmptyState
              icon={<CalendarPlus />}
              title="Nada en los próximos 30 días"
              description="Agendá turnos, salidas, clases particulares o trámites. Con horario, Mi día te avisa si algo se pisa y te muestra los huecos libres."
              action={<EventSheet day={today} kinds={kinds} repeats={repeats} />}
            />
          </Card>
        )}

        {recurring.length ? (
          <BlockCard icon={<Repeat />} title="Lo que se repite">
            <ul className="flex flex-col divide-y divide-border">
              {recurring.map((r) => (
                <li key={r.id} className="flex min-h-12 items-center justify-between gap-3 py-2">
                  <span className="min-w-0">
                    <span className="block font-medium">{r.title}</span>
                    <span className="block text-[12px] text-text-muted">
                      {REPEAT_LABEL[r.repeat as keyof typeof REPEAT_LABEL]}
                      {r.startTime ? ` · ${r.startTime}${r.endTime ? `–${r.endTime}` : ""}` : ""}
                      {r.repeatUntil ? ` · hasta el ${longDay(r.repeatUntil)}` : ""}
                    </span>
                  </span>
                  <Badge tone="neutral">{EVENT_KIND_LABEL[r.kind as keyof typeof EVENT_KIND_LABEL]}</Badge>
                </li>
              ))}
            </ul>
          </BlockCard>
        ) : null}
      </div>
    </div>
  );
}
