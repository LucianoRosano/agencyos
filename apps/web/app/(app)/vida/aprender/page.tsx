import { daysSince, MISTAKE_CAUSE_LABEL, planProgress, SKILL_LEVELS, SKILL_STATUS_LABEL } from "@agencyos/core/learning";
import { learningOverview } from "@agencyos/modules/life/learning";
import { listGoals } from "@agencyos/modules/life/queries";
import { Badge, BlockCard, Button, Card, Dot, EmptyState, Progress } from "@agencyos/ui";
import { BookOpenCheck, GraduationCap, Sprout, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { SkillSheet } from "@/components/life/learn-forms";
import { LifeHeader, lifeCtx } from "@/components/life/server";

export const metadata = { title: "Aprender" };

const DESCRIPTION = "Lo que estás aprendiendo y lo que estudiás en la Facultad: plan, repaso espaciado, simulacros y errores.";

export default async function AprenderPage() {
  const ctx = await lifeCtx();
  const [o, goals] = await Promise.all([learningOverview(ctx), listGoals(ctx)]);
  const goalOpts = goals.filter((g) => g.status === "active").map((g) => ({ value: g.id, label: g.title }));
  const active = o.skills.filter((s) => s.status !== "done");
  const done = o.skills.filter((s) => s.status === "done");

  return (
    <div className="mx-auto max-w-5xl">
      <LifeHeader active="aprender" title="Aprender" description={DESCRIPTION} actions={<SkillSheet goals={goalOpts} />} />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <Card className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:p-5">
            <BookOpenCheck className="size-6 shrink-0 text-text-muted" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-[17px] font-medium text-text">
                {o.due ? `${o.due} ${o.due === 1 ? "tarjeta para repasar hoy" : "tarjetas para repasar hoy"}` : "Nada para repasar hoy"}
              </p>
              <p className="text-[13px] text-text-muted">
                {o.due ? "De todas tus materias y habilidades. Unos minutos alcanzan." : "Las tarjetas vuelven solas el día que conviene repasarlas."}
              </p>
            </div>
            {o.due ? (
              <Button asChild>
                <Link href="/vida/aprender/repasar">Repasar</Link>
              </Button>
            ) : null}
          </Card>

          <BlockCard icon={<Sprout />} title={`Habilidades (${active.length})`}>
            {active.length ? (
              <ul className="flex flex-col divide-y divide-border">
                {active.map((s) => {
                  const plan = planProgress(s.steps);
                  const since = daysSince(s.lastPracticedOn, o.today);
                  return (
                    <li key={s.id} className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link href={`/vida/aprender/${s.id}`} className="font-medium hover:underline">
                          {s.title}
                        </Link>
                        {s.status === "paused" ? <Badge>{SKILL_STATUS_LABEL.paused}</Badge> : null}
                        {s.due ? <Badge tone="info">{s.due} para hoy</Badge> : null}
                      </div>
                      <Progress value={Math.round((s.level / s.target) * 100)} label={`Nivel de ${s.title}`} />
                      <p className="font-mono text-[12px] text-text-faint">
                        {[
                          `${SKILL_LEVELS[s.level]} → ${SKILL_LEVELS[s.target]}`,
                          plan !== null ? `plan ${plan} %` : null,
                          s.cards ? `${s.cards} tarjetas` : null,
                          since === null
                            ? "sin práctica anotada"
                            : since === 0
                              ? "practicaste hoy"
                              : `hace ${since} ${since === 1 ? "día" : "días"} sin practicar`,
                          s.goalTitle ? `meta: ${s.goalTitle}` : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState
                compact
                icon={<Sprout />}
                title="¿Qué querés aprender?"
                description="Un idioma, programar, electrónica, cocinar. Con tu nivel, hasta dónde querés llegar, un plan, recursos y prácticas reales."
                action={<SkillSheet goals={goalOpts} />}
              />
            )}
            {done.length ? (
              <p className="mt-3 text-[13px] text-text-muted">
                Logradas:{" "}
                {done.map((s, i) => (
                  <span key={s.id}>
                    {i ? ", " : ""}
                    <Link href={`/vida/aprender/${s.id}`} className="hover:underline">
                      {s.title}
                    </Link>
                  </span>
                ))}
              </p>
            ) : null}
          </BlockCard>
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          {o.courses.length ? (
            <BlockCard icon={<GraduationCap />} title="Facultad">
              <ul className="flex flex-col divide-y divide-border">
                {o.courses.map((c) => (
                  <li key={c.id} className="flex min-h-12 items-center gap-2 py-1.5">
                    {c.color ? <Dot color={c.color} /> : null}
                    <Link href={`/facultad/${c.id}`} className="min-w-0 flex-1 truncate text-[14px] hover:underline">
                      {c.name}
                    </Link>
                    <span className="shrink-0 font-mono text-[12px] text-text-faint">
                      {c.cards ? `${c.cards} tarjetas` : "sin tarjetas"}
                      {c.due ? ` · ${c.due} hoy` : ""}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-[13px] text-text-muted">Las unidades, tarjetas, simulacros y errores de cada materia están en su ficha.</p>
            </BlockCard>
          ) : null}
          <BlockCard icon={<TriangleAlert />} title="Errores que se repiten">
            {o.repeated.length ? (
              <ul className="flex flex-col gap-2">
                {o.repeated.slice(0, 6).map((r) => (
                  <li key={`${r.ownerKey}-${r.cause}-${r.unitId}`} className="text-[14px]">
                    <p className="text-text">
                      {MISTAKE_CAUSE_LABEL[r.cause]} ×{r.count} · {r.ownerTitle}
                      {r.unitTitle ? ` · ${r.unitTitle}` : ""}
                    </p>
                    <p className="text-text-muted">{r.advice}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[14px] text-text-muted">
                Ninguno por ahora. Cuando anotes 2 errores del mismo tipo en el mismo tema, aparecen acá con un consejo.
              </p>
            )}
          </BlockCard>
        </div>
      </div>
    </div>
  );
}
