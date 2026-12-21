import { addDays, can, dowName, formatTime, greeting, holidayAR, monthShort, todayAR } from "@agencyos/core";
import { getMonthGoals } from "@agencyos/modules/business/goals";
import { fxToday } from "@agencyos/modules/fx/queries";
import { todayLife } from "@agencyos/modules/life/queries";
import { firstSteps } from "@agencyos/modules/onboarding/service";
import { listTasks } from "@agencyos/modules/tasks/queries";
import { getMemberToday, getToday } from "@agencyos/modules/today/queries";
import { getTodayLayout, type TodayBlock } from "@agencyos/modules/today/service";
import { Pill } from "@agencyos/ui";
import { FxTodayBlock } from "@/components/fx/today-block";
import { LifeTodayBlock } from "@/components/life/today-block";
import { ContinueWhere } from "@/components/shell/continue-where";
import { AgendaBlock, MoneyBlock, NotesBlock, ProjectsBlock, StudyBlock } from "@/components/today/blocks";
import { CatchUpBlock } from "@/components/today/catchup-block";
import { CustomizeToday } from "@/components/today/customize";
import { FirstSteps } from "@/components/today/first-steps";
import { FocusBlock } from "@/components/today/focus-block";
import { MemberToday } from "@/components/today/member-today";
import { getSelectedSpace } from "@/lib/prefs";
import { firstName, requireCtx } from "@/lib/session";

export const metadata = { title: "Hoy" };

export default async function HoyPage() {
  const ctx = await requireCtx();
  const now = new Date();
  if (ctx.role === "member") {
    const data = await getMemberToday(ctx, { now });
    const t = todayAR(now);
    return (
      <div className="mx-auto max-w-[1200px]">
        <header className="mb-6 md:mb-8">
          <p className="font-mono text-[12px] uppercase tracking-[0.04em] text-text-muted">
            {dowName(t)} · {Number(t.slice(8, 10))} {monthShort(Number(t.slice(5, 7)))} {t.slice(0, 4)}
          </p>
          <h1 className="mt-2 font-serif text-[32px] leading-tight font-semibold md:text-[42px]">
            {greeting(now)}, {firstName(ctx.user.name)}
          </h1>
          <div className="mt-4 flex flex-wrap gap-2">
            <Pill color="#A9471F" href="/tareas?ver=hoy">
              {data.forToday.length} para hoy
            </Pill>
            {data.overdue.length ? (
              <Pill color="#A8321F" href="/tareas?ver=hoy">
                {data.overdue.length} {data.overdue.length === 1 ? "vencida" : "vencidas"}
              </Pill>
            ) : null}
          </div>
        </header>
        <MemberToday data={data} />
      </div>
    );
  }
  const spaceId = await getSelectedSpace();
  const today = todayAR(now);
  const on = (m: string) => ctx.workspace.enabledModules.includes(m);
  const [data, layout, candidates, goals, life, fx, steps] = await Promise.all([
    getToday(ctx, { spaceId, userId: ctx.user.id, now }),
    getTodayLayout(ctx.user.id),
    listTasks(ctx, { view: "hoy", spaceId, limit: 40 }),
    on("business") && (can(ctx, "read", "finance") || can(ctx, "read", "crm")) ? getMonthGoals(ctx, { today }) : Promise.resolve(null),
    on("life") && can(ctx, "read", "life") ? todayLife(ctx, today) : Promise.resolve(null),
    on("fx") ? fxToday(ctx, today).catch(() => null) : Promise.resolve(null),
    ctx.role === "owner" ? firstSteps(ctx).catch(() => null) : Promise.resolve(null),
  ]);
  // Meta principal del mes (la primera cargada) y feriados de hoy o mañana.
  const goal = goals?.items[0];
  const holiday = holidayAR(today);
  const holidayTomorrow = holiday ? null : holidayAR(addDays(today, 1));
  const [y, m, d] = today.split("-");
  const { counts, week } = data;
  const pct = week.total ? Math.round((week.done / week.total) * 100) : 0;

  const blocks: Record<TodayBlock, React.ReactNode> = {
    foco: <FocusBlock items={data.focus} candidates={candidates.map((r) => ({ ...r.t, projectName: r.projectName, clientName: r.clientName }))} />,
    ponerse: <CatchUpBlock items={data.catchUp} />,
    proximos: <AgendaBlock items={data.agenda} today={today} />,
    vida: life ? <LifeTodayBlock life={life} /> : null,
    dinero: <MoneyBlock m={data.money} />,
    dolar: fx ? <FxTodayBlock fx={fx} /> : null,
    facultad: data.study ? <StudyBlock s={data.study} today={today} /> : null,
    notas: on("notes") ? <NotesBlock notes={data.recentNotes} /> : null,
    proyectos: <ProjectsBlock projects={data.projects} />,
  };
  const visible = layout.order.filter((b) => !layout.hidden.includes(b) && blocks[b]);

  return (
    <div className="mx-auto max-w-[1560px]">
      <header className="mb-6 flex flex-col gap-4 md:mb-8 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="font-mono text-[12px] uppercase tracking-[0.04em] text-text-muted">
            {dowName(today)} · {Number(d)} {monthShort(Number(m))} {y} <span className="hidden md:inline">· {formatTime(now)}</span>
            {holiday ? <span className="text-accent-text"> · Feriado: {holiday}</span> : null}
            {holidayTomorrow ? <span> · Mañana es feriado ({holidayTomorrow})</span> : null}
          </p>
          <h1 className="mt-2 font-serif text-[32px] leading-tight font-semibold md:text-[42px]">
            {greeting(now)}, {firstName(ctx.user.name)}
          </h1>
          <div className="mt-4 flex flex-wrap gap-2">
            <Pill color="#A9471F" href="/tareas?ver=hoy">
              {counts.forToday} para hoy
            </Pill>
            {counts.overdue ? (
              <Pill color="#A8321F" href="/tareas?ver=hoy">
                {counts.overdue} {counts.overdue === 1 ? "vencida" : "vencidas"}
              </Pill>
            ) : null}
            {counts.paymentsSoon ? (
              <Pill color="#B7791F" href="/finanzas">
                {counts.paymentsSoon} {counts.paymentsSoon === 1 ? "pago por vencer" : "pagos por vencer"}
              </Pill>
            ) : null}
            {counts.inbox ? (
              <Pill color="#7A4E7E" href="/bandeja">
                {counts.inbox} en la bandeja
              </Pill>
            ) : null}
            {goal ? (
              <Pill color={goal.status === "behind" ? "#B7791F" : "#3F7D4E"} href="/negocio">
                {goal.label}: {goal.pct}%{goal.status === "behind" ? " · atrasada" : ""}
              </Pill>
            ) : null}
          </div>
          <ContinueWhere workspaceId={ctx.workspaceId} />
        </div>
        <div className="flex items-end justify-between gap-4 md:flex-col md:items-end">
          <div className="text-left md:text-right">
            <p className="font-mono text-[12px] uppercase tracking-[0.04em] text-text-muted">Semana {week.number}</p>
            <p className="mt-1 font-mono text-[15px] text-text">
              {week.done} de {week.total} tareas · <span className="text-gradient">{pct}%</span>
            </p>
          </div>
          <CustomizeToday layout={layout} />
        </div>
      </header>
      {steps && !steps.hidden && steps.done < steps.total ? <FirstSteps data={steps} /> : null}
      <div className="stagger grid grid-cols-[minmax(0,1fr)] gap-4 md:gap-5 lg:grid-cols-2 xl:grid-cols-3">
        {visible.map((b) => (
          <section key={b} className={`min-w-0 [&>*]:h-full ${b === "proyectos" ? "lg:col-span-2 xl:col-span-3" : ""}`} aria-label={b}>
            {blocks[b]}
          </section>
        ))}
      </div>
    </div>
  );
}
