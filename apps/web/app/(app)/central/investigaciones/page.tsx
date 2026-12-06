import { formatDate } from "@agencyos/core";
import { listResearch, RESEARCH_KIND_LABEL, RESEARCH_KINDS, type ResearchKind } from "@agencyos/modules/research/service";
import { Badge, BlockCard, Card, EmptyState } from "@agencyos/ui";
import { BookOpenText, Search } from "lucide-react";
import Link from "next/link";
import { ResearchForm } from "@/components/central/forms";
import { CentralHeader, centralCtx } from "@/components/central/server";

export const metadata = { title: "Investigaciones" };

export default async function InvestigacionesPage() {
  const ctx = await centralCtx();
  const rows = await listResearch(ctx, { limit: 100 });
  const kinds = RESEARCH_KINDS.map((k) => ({ value: k, label: RESEARCH_KIND_LABEL[k] }));
  return (
    <div className="mx-auto max-w-5xl">
      <CentralHeader
        active="investigaciones"
        title="Investigaciones"
        description="Elegís un tema y la Central junta fuentes públicas por área (tu Cerebro, Wikipedia, noticias, Hacker News, GitHub, arXiv), con fecha y confiabilidad, y te marca qué está contrastado."
      />
      <div className="flex flex-col gap-5">
        <BlockCard icon={<Search />} title="Nueva investigación">
          <ResearchForm kinds={kinds} />
        </BlockCard>
        {rows.length ? (
          <Card className="p-2 md:p-3">
            <ul className="flex flex-col divide-y divide-border">
              {rows.map((r) => (
                <li key={r.id}>
                  <Link
                    href={`/central/investigaciones/${r.id}`}
                    className="flex min-h-14 flex-col gap-1 rounded-md px-2 py-2.5 hover:bg-surface-2 md:flex-row md:items-center md:justify-between"
                  >
                    <span className="min-w-0">
                      <span className="block font-medium">{r.topic}</span>
                      <span className="text-[12px] text-text-muted">
                        {RESEARCH_KIND_LABEL[r.kind as ResearchKind] ?? r.kind} · {formatDate(r.createdAt.toISOString().slice(0, 10))} · {r.sources} fuente
                        {r.sources === 1 ? "" : "s"}
                      </span>
                    </span>
                    {r.hasConclusions ? <Badge tone="success">Con conclusiones</Badge> : null}
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        ) : (
          <Card>
            <EmptyState
              icon={<BookOpenText />}
              title="Sin investigaciones"
              description="Escribí un tema arriba. Ej.: «Precio del papel en Argentina», «Agentes de IA para comercios»."
            />
          </Card>
        )}
      </div>
    </div>
  );
}
