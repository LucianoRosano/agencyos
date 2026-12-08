import { formatDate, formatMoney } from "@agencyos/core";
import { dayName, EXP_DURATION_LABEL, EXP_KIND_LABEL, type ExpKind, TRIP_STATUS_LABEL, type TripStatus } from "@agencyos/core/experiences";
import { experiencesOverview } from "@agencyos/modules/life/experiences";
import { Badge, BlockCard, Card, EmptyState } from "@agencyos/ui";
import { CalendarHeart, Heart, Plane, Sparkles, Star, Ticket } from "lucide-react";
import Link from "next/link";
import { ExperienceActions, ExperienceSheet, LeisureSheet, TripSheet } from "@/components/life/exp-forms";
import { LifeHeader, lifeCtx } from "@/components/life/server";

export const metadata = { title: "Experiencias" };

const DESCRIPTION =
  "Lo que querés hacer, lo que hiciste y tus viajes. Te sugiero qué hacer según tus días libres, la plata para salidas y lo que más disfrutaste.";
const TRIP_TONE = { idea: "neutral", planning: "info", booked: "accent", done: "success", cancelled: "neutral" } as const;

type Exp = Awaited<ReturnType<typeof experiencesOverview>>["wishes"][number];
const values = (e: Exp) => ({
  id: e.id,
  title: e.title,
  kind: e.kind,
  place: e.place,
  link: e.link,
  cost: e.cost,
  currency: e.currency,
  durationMinutes: e.durationMinutes,
  withWhom: e.withWhom,
  plannedOn: e.plannedOn,
  tripId: e.tripId,
  status: e.status,
});
const meta = (e: Exp) =>
  [
    EXP_KIND_LABEL[e.kind as ExpKind],
    e.place,
    e.cost === null ? null : Number(e.cost) === 0 ? "gratis" : formatMoney(e.cost, e.currency as "ARS"),
    e.durationMinutes ? (EXP_DURATION_LABEL[e.durationMinutes] ?? `${e.durationMinutes} min`) : null,
    e.withWhom ? `con ${e.withWhom}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

function Stars({ n }: { n: number }) {
  return (
    <span className="inline-flex items-center gap-0.5 text-accent" role="img" aria-label={`${n} de 5`}>
      {Array.from({ length: 5 }, (_, i) => (
        <Star key={i} className={`size-3.5 ${i < n ? "fill-current" : "opacity-30"}`} aria-hidden />
      ))}
    </span>
  );
}

export default async function ExperienciasPage() {
  const ctx = await lifeCtx();
  const o = await experiencesOverview(ctx);
  const upcomingTrips = o.trips.filter((t) => t.status !== "done" && t.status !== "cancelled");
  const pastTrips = o.trips.filter((t) => t.status === "done");
  const empty = !o.wishes.length && !o.planned.length && !o.memories.length && !o.trips.length;

  return (
    <div className="mx-auto max-w-5xl">
      <LifeHeader
        active="experiencias"
        title="Experiencias"
        description={DESCRIPTION}
        actions={
          empty ? undefined : (
            <div className="flex flex-wrap gap-2">
              <TripSheet />
              <ExperienceSheet />
            </div>
          )
        }
      />

      {empty ? (
        <EmptyState
          icon={<Ticket />}
          title="Lo que te hace bien, a la vista"
          description="Anotá lugares y actividades que te gustaría hacer, con cuánto salen y cuánto duran. Cuando tengas un día liviano te sugiero qué entra; cuando lo hagas, puntualo y te recomiendo mejor."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <ExperienceSheet />
              <TripSheet />
            </div>
          }
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="flex min-w-0 flex-col gap-5">
            <BlockCard icon={<Sparkles />} title="Para los próximos días">
              {o.recommendations.length ? (
                <ul className="flex flex-col divide-y divide-border">
                  {o.recommendations.map((r) => (
                    <li key={r.id} className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0">
                      <p className="flex flex-wrap items-center gap-2">
                        <span className="text-[15px] text-text">{r.title}</span>
                        {r.day ? <Badge tone="accent">{r.day === o.today ? "hoy" : `${dayName(r.day)} ${formatDate(r.day).slice(0, 5)}`}</Badge> : null}
                      </p>
                      <p className="text-[13px] text-text-muted">{r.reasons.join(" · ")}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[14px] text-text-muted">
                  {o.wishes.length
                    ? "Nada de tu lista entra en los próximos 14 días (por tiempo o por plata). Si querés, liberá medio día en Semana."
                    : "Anotá cosas que quieras hacer y te digo cuándo entran."}
                </p>
              )}
              <p className="mt-3 text-[12px] text-text-faint">
                {o.freeDays.length
                  ? `${o.freeDays.length === 1 ? "1 día liviano o de descanso" : `${o.freeDays.length} días livianos o de descanso`} en las próximas 2 semanas, según tu agenda.`
                  : "En las próximas 2 semanas no veo días livianos en tu agenda."}
                {o.taste.enough
                  ? o.taste.liked.length
                    ? ` Lo que más disfrutás: ${o.taste.liked.map((k) => EXP_KIND_LABEL[k.kind as ExpKind].toLowerCase()).join(", ")}.`
                    : ""
                  : ` Puntuá lo que hagas (llevás ${o.taste.rated} de 3) y empiezo a usar tus gustos.`}
              </p>
            </BlockCard>

            {o.planned.length ? (
              <BlockCard icon={<CalendarHeart />} title="Con fecha">
                <ul className="flex flex-col divide-y divide-border">
                  {o.planned.map((e) => (
                    <li key={e.id} className="flex flex-col gap-2 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center">
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-2">
                          <span className="text-[14px] text-text">{e.title}</span>
                          {e.plannedOn ? <Badge tone={e.plannedOn < o.today ? "warning" : "info"}>{formatDate(e.plannedOn)}</Badge> : null}
                        </p>
                        <p className="text-[12px] text-text-faint">{meta(e)}</p>
                      </div>
                      <ExperienceActions e={values(e)} today={o.today} />
                    </li>
                  ))}
                </ul>
              </BlockCard>
            ) : null}

            <BlockCard icon={<Ticket />} title={`Quiero hacer · ${o.wishes.length}`}>
              {o.wishes.length ? (
                <ul className="flex flex-col divide-y divide-border">
                  {o.wishes.map((e) => (
                    <li key={e.id} className="flex flex-col gap-2 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center">
                      <div className="min-w-0 flex-1">
                        <p className="text-[14px] text-text">
                          {e.link ? (
                            <a href={e.link} target="_blank" rel="noopener noreferrer nofollow" className="underline">
                              {e.title}
                            </a>
                          ) : (
                            e.title
                          )}
                        </p>
                        <p className="text-[12px] text-text-faint">{meta(e)}</p>
                      </div>
                      <ExperienceActions e={values(e)} today={o.today} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[14px] text-text-muted">La lista está vacía. ¿Qué tenés ganas de hacer?</p>
              )}
            </BlockCard>

            <BlockCard icon={<Heart />} title="Recuerdos">
              {o.memories.length ? (
                <ul className="flex flex-col divide-y divide-border">
                  {o.memories.slice(0, 12).map((e) => (
                    <li key={e.id} className="flex items-start gap-2 py-2.5 first:pt-0 last:pb-0">
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-2">
                          <span className="text-[14px] text-text">{e.title}</span>
                          {e.rating ? <Stars n={e.rating} /> : null}
                          {e.doneOn ? <span className="font-mono text-[11px] text-text-faint">{formatDate(e.doneOn)}</span> : null}
                        </p>
                        {e.memory ? <p className="mt-1 whitespace-pre-wrap text-[13px] text-text-muted">{e.memory}</p> : null}
                      </div>
                      <ExperienceActions e={values(e)} today={o.today} done />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[14px] text-text-muted">Cuando hagas algo de la lista, marcalo con «Lo hice» y queda acá con lo que te quedó.</p>
              )}
            </BlockCard>
          </div>

          <div className="flex min-w-0 flex-col gap-5">
            <Card className="p-4 md:p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-text-muted">Para salidas este mes</p>
                  {o.prefs.leisureMonthly ? (
                    <>
                      <p className={`mt-1 text-[20px] font-medium tabular-nums ${o.leisureLeft !== null && o.leisureLeft < 0 ? "text-danger" : "text-text"}`}>
                        {formatMoney(String(o.leisureLeft ?? 0), "ARS")}
                      </p>
                      <p className="text-[12px] text-text-muted">
                        de {formatMoney(o.prefs.leisureMonthly, "ARS")} · usaste {formatMoney(String(o.spentMonth), "ARS")} en lo que marcaste hecho
                      </p>
                    </>
                  ) : (
                    <p className="mt-1 text-[14px] text-text-muted">Sin definir: te recomiendo sin mirar el precio.</p>
                  )}
                </div>
                <LeisureSheet value={o.prefs.leisureMonthly} />
              </div>
              {o.sinceLastFun !== null && o.sinceLastFun >= 21 ? (
                <p className="mt-3 text-[13px] text-text">
                  Hace {o.sinceLastFun} días que no anotás algo hecho de tu lista. ¿Te guardás medio día para vos esta semana?
                </p>
              ) : null}
            </Card>

            <BlockCard icon={<Plane />} title="Viajes">
              {upcomingTrips.length ? (
                <ul className="flex flex-col divide-y divide-border">
                  {upcomingTrips.map((t) => (
                    <li key={t.id} className="py-2.5 first:pt-0 last:pb-0">
                      <Link href={`/vida/experiencias/viajes/${t.id}`} className="flex min-h-11 flex-col gap-1 hover:underline">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="text-[15px] text-text">{t.title}</span>
                          <Badge tone={TRIP_TONE[t.status as TripStatus]}>{TRIP_STATUS_LABEL[t.status as TripStatus]}</Badge>
                          {t.money.over ? <Badge tone="warning">Pasado de presupuesto</Badge> : null}
                        </span>
                        <span className="text-[12px] text-text-faint">
                          {[
                            t.destination,
                            t.startOn ? `${formatDate(t.startOn)}${t.endOn ? ` al ${formatDate(t.endOn)}` : ""}` : "sin fecha",
                            t.daysUntil !== null ? (t.daysUntil === 0 ? "sale hoy" : `faltan ${t.daysUntil} días`) : null,
                            t.money.total ? `${formatMoney(String(t.money.total), t.currency as "ARS")} en gastos` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[14px] text-text-muted">Sin viajes en planes. Armá uno con fechas y presupuesto y llevá la cuenta de lo que vas pagando.</p>
              )}
              {pastTrips.length ? (
                <p className="mt-3 text-[12px] text-text-faint">
                  Ya hiciste:{" "}
                  {pastTrips.map((t, i) => (
                    <span key={t.id}>
                      {i ? ", " : ""}
                      <Link href={`/vida/experiencias/viajes/${t.id}`} className="underline">
                        {t.title}
                      </Link>
                    </span>
                  ))}
                </p>
              ) : null}
            </BlockCard>
          </div>
        </div>
      )}
    </div>
  );
}
