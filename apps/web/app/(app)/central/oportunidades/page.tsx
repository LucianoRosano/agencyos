import {
  listOpportunities,
  OPPORTUNITY_KIND_LABEL,
  OPPORTUNITY_KINDS,
  OPPORTUNITY_SOURCE_LABEL,
  OPPORTUNITY_STATUS_LABEL,
  OPPORTUNITY_STATUSES,
} from "@agencyos/modules/agency/opportunities";
import { Badge, Card, EmptyState } from "@agencyos/ui";
import { Lightbulb } from "lucide-react";
import Link from "next/link";
import { OpportunityActions, OpportunitySheet, ScanOpportunitiesButton } from "@/components/central/forms";
import { CentralHeader, centralCtx } from "@/components/central/server";
import { ventureOpts } from "@/lib/options";

export const metadata = { title: "Oportunidades" };

const FILTERS = [
  { key: "abiertas", label: "Abiertas" },
  { key: "hecha", label: "Hechas" },
  { key: "descartada", label: "Descartadas" },
  { key: "todas", label: "Todas" },
] as const;

export default async function OportunidadesPage({ searchParams }: { searchParams: Promise<{ estado?: string }> }) {
  const sp = await searchParams;
  const status = FILTERS.some((f) => f.key === sp.estado) ? (sp.estado as string) : "abiertas";
  const ctx = await centralCtx();
  const [{ rows, counts }, ventures] = await Promise.all([listOpportunities(ctx, { status }), ventureOpts(ctx)]);
  const kinds = OPPORTUNITY_KINDS.map((k) => ({ value: k, label: OPPORTUNITY_KIND_LABEL[k] }));
  const statuses = OPPORTUNITY_STATUSES.map((s) => ({ value: s, label: OPPORTUNITY_STATUS_LABEL[s] }));
  const open = (counts.nueva ?? 0) + (counts.evaluando ?? 0) + (counts.en_marcha ?? 0);
  const n = (k: string) => (k === "abiertas" ? open : k === "todas" ? Object.values(counts).reduce((s, x) => s + x, 0) : (counts[k] ?? 0));

  return (
    <div className="mx-auto max-w-5xl">
      <CentralHeader
        active="oportunidades"
        title="Oportunidades"
        description="Ideas para evaluar. El escáner las busca todos los días en tus datos (precios, proveedores, ventas, clientes y cartera); también las cargás vos o salen de noticias e investigaciones."
        actions={
          <div className="flex flex-wrap gap-2">
            <ScanOpportunitiesButton />
            <OpportunitySheet kinds={kinds} ventures={ventures} />
          </div>
        }
      />
      <nav aria-label="Estado" className="mb-4 flex flex-wrap gap-1.5">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={f.key === "abiertas" ? "/central/oportunidades" : `/central/oportunidades?estado=${f.key}`}
            aria-current={status === f.key ? "page" : undefined}
            className={`inline-flex min-h-9 items-center rounded-full border px-3 text-[13px] ${status === f.key ? "border-accent bg-accent-soft" : "border-border text-text-muted hover:text-text"}`}
          >
            {f.label} · {n(f.key)}
          </Link>
        ))}
      </nav>
      {rows.length ? (
        <div className="grid gap-3 md:grid-cols-2 [&>*]:min-w-0">
          {rows.map((o) => (
            <Card key={o.id} className="flex flex-col gap-2 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="neutral">{OPPORTUNITY_KIND_LABEL[o.kind as keyof typeof OPPORTUNITY_KIND_LABEL] ?? o.kind}</Badge>
                <Badge tone={o.potential >= 4 ? "success" : o.potential <= 2 ? "neutral" : "info"}>Potencial {o.potential}/5</Badge>
                {o.ventureName ? <span className="text-[12px] text-text-muted">{o.ventureName}</span> : null}
              </div>
              <Link href={`/central/oportunidades/${o.id}`} className="font-semibold leading-snug hover:text-accent">
                {o.title}
              </Link>
              {o.description ? <p className="line-clamp-3 text-[14px] text-text-muted">{o.description}</p> : null}
              <p className="text-[12px] text-text-faint">{OPPORTUNITY_SOURCE_LABEL[o.source] ?? o.source}</p>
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
              />
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <EmptyState
            icon={<Lightbulb />}
            title={status === "abiertas" ? "No hay oportunidades abiertas" : "No hay oportunidades con ese estado"}
            description="Buscá en tus datos (cuantos más precios, proveedores y meses de ventas cargues, mejor) o cargá una idea a mano."
            action={<OpportunitySheet kinds={kinds} ventures={ventures} />}
          />
        </Card>
      )}
    </div>
  );
}
