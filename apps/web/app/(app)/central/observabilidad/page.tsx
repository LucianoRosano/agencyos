import { STATUS_TEXT } from "@agencyos/modules/agency/missions";
import { observability } from "@agencyos/modules/agency/queries";
import { agencyAgent } from "@agencyos/modules/agency/registry";
import { BlockCard, Card, EmptyState } from "@agencyos/ui";
import { Activity, Bot, Clock, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CentralHeader, centralCtx, dateTime, Stat } from "@/components/central/server";

export const metadata = { title: "Observabilidad" };

const ms = (n: number) => (n >= 1000 ? `${(n / 1000).toLocaleString("es-AR", { maximumFractionDigits: 1 })} s` : `${n} ms`);
const usd = (s: string) => `USD ${Number(s).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default async function ObservabilidadPage() {
  const ctx = await centralCtx();
  if (ctx.role !== "owner" && ctx.role !== "admin") redirect("/central");
  const o = await observability(ctx);
  const jobRuns = o.jobs.reduce((s, j) => s + j.runs, 0);
  const jobFails = o.jobs.reduce((s, j) => s + j.failed, 0);
  const cost = o.runs.reduce((s, r) => s + Number(r.cost), 0);
  const taskTotal = o.tasks.reduce((s, t) => s + t.n, 0);
  const taskFail = o.tasks.find((t) => t.status === "failed")?.n ?? 0;

  return (
    <div className="mx-auto max-w-6xl">
      <CentralHeader
        active="observabilidad"
        title="Observabilidad"
        description="Qué corrió, cuánto tardó, qué falló y cuánto costó la IA. Trabajos programados: 7 días; agentes: 30 días."
      />
      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
          <Stat title="Trabajos (7 días)" hint={jobFails ? `${jobFails} con error` : "Sin errores"}>
            {jobRuns}
          </Stat>
          <Stat title="Subtareas de misiones" hint={taskFail ? `${taskFail} fallaron` : "Sin fallas"}>
            {taskTotal}
          </Stat>
          <Stat title="Ejecuciones de IA" hint="30 días">
            {o.runs.reduce((s, r) => s + r.runs, 0)}
          </Stat>
          <Stat title="Costo de IA" hint="30 días">
            {usd(String(cost))}
          </Stat>
        </div>

        <BlockCard icon={<Clock />} title="Trabajos programados">
          {o.jobs.length ? (
            <div className="flex flex-col divide-y divide-border">
              {o.jobs.map((j) => (
                <div key={j.name} className="flex flex-col gap-0.5 py-2 md:flex-row md:items-center md:justify-between md:gap-3">
                  <code className="font-mono text-[13px]">{j.name}</code>
                  <span className="text-[12px] text-text-muted">
                    {j.runs} corridas{j.failed ? <span className="text-danger"> · {j.failed} con error</span> : null} · promedio {ms(j.avgMs)} · última{" "}
                    {dateTime(new Date(j.lastAt))}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState compact icon={<Clock />} title="Sin registros" description="Aparecen cuando el worker corre sus trabajos (ver docs/DEPLOYMENT.md)." />
          )}
        </BlockCard>

        {o.jobErrors.length ? (
          <BlockCard icon={<TriangleAlert />} title="Últimos errores de trabajos">
            <ul className="flex flex-col divide-y divide-border">
              {o.jobErrors.map((e) => (
                <li key={`${e.name}-${new Date(e.at).toISOString()}`} className="flex flex-col gap-0.5 py-2 text-[13px]">
                  <span>
                    <code className="font-mono">{e.name}</code> · {dateTime(new Date(e.at))}
                  </span>
                  <span className="break-words text-text-muted">{e.error ?? "Sin detalle"}</span>
                </li>
              ))}
            </ul>
          </BlockCard>
        ) : null}

        <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
          <BlockCard icon={<Bot />} title="Agentes de IA">
            {o.runs.length ? (
              <ul className="flex flex-col divide-y divide-border">
                {o.runs.map((r) => (
                  <li key={r.agentKey} className="flex flex-col gap-0.5 py-2 text-[13px] md:flex-row md:justify-between">
                    <span className="font-medium">{r.agentKey}</span>
                    <span className="text-text-muted">
                      {r.runs} ejecuciones{r.failed ? ` · ${r.failed} fallidas` : ""} · {usd(r.cost)} · {(r.tokensIn + r.tokensOut).toLocaleString("es-AR")}{" "}
                      tokens
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState compact icon={<Bot />} title="Sin ejecuciones de IA" description="Los motores propios no cuentan acá porque no tienen costo." />
            )}
          </BlockCard>
          <BlockCard icon={<Activity />} title="Subtareas de misiones">
            {o.tasks.length ? (
              <ul className="flex flex-col divide-y divide-border">
                {o.tasks.map((t) => (
                  <li key={t.status} className="flex justify-between gap-3 py-2 text-[13px]">
                    <span>{STATUS_TEXT[t.status] ?? t.status}</span>
                    <span className="text-text-muted">
                      {t.n} · promedio {ms(t.avgMs)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                compact
                icon={<Activity />}
                title="Sin misiones en 30 días"
                description="Pedile algo a la Central para ver acá cómo rinde cada agente."
              />
            )}
          </BlockCard>
        </div>

        {o.taskErrors.length ? (
          <Card className="flex flex-col gap-2 border-danger/30 p-4 md:p-5">
            <h2 className="font-semibold">Subtareas que fallaron</h2>
            <ul className="flex flex-col divide-y divide-border">
              {o.taskErrors.map((e) => (
                <li key={`${e.missionId}-${e.agentKey}`} className="flex flex-col gap-0.5 py-2 text-[13px]">
                  <Link href={`/central/misiones/${e.missionId}`} className="hover:text-accent">
                    {agencyAgent(e.agentKey)?.name ?? e.agentKey} · {dateTime(e.at)}
                  </Link>
                  <span className="text-text-muted">{e.error ?? "Sin detalle"}</span>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
