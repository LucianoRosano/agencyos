import { formatDate, LP, label, todayAR } from "@agencyos/core";
import type { GoalView } from "@agencyos/modules/life/queries";
import { listGoals } from "@agencyos/modules/life/queries";
import { Badge, BlockCard, Card, EmptyState, Progress, Sparkline } from "@agencyos/ui";
import { CircleCheck, Flag, Target } from "lucide-react";
import Link from "next/link";
import { GoalMenu, GoalStep } from "@/components/life/life-actions";
import { GoalProgressForm, GoalSheet } from "@/components/life/life-forms";
import { AreaChip, LifeHeader, lifeCtx } from "@/components/life/server";

export const metadata = { title: "Metas" };

function GoalCard({ g }: { g: GoalView }) {
  const p = g.progress;
  const hasNumber = g.targetValue !== null;
  const tone = g.status === "done" ? "success" : p.onTrack === false ? "warning" : "gradient";
  const values = (g.history ?? []).map((h) => h.value);
  return (
    <Card className="flex flex-col gap-3 p-4 md:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-1.5">
          <h2 className="text-[17px] font-semibold leading-snug">{g.title}</h2>
          <span className="flex flex-wrap items-center gap-2 text-[12px] text-text-muted">
            <AreaChip area={g.area} />
            <span>{label(LP.goalHorizon, g.horizon)}</span>
            {g.dueDate ? <span>· para el {formatDate(g.dueDate)}</span> : null}
          </span>
        </div>
        {g.status === "done" ? (
          <Badge tone="success">Lograda{g.doneAt ? ` el ${formatDate(g.doneAt.toISOString().slice(0, 10))}` : ""}</Badge>
        ) : g.status === "dropped" ? (
          <Badge tone="neutral">Dejada de lado</Badge>
        ) : p.onTrack === false ? (
          <Badge tone="warning">Atrasada</Badge>
        ) : p.onTrack ? (
          <Badge tone="success">Al día</Badge>
        ) : null}
      </div>
      {g.why ? <p className="text-[14px] italic text-text-muted">«{g.why}»</p> : null}
      {p.pct !== null ? (
        <div className="flex flex-col gap-1.5">
          <Progress value={p.pct * 100} tone={tone} label={`Avance de «${g.title}»: ${Math.round(p.pct * 100)} %`} />
          <p className="text-[13px] text-text-muted">
            {p.text} · {Math.round(p.pct * 100)} %
            {p.expected !== null && g.status === "active" ? ` · a esta altura convendría ir por el ${Math.round(p.expected * 100)} %` : ""}
          </p>
        </div>
      ) : (
        <p className="text-[13px] text-text-muted">{p.text}</p>
      )}
      {hasNumber && values.length > 1 ? <Sparkline values={values} className="h-10 w-full" /> : null}
      {g.steps.length ? (
        <div className="flex flex-col">
          {g.steps.map((s) => (
            <GoalStep key={s.id} goalId={g.id} step={s} />
          ))}
        </div>
      ) : null}
      {hasNumber && g.status === "active" ? <GoalProgressForm id={g.id} unit={g.unit} current={g.currentValue} /> : null}
      {g.habits.length ? (
        <p className="text-[13px] text-text-muted">
          Hábitos que la empujan:{" "}
          {g.habits.map((h, i) => (
            <span key={h.id}>
              {i ? ", " : ""}
              <Link href={`/vida/habitos/${h.id}`} className="text-accent hover:underline">
                {h.name}
              </Link>
            </span>
          ))}
        </p>
      ) : null}
      {g.reviewOn && g.status === "active" ? <p className="text-[12px] text-text-faint">Revisión: {formatDate(g.reviewOn)}</p> : null}
      <GoalMenu
        status={g.status}
        goal={{
          id: g.id,
          title: g.title,
          area: g.area,
          why: g.why,
          horizon: g.horizon,
          dueDate: g.dueDate,
          unit: g.unit,
          startValue: g.startValue,
          targetValue: g.targetValue,
          steps: g.steps.map((s) => ({ text: s.text })),
          reviewOn: g.reviewOn,
        }}
      />
    </Card>
  );
}

export default async function MetasPage() {
  const ctx = await lifeCtx();
  const goals = await listGoals(ctx, todayAR());
  const active = goals.filter((g) => g.status === "active");
  const done = goals.filter((g) => g.status === "done");
  const dropped = goals.filter((g) => g.status === "dropped");
  const late = active.filter((g) => g.progress.onTrack === false).length;

  return (
    <div className="mx-auto max-w-5xl">
      <LifeHeader
        active="metas"
        title="Metas"
        description={
          goals.length
            ? `${active.length} en curso${late ? `, ${late} atrasada${late === 1 ? "" : "s"}` : ""}${done.length ? ` · ${done.length} lograda${done.length === 1 ? "" : "s"}` : ""}.`
            : "Lo que querés lograr: con un número o con pasos."
        }
        actions={<GoalSheet />}
      />
      {!goals.length ? (
        <Card>
          <EmptyState
            icon={<Target />}
            title="Poné tu primera meta"
            description="Pocas y claras: «Bajar a 80 kg para junio», «Juntar USD 5.000», «Terminar el curso de inglés». Con un número ves el avance y si vas al ritmo; con pasos, los vas tildando. Después le sumás hábitos que la empujen."
            action={<GoalSheet />}
          />
        </Card>
      ) : (
        <div className="flex flex-col gap-5">
          {active.length ? (
            <div className="grid gap-4 lg:grid-cols-2">
              {active.map((g) => (
                <GoalCard key={g.id} g={g} />
              ))}
            </div>
          ) : (
            <Card>
              <EmptyState
                icon={<Flag />}
                title="Sin metas en curso"
                description="Las que tenías ya las lograste o las dejaste. ¿Qué sigue?"
                action={<GoalSheet />}
              />
            </Card>
          )}
          {done.length ? (
            <BlockCard icon={<CircleCheck />} title="Logradas">
              <div className="grid gap-4 lg:grid-cols-2">
                {done.map((g) => (
                  <GoalCard key={g.id} g={g} />
                ))}
              </div>
            </BlockCard>
          ) : null}
          {dropped.length ? (
            <BlockCard icon={<Flag />} title="Dejadas de lado">
              <div className="grid gap-4 lg:grid-cols-2">
                {dropped.map((g) => (
                  <GoalCard key={g.id} g={g} />
                ))}
              </div>
            </BlockCard>
          ) : null}
        </div>
      )}
    </div>
  );
}
