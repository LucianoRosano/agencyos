import { formatDate } from "@agencyos/core";
import {
  getOpportunity,
  OPPORTUNITY_KIND_LABEL,
  OPPORTUNITY_KINDS,
  OPPORTUNITY_SOURCE_LABEL,
  OPPORTUNITY_STATUS_LABEL,
  OPPORTUNITY_STATUSES,
} from "@agencyos/modules/agency/opportunities";
import { Badge, Card, SectionLabel } from "@agencyos/ui";
import { ArrowLeft, ExternalLink } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { OpportunityActions } from "@/components/central/forms";
import { CENTRAL_ACCENT, centralCtx } from "@/components/central/server";
import { ventureOpts } from "@/lib/options";

export const metadata = { title: "Oportunidad" };

function Block({ title, text }: { title: string; text: string | null }) {
  if (!text) return null;
  return (
    <Card className="flex flex-col gap-1.5 p-4 md:p-5">
      <SectionLabel>{title}</SectionLabel>
      <p className="whitespace-pre-line text-[14px]">{text}</p>
    </Card>
  );
}

export default async function OportunidadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const ctx = await centralCtx();
  const [o, ventures] = await Promise.all([getOpportunity(ctx, id), ventureOpts(ctx)]);
  if (!o) notFound();
  const kinds = OPPORTUNITY_KINDS.map((k) => ({ value: k, label: OPPORTUNITY_KIND_LABEL[k] }));
  const statuses = OPPORTUNITY_STATUSES.map((s) => ({ value: s, label: OPPORTUNITY_STATUS_LABEL[s] }));
  let host: string | null = null;
  try {
    host = o.sourceUrl ? new URL(o.sourceUrl).hostname.replace(/^www\./, "") : null;
  } catch {
    host = null;
  }

  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/central/oportunidades" className="mb-3 inline-flex min-h-11 items-center gap-1.5 text-[13px] text-text-muted hover:text-text">
        <ArrowLeft className="size-4" aria-hidden />
        Oportunidades
      </Link>
      <header className="mb-5 flex flex-col gap-2 border-l-[3px] pl-4" style={{ borderColor: CENTRAL_ACCENT }}>
        <SectionLabel>
          {OPPORTUNITY_KIND_LABEL[o.kind as keyof typeof OPPORTUNITY_KIND_LABEL] ?? o.kind} · {OPPORTUNITY_SOURCE_LABEL[o.source] ?? o.source}
        </SectionLabel>
        <h1 className="text-[24px] font-semibold leading-tight md:text-[28px]">{o.title}</h1>
        <div className="flex flex-wrap items-center gap-2 text-[13px] text-text-muted">
          <Badge tone={o.potential >= 4 ? "success" : "info"}>Potencial {o.potential}/5</Badge>
          {o.ventureName ? (
            <Link href={`/negocios/${o.ventureId}`} className="text-accent underline underline-offset-2">
              {o.ventureName}
            </Link>
          ) : null}
          <span>Detectada el {formatDate(o.createdAt.toISOString().slice(0, 10))}</span>
        </div>
        <OpportunityActions
          opportunity={{
            id: o.id,
            kind: o.kind,
            title: o.title,
            description: o.description,
            rationale: o.rationale,
            potential: o.potential,
            risks: o.risks,
            costEstimate: o.costEstimate,
            nextSteps: o.nextSteps,
            sourceUrl: o.sourceUrl,
            ventureId: o.ventureId,
          }}
          status={o.status}
          statuses={statuses}
          kinds={kinds}
          ventures={ventures}
          redirectOnDelete="/central/oportunidades"
        />
      </header>
      <div className="flex flex-col gap-3">
        <Block title="Qué es" text={o.description} />
        <Block title="Por qué podría funcionar" text={o.rationale} />
        <div className="grid gap-3 md:grid-cols-2 [&>*]:min-w-0">
          <Block title="Riesgos" text={o.risks} />
          <Block title="Costo estimado" text={o.costEstimate} />
        </div>
        <Block title="Próximos pasos" text={o.nextSteps} />
        {o.sourceUrl && host ? (
          <a
            href={o.sourceUrl}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="inline-flex min-h-11 items-center gap-1.5 text-[14px] text-accent hover:underline"
          >
            <ExternalLink className="size-4" aria-hidden />
            Fuente: {host}
          </a>
        ) : null}
        <p className="text-[12px] text-text-faint">Es una idea para evaluar, no una recomendación: decidí vos con tus números.</p>
      </div>
    </div>
  );
}
