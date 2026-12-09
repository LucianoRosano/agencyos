import { CHALLENGES, LESSON_TOPICS, LESSONS, LEVEL_LABEL } from "@agencyos/core/trading/academy";
import { listReplays } from "@agencyos/modules/trading/queries";
import { Badge, BlockCard } from "@agencyos/ui";
import { BookOpen, GraduationCap, Trophy } from "lucide-react";
import Link from "next/link";
import { Stat } from "@/components/trading/bits";
import { fmtNum } from "@/components/trading/fmt";
import { TradingHeader } from "@/components/trading/header";
import { tradingCtx } from "@/components/trading/server";

export const metadata = { title: "Academia de trading" };

type Res = { challenge?: { key: string; passed: boolean } | null } | null;

export default async function AcademyPage() {
  const ctx = await tradingCtx();
  const replays = await listReplays(ctx);
  const done = replays.filter((r) => r.status === "terminada");
  const tries = new Map<string, { n: number; passed: number }>();
  for (const r of done) {
    const c = (r.result as Res)?.challenge;
    if (!c) continue;
    const cur = tries.get(c.key) ?? { n: 0, passed: 0 };
    tries.set(c.key, { n: cur.n + 1, passed: cur.passed + (c.passed ? 1 : 0) });
  }
  const passedKinds = [...tries.values()].filter((t) => t.passed > 0).length;
  return (
    <div className="mx-auto max-w-[1400px]">
      <TradingHeader
        active="academia"
        title="Academia"
        description="Conceptos para aprender y desafíos para practicar en el repaso del pasado. Es educación: nada de esto es una recomendación de operar."
      />
      <div className="mb-4 grid grid-cols-2 gap-3 rounded-[var(--radius-card)] border border-border bg-surface p-4 sm:grid-cols-4">
        <Stat label="Repasos terminados" value={fmtNum(done.length, 0)} />
        <Stat
          label="Con desafío"
          value={fmtNum(
            [...tries.values()].reduce((s, t) => s + t.n, 0),
            0,
          )}
        />
        <Stat label="Desafíos cumplidos" value={`${fmtNum(passedKinds, 0)} de ${fmtNum(CHALLENGES.length, 0)}`} />
        <Stat label="Conceptos" value={fmtNum(LESSONS.length, 0)} />
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
        <BlockCard icon={<Trophy />} title="Desafíos">
          <ul className="flex flex-col gap-3">
            {CHALLENGES.map((c) => {
              const t = tries.get(c.key);
              return (
                <li key={c.key} className="flex flex-col gap-2 rounded-[var(--radius-control)] border border-border p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-text">{c.name}</span>
                    <Badge tone="accent">{LEVEL_LABEL[c.level]}</Badge>
                    {t ? (
                      <Badge tone={t.passed ? "success" : "warning"}>
                        {t.passed ? `Cumplido ${t.passed} de ${t.n}` : `${t.n} ${t.n === 1 ? "intento" : "intentos"}`}
                      </Badge>
                    ) : null}
                  </div>
                  <p className="text-[13px] text-text">{c.goal}</p>
                  <ul className="list-disc pl-5 text-[13px] text-text-muted">
                    {c.rules.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                  <div className="flex flex-wrap items-center gap-3 text-[13px]">
                    <span className="text-text-muted">Temporalidades sugeridas: {c.tfs.join(", ")}</span>
                    <Link href={`/trading/repaso?desafio=${c.key}`} className="ml-auto inline-flex min-h-11 items-center font-medium text-accent underline">
                      Practicar este desafío
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        </BlockCard>
        <BlockCard icon={<BookOpen />} title="Conceptos">
          <div className="flex flex-col gap-4">
            {LESSON_TOPICS.map((topic) => {
              const items = LESSONS.filter((l) => l.topic === topic);
              if (!items.length) return null;
              return (
                <section key={topic} aria-label={topic}>
                  <h3 className="mb-2 font-mono text-[11px] uppercase tracking-[0.12em] text-text-muted">{topic}</h3>
                  <ul className="flex flex-col gap-2">
                    {items.map((l) => (
                      <li key={l.key}>
                        <details className="rounded-[var(--radius-control)] border border-border">
                          <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-2 px-3 py-2 text-[14px] text-text">
                            <GraduationCap className="size-4 text-text-muted" aria-hidden />
                            <span className="min-w-0 flex-1">{l.title}</span>
                            <Badge tone="neutral">{LEVEL_LABEL[l.level]}</Badge>
                          </summary>
                          <div className="flex flex-col gap-2 px-3 pb-3 text-[13px] leading-relaxed text-text-muted">
                            {l.body.map((p) => (
                              <p key={p}>{p}</p>
                            ))}
                            {l.practice ? <p className="text-text">Para practicar: {l.practice}</p> : null}
                          </div>
                        </details>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        </BlockCard>
      </div>
    </div>
  );
}
