import { formatDate } from "@agencyos/core";
import { MISTAKE_CAUSE_LABEL, type MistakeCause, UNIT_STATUS_LABEL } from "@agencyos/core/learning";
import type { OwnerStudy } from "@agencyos/modules/life/learning";
import { Badge, BlockCard, Button, EmptyState } from "@agencyos/ui";
import { BookOpenCheck, Brain, ClipboardCheck, Layers, Lightbulb, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { CardActions, CardSheet, ExamSheet, ExamTrash, MistakeActions, MistakeSheet, UnitActions, UnitsSheet } from "./learn-forms";

const UNIT_TONE = { pending: "neutral", studying: "info", done: "success" } as const;

/**
 * Estudio de una materia o una habilidad: qué repasar, unidades, tarjetas, simulacros y errores.
 * Lo mismo en Facultad y en Aprender, para no tener dos sistemas.
 */
export function StudyPanel({ s }: { s: OwnerStudy }) {
  const owner = s.owner.key;
  const units = s.units.map((u) => ({ value: u.id, label: u.title }));
  const active = s.cards.filter((c) => !c.suspended).length;
  const repasar = `/vida/aprender/repasar?de=${encodeURIComponent(owner)}`;
  return (
    <div className="flex flex-col gap-5">
      <BlockCard
        icon={<Brain />}
        title="Estudiar"
        action={
          <div className="flex flex-wrap gap-2">
            {s.due ? (
              <Button asChild size="sm">
                <Link href={repasar}>Repasar {s.due}</Link>
              </Button>
            ) : null}
            <ExamSheet owner={owner} units={units} cards={active} />
          </div>
        }
      >
        {s.tips.length ? (
          <ul className="flex flex-col gap-2">
            {s.tips.map((t) => (
              <li key={t.text} className="flex gap-2 text-[14px]">
                <Lightbulb className="mt-0.5 size-4 shrink-0 text-text-muted" aria-hidden />
                <span>{t.text}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[14px] text-text-muted">
            {s.cards.length
              ? "Al día: no hay nada para repasar hoy."
              : "Sumá unidades y tarjetas: el repaso se arma solo, con más tiempo entre repasos a medida que te las sabés."}
          </p>
        )}
        <p className="mt-3 font-mono text-[12px] text-text-faint">
          {s.cards.length} {s.cards.length === 1 ? "tarjeta" : "tarjetas"}
          {s.retention.pct !== null
            ? ` · acertás ${s.retention.pct} % (últimos 30 días, ${s.retention.n} respuestas)`
            : s.retention.n
              ? ` · ${s.retention.n} de 10 respuestas para medir cuánto acertás`
              : ""}
          {s.owner.nextExam ? ` · ${s.owner.nextExam.title} el ${formatDate(s.owner.nextExam.date)}: los repasos quedan antes` : ""}
        </p>
      </BlockCard>

      <BlockCard icon={<Layers />} title={`Unidades (${s.units.length})`} action={<UnitsSheet owner={owner} hasUnits={s.units.length > 0} />}>
        {s.units.length ? (
          <ul className="flex flex-col divide-y divide-border">
            {s.units.map((u) => (
              <li key={u.id} className="flex min-h-12 items-center gap-3 py-1.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] text-text">{u.title}</p>
                  <p className="font-mono text-[12px] text-text-faint">
                    {u.cards} {u.cards === 1 ? "tarjeta" : "tarjetas"}
                    {u.due ? ` · ${u.due} para hoy` : ""}
                  </p>
                </div>
                <Badge tone={UNIT_TONE[u.status as keyof typeof UNIT_TONE] ?? "neutral"}>
                  {UNIT_STATUS_LABEL[u.status as keyof typeof UNIT_STATUS_LABEL] ?? u.status}
                </Badge>
                <UnitActions unit={u} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[14px] text-text-muted">Partí el temario en unidades para saber qué te falta y dónde te cuesta más.</p>
        )}
      </BlockCard>

      <BlockCard icon={<BookOpenCheck />} title={`Tarjetas (${s.cards.length})`} action={<CardSheet owner={owner} units={units} />}>
        {s.cards.length ? (
          <details>
            <summary className="flex min-h-11 cursor-pointer items-center text-[14px] text-text-muted">Ver todas</summary>
            <ul className="mt-1 flex flex-col divide-y divide-border">
              {s.cards.map((c) => (
                <li key={c.id} className="flex min-h-12 items-start gap-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className={`line-clamp-2 break-words text-[14px] ${c.suspended ? "text-text-faint" : "text-text"}`}>{c.front}</p>
                    <p className="font-mono text-[12px] text-text-faint">
                      {[
                        c.unitTitle,
                        c.suspended ? "no se repasa" : c.dueOn <= s.today ? "para hoy" : `próximo repaso ${formatDate(c.dueOn)}`,
                        c.weak ? "te cuesta" : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <CardActions owner={owner} units={units} card={c} />
                </li>
              ))}
            </ul>
          </details>
        ) : (
          <EmptyState
            compact
            icon={<BookOpenCheck />}
            title="Sin tarjetas"
            description="Una pregunta que te podrían tomar y su respuesta, o un ejercicio con su resolución. Las repasás acá y en los simulacros."
          />
        )}
      </BlockCard>

      {s.exams.length ? (
        <BlockCard icon={<ClipboardCheck />} title="Simulacros">
          <ul className="flex flex-col divide-y divide-border">
            {s.exams.map((e) => (
              <li key={e.id} className="flex min-h-12 items-center gap-3 py-1.5">
                <Link href={`/vida/aprender/simulacros/${e.id}`} className="min-w-0 flex-1 text-[14px] hover:underline">
                  {formatDate(e.createdAt.toISOString().slice(0, 10))} · {e.cardIds.length} preguntas
                </Link>
                {e.status === "done" ? (
                  <Badge tone={(e.score ?? 0) >= 70 ? "success" : (e.score ?? 0) >= 50 ? "warning" : "danger"}>{e.score} %</Badge>
                ) : (
                  <Badge tone="info">A medias</Badge>
                )}
                <ExamTrash id={e.id} />
              </li>
            ))}
          </ul>
        </BlockCard>
      ) : null}

      <BlockCard icon={<TriangleAlert />} title="Errores" action={<MistakeSheet owner={owner} units={units} />}>
        {s.repeated.length ? (
          <ul className="mb-3 flex flex-col gap-2">
            {s.repeated.map((r) => (
              <li key={`${r.cause}-${r.unitId}`} className="rounded-md border border-warning/30 bg-warning-soft p-3 text-[14px]">
                <p className="font-medium text-text">
                  Se repite: {MISTAKE_CAUSE_LABEL[r.cause]} ×{r.count}
                  {r.unitTitle ? ` en «${r.unitTitle}»` : ""}
                </p>
                <p className="text-text-muted">{r.advice}</p>
              </li>
            ))}
          </ul>
        ) : null}
        {s.mistakes.length ? (
          <ul className="flex flex-col divide-y divide-border">
            {s.mistakes.slice(0, 30).map((m) => (
              <li key={m.id} className="flex min-h-12 items-start gap-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className={`break-words text-[14px] ${m.resolvedAt ? "text-text-faint line-through" : "text-text"}`}>{m.what}</p>
                  <p className="font-mono text-[12px] text-text-faint">
                    {[formatDate(m.occurredOn), MISTAKE_CAUSE_LABEL[m.cause as MistakeCause], m.unitTitle].filter(Boolean).join(" · ")}
                  </p>
                  {m.fix ? <p className="text-[13px] text-text-muted">→ {m.fix}</p> : null}
                </div>
                <MistakeActions id={m.id} resolved={!!m.resolvedAt} what={m.what} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[14px] text-text-muted">
            Anotá qué te salió mal en parciales, ejercicios o simulacros y por qué. Si un tipo de error se repite, te aviso.
          </p>
        )}
      </BlockCard>
    </div>
  );
}
