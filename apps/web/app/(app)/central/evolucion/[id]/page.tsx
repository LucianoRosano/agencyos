import { IMPROVEMENT_STATUS_LABEL } from "@agencyos/core/evolution";
import { improvementById } from "@agencyos/modules/evolution/queries";
import { Badge, BlockCard, Card } from "@agencyos/ui";
import { ClipboardCheck, FileSearch, ListChecks } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ImprovementStatusForm } from "@/components/central/evolution";
import { CentralHeader, centralCtx, dateTime } from "@/components/central/server";

export const metadata = { title: "Mejora propuesta" };

const LEVEL = { 1: "Nivel 1: análisis", 2: "Nivel 2: desarrollo aislado", 3: "Nivel 3: necesita tu aprobación" } as Record<number, string>;

export default async function ImprovementPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await centralCtx();
  if (ctx.role !== "owner" && ctx.role !== "admin") redirect("/central");
  const { id } = await params;
  const r = await improvementById(ctx, id);
  if (!r) notFound();
  const fields: [string, string][] = [
    ["1. Problema detectado", r.problem],
    ["2. Situación actual", r.current],
    ["3. Mejora propuesta", r.proposal],
    ["4. Justificación", r.rationale],
    ["5. Beneficio esperado", r.benefit],
    ["6. Costo estimado", r.cost],
    ["7. Complejidad", r.complexity],
    ["8. Riesgos", r.risks],
    ["9. Dependencias", r.dependencies || "Ninguna"],
    ["10. Prioridad", `${r.priority} (1 es la máxima)`],
    ["11. Plan de implementación", r.plan],
    ["12. Cómo verificar el resultado", r.verification],
  ];
  const options = Object.entries(IMPROVEMENT_STATUS_LABEL).map(([value, label]) => ({ value, label }));

  return (
    <div className="mx-auto max-w-6xl">
      <CentralHeader
        active="evolucion"
        title={r.title}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Badge tone="accent">{IMPROVEMENT_STATUS_LABEL[r.status]}</Badge>
            <span>
              {r.area} · {r.source === "manual" ? "propuesta por una persona" : "detectada por el sistema"} · vista {r.occurrences}{" "}
              {r.occurrences === 1 ? "vez" : "veces"}, última {dateTime(r.lastSeenAt)}
            </span>
            {r.resolvedAt ? <Badge tone="success">Dejó de detectarse {dateTime(r.resolvedAt)}</Badge> : null}
          </span>
        }
      />
      <div className="mb-4">
        <Link href="/central/evolucion" className="inline-flex min-h-11 items-center text-[13px] text-text-muted hover:text-text">
          ← Volver a Evolución
        </Link>
      </div>
      <div className="grid gap-5 lg:grid-cols-[1fr_360px] [&>*]:min-w-0">
        <div className="flex flex-col gap-5">
          <BlockCard icon={<ListChecks />} title="Propuesta">
            <dl className="flex flex-col divide-y divide-border">
              {fields.map(([k, val]) => (
                <div key={k} className="flex flex-col gap-0.5 py-2">
                  <dt className="text-[12px] text-text-muted">{k}</dt>
                  <dd className="whitespace-pre-wrap break-words text-[14px]">{val}</dd>
                </div>
              ))}
            </dl>
          </BlockCard>
          <BlockCard icon={<FileSearch />} title="Evidencia">
            <pre className="overflow-x-auto whitespace-pre-wrap break-words rounded-md bg-surface-2 p-3 font-mono text-[12px]">
              {JSON.stringify(r.evidence, null, 2)}
            </pre>
            {r.baseline ? (
              <p className="mt-2 text-[12px] text-text-muted">Estado inicial guardado al detectarla, para comparar después de aplicar la mejora.</p>
            ) : null}
            {r.outcome ? (
              <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-words rounded-md bg-surface-2 p-3 font-mono text-[12px]">
                {JSON.stringify(r.outcome, null, 2)}
              </pre>
            ) : null}
          </BlockCard>
        </div>
        <div className="flex flex-col gap-5">
          <Card className="flex flex-col gap-1 p-4 text-[13px]">
            <p className="font-medium">{LEVEL[r.autonomyLevel]}</p>
            <p className="text-text-muted">
              Aprobar, rechazar, postergar o marcar como desplegada lo decidís vos. El sistema solo puede detectar, investigar y proponer.
            </p>
          </Card>
          <BlockCard icon={<ClipboardCheck />} title="Decisión">
            {r.decidedAt ? (
              <p className="mb-3 text-[12px] text-text-muted">
                Última decisión {dateTime(r.decidedAt)}
                {r.decisionNote ? `: ${r.decisionNote}` : ""}
              </p>
            ) : null}
            {r.learnings ? <p className="mb-3 whitespace-pre-wrap text-[13px]">Aprendido: {r.learnings}</p> : null}
            <ImprovementStatusForm key={`${r.status}-${r.updatedAt.getTime()}`} id={r.id} status={r.status} options={options} />
          </BlockCard>
        </div>
      </div>
    </div>
  );
}
