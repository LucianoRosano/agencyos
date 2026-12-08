import { DomainError, formatDate, formatMoney } from "@agencyos/core";
import { dayName, TRIP_COST_KINDS, TRIP_COST_LABEL, TRIP_STATUS_LABEL, type TripStatus } from "@agencyos/core/experiences";
import { getTrip } from "@agencyos/modules/life/experiences";
import { BlockCard, Card, PageHeader, Progress, SectionLabel } from "@agencyos/ui";
import { Heart, ListChecks, Map as MapIcon, Ticket, Wallet } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckRow, ChecksForm, CostForm, CostRow, ExperienceSheet, StopForm, StopRow, TripMemoryForm, TripMenu } from "@/components/life/exp-forms";
import { LIFE_ACCENT, lifeCtx } from "@/components/life/server";

export const metadata = { title: "Viaje" };

export default async function TripPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await lifeCtx();
  const v = await getTrip(ctx, id).catch((e) => {
    if (e instanceof DomainError && e.code === "NOT_FOUND") notFound();
    throw e;
  });
  const t = v.trip;
  const cur = t.currency as "ARS";
  const money = (x: number) => formatMoney(String(x), cur);
  const values = {
    id: t.id,
    title: t.title,
    destination: t.destination,
    startOn: t.startOn,
    endOn: t.endOn,
    budget: t.budget,
    currency: t.currency,
    note: t.note,
  };
  const byDay = new Map<string, typeof t.stops>();
  for (const s of t.stops) byDay.set(s.day ?? "", [...(byDay.get(s.day ?? "") ?? []), s]);
  const undated = byDay.get("") ?? [];
  const checksDone = t.checklist.filter((c) => c.done).length;
  const when = t.startOn ? `${formatDate(t.startOn)}${t.endOn ? ` al ${formatDate(t.endOn)}` : ""}` : "Sin fecha";

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow={
          <span className="flex flex-wrap items-center gap-2">
            <Link href="/vida/experiencias" className="hover:text-text">
              Vida · Experiencias
            </Link>
            <span aria-hidden>·</span>
            <span>{TRIP_STATUS_LABEL[t.status as TripStatus]}</span>
          </span>
        }
        title={t.title}
        description={[t.destination, when, v.daysUntil !== null ? (v.daysUntil === 0 ? "sale hoy" : `faltan ${v.daysUntil} días`) : null]
          .filter(Boolean)
          .join(" · ")}
        accent={LIFE_ACCENT}
        actions={<TripMenu t={values} status={t.status} />}
      />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-5">
          <BlockCard icon={<MapIcon />} title="Itinerario">
            {t.stops.length ? (
              <div className="flex flex-col gap-4">
                {v.days
                  .filter((d) => byDay.has(d))
                  .map((d) => (
                    <div key={d}>
                      <SectionLabel className="mb-1">
                        Día {v.days.indexOf(d) + 1} · {dayName(d)} {formatDate(d)}
                      </SectionLabel>
                      <ul>
                        {(byDay.get(d) ?? []).map((s) => (
                          <StopRow key={s.id} tripId={t.id} id={s.id} text={s.text} />
                        ))}
                      </ul>
                    </div>
                  ))}
                {[...byDay.keys()]
                  .filter((d) => d && !v.days.includes(d))
                  .map((d) => (
                    <div key={d}>
                      <SectionLabel className="mb-1">{formatDate(d)}</SectionLabel>
                      <ul>
                        {(byDay.get(d) ?? []).map((s) => (
                          <StopRow key={s.id} tripId={t.id} id={s.id} text={s.text} />
                        ))}
                      </ul>
                    </div>
                  ))}
                {undated.length ? (
                  <div>
                    <SectionLabel className="mb-1">Sin día</SectionLabel>
                    <ul>
                      {undated.map((s) => (
                        <StopRow key={s.id} tripId={t.id} id={s.id} text={s.text} />
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="text-[14px] text-text-muted">Armá el itinerario día por día: qué hacer, dónde comer, qué no perderse.</p>
            )}
            <StopForm tripId={t.id} days={v.days} />
          </BlockCard>

          <BlockCard icon={<Ticket />} title="Para hacer allá" action={<ExperienceSheet tripId={t.id} title="Algo para hacer en el viaje" />}>
            {v.experiences.length ? (
              <ul className="flex flex-col divide-y divide-border">
                {v.experiences.map((e) => (
                  <li key={e.id} className="py-2 text-[14px] text-text first:pt-0 last:pb-0">
                    {e.title}
                    {e.cost ? <span className="text-text-faint"> · {formatMoney(e.cost, e.currency as "ARS")}</span> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[14px] text-text-muted">Lugares o actividades que no te querés perder.</p>
            )}
          </BlockCard>

          {t.status === "done" ? (
            <BlockCard icon={<Heart />} title="Recuerdo del viaje">
              <TripMemoryForm tripId={t.id} rating={t.rating} memory={t.memory} />
            </BlockCard>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <Card className="p-4 md:p-5">
            <SectionLabel className="mb-3">Presupuesto</SectionLabel>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[14px]">
              {TRIP_COST_KINDS.filter((k) => v.money.byKind[k]).map((k) => (
                <div key={k} className="contents">
                  <dt className="text-text-muted">{TRIP_COST_LABEL[k]}</dt>
                  <dd className="text-right tabular-nums">{money(v.money.byKind[k])}</dd>
                </div>
              ))}
              <dt className="font-medium text-text">Total</dt>
              <dd className="text-right font-medium tabular-nums">{money(v.money.total)}</dd>
              <dt className="text-text-muted">Pagado</dt>
              <dd className="text-right tabular-nums">{money(v.money.paid)}</dd>
              <dt className="text-text-muted">Falta pagar</dt>
              <dd className="text-right tabular-nums">{money(v.money.pending)}</dd>
              {t.budget ? (
                <>
                  <dt className="text-text-muted">Presupuesto</dt>
                  <dd className="text-right tabular-nums">{formatMoney(t.budget, cur)}</dd>
                </>
              ) : null}
              {v.money.perDay ? (
                <>
                  <dt className="text-text-muted">Por día ({v.money.days})</dt>
                  <dd className="text-right tabular-nums">{money(v.money.perDay)}</dd>
                </>
              ) : null}
            </dl>
            {v.money.total ? <Progress value={Math.round((v.money.paid / v.money.total) * 100)} label="Pagado" className="mt-3" /> : null}
            {v.money.over ? <p className="mt-2 text-[13px] text-danger">Te pasás {money(v.money.over)} del presupuesto.</p> : null}
            {v.toSaveMonthly ? (
              <p className="mt-2 text-[13px] text-text-muted">Para tener lo que falta antes de salir: {money(v.toSaveMonthly)} por mes.</p>
            ) : null}
          </Card>

          <BlockCard icon={<Wallet />} title="Gastos">
            {t.costs.length ? (
              <ul>
                {t.costs.map((c) => (
                  <CostRow key={c.id} tripId={t.id} c={c} amount={formatMoney(c.amount, cur)} kind={TRIP_COST_LABEL[c.kind]} />
                ))}
              </ul>
            ) : (
              <p className="text-[14px] text-text-muted">Pasajes, alojamiento, comidas: marcá lo que ya pagaste.</p>
            )}
            <CostForm tripId={t.id} />
          </BlockCard>

          <BlockCard icon={<ListChecks />} title={t.checklist.length ? `Para llevar · ${checksDone} de ${t.checklist.length}` : "Para llevar"}>
            {t.checklist.length ? (
              <ul>
                {t.checklist.map((c) => (
                  <CheckRow key={c.id} tripId={t.id} c={c} />
                ))}
              </ul>
            ) : null}
            <ChecksForm tripId={t.id} />
          </BlockCard>
        </div>
      </div>
    </div>
  );
}
