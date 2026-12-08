import { can, formatDate } from "@agencyos/core";
import { CHECKUP_KIND_LABEL, type CheckupKind, TARGET_LABEL, type Trend } from "@agencyos/core/health";
import { healthOverview } from "@agencyos/modules/life/health";
import { Badge, BlockCard, Card, Sparkline } from "@agencyos/ui";
import { Activity, CalendarHeart, Dumbbell, HeartPulse, Info, Lightbulb, Moon, Target } from "lucide-react";
import { redirect } from "next/navigation";
import { CheckupActions, CheckupSheet, DayForm, ImportSheet, TargetsSheet, WorkoutDelete, WorkoutSheet } from "@/components/life/health-forms";
import { LifeHeader, lifeCtx } from "@/components/life/server";

export const metadata = { title: "Salud" };

const DESCRIPTION = "Sueño, movimiento, agua y controles: lo que anotás, las tendencias que muestran tus números y recomendaciones generales.";
const nf = (v: number, d = 1) => v.toLocaleString("es-AR", { maximumFractionDigits: d });
const DIRECTION = { up: "subiendo", down: "bajando", flat: "estable" } as const;
const TIP_LABEL = { data: "Dato", trend: "Tendencia", general: "Recomendación general" } as const;
const TIP_TONE = { data: "neutral", trend: "info", general: "accent" } as const;

function Metric({
  label,
  unit,
  values,
  trend,
  target,
  digits = 1,
}: {
  label: string;
  unit: string;
  values: (number | null)[];
  trend: Trend;
  target?: number;
  digits?: number;
}) {
  const has = values.filter((v) => v !== null).length;
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-md border border-border p-3">
      <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-text-muted">{label}</span>
      {has ? (
        <>
          <span className="text-[20px] font-medium tabular-nums text-text">{trend.last !== null ? `${nf(trend.last, digits)} ${unit}` : "—"}</span>
          <span className="text-[12px] text-text-muted">
            {trend.direction
              ? `${DIRECTION[trend.direction]} · antes ${nf(trend.prev ?? 0, digits)} ${unit}`
              : `${has} ${has === 1 ? "día anotado" : "días anotados"}; la tendencia aparece con más datos`}
          </span>
          <Sparkline values={values.map((v) => v ?? 0)} className="mt-1 h-8 w-full" />
          {target ? (
            <span className="text-[12px] text-text-faint">
              Tu objetivo: {nf(target, digits)} {unit}
            </span>
          ) : null}
        </>
      ) : (
        <span className="text-[14px] text-text-muted">Sin datos</span>
      )}
    </div>
  );
}

export default async function SaludPage() {
  const ctx = await lifeCtx();
  if (!can(ctx, "read", "health")) redirect("/vida");
  const o = await healthOverview(ctx);
  const pending = o.checkups.filter((c) => !c.doneOn);
  const done = o.checkups
    .filter((c) => c.doneOn)
    .slice(-5)
    .reverse();

  return (
    <div className="mx-auto max-w-5xl">
      <LifeHeader active="salud" title="Salud" description={DESCRIPTION} actions={<WorkoutSheet today={o.today} />} />

      <Card className="mb-5 flex items-start gap-3 p-3 md:p-4">
        <Info className="mt-0.5 size-4 shrink-0 text-text-muted" aria-hidden />
        <p className="text-[13px] text-text-muted">
          {o.disclaimer} Estos datos solo los ves vos: no entran en lo que ve un administrador ni en los accesos de Claude salvo que habilites «read:health».
        </p>
      </Card>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <BlockCard icon={<Moon />} title="Anotá tu día">
            <DayForm today={o.today} values={o.todayLog} />
          </BlockCard>

          <BlockCard icon={<Activity />} title="Últimos 7 días contra los 21 anteriores">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Metric label="Sueño" unit="h" values={o.trends.sleep.values} trend={o.trends.sleep.trend} target={o.targets.sleep} />
              <Metric label="Pasos" unit="" values={o.trends.steps.values} trend={o.trends.steps.trend} target={o.targets.steps} digits={0} />
              <Metric label="Entrenamiento en 7 días" unit="min" values={o.trends.workout.values} trend={o.trends.workout.trend} digits={0} />
              <Metric label="Agua" unit="L" values={o.trends.water.values} trend={o.trends.water.trend} target={o.targets.water} />
            </div>
            <p className="mt-2 text-[12px] text-text-faint">Promedios de los días con dato. Las líneas muestran los últimos 28 días.</p>
          </BlockCard>

          <BlockCard icon={<Lightbulb />} title="Lo que se ve">
            <ul className="flex flex-col gap-2.5">
              {o.tips.map((t) => (
                <li key={t.text} className="flex flex-col gap-1">
                  <Badge tone={TIP_TONE[t.kind]} className="self-start">
                    {TIP_LABEL[t.kind]}
                  </Badge>
                  <p className="text-[14px] text-text">{t.text}</p>
                </li>
              ))}
              {!o.tips.length ? <li className="text-[14px] text-text-muted">Vas en línea con tus objetivos. Nada que marcar.</li> : null}
            </ul>
          </BlockCard>

          <BlockCard icon={<HeartPulse />} title="Descanso y rendimiento">
            {[o.relation.focus, o.relation.energy]
              .filter((r) => r !== null)
              .map((r, i) =>
                r.ready ? (
                  <p key={r.metric} className="text-[14px] text-text">
                    {r.text}{" "}
                    <span className="text-text-muted">
                      ({r.nBetter} y {r.nWorse} días.)
                    </span>
                  </p>
                ) : i === 0 ? (
                  <p key="need" className="text-[14px] text-text-muted">
                    Para comparar tu sueño con tus minutos de foco hacen falta al menos 5 días durmiendo 7 h o más y 5 durmiendo menos, con foco registrado. Por
                    ahora hay {r.have} de 10.
                  </p>
                ) : null,
              )}
            <p className="mt-2 text-[12px] text-text-faint">Es una asociación en tus propios datos, no una causa.</p>
          </BlockCard>
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <BlockCard icon={<Target />} title="Objetivos" action={<TargetsSheet values={o.targets} />}>
            {o.status.length ? (
              <ul className="flex flex-col gap-2">
                {o.status.map((s) => (
                  <li key={s.kind} className="flex flex-col gap-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[14px] text-text">{TARGET_LABEL[s.kind]}</span>
                      {s.met === null ? null : <Badge tone={s.met ? "success" : "warning"}>{s.met ? "Cumplido" : "Debajo"}</Badge>}
                    </div>
                    <span className="text-[13px] text-text-muted">{s.text}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[14px] text-text-muted">Poné tus propios objetivos (horas de sueño, entrenamientos por semana) y te muestro cómo venís.</p>
            )}
          </BlockCard>

          <BlockCard icon={<CalendarHeart />} title="Turnos y controles" action={<CheckupSheet />}>
            {pending.length ? (
              <ul className="flex flex-col divide-y divide-border">
                {pending.map((c) => {
                  const late = c.dueOn && c.dueOn < o.today;
                  return (
                    <li key={c.id} className="flex items-center gap-2 py-2 first:pt-0 last:pb-0">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[14px] text-text">{c.title}</p>
                        <p className={`text-[12px] ${late ? "text-danger" : "text-text-faint"}`}>
                          {[
                            CHECKUP_KIND_LABEL[c.kind as CheckupKind],
                            c.dueOn ? `${late ? "venció el" : "el"} ${formatDate(c.dueOn)}${c.at ? ` a las ${c.at.slice(0, 5)}` : ""}` : "sin fecha",
                            c.who,
                            c.everyMonths ? `cada ${c.everyMonths} ${c.everyMonths === 1 ? "mes" : "meses"}` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </div>
                      <CheckupActions
                        checkup={{ id: c.id, title: c.title, kind: c.kind, who: c.who, dueOn: c.dueOn, at: c.at, everyMonths: c.everyMonths, note: c.note }}
                        done={false}
                      />
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-[14px] text-text-muted">
                Sin turnos pendientes. Anotá los controles que se repiten (clínico, dentista) y te aviso cuando toquen.
              </p>
            )}
            {done.length ? (
              <p className="mt-3 text-[12px] text-text-faint">Últimos hechos: {done.map((c) => `${c.title} (${formatDate(c.doneOn as string)})`).join(", ")}</p>
            ) : null}
          </BlockCard>

          <BlockCard icon={<Dumbbell />} title={`Entrenamientos · ${o.workoutsWeek} en 7 días`} action={<ImportSheet />}>
            {o.workouts.length ? (
              <ul className="flex flex-col divide-y divide-border">
                {o.workouts.map((w) => (
                  <li key={w.id} className="flex min-h-12 items-center gap-2 py-1.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px] text-text">{w.label}</p>
                      <p className="text-[12px] text-text-faint">
                        {[
                          formatDate(w.day),
                          w.minutes ? `${w.minutes} min` : null,
                          w.distance ? `${nf(w.distance)} km` : null,
                          w.source === "csv" ? "importado" : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      {w.note ? <p className="text-[13px] text-text-muted">{w.note}</p> : null}
                    </div>
                    <WorkoutDelete id={w.id} label={w.label} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[14px] text-text-muted">Todavía no anotaste entrenamientos. Una caminata también cuenta.</p>
            )}
          </BlockCard>
        </div>
      </div>
    </div>
  );
}
