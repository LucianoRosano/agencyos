import { DomainError } from "@agencyos/core";
import { daysSince, planProgress, SKILL_LEVELS, SKILL_STATUS_LABEL } from "@agencyos/core/learning";
import { getSkill, ownerStudy } from "@agencyos/modules/life/learning";
import { projectOptions } from "@agencyos/modules/projects/queries";
import { Badge, BlockCard, Card, PageHeader, Progress, SectionLabel } from "@agencyos/ui";
import { Hammer, Library, ListChecks } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AddStepForm, PracticeSheet, ResourceRow, ResourceSheet, SkillMenu, StepToggle } from "@/components/life/learn-forms";
import { LIFE_ACCENT, lifeCtx } from "@/components/life/server";
import { StudyPanel } from "@/components/life/study-panel";
import { TaskRow } from "@/components/tasks/task-row";

export const metadata = { title: "Habilidad" };

export default async function SkillPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await lifeCtx();
  const data = await getSkill(ctx, id).catch((e) => {
    if (e instanceof DomainError && e.code === "NOT_FOUND") notFound();
    throw e;
  });
  const [study, projects] = await Promise.all([ownerStudy(ctx, { courseId: null, skillId: id }), projectOptions(ctx)]);
  const s = data.skill;
  const plan = planProgress(s.steps);
  const since = daysSince(s.lastPracticedOn, study.today);
  const goals = data.goals.map((g) => ({ value: g.id, label: g.title }));
  const values = { id: s.id, title: s.title, why: s.why, level: s.level, target: s.target, goalId: s.goalId };

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow={
          <span className="flex flex-wrap items-center gap-2">
            <Link href="/vida/aprender" className="hover:text-text">
              Vida · Aprender
            </Link>
            <span aria-hidden>·</span>
            <span>{SKILL_STATUS_LABEL[s.status as keyof typeof SKILL_STATUS_LABEL]}</span>
          </span>
        }
        title={s.title}
        description={s.why ?? undefined}
        accent={LIFE_ACCENT}
        actions={<SkillMenu skill={values} status={s.status} goals={goals} />}
      />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0">
          <StudyPanel s={study} />
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <Card className="p-4 md:p-5">
            <SectionLabel className="mb-3">Nivel</SectionLabel>
            <p className="text-[15px] text-text">
              {SKILL_LEVELS[s.level]} <span className="text-text-muted">→ {SKILL_LEVELS[s.target]}</span>
            </p>
            <Progress value={Math.round((s.level / s.target) * 100)} label="Nivel" className="mt-2" />
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[14px]">
              <dt className="text-text-muted">Última práctica</dt>
              <dd>{since === null ? "Sin anotar" : since === 0 ? "Hoy" : `Hace ${since} ${since === 1 ? "día" : "días"}`}</dd>
              <dt className="text-text-muted">Meta</dt>
              <dd className="min-w-0 break-words">
                {data.goal ? (
                  <Link href="/vida/metas" className="hover:underline">
                    {data.goal.title}
                  </Link>
                ) : (
                  "—"
                )}
              </dd>
            </dl>
            {since !== null && since >= 14 && s.status === "active" ? (
              <p className="mt-3 text-[13px] text-warning">Hace {since} días que no la practicás. ¿La pausás o le hacés un lugar esta semana?</p>
            ) : null}
          </Card>

          <BlockCard icon={<ListChecks />} title={plan === null ? "Plan" : `Plan · ${plan} %`}>
            {s.steps.length ? (
              <ul className="flex flex-col">
                {s.steps.map((st) => (
                  <StepToggle key={st.id} skillId={s.id} step={st} />
                ))}
              </ul>
            ) : (
              <p className="text-[14px] text-text-muted">Partilo en pasos chicos y concretos.</p>
            )}
            <AddStepForm skillId={s.id} />
          </BlockCard>

          <BlockCard icon={<Library />} title="Recursos" action={<ResourceSheet skillId={s.id} />}>
            {s.resources.length ? (
              <ul className="flex flex-col">
                {s.resources.map((r) => (
                  <ResourceRow key={r.id} skillId={s.id} r={r} />
                ))}
              </ul>
            ) : (
              <p className="text-[14px] text-text-muted">Cursos, libros, videos o artículos que vas a usar.</p>
            )}
          </BlockCard>

          <BlockCard
            icon={<Hammer />}
            title="Práctica"
            action={<PracticeSheet skillId={s.id} skillTitle={s.title} projects={projects.map((p) => ({ value: p.id, label: p.name }))} />}
          >
            {data.practice.length ? (
              <ul className="overflow-hidden rounded-[var(--radius-card)] border border-border">
                {data.practice.map((t) => (
                  <TaskRow key={t.id} task={t} />
                ))}
              </ul>
            ) : (
              <p className="text-[14px] text-text-muted">Se aprende haciendo: sumá un proyecto práctico como tarea real.</p>
            )}
            {s.status === "done" ? (
              <p className="mt-3">
                <Badge tone="success">Lograda</Badge>
              </p>
            ) : null}
          </BlockCard>
        </div>
      </div>
    </div>
  );
}
