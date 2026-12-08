import { addDays, DomainError, LIFE_AREAS, LP, label, todayAR } from "@agencyos/core";
import { CONFIDENCE_LABEL, DECISION_STATUS_LABEL, OUTCOME_LABEL } from "@agencyos/core/lifejournal";
import { getDecision } from "@agencyos/modules/life/journal";
import { Badge, BlockCard, Card } from "@agencyos/ui";
import { CheckCircle2, ListTree, NotebookPen, Scale, Target } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AddOptionForm, DecideForm, DecisionMenu, DecisionSheet, OptionActions, ReviewDecisionForm } from "@/components/life/journal-forms";
import { LifeHeader, lifeCtx, longDay } from "@/components/life/server";

export const metadata = { title: "Decisión" };

export default async function DecisionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await lifeCtx();
  const today = todayAR();
  const d = await getDecision(ctx, id, today).catch((e) => {
    if (e instanceof DomainError && e.code === "NOT_FOUND") notFound();
    throw e;
  });
  const areas = LIFE_AREAS.map((a) => ({ value: a, label: label(LP.lifeArea, a) }));
  const det = d.details;
  const open = d.status === "open";

  return (
    <div className="mx-auto max-w-4xl">
      <LifeHeader
        active="decisiones"
        title={d.title}
        description={
          <span className="flex flex-wrap items-center gap-1.5">
            <Link href="/vida/decisiones" className="text-accent hover:underline">
              Decisiones
            </Link>
            <span aria-hidden>·</span>
            <Badge tone={d.reviewDue ? "warning" : d.status === "reviewed" ? "success" : "neutral"}>
              {d.reviewDue ? "Para revisar" : DECISION_STATUS_LABEL[d.status]}
            </Badge>
            {d.area ? <span>{label(LP.lifeArea, d.area)}</span> : null}
          </span>
        }
        actions={
          <div className="flex flex-wrap gap-2">
            <DecisionSheet areas={areas} decision={{ id: d.id, title: d.title, area: d.area, context: det.context ?? "" }} />
            <DecisionMenu id={d.id} title={d.title} canReopen={!open} />
          </div>
        }
      />
      <div className="flex flex-col gap-5">
        {det.context ? (
          <Card className="p-4 md:p-5">
            <p className="mb-1 text-[12px] text-text-muted">Contexto</p>
            <p className="whitespace-pre-wrap text-[15px]">{det.context}</p>
          </Card>
        ) : null}

        <BlockCard icon={<ListTree />} title={`Opciones (${det.options.length})`}>
          {det.options.length ? (
            <ul className="flex flex-col divide-y divide-border">
              {det.options.map((o) => (
                <li key={o.id} className="flex items-start gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      {o.title}
                      {d.chosen === o.id ? <Badge tone="success">Elegida</Badge> : null}
                    </p>
                    {o.pros || o.cons ? (
                      <div className="mt-1.5 grid gap-2 text-[13px] md:grid-cols-2">
                        {o.pros ? (
                          <p className="whitespace-pre-wrap">
                            <span className="font-medium text-success">A favor: </span>
                            {o.pros}
                          </p>
                        ) : null}
                        {o.cons ? (
                          <p className="whitespace-pre-wrap">
                            <span className="font-medium text-danger">En contra: </span>
                            {o.cons}
                          </p>
                        ) : null}
                      </div>
                    ) : open ? (
                      <p className="mt-1 text-[12px] text-text-faint">Sin pros ni contras todavía.</p>
                    ) : null}
                  </div>
                  <OptionActions id={d.id} option={o} editable={open} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[14px] text-text-muted">Sumá al menos dos opciones. «No hacer nada» también es una.</p>
          )}
          {open && det.options.length < 6 ? (
            <div className="mt-4 border-t border-border pt-4">
              <AddOptionForm id={d.id} />
            </div>
          ) : null}
        </BlockCard>

        {open && det.options.length >= 2 ? (
          <BlockCard icon={<Scale />} title="Decidir">
            <p className="mb-3 text-[13px] text-text-muted">
              Antes de decidir: ¿qué harías si tuvieras que elegir en cinco minutos? ¿Y qué le aconsejarías a un amigo? ¿Es reversible?
            </p>
            <DecideForm id={d.id} options={det.options.map((o) => ({ value: o.id, label: o.title }))} today={today} reviewDefault={addDays(today, 30)} />
          </BlockCard>
        ) : null}

        {d.status !== "open" ? (
          <BlockCard icon={<CheckCircle2 />} title="Lo que decidiste">
            <dl className="grid gap-3 text-[14px] md:grid-cols-2">
              <div>
                <dt className="text-[12px] text-text-muted">Elegiste</dt>
                <dd className="font-medium">{d.chosenTitle}</dd>
              </div>
              <div>
                <dt className="text-[12px] text-text-muted">Seguridad</dt>
                <dd>{d.confidence ? `${d.confidence}/5 · ${CONFIDENCE_LABEL[d.confidence]}` : "—"}</dd>
              </div>
              {det.reasoning ? (
                <div className="md:col-span-2">
                  <dt className="text-[12px] text-text-muted">Por qué</dt>
                  <dd className="whitespace-pre-wrap">{det.reasoning}</dd>
                </div>
              ) : null}
              <div className="md:col-span-2">
                <dt className="text-[12px] text-text-muted">Qué esperabas</dt>
                <dd className="whitespace-pre-wrap">{det.expected}</dd>
              </div>
              <div>
                <dt className="text-[12px] text-text-muted">Decidida</dt>
                <dd className="first-letter:uppercase">{d.decidedOn ? longDay(d.decidedOn) : "—"}</dd>
              </div>
              <div>
                <dt className="text-[12px] text-text-muted">Revisión</dt>
                <dd className="first-letter:uppercase">{d.reviewOn ? longDay(d.reviewOn) : "—"}</dd>
              </div>
            </dl>
          </BlockCard>
        ) : null}

        {d.status === "decided" ? (
          <BlockCard icon={<NotebookPen />} title="¿Cómo salió?">
            {!d.reviewDue ? (
              <p className="mb-3 text-[13px] text-text-muted">Todavía no llegó la fecha de revisión; si ya sabés cómo salió, podés anotarlo ahora.</p>
            ) : null}
            <ReviewDecisionForm id={d.id} />
          </BlockCard>
        ) : null}

        {d.status === "reviewed" ? (
          <BlockCard icon={<Target />} title="Cómo salió">
            <dl className="grid gap-3 text-[14px]">
              <div>
                <dt className="text-[12px] text-text-muted">Frente a lo esperado</dt>
                <dd className="font-medium">{d.outcomeRating ? OUTCOME_LABEL[d.outcomeRating] : "—"}</dd>
              </div>
              <div>
                <dt className="text-[12px] text-text-muted">Qué pasó</dt>
                <dd className="whitespace-pre-wrap">{det.outcome}</dd>
              </div>
              {det.lesson ? (
                <div>
                  <dt className="text-[12px] text-text-muted">Lo que aprendiste</dt>
                  <dd className="whitespace-pre-wrap">{det.lesson}</dd>
                </div>
              ) : null}
            </dl>
          </BlockCard>
        ) : null}
      </div>
    </div>
  );
}
