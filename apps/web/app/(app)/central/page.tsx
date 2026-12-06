import { formatDate } from "@agencyos/core";
import { centralOverview } from "@agencyos/modules/agency/queries";
import { REPORT_KIND_LABEL, REPORT_KINDS } from "@agencyos/modules/agency/reports";
import { Badge, BlockCard, Card, EmptyState } from "@agencyos/ui";
import { Building2, FileText, KeyRound, Lightbulb, ListChecks, Sparkles } from "lucide-react";
import Link from "next/link";
import { AskCentral, GenerateReportButtons } from "@/components/central/forms";
import { CentralHeader, centralCtx, dateTime, MissionStatus, SignalBadge, Stat } from "@/components/central/server";

export const metadata = { title: "Central" };

export default async function CentralPage() {
  const ctx = await centralCtx();
  const o = await centralOverview(ctx);
  const ready = o.agents.filter((a) => a.ready).length;
  const memoryTotal = Object.values(o.memory).reduce((s, n) => s + (n ?? 0), 0);

  return (
    <div className="mx-auto max-w-6xl">
      <CentralHeader
        active="resumen"
        title="Central"
        description="Pedile algo y la Central reparte el trabajo entre los agentes, junta los resultados y te marca dónde se contradicen."
      />

      <div className="flex flex-col gap-5">
        <BlockCard icon={<Sparkles />} title="Pedile algo a la Central">
          <AskCentral examples={["¿Cómo vengo este mes?", "Analizá BTC con el comité", "Oportunidades en mis negocios"]} />
        </BlockCard>

        {!o.ai.configured ? (
          <Card className="flex flex-col gap-2 border-warning/40 p-4 md:flex-row md:items-center md:justify-between">
            <p className="flex items-start gap-2 text-[14px]">
              <KeyRound className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
              <span>
                Los agentes de IA están apagados hasta que cargues la clave. Los motores propios (finanzas, comité, negocios, prioridades) funcionan igual, sin
                costo.
              </span>
            </p>
            <Link href="/ia/configuracion" className="shrink-0 text-[14px] font-medium text-accent hover:underline">
              Configurar la IA
            </Link>
          </Card>
        ) : null}

        <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
          <Stat title="Agentes listos" hint={`${o.departments.length} departamentos`}>
            {ready} de {o.agents.length}
          </Stat>
          <Stat title="Integraciones" hint={o.integrations.pending ? `${o.integrations.pending} pendientes de configurar` : "Todas configuradas"}>
            {o.integrations.configured + o.integrations.public}
          </Stat>
          <Stat title="Oportunidades abiertas" hint={o.opportunities.counts.nueva ? `${o.opportunities.counts.nueva} nuevas` : undefined}>
            {o.opportunities.open}
          </Stat>
          <Stat title="Noticias (7 días)" hint={o.intel.affects ? `${o.intel.affects} te afectan` : undefined}>
            {o.intel.n}
          </Stat>
        </div>

        <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
          <BlockCard
            icon={<FileText />}
            title="Informe de hoy"
            action={
              o.daily ? (
                <Link href={`/central/informes/${o.daily.id}`} className="text-[13px] font-medium text-accent hover:underline">
                  Abrir
                </Link>
              ) : null
            }
          >
            {o.daily ? (
              <div className="flex flex-col gap-2">
                <p className="text-[13px] text-text-muted">
                  {o.daily.title} · <SignalBadge signal={o.daily.data.signal} />
                </p>
                <ul className="flex flex-col divide-y divide-border">
                  {o.daily.data.sections.map((s) => (
                    <li key={s.key} className="flex min-h-11 items-center justify-between gap-3 text-[14px]">
                      <span>{s.title}</span>
                      <SignalBadge signal={s.signal} />
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <EmptyState
                compact
                icon={<FileText />}
                title="Todavía no hay informe"
                description="Se arma solo todas las mañanas. Si querés verlo ya, generalo."
                action={<GenerateReportButtons kinds={REPORT_KINDS.slice(0, 1).map((k) => ({ value: k, label: REPORT_KIND_LABEL[k] }))} />}
              />
            )}
          </BlockCard>

          <BlockCard
            icon={<ListChecks />}
            title="Misiones recientes"
            action={
              o.missions.length ? (
                <Link href="/central/misiones" className="text-[13px] font-medium text-accent hover:underline">
                  Ver todas
                </Link>
              ) : null
            }
          >
            {o.missions.length ? (
              <ul className="flex flex-col divide-y divide-border">
                {o.missions.map((m) => (
                  <li key={m.id}>
                    <Link href={`/central/misiones/${m.id}`} className="flex min-h-11 items-center justify-between gap-3 py-2 text-[14px] hover:text-accent">
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{m.title}</span>
                        <span className="text-[12px] text-text-muted">
                          {dateTime(m.createdAt)} · {(m.agents ?? []).length} agentes
                          {m.conflicts ? ` · ${m.conflicts} contradicción${m.conflicts === 1 ? "" : "es"}` : ""}
                        </span>
                      </span>
                      <MissionStatus status={m.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                compact
                icon={<ListChecks />}
                title="Sin misiones todavía"
                description="Escribí un pedido arriba: la Central arma el plan y lo ejecuta."
              />
            )}
          </BlockCard>
        </div>

        {o.opportunities.rows.length ? (
          <BlockCard
            icon={<Lightbulb />}
            title="Oportunidades abiertas"
            action={
              <Link href="/central/oportunidades" className="text-[13px] font-medium text-accent hover:underline">
                Ver todas
              </Link>
            }
          >
            <ul className="flex flex-col divide-y divide-border">
              {o.opportunities.rows.map((op) => (
                <li key={op.id}>
                  <Link
                    href={`/central/oportunidades/${op.id}`}
                    className="flex min-h-11 items-center justify-between gap-3 py-2 text-[14px] hover:text-accent"
                  >
                    <span className="min-w-0 truncate">{op.title}</span>
                    <Badge tone={op.potential >= 4 ? "success" : "neutral"}>Potencial {op.potential}/5</Badge>
                  </Link>
                </li>
              ))}
            </ul>
          </BlockCard>
        ) : null}

        <BlockCard icon={<Building2 />} title="Departamentos">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {o.departments.map((d) => (
              <Link
                key={d.key}
                href={`/central/agentes?d=${d.key}`}
                className="flex flex-col gap-1.5 rounded-[var(--radius-card)] border border-border p-4 transition-colors hover:border-accent/50 hover:bg-surface-2"
              >
                <span className="text-[15px] font-semibold">{d.name}</span>
                <span className="text-[13px] text-text-muted">{d.description}</span>
                <span className="mt-auto pt-1 text-[12px] text-text-faint">
                  {d.ready} de {d.agents} listos
                  {d.ai ? ` · ${d.ai} de IA` : ""}
                </span>
              </Link>
            ))}
          </div>
        </BlockCard>

        <p className="text-[12px] text-text-faint">
          Memoria compartida: {memoryTotal} recuerdo{memoryTotal === 1 ? "" : "s"} · {o.daily ? `último informe ${formatDate(o.daily.period)}` : "sin informes"}{" "}
          ·{" "}
          <Link href="/central/memoria" className="text-accent underline underline-offset-2">
            ver memoria
          </Link>
        </p>
      </div>
    </div>
  );
}
