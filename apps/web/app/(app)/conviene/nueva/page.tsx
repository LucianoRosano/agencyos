import { DECISION_KINDS, type DecisionKind } from "@agencyos/core";
import { PageHeader } from "@agencyos/ui";
import Link from "next/link";
import { DecisionEditor } from "@/components/decide/decision-editor";
import { evalCtx } from "@/components/decide/server";

export const metadata = { title: "Nueva evaluación · ¿Conviene?" };

export default async function NuevaEvaluacionPage({ searchParams }: { searchParams: Promise<{ tipo?: string }> }) {
  const sp = await searchParams;
  await evalCtx();
  const kind = (DECISION_KINDS as readonly string[]).includes(sp.tipo ?? "") ? (sp.tipo as DecisionKind) : undefined;
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow={
          <Link href="/conviene" className="hover:text-text">
            Agencia · ¿Conviene?
          </Link>
        }
        title="Nueva evaluación"
        description="Cargá lo que sepas: el resultado se actualiza mientras escribís."
      />
      <DecisionEditor defaultKind={kind} />
    </div>
  );
}
