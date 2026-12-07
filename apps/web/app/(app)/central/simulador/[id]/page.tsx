import { formatDate } from "@agencyos/core";
import { getSimulation } from "@agencyos/modules/twin/service";
import { Card, SectionLabel } from "@agencyos/ui";
import { ArrowLeft, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CENTRAL_ACCENT, centralCtx } from "@/components/central/server";
import { paramsFromModel, SimulationResultView } from "@/components/central/simulation";
import { SimulationTrash } from "@/components/central/simulator-forms";

export const metadata = { title: "Simulación" };

export default async function SimulacionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const ctx = await centralCtx();
  const d = await getSimulation(ctx, id);
  if (!d) notFound();
  const { simulation: s, result } = d;
  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/central/simulador" className="mb-3 inline-flex min-h-11 items-center gap-1.5 text-[13px] text-text-muted hover:text-text">
        <ArrowLeft className="size-4" aria-hidden />
        Simulador
      </Link>
      <header className="mb-5 flex flex-col gap-3 border-l-[3px] pl-4" style={{ borderColor: CENTRAL_ACCENT }}>
        <SectionLabel>Simulación · {formatDate(s.createdAt.toISOString().slice(0, 10))}</SectionLabel>
        <h1 className="text-[24px] font-semibold leading-tight md:text-[28px]">{s.name}</h1>
        {s.notes ? <p className="text-[14px] text-text-muted">{s.notes}</p> : null}
        {s.objectiveId ? (
          <Link href={`/central/objetivos/${s.objectiveId}`} className="text-[13px] text-accent underline underline-offset-2">
            Ver el objetivo que la generó
          </Link>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/central/simulador?${paramsFromModel(s.ventureId, result.model)}`}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-[var(--radius-control)] border border-border px-3 text-[13px] hover:bg-surface-2 md:min-h-9"
          >
            <SlidersHorizontal className="size-4" aria-hidden />
            Ajustar en el simulador
          </Link>
          <SimulationTrash id={s.id} name={s.name} />
        </div>
      </header>
      <Card className="mb-5 p-4 text-[13px] text-text-muted md:p-5">
        Se muestra con los mismos datos con que se guardó: aunque cargues meses nuevos, el resultado no cambia. Para usar los números de hoy, abrila en el
        simulador.
      </Card>
      <SimulationResultView result={result} />
    </div>
  );
}
