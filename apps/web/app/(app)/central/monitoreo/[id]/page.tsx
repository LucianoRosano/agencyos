import { getIncident } from "@agencyos/modules/risk/service";
import { BlockCard, Card, SectionLabel } from "@agencyos/ui";
import { ArrowLeft, History, Microscope } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { IncidentActions, IncidentNoteForm, PostmortemForm } from "@/components/central/risk-forms";
import { CENTRAL_ACCENT, centralCtx, dateTime } from "@/components/central/server";
import { IncidentStatusBadge, SeverityBadge } from "@/components/central/status";

export const metadata = { title: "Incidente" };

const duration = (from: Date, to: Date) => {
  const h = (to.getTime() - from.getTime()) / 3_600_000;
  return h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} días`;
};

export default async function IncidentePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const ctx = await centralCtx();
  const d = await getIncident(ctx, id);
  if (!d) notFound();
  const { incident: i, risk } = d;
  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/central/monitoreo" className="mb-3 inline-flex min-h-11 items-center gap-1.5 text-[13px] text-text-muted hover:text-text">
        <ArrowLeft className="size-4" aria-hidden />
        Monitoreo
      </Link>
      <header className="mb-5 flex flex-col gap-3 border-l-[3px] pl-4" style={{ borderColor: CENTRAL_ACCENT }}>
        <SectionLabel>Incidente · {dateTime(i.openedAt)}</SectionLabel>
        <h1 className="text-[24px] font-semibold leading-tight md:text-[28px]">{i.title}</h1>
        <div className="flex flex-wrap items-center gap-2 text-[12px] text-text-muted">
          <SeverityBadge severity={i.severity} />
          <IncidentStatusBadge status={i.status} />
          {i.mitigatedAt ? <span>Mitigado en {duration(i.openedAt, i.mitigatedAt)}</span> : null}
          {i.resolvedAt ? <span>Resuelto en {duration(i.openedAt, i.resolvedAt)}</span> : null}
          {risk ? (
            <Link href="/central/riesgos" className="text-accent underline underline-offset-2">
              Riesgo: {risk.title}
            </Link>
          ) : null}
        </div>
        <IncidentActions id={i.id} title={i.title} status={i.status} />
      </header>
      <div className="flex flex-col gap-5">
        {i.description ? (
          <Card className="p-4 text-[14px] md:p-5">
            <p className="whitespace-pre-wrap">{i.description}</p>
          </Card>
        ) : null}
        <div className="grid gap-5 md:grid-cols-2 [&>*]:min-w-0">
          <BlockCard icon={<History />} title="Bitácora">
            <ol className="mb-4 flex flex-col gap-2 text-[13px]">
              {[...i.timeline].reverse().map((n) => (
                <li key={`${n.at}-${n.text}`} className="flex flex-col">
                  <span className="font-mono text-[12px] text-text-faint tabular-nums">
                    {dateTime(new Date(n.at))}
                    {n.by ? ` · ${n.by}` : ""}
                  </span>
                  <span className="whitespace-pre-wrap">{n.text}</span>
                </li>
              ))}
            </ol>
            {i.status !== "resuelto" ? <IncidentNoteForm id={i.id} /> : null}
          </BlockCard>
          <BlockCard icon={<Microscope />} title="Análisis (qué pasó y qué cambiamos)">
            <PostmortemForm id={i.id} values={{ impact: i.impact, rootCause: i.rootCause, lessons: i.lessons }} />
          </BlockCard>
        </div>
      </div>
    </div>
  );
}
