"use client";

import { GRADE_LABEL, GRADES, type Grade, scheduleCard } from "@agencyos/core/learning";
import { Badge, Button, Card, EmptyState, Progress, SectionLabel } from "@agencyos/ui";
import { CircleCheck, Eye, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { answerExamAction, finishExamAction, reviewCardAction, undoReviewAction } from "@/app/(app)/vida/learn-actions";
import { toast } from "@/lib/toast";

type QueueCard = {
  id: string;
  kind: string;
  front: string;
  back: string;
  unitTitle: string | null;
  ownerTitle: string;
  reps: number;
  lapses: number;
  ease: number;
  intervalDays: number;
};

const inDays = (n: number) =>
  n <= 1 ? "mañana" : n < 30 ? `${n} días` : n < 365 ? `${Math.round(n / 30)} ${Math.round(n / 30) === 1 ? "mes" : "meses"}` : "1 año";

function Face({ text }: { text: string }) {
  return <p className="whitespace-pre-wrap break-words text-[17px] leading-relaxed text-text">{text}</p>;
}

/** Sesión de repaso: ves la pregunta, mostrás la respuesta y decís cómo te fue. Cada respuesta se puede deshacer. */
export function ReviewSession({ queue, today, backHref }: { queue: QueueCard[]; today: string; backHref: string }) {
  const [cards] = useState(queue);
  const [i, setI] = useState(0);
  const [shown, setShown] = useState(false);
  const [log, setLog] = useState<{ reviewId: string; grade: Grade }[]>([]);
  const [pending, start] = useTransition();
  const router = useRouter();
  const card = cards[i];

  const grade = (g: Grade) => {
    if (!card) return;
    start(async () => {
      const r = await reviewCardAction(card.id, g);
      if (!r.ok) {
        toast.error(r.error.message);
        return;
      }
      setLog((l) => [...l, { reviewId: r.data.reviewId, grade: g }]);
      setShown(false);
      setI((n) => n + 1);
    });
  };
  const undo = () => {
    const last = log.at(-1);
    if (!last) return;
    start(async () => {
      const r = await undoReviewAction(last.reviewId);
      if (!r.ok) {
        toast.error(r.error.message);
        return;
      }
      setLog((l) => l.slice(0, -1));
      setI((n) => Math.max(0, n - 1));
      setShown(true);
      toast.success("Deshecho");
    });
  };

  useEffect(() => {
    if (!card) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      if (!shown && (e.key === " " || e.key === "Enter")) {
        e.preventDefault();
        setShown(true);
      } else if (shown && ["1", "2", "3", "4"].includes(e.key)) grade(GRADES[Number(e.key) - 1] as Grade);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!cards.length)
    return (
      <EmptyState
        icon={<CircleCheck />}
        title="No hay nada para repasar hoy"
        description="Las tarjetas vuelven solas el día que conviene repasarlas."
        action={
          <Button asChild variant="secondary">
            <Link href={backHref}>Volver</Link>
          </Button>
        }
      />
    );

  if (!card) {
    const ok = log.filter((l) => l.grade !== "again").length;
    return (
      <Card className="flex flex-col items-start gap-3 p-5">
        <SectionLabel>Terminaste</SectionLabel>
        <p className="text-[17px] text-text">
          Repasaste {log.length} {log.length === 1 ? "tarjeta" : "tarjetas"}: {ok} bien y {log.length - ok} para volver a ver mañana.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            onClick={() => {
              router.push(backHref);
              router.refresh();
            }}
          >
            Listo
          </Button>
          {log.length ? (
            <Button variant="ghost" onClick={undo} disabled={pending}>
              <RotateCcw className="size-4" aria-hidden /> Deshacer la última
            </Button>
          ) : null}
        </div>
      </Card>
    );
  }

  const state = { ease: card.ease, intervalDays: card.intervalDays, reps: card.reps, lapses: card.lapses };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <Progress value={Math.round((i / cards.length) * 100)} label="Avance del repaso" className="flex-1" />
        <span className="font-mono text-[13px] text-text-muted">
          {i + 1}/{cards.length}
        </span>
      </div>
      <Card className="flex min-h-64 flex-col gap-4 p-5" aria-live="polite">
        <div className="flex flex-wrap items-center gap-2">
          <Badge>{card.ownerTitle}</Badge>
          {card.unitTitle ? <span className="text-[13px] text-text-muted">{card.unitTitle}</span> : null}
          {card.reps === 0 && card.lapses === 0 ? <Badge tone="info">Nueva</Badge> : null}
          {card.kind === "exercise" ? <Badge tone="neutral">Ejercicio</Badge> : null}
        </div>
        <Face text={card.front} />
        {shown ? (
          <div className="border-t border-border pt-4">
            <SectionLabel className="mb-2">{card.kind === "exercise" ? "Resolución" : "Respuesta"}</SectionLabel>
            <Face text={card.back} />
          </div>
        ) : null}
      </Card>
      {shown ? (
        <fieldset className="grid grid-cols-2 gap-2 md:grid-cols-4">
          <legend className="sr-only">¿Cómo te fue?</legend>
          {GRADES.map((g, n) => (
            <Button
              key={g}
              variant={g === "again" ? "secondary" : g === "good" ? "primary" : "secondary"}
              disabled={pending}
              onClick={() => grade(g)}
              className="h-auto flex-col py-2"
            >
              <span>{GRADE_LABEL[g]}</span>
              <span className="font-mono text-[11px]">
                {inDays(scheduleCard(state, g, today).intervalDays)} · {n + 1}
              </span>
            </Button>
          ))}
        </fieldset>
      ) : (
        <Button onClick={() => setShown(true)} className="w-full md:w-auto md:self-start">
          <Eye className="size-4" aria-hidden /> Mostrar la respuesta
        </Button>
      )}
      {log.length ? (
        <Button variant="ghost" size="sm" onClick={undo} disabled={pending} className="self-start">
          <RotateCcw className="size-4" aria-hidden /> Deshacer la anterior
        </Button>
      ) : null}
    </div>
  );
}

type Question = { id: string; kind: string; front: string; back: string; unitId: string | null; unitTitle: string | null; answer: { correct: boolean } | null };

/** Simulacro: respondés en tu cabeza (o en papel), mirás la respuesta y decís si la sabías. */
export function ExamRunner({ examId, questions, minutes, startedAt }: { examId: string; questions: Question[]; minutes: number | null; startedAt: string }) {
  const [answers, setAnswers] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(questions.filter((q) => q.answer).map((q) => [q.id, q.answer?.correct ?? false])),
  );
  const [shown, setShown] = useState(false);
  const [pending, start] = useTransition();
  const [now, setNow] = useState(() => Date.now());
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);
  const q = questions.find((x) => !(x.id in answers));
  const answered = Object.keys(answers).length;
  const elapsed = Math.max(0, Math.floor((now - Date.parse(startedAt)) / 60000));

  const answer = (correct: boolean) => {
    if (!q) return;
    start(async () => {
      const r = await answerExamAction(examId, q.id, correct);
      if (!r.ok) {
        toast.error(r.error.message);
        return;
      }
      setAnswers((a) => ({ ...a, [q.id]: correct }));
      setShown(false);
    });
  };
  const finish = () =>
    start(async () => {
      const r = await finishExamAction(examId);
      if (!r.ok) {
        toast.error(r.error.message);
        return;
      }
      router.refresh();
    });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <Progress value={Math.round((answered / questions.length) * 100)} label="Avance del simulacro" className="flex-1" />
        <span className="font-mono text-[13px] text-text-muted">
          {answered}/{questions.length}
          {minutes ? ` · ${elapsed}/${minutes} min` : ` · ${elapsed} min`}
        </span>
      </div>
      {minutes && elapsed >= minutes ? <p className="text-[14px] text-warning">Se terminó el tiempo que te diste. Podés seguir o terminar acá.</p> : null}
      {q ? (
        <>
          <Card className="flex min-h-64 flex-col gap-4 p-5" aria-live="polite">
            <div className="flex flex-wrap items-center gap-2">
              <SectionLabel>Pregunta {answered + 1}</SectionLabel>
              {q.unitTitle ? <span className="text-[13px] text-text-muted">{q.unitTitle}</span> : null}
            </div>
            <Face text={q.front} />
            {shown ? (
              <div className="border-t border-border pt-4">
                <SectionLabel className="mb-2">{q.kind === "exercise" ? "Resolución" : "Respuesta"}</SectionLabel>
                <Face text={q.back} />
              </div>
            ) : null}
          </Card>
          {shown ? (
            <div className="grid grid-cols-2 gap-2 md:flex">
              <Button variant="secondary" disabled={pending} onClick={() => answer(false)}>
                No la sabía
              </Button>
              <Button disabled={pending} onClick={() => answer(true)}>
                La sabía
              </Button>
            </div>
          ) : (
            <Button onClick={() => setShown(true)} className="w-full md:w-auto md:self-start">
              <Eye className="size-4" aria-hidden /> Ver la respuesta
            </Button>
          )}
          {answered ? (
            <Button variant="ghost" size="sm" className="self-start" disabled={pending} onClick={finish}>
              Terminar acá
            </Button>
          ) : null}
        </>
      ) : (
        <Card className="flex flex-col items-start gap-3 p-5">
          <p className="text-[17px] text-text">Respondiste todas. Terminá para ver el resultado.</p>
          <Button disabled={pending} onClick={finish}>
            Ver el resultado
          </Button>
        </Card>
      )}
    </div>
  );
}
