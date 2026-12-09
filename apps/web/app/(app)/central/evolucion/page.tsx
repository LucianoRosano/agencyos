import { AUTONOMY_LEVELS, HEALTH_LABEL, type HealthState, IMPROVEMENT_STATUS_LABEL } from "@agencyos/core/evolution";
import { evolutionView } from "@agencyos/modules/evolution/queries";
import { Badge, BlockCard, Card, EmptyState } from "@agencyos/ui";
import { Activity, Bot, Coins, GitBranch, History, Lightbulb, PackageSearch, Radar, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { EvolutionActions, NewImprovement } from "@/components/central/evolution";
import { CentralHeader, centralCtx, dateTime, Stat } from "@/components/central/server";

export const metadata = { title: "Evolución" };

const TONE: Record<HealthState, "success" | "warning" | "danger" | "neutral" | "info"> = {
  operational: "success",
  degraded: "warning",
  offline: "danger",
  error: "danger",
  config_required: "neutral",
  maintenance: "info",
};
const usd = (n: number) => `USD ${n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const ms = (n: number | null) => (n == null ? "—" : n >= 1000 ? `${(n / 1000).toLocaleString("es-AR", { maximumFractionDigits: 1 })} s` : `${n} ms`);
const PRIORITY_TONE = (p: number) => (p <= 1 ? "danger" : p === 2 ? "warning" : "neutral");

function HealthBadge({ state }: { state: HealthState }) {
  return <Badge tone={TONE[state]}>{HEALTH_LABEL[state]}</Badge>;
}

export default async function EvolucionPage() {
  const ctx = await centralCtx();
  if (ctx.role !== "owner" && ctx.role !== "admin") redirect("/central");
  const v = await evolutionView(ctx);
  const problems = v.health.filter((c) => c.state !== "operational");
  const groups = [...new Set(v.health.map((c) => c.group))];
  const activeAgents = v.agents.filter((a) => a.runs > 0);
  const idleAgents = v.agents.length - activeAgents.length;
  const latest = v.snapshots[0];
  const prev = v.snapshots[1];

  return (
    <div className="mx-auto max-w-6xl">
      <CentralHeader
        active="evolucion"
        title="Evolución"
        description="Mide cómo funciona el sistema, detecta qué mejorar con evidencia y guarda lo que decidiste. Propone; no cambia código ni producción por su cuenta."
        actions={<EvolutionActions />}
      />
      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
          <Stat title="Estado general" hint={problems.length ? `${problems.length} componentes para mirar` : "Todo con evidencia de funcionar"}>
            <HealthBadge state={v.healthState} />
          </Stat>
          <Stat title="Esperan tu decisión" hint={`${v.open.length} mejoras abiertas`}>
            {v.awaitingDecision.length}
          </Stat>
          <Stat title="Costo de IA del mes" hint={v.aiConfigured ? `${v.costs.runs30d} ejecuciones en 30 días` : "Sin proveedor de IA configurado"}>
            {usd(v.costs.monthUsd)}
          </Stat>
          <Stat title="Dependencias con avisos" hint={v.deps ? `Revisadas ${dateTime(v.deps.at)}` : "Todavía no se revisaron"}>
            {v.deps ? (v.deps.summary.withVulns ?? 0) : "—"}
          </Stat>
        </div>

        {v.worker.lastSeenAt == null ? (
          <Card className="p-4 text-[13px] text-text-muted md:p-5">
            El worker no está corriendo, así que la revisión diaria y el informe semanal no se ejecutan solos: usá «Revisar ahora». Cuando se despliegue, corre
            todos los días a las 6:40 y los lunes a las 7:10 (ver docs/SYSTEM_HEALTH.md).
          </Card>
        ) : null}

        <BlockCard icon={<Activity />} title="Salud del sistema">
          <div className="flex flex-col gap-4">
            {groups.map((g) => {
              const all = v.health.filter((c) => c.group === g);
              const bad = all.filter((c) => c.state !== "operational");
              const good = all.filter((c) => c.state === "operational");
              const row = (c: (typeof all)[number]) => (
                <li key={c.key} className="flex flex-col gap-1 py-2 text-[13px] md:flex-row md:items-center md:justify-between md:gap-3">
                  <span className="font-medium">{c.name}</span>
                  <span className="flex min-w-0 flex-wrap items-center gap-2 text-text-muted md:justify-end">
                    <span className="min-w-0 break-words">{c.detail}</span>
                    <HealthBadge state={c.state} />
                  </span>
                </li>
              );
              return (
                <div key={g}>
                  <p className="mb-1 font-mono text-[11px] uppercase tracking-[0.04em] text-text-muted">{g}</p>
                  {bad.length ? <ul className="flex flex-col divide-y divide-border">{bad.map(row)}</ul> : null}
                  {good.length ? (
                    <details className="group">
                      <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-[13px] text-text-muted">
                        <HealthBadge state="operational" /> {good.length} {good.length === 1 ? "componente" : "componentes"} con evidencia de funcionar
                      </summary>
                      <ul className="flex flex-col divide-y divide-border">{good.map(row)}</ul>
                    </details>
                  ) : null}
                </div>
              );
            })}
          </div>
        </BlockCard>

        <BlockCard icon={<Lightbulb />} title="Mejoras abiertas" action={<NewImprovement />}>
          {v.open.length ? (
            <ul className="flex flex-col divide-y divide-border">
              {v.open.map((r) => (
                <li key={r.id} className="py-2">
                  <Link
                    href={`/central/evolucion/${r.id}`}
                    className="flex min-h-11 flex-col gap-1 rounded-md hover:bg-surface-2 md:flex-row md:items-center md:justify-between md:gap-3"
                  >
                    <span className="min-w-0">
                      <span className="block break-words text-[14px] font-medium">{r.title}</span>
                      <span className="block break-words text-[12px] text-text-muted">
                        {r.area} · {r.problem.slice(0, 140)}
                        {r.problem.length > 140 ? "…" : ""}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-wrap gap-1.5">
                      <Badge tone={PRIORITY_TONE(r.priority)}>Prioridad {r.priority}</Badge>
                      <Badge tone={r.status === "proposed" ? "accent" : "info"}>{IMPROVEMENT_STATUS_LABEL[r.status]}</Badge>
                      {r.occurrences > 1 ? <Badge>{r.occurrences} veces</Badge> : null}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              compact
              icon={<Lightbulb />}
              title="Sin mejoras abiertas"
              description="Tocá «Revisar ahora» para medir el sistema, o proponé una vos."
            />
          )}
        </BlockCard>

        <BlockCard icon={<Bot />} title="Rendimiento de agentes (30 días)">
          {activeAgents.length ? (
            <ul className="flex flex-col divide-y divide-border">
              {activeAgents.map((a) => (
                <li key={`${a.kind}-${a.key}`} className="flex flex-col gap-1 py-2 text-[13px] md:flex-row md:items-center md:justify-between md:gap-3">
                  <span className="min-w-0">
                    <span className="font-medium">{a.key}</span>{" "}
                    <span className="text-text-muted">· {a.kind === "ia" ? `IA${a.model ? ` (${a.model})` : ""}` : "motor propio"}</span>
                  </span>
                  <span className="flex flex-wrap items-center gap-2 text-text-muted md:justify-end">
                    {a.runs} ejecuciones{a.failed ? ` · ${a.failed} fallidas` : ""}
                    {a.needsHuman ? ` · ${a.needsHuman} con intervención` : ""} · {ms(a.avgMs)}
                    {a.kind === "ia" ? ` · ${usd(a.costUsd)}` : ""}
                    {a.score.score == null ? (
                      <Badge>Sin puntaje</Badge>
                    ) : (
                      <Badge tone={a.score.score >= 80 ? "success" : a.score.score >= 60 ? "warning" : "danger"}>{a.score.score}/100</Badge>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState compact icon={<Bot />} title="Sin ejecuciones de agentes" description="El puntaje aparece con al menos 5 ejecuciones de un agente." />
          )}
          {idleAgents ? (
            <p className="mt-3 text-[12px] text-text-muted">
              {idleAgents} {idleAgents === 1 ? "agente no tuvo" : "agentes no tuvieron"} ejecuciones en 30 días.
            </p>
          ) : null}
          <p className="mt-3 text-[12px] text-text-muted">
            Puntaje: éxito 50 %, sin intervención 20 %, velocidad 15 %, costo 15 %, con al menos 5 ejecuciones. No mide exactitud ni utilidad: para eso falta tu
            valoración.
          </p>
        </BlockCard>

        <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
          <BlockCard icon={<Coins />} title="Costos y presupuestos">
            {v.costs.byAgent.length ? (
              <ul className="flex flex-col divide-y divide-border">
                {v.costs.byAgent.map((c) => (
                  <li key={c.key} className="flex justify-between gap-3 py-2 text-[13px]">
                    <span className="min-w-0 break-words">{c.key}</span>
                    <span className="shrink-0 text-text-muted">
                      {usd(c.month)}
                      {c.budget != null ? ` de ${usd(c.budget)}` : " · sin presupuesto"}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState compact icon={<Coins />} title="Sin gastos de IA este mes" description="Los presupuestos por agente se fijan en Central → Agentes." />
            )}
            <p className="mt-3 text-[12px] text-text-muted">
              {v.costs.tokens30d.toLocaleString("es-AR")} tokens en 30 días. Los motores propios no tienen costo.
            </p>
          </BlockCard>

          <BlockCard icon={<PackageSearch />} title="Dependencias y seguridad">
            {v.deps ? (
              <div className="flex flex-col gap-3 text-[13px]">
                <p className="text-text-muted">
                  {v.deps.total} dependencias directas · {v.deps.summary.withVulns ?? 0} con avisos de seguridad ({v.deps.summary.critical ?? 0} altos o
                  críticos) · {v.deps.summary.deprecated ?? 0} discontinuadas · {v.deps.summary.outdated ?? 0} con versión nueva ·{" "}
                  {v.deps.summary.licenseRisk ?? 0} con licencia a revisar
                </p>
                <ul className="flex max-h-80 flex-col divide-y divide-border overflow-y-auto">
                  {v.deps.items.map((d) => (
                    <li key={d.name} className="flex flex-col gap-0.5 py-2">
                      <span className="flex flex-wrap items-center gap-2">
                        <code className="font-mono text-[13px]">{d.name}</code>
                        {d.vulns.length ? <Badge tone="danger">{d.vulns.length} avisos</Badge> : null}
                        {d.deprecated ? <Badge tone="warning">Discontinuada</Badge> : null}
                        {d.licenseRisk ? <Badge tone="warning">Licencia</Badge> : null}
                      </span>
                      <span className="text-[12px] text-text-muted">
                        {d.installed ?? "no instalada"} → {d.latest ?? "?"} · {d.license ?? "sin licencia declarada"}
                      </span>
                    </li>
                  ))}
                </ul>
                {v.deps.errors.length ? <p className="text-[12px] text-warning">No se pudo consultar todo: {v.deps.errors.slice(0, 3).join(" · ")}</p> : null}
              </div>
            ) : (
              <EmptyState
                compact
                icon={<PackageSearch />}
                title="Sin revisión de dependencias"
                description="Tocá «Revisar dependencias»: consulta el registro de npm (versiones y avisos de seguridad). No actualiza nada."
              />
            )}
          </BlockCard>
        </div>

        <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
          <BlockCard icon={<History />} title="Informe semanal">
            {latest ? (
              <div className="flex flex-col gap-2 text-[13px]">
                <p>
                  Semana del {latest.period.split("-").reverse().join("/")} · <span className="text-text-muted">armado {dateTime(latest.createdAt)}</span>
                </p>
                <ul className="flex flex-col gap-1 text-text-muted">
                  <li>
                    Mejoras abiertas: {latest.metrics.openProposals ?? 0}
                    {prev ? ` (semana anterior: ${prev.metrics.openProposals ?? 0})` : ""}
                  </li>
                  <li>
                    Trabajos programados: {latest.metrics.jobRuns ?? 0} corridas
                    {latest.metrics.jobFailRate != null ? ` · ${Math.round(latest.metrics.jobFailRate * 100)} % con error` : ""}
                  </li>
                  <li>Costo de IA del mes: {usd(latest.metrics.aiCostMonthUsd ?? 0)}</li>
                  <li>Componentes con problemas: {latest.metrics.componentsWithProblems ?? 0}</li>
                </ul>
                <Link
                  href={`/central/evolucion/informe`}
                  className="inline-flex min-h-11 items-center text-[13px] font-medium text-accent underline-offset-4 hover:underline"
                >
                  Ver el informe completo
                </Link>
              </div>
            ) : (
              <EmptyState
                compact
                icon={<History />}
                title="Sin informes todavía"
                description="Tocá «Armar informe semanal». El worker lo arma solo los lunes."
              />
            )}
          </BlockCard>

          <BlockCard icon={<Radar />} title="Radar tecnológico">
            <div className="flex flex-col gap-2 text-[13px]">
              <p className="text-text-muted">
                {v.radar.total} tecnologías: {v.radar.inUse} en uso (salen del proyecto) y {v.radar.evaluating} en evaluación.
              </p>
              <Link
                href="/central/evolucion/radar"
                className="inline-flex min-h-11 items-center text-[13px] font-medium text-accent underline-offset-4 hover:underline"
              >
                Abrir el radar
              </Link>
            </div>
          </BlockCard>
        </div>

        <BlockCard icon={<GitBranch />} title="Historial de decisiones">
          {v.history.length ? (
            <ul className="flex flex-col divide-y divide-border">
              {v.history.map((r) => (
                <li key={r.id} className="py-2">
                  <Link href={`/central/evolucion/${r.id}`} className="flex min-h-11 flex-col gap-1 md:flex-row md:items-center md:justify-between md:gap-3">
                    <span className="min-w-0 break-words text-[13px]">{r.title}</span>
                    <span className="flex shrink-0 flex-wrap gap-1.5">
                      {r.resolvedAt ? <Badge tone="success">Dejó de detectarse</Badge> : null}
                      <Badge>{IMPROVEMENT_STATUS_LABEL[r.status]}</Badge>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              compact
              icon={<GitBranch />}
              title="Sin decisiones todavía"
              description="Acá queda lo aprobado, rechazado, postergado y lo que se resolvió solo."
            />
          )}
        </BlockCard>

        <BlockCard icon={<ShieldCheck />} title="Gobernanza: qué puede hacer solo y qué no">
          <div className="grid gap-4 md:grid-cols-3">
            {AUTONOMY_LEVELS.map((l) => (
              <div key={l.level} className="min-w-0">
                <p className="mb-1 text-[13px] font-medium">
                  Nivel {l.level}: {l.name}
                </p>
                <ul className="list-disc pl-5 text-[12px] text-text-muted">
                  {l.can.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[12px] text-text-muted">
            Hoy el sistema opera en el nivel 1. Aprobar, rechazar o postergar una mejora lo hace solo una persona desde la app; ningún agente ni proceso puede
            subir su propio nivel.
          </p>
        </BlockCard>
      </div>
    </div>
  );
}
