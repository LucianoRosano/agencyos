import { can, diffDays, formatDate, HABIT_MOMENTS, LP, label, monthName, wheelSummary } from "@agencyos/core";
import { BALANCE_LABEL, OPP_KIND_LABEL } from "@agencyos/core/lifeintel";
import { lifeIntelSummary } from "@agencyos/modules/life/intel";
import { budgetMonth, lifeOverview } from "@agencyos/modules/life/queries";
import { Badge, BlockCard, Button, Card, EmptyState, Progress } from "@agencyos/ui";
import { Cake, CalendarCheck, CircleGauge, Compass, FileClock, HeartPulse, PhoneCall, PiggyBank, Printer, Repeat, Scale, Target } from "lucide-react";
import Link from "next/link";
import { GoalSheet } from "@/components/life/goal-form";
import { HabitIdeas } from "@/components/life/habit-actions";
import { HabitSheet } from "@/components/life/habit-form";
import { HabitRow } from "@/components/life/habit-row";
import { PaperSheet } from "@/components/life/paper-form";
import { PersonSheet } from "@/components/life/person-form";
import { inDaysText, LifeHeader, lifeCtx } from "@/components/life/server";
import { Wheel } from "@/components/life/wheel";
import { WheelSheet } from "@/components/life/wheel-form";

export const metadata = { title: "Vida" };

const SeeAll = ({ href, children = "Ver todo" }: { href: string; children?: string }) => (
  <Link href={href} className="inline-flex min-h-11 items-center text-[13px] text-accent hover:underline md:min-h-0">
    {children}
  </Link>
);

type Opp = Awaited<ReturnType<typeof lifeIntelSummary>>["opportunities"];

function OppBlock({ items }: { items: Opp }) {
  return (
    <BlockCard icon={<Compass />} title="Oportunidades" action={<SeeAll href="/vida/oportunidades" />}>
      {items.length ? (
        <ul className="flex flex-col divide-y divide-border">
          {items.map((x) => (
            <li key={x.key} className="flex flex-col gap-0.5 py-2 first:pt-0 last:pb-0">
              <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-text-faint">{OPP_KIND_LABEL[x.kind]}</span>
              <Link href={x.next.href} className="text-[14px] font-medium hover:text-accent">
                {x.title}
              </Link>
              <span className="text-[12px] text-text-muted">{x.reason}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[14px] text-text-muted">Nada para sugerirte hoy. Cuando tus datos muestren algo, aparece acá con el motivo.</p>
      )}
    </BlockCard>
  );
}

export default async function VidaPage() {
  const ctx = await lifeCtx();
  const [o, intel] = await Promise.all([lifeOverview(ctx), lifeIntelSummary(ctx)]);
  const today = o.today;
  const month = today.slice(0, 7);
  const monthTitle = monthName(Number(today.slice(5, 7)));
  const budget = can(ctx, "read", "finance") ? await budgetMonth(ctx, today) : null;
  const check = o.thisMonthCheck;
  const prevCheck = o.checks.find((c) => c.month < month) ?? null;
  const summary = check ? wheelSummary(check.scores) : null;
  const dueMoments = HABIT_MOMENTS.map((m) => ({ m, list: o.dueToday.filter((h) => h.moment === m) })).filter((x) => x.list.length);

  if (o.empty) {
    return (
      <div className="mx-auto max-w-4xl">
        <LifeHeader active="resumen" title="Vida" description="Tu lado personal: hábitos, metas, tu gente, tus papeles y tu plata del mes. Solo lo ves vos." />
        <Card>
          <EmptyState
            icon={<HeartPulse />}
            title="Organizá tu vida, de a poco"
            description="Empezá por lo más fácil: un hábito para hoy. Después sumá a tu gente (cumpleaños), lo que te vence (DNI, VTV, seguros) y una meta. Una vez por mes puntuás cómo estás en cada área."
            action={
              <div className="flex flex-col items-center gap-4">
                <HabitIdeas existing={[]} />
                <div className="flex flex-wrap justify-center gap-2">
                  <HabitSheet goals={[]} />
                  <PersonSheet />
                  <PaperSheet />
                  <GoalSheet />
                </div>
              </div>
            }
          />
        </Card>
        {intel.opportunities.length ? (
          <div className="mt-5">
            <OppBlock items={intel.opportunities} />
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl">
      <LifeHeader
        active="resumen"
        title="Vida"
        description={
          o.dueToday.length
            ? `Hoy: ${o.doneToday} de ${o.dueToday.length} hábitos hechos${o.birthdaysSoon.some((p) => p.birthday?.inDays === 0) ? " · hoy hay un cumpleaños 🎂" : ""}.`
            : "Tu lado personal. Solo lo ves vos."
        }
        actions={
          <>
            <Button asChild size="sm">
              <Link href="/vida/dia">
                <CalendarCheck className="size-4" aria-hidden />
                Planear mi día
              </Link>
            </Button>
            <Button asChild variant="secondary" size="sm">
              <a href="/informes/vida/pdf">
                <Printer className="size-4" aria-hidden />
                Informe del mes (PDF)
              </a>
            </Button>
          </>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <BlockCard icon={<Repeat />} title="Hábitos de hoy" action={o.habits.length ? <SeeAll href="/vida/habitos" /> : undefined}>
            {o.dueToday.length ? (
              <>
                <Progress
                  value={(o.doneToday / o.dueToday.length) * 100}
                  tone={o.doneToday === o.dueToday.length ? "success" : "gradient"}
                  label={`Hábitos de hoy: ${o.doneToday} de ${o.dueToday.length}`}
                  className="mb-2"
                />
                {dueMoments.map(({ m, list }) => (
                  <div key={m} className="mt-2">
                    <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-text-faint">{LP.habitMoment[m]}</p>
                    <ul className="flex flex-col divide-y divide-border">
                      {list.map((h) => (
                        <HabitRow key={h.id} h={h} />
                      ))}
                    </ul>
                  </div>
                ))}
                {o.doneToday === o.dueToday.length ? <p className="mt-3 text-[14px] font-medium text-success">¡Todo hecho por hoy! 🎉</p> : null}
              </>
            ) : o.habits.length ? (
              <p className="text-[14px] text-text-muted">Hoy no te toca ningún hábito. Descansá.</p>
            ) : (
              <div className="flex flex-col gap-3">
                <p className="text-[14px] text-text-muted">Todavía no tenés hábitos. Tocá uno para empezar:</p>
                <HabitIdeas existing={[]} />
              </div>
            )}
          </BlockCard>

          <BlockCard icon={<Target />} title="Metas en curso" action={o.goals.length ? <SeeAll href="/vida/metas" /> : <GoalSheet />}>
            {o.activeGoals.length ? (
              <ul className="flex flex-col gap-4">
                {o.activeGoals.slice(0, 5).map((g) => (
                  <li key={g.id} className="flex flex-col gap-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Link href="/vida/metas" className="min-w-0 truncate text-[15px] font-medium hover:text-accent">
                        {g.title}
                      </Link>
                      {g.progress.onTrack === false ? <Badge tone="warning">Atrasada</Badge> : g.progress.onTrack ? <Badge tone="success">Al día</Badge> : null}
                    </div>
                    {g.progress.pct !== null ? (
                      <Progress
                        value={g.progress.pct * 100}
                        tone={g.progress.onTrack === false ? "warning" : "gradient"}
                        label={`Avance de «${g.title}»: ${Math.round(g.progress.pct * 100)} %`}
                      />
                    ) : null}
                    <span className="text-[12px] text-text-muted">
                      {g.progress.text}
                      {g.dueDate ? ` · para el ${formatDate(g.dueDate)}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[14px] text-text-muted">Sin metas en curso. Una o dos claras alcanzan.</p>
            )}
          </BlockCard>

          <BlockCard
            icon={<CircleGauge />}
            title={`Rueda de la vida · ${monthTitle}`}
            action={
              <WheelSheet
                month={month}
                scores={check?.scores}
                trigger={
                  check ? (
                    <Button variant="ghost" size="sm">
                      Cambiar
                    </Button>
                  ) : undefined
                }
              />
            }
          >
            {check ? (
              <div className="flex flex-col gap-3">
                <Wheel scores={check.scores} prev={prevCheck?.scores ?? null} />
                {summary?.avg !== null && summary ? (
                  <p className="text-[14px] text-text-muted">
                    Promedio <strong className="text-text">{summary.avg.toFixed(1)}</strong>.{" "}
                    {summary.lowest.length < 8 ? (
                      <>
                        Lo más flojo: <strong className="text-text">{summary.lowest.map((a) => label(LP.lifeArea, a)).join(", ")}</strong>. ¿Un hábito o una
                        meta chica para eso este mes?
                      </>
                    ) : null}
                  </p>
                ) : null}
                {prevCheck ? <p className="text-[12px] text-text-faint">Punteado: {monthName(Number(prevCheck.month.slice(5, 7)))}.</p> : null}
                {check.note ? <p className="text-[14px] italic">«{check.note}»</p> : null}
              </div>
            ) : (
              <p className="text-[14px] text-text-muted">
                Una vez por mes, puntuá del 1 al 10 cómo estás en cada área (salud, plata, vínculos…). Te muestra dónde poner energía y cómo cambia mes a mes.
              </p>
            )}
          </BlockCard>
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <OppBlock items={intel.opportunities} />

          <BlockCard icon={<Scale />} title="Equilibrio" action={<SeeAll href="/vida/equilibrio" />}>
            {intel.balance.score !== null ? (
              <div className="flex flex-col gap-2">
                <p className="text-[14px] text-text-muted">
                  <strong className="font-mono text-[22px] tabular-nums text-text">{intel.balance.score}</strong> / 100 este mes, con {intel.balance.used} áreas
                  con datos.
                </p>
                {intel.balance.weakest && intel.balance.strongest && intel.balance.weakest !== intel.balance.strongest ? (
                  <p className="text-[13px] text-text-muted">
                    Mejor: <strong className="text-text">{BALANCE_LABEL[intel.balance.strongest]}</strong> · Más flojo:{" "}
                    <strong className="text-text">{BALANCE_LABEL[intel.balance.weakest]}</strong>
                  </p>
                ) : null}
              </div>
            ) : (
              <p className="text-[14px] text-text-muted">
                Sin datos suficientes todavía (hacen falta al menos 3 áreas con registros). Mirá qué falta en Equilibrio.
              </p>
            )}
          </BlockCard>

          <BlockCard icon={<Cake />} title="Cumpleaños" action={o.people.length ? <SeeAll href="/vida/personas" /> : <PersonSheet />}>
            {o.birthdaysSoon.length ? (
              <ul className="flex flex-col gap-2">
                {o.birthdaysSoon.slice(0, 6).map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 text-[14px]">
                    <span className="min-w-0 truncate">
                      {p.name}
                      {p.birthday?.turning ? <span className="text-text-muted"> · {p.birthday.turning} años</span> : null}
                    </span>
                    <Badge tone={p.birthday?.inDays === 0 ? "accent" : p.birthday && p.birthday.inDays <= 7 ? "info" : "neutral"}>
                      {p.birthday?.inDays === 0 ? "¡Hoy!" : p.birthday?.inDays === 1 ? "Mañana" : formatDate(p.birthday?.date).slice(0, 5)}
                    </Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[14px] text-text-muted">
                {o.people.length ? "Nadie cumple en los próximos 30 días." : "Sumá a tu gente y te avisamos el día antes."}
              </p>
            )}
          </BlockCard>

          {o.contactsDue.length ? (
            <BlockCard icon={<PhoneCall />} title="A quién llamar" action={<SeeAll href="/vida/personas" />}>
              <ul className="flex flex-col gap-2">
                {o.contactsDue.slice(0, 5).map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 text-[14px]">
                    <span className="min-w-0 truncate">{p.name}</span>
                    <span className="text-[12px] text-text-muted">{p.lastContactOn ? `hace ${diffDays(today, p.lastContactOn)} días` : "sin registro"}</span>
                  </li>
                ))}
              </ul>
            </BlockCard>
          ) : null}

          <BlockCard icon={<FileClock />} title="Papeles por vencer" action={<SeeAll href="/vida/papeles" />}>
            {o.papersSoon.length ? (
              <ul className="flex flex-col gap-2">
                {o.papersSoon.slice(0, 6).map((r) => {
                  const n = diffDays(r.dueDate, today);
                  return (
                    <li key={r.id} className="flex items-center justify-between gap-3 text-[14px]">
                      <span className="min-w-0 truncate">{r.title}</span>
                      <Badge tone={n < 0 ? "danger" : n <= r.notifyDaysBefore ? "warning" : "neutral"}>{inDaysText(n)}</Badge>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-[14px] text-text-muted">
                {o.papers.open.length ? "Nada vence en los próximos 60 días." : "Cargá DNI, licencia, VTV o seguros y te avisamos antes."}
              </p>
            )}
          </BlockCard>

          {budget ? (
            <BlockCard icon={<PiggyBank />} title={`Presupuesto · ${monthTitle}`} action={<SeeAll href="/vida/presupuesto" />}>
              {budget.rows.length ? (
                <ul className="flex flex-col gap-3">
                  {budget.rows.slice(0, 5).map((r) => (
                    <li key={r.id} className="flex flex-col gap-1">
                      <span className="flex items-center justify-between gap-2 text-[13px]">
                        <span className="min-w-0 truncate">{r.category}</span>
                        <span className="font-mono tabular-nums text-text-muted">{Math.round(r.status.pct * 100)} %</span>
                      </span>
                      <Progress
                        value={r.status.pct * 100}
                        tone={r.status.tone === "danger" ? "danger" : r.status.tone === "warning" ? "warning" : "success"}
                        label={`${r.category}: ${Math.round(r.status.pct * 100)} % del tope`}
                      />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[14px] text-text-muted">Ponele tope a lo que más gastás y mirá cómo vas en el mes.</p>
              )}
            </BlockCard>
          ) : null}
        </div>
      </div>
    </div>
  );
}
