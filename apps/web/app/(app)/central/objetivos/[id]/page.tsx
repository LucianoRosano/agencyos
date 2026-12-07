import { formatDate, formatMoney } from "@agencyos/core";
import {
  AUTONOMY_ACTION_LABEL,
  AUTONOMY_LEVEL_HINT,
  AUTONOMY_LEVEL_LABEL,
  type AutonomyAction,
  type AutonomyLevel,
  EXECUTION_LIMITS,
} from "@agencyos/core/autonomy";
import { OBJECTIVE_KIND_LABEL } from "@agencyos/modules/objectives/plan";
import { getObjective, kpiProgress } from "@agencyos/modules/objectives/service";
import { BlockCard, Card, EmptyState, Progress, SectionLabel } from "@agencyos/ui";
import { ArrowLeft, Gauge, History, ListChecks, ShieldCheck, Target, Wallet } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AddStepSheet, BudgetSheets, KpiValueForm, ObjectiveActions, StepActions } from "@/components/central/objectives";
import { CENTRAL_ACCENT, centralCtx, dateTime } from "@/components/central/server";
import { ObjectiveStatusBadge, StepStatusBadge } from "@/components/central/status";
import { MarkdownView } from "@/components/markdown";
import { renderMarkdown } from "@/lib/markdown";

export const metadata = { title: "Objetivo" };

const kpiValue = (v: number | null, unit: string) => {
  if (v === null) return "sin dato";
  if (unit === "ARS" || unit === "USD") return formatMoney(String(Math.round(v)), unit);
  return `${v.toLocaleString("es-AR", { maximumFractionDigits: 2 })}${unit ? (unit === "%" ? " %" : ` ${unit}`) : ""}`;
};

export default async function ObjetivoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const ctx = await centralCtx();
  const d = await getObjective(ctx, id);
  if (!d) notFound();
  const { objective: o, steps } = d;
  const open = ["draft", "active", "paused"].includes(o.status);
  const level = o.autonomyLevel as AutonomyLevel;
  const budgetPct = o.budget && Number(o.budget) > 0 ? (Number(o.spent) / Number(o.budget)) * 100 : null;
  const byIdx = new Map(steps.map((s) => [s.idx, s]));

  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/central/objetivos" className="mb-3 inline-flex min-h-11 items-center gap-1.5 text-[13px] text-text-muted hover:text-text">
        <ArrowLeft className="size-4" aria-hidden />
        Objetivos
      </Link>
      <header className="mb-5 flex flex-col gap-3 border-l-[3px] pl-4" style={{ borderColor: CENTRAL_ACCENT }}>
        <SectionLabel>Objetivo · {OBJECTIVE_KIND_LABEL[o.kind as keyof typeof OBJECTIVE_KIND_LABEL] ?? o.kind}</SectionLabel>
        <h1 className="text-[24px] font-semibold leading-tight md:text-[28px]">{o.title}</h1>
        {o.descriptionMd ? <p className="text-[14px] text-text-muted">{o.descriptionMd}</p> : null}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px] text-text-muted">
          <ObjectiveStatusBadge status={o.status} />
          {d.venture ? (
            <Link href={`/negocios/${d.venture.id}`} className="text-accent underline underline-offset-2">
              {d.venture.name}
            </Link>
          ) : null}
          {d.parent ? (
            <span>
              Parte de{" "}
              <Link href={`/central/objetivos/${d.parent.id}`} className="text-accent underline underline-offset-2">
                {d.parent.title}
              </Link>
            </span>
          ) : null}
          {d.project ? (
            <Link href={`/proyectos/${d.project.id}`} className="text-accent underline underline-offset-2">
              {d.project.name}
            </Link>
          ) : null}
          {o.owner ? <span>Responsable: {o.owner}</span> : null}
          {o.dueOn ? (
            <span className={d.overdue ? "text-danger" : undefined}>
              {d.overdue ? "Venció" : "Vence"} el {formatDate(o.dueOn)}
            </span>
          ) : null}
        </div>
        <ObjectiveActions id={o.id} title={o.title} status={o.status} />
      </header>

      <div className="flex flex-col gap-5">
        {o.status === "draft" ? (
          <Card className="border-info/40 p-4 text-[14px] md:p-5">
            Revisá el plan: podés quitar pasos, agregar los tuyos o rehacerlo. Cuando te cierre, aprobalo y queda en marcha.
          </Card>
        ) : null}
        {o.status === "paused" && o.pausedReason ? (
          <Card className="border-warning/40 p-4 text-[14px] md:p-5">
            <strong>En pausa:</strong> {o.pausedReason}.{d.overBudget ? " Subí el presupuesto para poder retomarlo." : ""}
          </Card>
        ) : null}
        {o.resultMd && !open ? (
          <Card className="flex flex-col gap-2 p-4 md:p-5">
            <SectionLabel>Conclusión</SectionLabel>
            <MarkdownView html={renderMarkdown(o.resultMd)} className="text-[14px]" />
          </Card>
        ) : null}

        <div className="grid gap-5 md:grid-cols-2 [&>*]:min-w-0">
          <BlockCard icon={<Target />} title="Indicadores">
            {o.kpis.length ? (
              <ul className="flex flex-col gap-4">
                {o.kpis.map((k) => {
                  const p = kpiProgress(k);
                  return (
                    <li key={k.key} className="flex flex-col gap-1.5">
                      <span className="font-medium">{k.label}</span>
                      <span className="text-[13px] text-text-muted">
                        Partida {kpiValue(k.baseline, k.unit)} · Hoy {kpiValue(k.current, k.unit)} · Meta {kpiValue(k.target, k.unit)}
                      </span>
                      {p !== null ? <Progress value={p} tone="success" label={`${k.label}: ${p} % del camino`} /> : null}
                      <span className="text-[12px] text-text-faint">
                        {p !== null ? `${p} % del camino. ` : ""}
                        {k.measuredAt ? `Medido el ${formatDate(k.measuredAt)}.` : "Todavía sin medir."}
                        {k.metric !== "manual" ? " Se mide con el último mes cerrado del negocio." : ""}
                      </span>
                      {k.metric === "manual" && open ? <KpiValueForm id={o.id} kpiKey={k.key} label={k.label} /> : null}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState
                compact
                icon={<Gauge />}
                title="Sin indicador"
                description="Sin un número para medir, el objetivo se cierra cuando terminan los pasos."
              />
            )}
          </BlockCard>

          <BlockCard icon={<Wallet />} title="Presupuesto">
            <div className="flex flex-col gap-2">
              <p className="text-[14px]">
                Gastado <strong className="tabular-nums">{formatMoney(o.spent, o.currency)}</strong>
                {o.budget ? (
                  <>
                    {" "}
                    de <span className="tabular-nums">{formatMoney(o.budget, o.currency)}</span>
                  </>
                ) : (
                  " · sin presupuesto"
                )}
              </p>
              {budgetPct !== null ? (
                <Progress
                  value={budgetPct}
                  tone={d.overBudget ? "danger" : budgetPct > 80 ? "warning" : "success"}
                  label={`Presupuesto usado: ${Math.round(budgetPct)} %`}
                />
              ) : null}
              {d.overBudget ? <p className="text-[13px] text-danger">Se pasó del presupuesto.</p> : null}
              <p className="text-[12px] text-text-faint">Lo cargás vos: AGENCYOS no paga, compra ni transfiere nada.</p>
              {open ? <BudgetSheets id={o.id} budget={o.budget} /> : null}
            </div>
          </BlockCard>
        </div>

        <BlockCard
          icon={<ListChecks />}
          title={`Plan · ${d.progress.finished} de ${d.progress.total} pasos`}
          action={open ? <AddStepSheet id={o.id} /> : undefined}
        >
          <Progress value={d.progress.pct} label={`Avance del plan: ${d.progress.pct} %`} className="mb-3" />
          {steps.length ? (
            <ol className="flex flex-col divide-y divide-border">
              {steps.map((s, i) => {
                const deps = s.dependsOn.map((x) => byIdx.get(x)).filter((x) => x !== undefined);
                const policy = s.status === "pending" ? s.decision : null;
                return (
                  <li key={s.id} className="flex flex-col gap-2 py-3">
                    <div className="flex flex-col gap-1.5 md:flex-row md:items-start md:justify-between md:gap-3">
                      <span className="min-w-0">
                        <span className="mr-1.5 font-mono text-[12px] text-text-faint">{i + 1}.</span>
                        <span className="font-medium">{s.title}</span>
                        <span className="block text-[12px] text-text-muted">
                          {s.kindLabel}
                          {s.owner ? ` · ${s.owner}` : ""}
                          {s.dueOn ? ` · para el ${formatDate(s.dueOn)}` : ""}
                          {deps.length ? ` · después de: ${deps.map((x) => steps.indexOf(x) + 1).join(", ")}` : ""}
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-wrap items-center gap-2">
                        {s.ready && o.status === "active" ? <span className="text-[12px] text-accent">Listo</span> : null}
                        <StepStatusBadge status={s.status} />
                      </span>
                    </div>
                    {s.detailMd && s.status === "pending" ? <p className="text-[13px] text-text-muted">{s.detailMd}</p> : null}
                    {policy ? (
                      <p className="text-[12px] text-text-faint">
                        {AUTONOMY_ACTION_LABEL[s.action as AutonomyAction] ?? s.action}: {policy.reason}
                      </p>
                    ) : null}
                    {s.resultMd ? <MarkdownView html={renderMarkdown(s.resultMd)} className="rounded-md bg-surface-2 p-3 text-[13px]" /> : null}
                    <div className="flex flex-wrap items-center gap-2">
                      {s.taskId ? (
                        <Link href={`/tareas/${s.taskId}`} className="inline-flex min-h-11 items-center text-[13px] text-accent underline underline-offset-2">
                          Ver la tarea
                        </Link>
                      ) : null}
                      {open ? <StepActions id={o.id} stepId={s.id} title={s.title} status={s.status} /> : null}
                    </div>
                  </li>
                );
              })}
            </ol>
          ) : (
            <EmptyState compact icon={<ListChecks />} title="Sin pasos" description="Agregá pasos a mano o rehacé el plan." />
          )}
        </BlockCard>

        <BlockCard icon={<ShieldCheck />} title={`Autonomía: ${level} · ${AUTONOMY_LEVEL_LABEL[level] ?? ""}`}>
          <p className="text-[14px]">{AUTONOMY_LEVEL_HINT[level]}</p>
          <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-[13px] text-text-muted">
            <li>
              Cada «Avanzar» hace hasta {EXECUTION_LIMITS.stepsPerRun} pasos; en total, hasta {EXECUTION_LIMITS.maxIterations} (después se pausa y lo retomás
              vos).
            </li>
            <li>{level >= 4 ? "Avanza solo una vez por día (8:10)." : "Avanza solo cuando tocás «Avanzar»."}</li>
            <li>Enviar algo afuera, mover dinero, borrar y cambiar permisos nunca se hacen solos.</li>
            <li>
              Iteraciones usadas: {o.iterations} · replanificaciones: {o.replans} de {EXECUTION_LIMITS.maxReplans}
              {o.lastRunAt ? ` · último avance: ${dateTime(o.lastRunAt)}` : ""}
            </li>
          </ul>
        </BlockCard>

        {d.children.length ? (
          <BlockCard icon={<Target />} title="Objetivos que dependen de este">
            <ul className="flex flex-col divide-y divide-border">
              {d.children.map((c) => (
                <li key={c.id} className="flex min-h-11 items-center justify-between gap-3 py-2">
                  <Link href={`/central/objetivos/${c.id}`} className="min-w-0 truncate text-accent underline underline-offset-2">
                    {c.title}
                  </Link>
                  <ObjectiveStatusBadge status={c.status} />
                </li>
              ))}
            </ul>
          </BlockCard>
        ) : null}

        <BlockCard icon={<History />} title="Historial">
          {d.events.length ? (
            <ul className="flex flex-col gap-2 text-[13px]">
              {d.events.map((e) => (
                <li key={e.id} className="flex flex-col md:flex-row md:gap-3">
                  <span className="shrink-0 font-mono text-[12px] text-text-faint tabular-nums">{dateTime(e.at)}</span>
                  <span className="min-w-0">
                    {e.message}
                    <span className="text-text-faint">
                      {" "}
                      · {e.actorType === "user" ? (e.actorName ?? "Vos") : e.actorType === "system" ? "Automático" : (e.actorName ?? "Agente")}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] text-text-muted">Sin movimientos todavía.</p>
          )}
        </BlockCard>
      </div>
    </div>
  );
}
