import { INCIDENT_SEVERITIES, INCIDENT_SEVERITY_LABEL } from "@agencyos/core/risk";
import { incidentStats, listIncidents, listRisks, monitorSignals, SIGNAL_SOURCE_LABEL } from "@agencyos/modules/risk/service";
import { listVentures } from "@agencyos/modules/ventures/queries";
import { BlockCard, Card, EmptyState } from "@agencyos/ui";
import { Activity, CircleCheck, Siren } from "lucide-react";
import Link from "next/link";
import { IncidentSheet, SignalIncidentButton } from "@/components/central/risk-forms";
import { CentralHeader, centralCtx, dateTime, Stat } from "@/components/central/server";
import { IncidentStatusBadge, SeverityBadge } from "@/components/central/status";

export const metadata = { title: "Monitoreo" };

export default async function MonitoreoPage() {
  const ctx = await centralCtx();
  const [signals, incidents, stats, ventures, risks] = await Promise.all([
    monitorSignals(ctx),
    listIncidents(ctx, { limit: 50 }),
    incidentStats(ctx),
    listVentures(ctx),
    listRisks(ctx, { status: "activos" }),
  ]);
  const open = incidents.filter((i) => !i.resolvedAt);
  const closed = incidents.filter((i) => i.resolvedAt).slice(0, 10);
  const serious = signals.filter((s) => s.severity === "alta" || s.severity === "critica").length;
  return (
    <div className="mx-auto max-w-5xl">
      <CentralHeader
        active="monitoreo"
        title="Monitoreo"
        description="Lo que está fallando ahora, leído de tus sitios, copias de seguridad, procesos automáticos, agentes, stock y vencimientos. Si algo es grave, abrí un incidente y seguilo hasta cerrarlo."
        actions={
          <IncidentSheet
            severities={INCIDENT_SEVERITIES.map((s) => ({ value: s, label: INCIDENT_SEVERITY_LABEL[s] }))}
            ventures={ventures.map(({ venture: v }) => ({ value: v.id, label: v.name }))}
            risks={risks.map((r) => ({ value: r.id, label: r.title }))}
          />
        }
      />
      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 [&>*]:min-w-0">
          <Stat title="Señales activas">{signals.length}</Stat>
          <Stat title="Graves" hint="Alta o crítica">
            <span className={serious ? "text-danger" : undefined}>{serious}</span>
          </Stat>
          <Stat title="Incidentes abiertos">{open.length}</Stat>
          <Stat title="Tiempo medio de resolución" hint="Últimos 90 días">
            {stats.mttrHours === null ? "—" : stats.mttrHours < 48 ? `${Math.round(stats.mttrHours)} h` : `${Math.round(stats.mttrHours / 24)} días`}
          </Stat>
        </div>

        <BlockCard icon={<Activity />} title="Señales">
          {signals.length ? (
            <ul className="flex flex-col divide-y divide-border">
              {signals.map((s) => (
                <li key={s.key} className="flex flex-col gap-2 py-3 md:flex-row md:items-center md:justify-between md:gap-3">
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-2">
                      <SeverityBadge severity={s.severity} />
                      <span className="font-medium">{s.title}</span>
                    </span>
                    <span className="mt-1 block text-[12px] text-text-muted">
                      {SIGNAL_SOURCE_LABEL[s.source]} · {s.detail}
                      {s.count > 1 ? ` · ${s.count} veces` : ""}
                      {s.lastAt ? ` · último: ${dateTime(new Date(s.lastAt))}` : ""}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-wrap items-center gap-2">
                    <Link href={s.href} className="inline-flex min-h-11 items-center text-[13px] text-accent underline underline-offset-2">
                      Ir a ver
                    </Link>
                    <SignalIncidentButton signalKey={s.key} incidentId={s.incidentId} title={s.title} />
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              compact
              icon={<CircleCheck />}
              title="Todo en orden"
              description="No hay sitios caídos, copias fallidas, procesos con error, stock bajo ni vencimientos cerca."
            />
          )}
          <p className="mt-3 text-[12px] text-text-faint">
            Las señales graves te llegan como aviso a las 7:25, 13:25 y 19:25 (una vez por día cada una, hasta 5 por vez).
          </p>
        </BlockCard>

        <BlockCard icon={<Siren />} title="Incidentes">
          {open.length || closed.length ? (
            <ul className="flex flex-col divide-y divide-border">
              {[...open, ...closed].map((i) => (
                <li key={i.id}>
                  <Link
                    href={`/central/monitoreo/${i.id}`}
                    className="flex min-h-14 flex-col gap-1 rounded-md px-2 py-2.5 hover:bg-surface-2 md:flex-row md:items-center md:justify-between md:gap-3"
                  >
                    <span className="min-w-0">
                      <span className="block font-medium">{i.title}</span>
                      <span className="block text-[12px] text-text-muted">
                        {dateTime(i.openedAt)}
                        {i.source === "monitor" ? " · desde una señal" : ""}
                        {i.resolvedAt ? ` · resuelto ${dateTime(i.resolvedAt)}` : ""}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      <SeverityBadge severity={i.severity} />
                      <IncidentStatusBadge status={i.status} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState compact icon={<Siren />} title="Sin incidentes" description="Abrí uno desde una señal o con «Abrir incidente» cuando algo se rompa." />
          )}
        </BlockCard>
      </div>
    </div>
  );
}
