import { DomainError, formatDate } from "@agencyos/core";
import { getExam } from "@agencyos/modules/life/learning";
import { Badge, BlockCard, Button, Card, PageHeader, SectionLabel } from "@agencyos/ui";
import { CircleCheck, CircleX } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MistakeSheet } from "@/components/life/learn-forms";
import { ExamRunner } from "@/components/life/review-session";
import { LIFE_ACCENT, lifeCtx } from "@/components/life/server";

export const metadata = { title: "Simulacro" };

export default async function ExamPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await lifeCtx();
  const data = await getExam(ctx, id).catch((e) => {
    if (e instanceof DomainError && e.code === "NOT_FOUND") notFound();
    throw e;
  });
  const { exam, owner, questions } = data;
  const done = exam.status === "done";
  const wrong = questions.filter((q) => q.answer && !q.answer.correct);
  const answered = questions.filter((q) => q.answer);

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        eyebrow={
          <Link href={owner.href} className="hover:text-text">
            ← {owner.title}
          </Link>
        }
        title="Simulacro"
        description={`${questions.length} preguntas de tus tarjetas · ${formatDate(exam.createdAt.toISOString().slice(0, 10))}`}
        accent={LIFE_ACCENT}
      />
      {done ? (
        <div className="flex flex-col gap-5">
          <Card className="flex flex-col gap-2 p-5">
            <SectionLabel>Resultado</SectionLabel>
            <p className="font-mono text-[40px] leading-none text-text">{exam.score} %</p>
            <p className="text-[14px] text-text-muted">
              {answered.length - wrong.length} de {answered.length} respondidas bien
              {answered.length < questions.length ? ` (dejaste ${questions.length - answered.length} sin responder)` : ""}. Lo que no sabías vuelve a repaso
              mañana.
            </p>
          </Card>
          {wrong.length ? (
            <BlockCard icon={<CircleX />} title={`Para repasar (${wrong.length})`}>
              <ul className="flex flex-col divide-y divide-border">
                {wrong.map((q) => (
                  <li key={q.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                    <p className="whitespace-pre-wrap break-words text-[14px] text-text">{q.front}</p>
                    <p className="whitespace-pre-wrap break-words text-[13px] text-text-muted">→ {q.back}</p>
                    <div className="flex flex-wrap items-center gap-2">
                      {q.unitTitle ? <Badge>{q.unitTitle}</Badge> : null}
                      <MistakeSheet
                        owner={owner.key}
                        units={[]}
                        cardId={q.id}
                        source="exam"
                        defaultWhat={q.front.length > 200 ? `${q.front.slice(0, 200)}…` : q.front}
                        trigger={
                          <Button variant="ghost" size="sm">
                            Anotar por qué
                          </Button>
                        }
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </BlockCard>
          ) : (
            <Card className="flex items-center gap-3 p-5">
              <CircleCheck className="size-6 text-success" aria-hidden />
              <p className="text-[15px] text-text">Todas bien.</p>
            </Card>
          )}
          <Button asChild variant="secondary" className="self-start">
            <Link href={owner.href}>Volver a {owner.title}</Link>
          </Button>
        </div>
      ) : (
        <ExamRunner examId={exam.id} questions={questions} minutes={exam.minutes} startedAt={exam.createdAt.toISOString()} />
      )}
    </div>
  );
}
