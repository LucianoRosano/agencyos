import { formatDate, LP, label } from "@agencyos/core";
import { getEval } from "@agencyos/modules/decide/service";
import { Card, PageHeader } from "@agencyos/ui";
import { CircleCheckBig, Lightbulb } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DecisionEditor } from "@/components/decide/decision-editor";
import { ChoiceForm, EvalActions, OutcomeForm } from "@/components/decide/decision-panels";
import { evalCtx, VERDICT_BADGE } from "@/components/decide/server";

export const metadata = { title: "Evaluación · ¿Conviene?" };

export default async function EvaluacionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ revisar?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const ctx = await evalCtx();
  const e = await getEval(ctx, id).catch(() => null);
  if (!e) notFound();
  const lvl = e.result.verdict.level;
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow={
          <Link href="/conviene" className="hover:text-text">
            Agencia · ¿Conviene?
          </Link>
        }
        title={e.title}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full border px-2 py-0.5 text-[12px] font-semibold ${VERDICT_BADGE[lvl]}`}>{e.result.verdict.title}</span>
            <span>{label(LP.decisionKind, e.kind)}</span>
            <span>· actualizada el {formatDate(e.updatedAt.toISOString().slice(0, 10))}</span>
          </span>
        }
        actions={<EvalActions id={e.id} title={e.title} />}
      />
      <div className="mb-5 grid gap-4 md:grid-cols-2">
        <Card className="flex flex-col gap-3 p-4 md:p-5">
          <p className="flex items-center gap-2 text-[13px] font-semibold">
            <CircleCheckBig className="size-4 text-text-muted" aria-hidden /> ¿Qué decidiste?
          </p>
          <ChoiceForm id={e.id} choice={e.choice} reviewOn={e.reviewOn} />
          {e.decidedOn ? <p className="text-[12px] text-text-muted">Decidido el {formatDate(e.decidedOn)}.</p> : null}
        </Card>
        <Card className={`flex flex-col gap-3 p-4 md:p-5 ${sp.revisar && !e.reviewedAt ? "border-accent" : ""}`}>
          <p className="flex items-center gap-2 text-[13px] font-semibold">
            <Lightbulb className="size-4 text-text-muted" aria-hidden /> ¿Cómo salió?
          </p>
          {e.choice === "pending" ? (
            <p className="text-[13px] text-text-muted">Cuando decidas, marcá qué hiciste: te aviso el día para anotar cómo salió y qué aprendiste.</p>
          ) : (
            <>
              {!e.reviewedAt && e.reviewOn ? (
                <p className="text-[12px] text-text-muted">Te aviso el {formatDate(e.reviewOn)}. Podés anotarlo antes si ya sabés.</p>
              ) : null}
              <OutcomeForm id={e.id} outcome={e.outcome} learned={e.learnedMd} />
            </>
          )}
        </Card>
      </div>
      <DecisionEditor initial={{ id: e.id, kind: e.kind, title: e.title, currency: e.currency, inputs: e.inputs, pros: e.pros, notesMd: e.notesMd }} />
    </div>
  );
}
