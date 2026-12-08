import { LIFE_AREAS, LP, label, todayAR } from "@agencyos/core";
import { CONFIDENCE_LABEL, OUTCOME_LABEL } from "@agencyos/core/lifejournal";
import { type DecisionView, listDecisions } from "@agencyos/modules/life/journal";
import { Badge, BlockCard, Card, EmptyState } from "@agencyos/ui";
import { AlarmClock, Compass, Hourglass, Scale, Target } from "lucide-react";
import Link from "next/link";
import { DecisionSheet } from "@/components/life/journal-forms";
import { LifeHeader, lifeCtx, longDay } from "@/components/life/server";

export const metadata = { title: "Decisiones" };

function Row({ d, extra }: { d: DecisionView; extra?: string }) {
  return (
    <li className="flex min-h-12 flex-col gap-0.5 py-2.5">
      <Link href={`/vida/decisiones/${d.id}`} className="font-medium hover:underline">
        {d.title}
      </Link>
      <span className="text-[12px] text-text-muted">{[d.area ? label(LP.lifeArea, d.area) : null, extra].filter(Boolean).join(" · ")}</span>
    </li>
  );
}

export default async function DecisionesPage() {
  const ctx = await lifeCtx();
  const today = todayAR();
  const l = await listDecisions(ctx, today);
  const areas = LIFE_AREAS.map((a) => ({ value: a, label: label(LP.lifeArea, a) }));
  const total = l.due.length + l.open.length + l.waiting.length + l.reviewed.length;

  if (!total) {
    return (
      <div className="mx-auto max-w-4xl">
        <LifeHeader
          active="decisiones"
          title="Decisiones"
          description="Las decisiones importantes de tu vida: pensarlas, decidir y después revisar cómo salieron."
        />
        <Card>
          <EmptyState
            icon={<Compass />}
            title="¿Tenés algo para decidir?"
            description="Anotá la decisión, las opciones con sus pros y contras, qué esperás que pase y qué tan seguro estás. En la fecha que elijas te pregunto cómo salió: así aprendés cómo decidís."
            action={<DecisionSheet areas={areas} />}
          />
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl">
      <LifeHeader
        active="decisiones"
        title="Decisiones"
        description="Las decisiones importantes de tu vida: pensarlas, decidir y después revisar cómo salieron."
        actions={<DecisionSheet areas={areas} />}
      />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          {l.due.length ? (
            <BlockCard icon={<AlarmClock />} title={`Para revisar (${l.due.length})`}>
              <ul className="flex flex-col divide-y divide-border">
                {l.due.map((d) => (
                  <Row key={d.id} d={d} extra={`Elegiste «${d.chosenTitle ?? "?"}» · tocaba revisarla el ${longDay(d.reviewOn as string)}`} />
                ))}
              </ul>
            </BlockCard>
          ) : null}
          {l.open.length ? (
            <BlockCard icon={<Scale />} title={`Pensándolas (${l.open.length})`}>
              <ul className="flex flex-col divide-y divide-border">
                {l.open.map((d) => (
                  <Row key={d.id} d={d} extra={`${d.details.options.length} ${d.details.options.length === 1 ? "opción" : "opciones"}`} />
                ))}
              </ul>
            </BlockCard>
          ) : null}
          {l.waiting.length ? (
            <BlockCard icon={<Hourglass />} title={`Decididas, esperando revisión (${l.waiting.length})`}>
              <ul className="flex flex-col divide-y divide-border">
                {l.waiting.map((d) => (
                  <Row key={d.id} d={d} extra={`«${d.chosenTitle ?? "?"}» · la revisás el ${longDay(d.reviewOn as string)}`} />
                ))}
              </ul>
            </BlockCard>
          ) : null}
          {l.reviewed.length ? (
            <BlockCard icon={<Target />} title={`Revisadas (${l.reviewed.length})`}>
              <ul className="flex flex-col divide-y divide-border">
                {l.reviewed.map((d) => (
                  <Row
                    key={d.id}
                    d={d}
                    extra={`${d.outcomeRating ? OUTCOME_LABEL[d.outcomeRating] : ""}${d.confidence ? ` · estabas ${CONFIDENCE_LABEL[d.confidence]?.toLowerCase()}` : ""}`}
                  />
                ))}
              </ul>
            </BlockCard>
          ) : null}
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <BlockCard icon={<Compass />} title="Cómo decidís">
            {l.calibration.enough ? (
              <div className="flex flex-col gap-2 text-[14px]">
                <p>{l.calibration.insight}</p>
                <p className="text-[13px] text-text-muted">
                  {l.calibration.asExpected} de {l.calibration.n} salieron como esperabas o mejor.
                  {l.calibration.sure ? ` Con mucha seguridad decidiste ${l.calibration.sure}.` : ""}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {l.calibration.sureAvg !== null ? <Badge tone="neutral">Muy seguro → {String(l.calibration.sureAvg).replace(".", ",")}/5</Badge> : null}
                  {l.calibration.unsureAvg !== null ? <Badge tone="neutral">Con dudas → {String(l.calibration.unsureAvg).replace(".", ",")}/5</Badge> : null}
                </div>
              </div>
            ) : (
              <p className="text-[14px] text-text-muted">
                Cuando revises {l.calibration.needed} decisiones te muestro si tu seguridad al decidir se corresponde con cómo salen las cosas. Llevás{" "}
                {l.calibration.n}.
              </p>
            )}
          </BlockCard>
        </div>
      </div>
    </div>
  );
}
