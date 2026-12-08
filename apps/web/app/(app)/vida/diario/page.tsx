import { todayAR } from "@agencyos/core";
import { JOURNAL_KIND_LABEL, JOURNAL_KINDS, type JournalKind } from "@agencyos/core/lifejournal";
import { journalStats, listEntries, patterns, promptsFor } from "@agencyos/modules/life/journal";
import { Badge, BlockCard, Button, Card, EmptyState, HBars, Progress, Sparkline } from "@agencyos/ui";
import { BookOpen, Feather, Flame, Search, Sparkles } from "lucide-react";
import Link from "next/link";
import { EntryActions, EntrySheet } from "@/components/life/journal-forms";
import { LifeHeader, lifeCtx, longDay } from "@/components/life/server";

export const metadata = { title: "Diario" };

const WEEKDAY = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const MOOD_WORD: Record<number, string> = { 1: "muy mal", 2: "mal", 3: "normal", 4: "bien", 5: "muy bien" };
const n1 = (x: number) => String(x).replace(".", ",");

export default async function DiarioPage({ searchParams }: { searchParams: Promise<{ q?: string; tag?: string }> }) {
  const sp = await searchParams;
  const ctx = await lifeCtx();
  const today = todayAR();
  const q = sp.q?.slice(0, 100) ?? "";
  const tag = sp.tag?.slice(0, 30) ?? "";
  const [entries, stats, p] = await Promise.all([listEntries(ctx, { q, tag, limit: 120 }), journalStats(ctx, today), patterns(ctx, today)]);
  const prompts = promptsFor(today);
  const kinds = JOURNAL_KINDS.map((k) => ({ value: k, label: JOURNAL_KIND_LABEL[k] }));
  const filtering = Boolean(q || tag);
  const months = [...new Set(entries.map((e) => e.day.slice(0, 7)))];
  const monthTitle = (ym: string) =>
    new Intl.DateTimeFormat("es-AR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${ym}-15T12:00:00Z`));
  // Ánimo por semana (promedio) para ver la tendencia sin el ruido de cada día
  const weekly: number[] = [];
  for (let i = 0; i < p.series.length; i += 7) {
    const xs = p.series
      .slice(i, i + 7)
      .map((s) => s.mood)
      .filter((m): m is number => m !== null);
    if (xs.length) weekly.push(xs.reduce((a, b) => a + b, 0) / xs.length);
  }

  if (!entries.length && !filtering) {
    return (
      <div className="mx-auto max-w-4xl">
        <LifeHeader active="diario" title="Diario" description="Lo que pensás y sentís. Queda cifrado y solo lo ves vos." />
        <Card>
          <EmptyState
            icon={<Feather />}
            title="Empezá con una línea"
            description={`No hace falta escribir mucho. Si no sabés por dónde arrancar, la pregunta de hoy: «${prompts.reflection}»`}
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <EntrySheet day={today} prompts={prompts} kinds={kinds} defaultKind="reflection" />
              </div>
            }
          />
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl">
      <LifeHeader
        active="diario"
        title="Diario"
        description="Lo que pensás y sentís. Queda cifrado y solo lo ves vos."
        actions={<EntrySheet day={today} prompts={prompts} kinds={kinds} />}
      />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <Card className="p-4 md:p-5">
            <p className="mb-1 flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.14em] text-text-faint">
              <Sparkles className="size-3.5" aria-hidden />
              Pregunta de hoy
            </p>
            <p className="mb-3 text-[17px] leading-snug">{prompts.reflection}</p>
            <div className="flex flex-wrap gap-2">
              <EntrySheet day={today} prompts={prompts} kinds={kinds} defaultKind="reflection" trigger={<Button size="sm">Responder</Button>} />
              <EntrySheet
                day={today}
                prompts={prompts}
                kinds={kinds}
                defaultKind="gratitude"
                trigger={
                  <Button size="sm" variant="secondary">
                    Tres cosas que agradezco
                  </Button>
                }
              />
              <EntrySheet
                day={today}
                prompts={prompts}
                kinds={kinds}
                defaultKind="lesson"
                trigger={
                  <Button size="sm" variant="secondary">
                    Algo que aprendí
                  </Button>
                }
              />
            </div>
          </Card>

          <form role="search" aria-label="Búsqueda en el diario" className="flex gap-2">
            <label htmlFor="diario-q" className="sr-only">
              Buscar en el diario
            </label>
            <input
              id="diario-q"
              name="q"
              defaultValue={q}
              placeholder="Buscar en lo que escribiste"
              className="h-11 min-w-0 flex-1 rounded-[var(--radius-control)] border border-border bg-bg-elevated px-3 text-base text-text placeholder:text-text-faint md:h-10 md:text-sm"
            />
            {tag ? <input type="hidden" name="tag" value={tag} /> : null}
            <Button type="submit" variant="secondary" aria-label="Buscar" className="h-11 md:h-10">
              <Search className="size-4" aria-hidden />
            </Button>
          </form>
          {stats.tags.length ? (
            <nav aria-label="Etiquetas" className="-mt-2 flex flex-wrap gap-1.5 text-[13px]">
              {stats.tags.map((t) => (
                <Link
                  key={t.tag}
                  href={tag === t.tag ? "/vida/diario" : `/vida/diario?tag=${encodeURIComponent(t.tag)}`}
                  aria-current={tag === t.tag ? "true" : undefined}
                  className="inline-flex min-h-9 items-center rounded-full border border-border px-3 hover:bg-surface-2 aria-[current=true]:border-accent aria-[current=true]:bg-accent-soft"
                >
                  #{t.tag} <span className="ml-1 text-text-muted">{t.n}</span>
                </Link>
              ))}
            </nav>
          ) : null}
          {filtering ? (
            <p className="text-[13px] text-text-muted">
              {entries.length} {entries.length === 1 ? "entrada" : "entradas"}
              {q ? ` con «${q}»` : ""}
              {tag ? ` con #${tag}` : ""}.{" "}
              <Link href="/vida/diario" className="text-accent hover:underline">
                Ver todo
              </Link>
            </p>
          ) : null}

          {months.map((m) => (
            <BlockCard key={m} icon={<BookOpen />} title={<span className="first-letter:uppercase">{monthTitle(m)}</span>}>
              <ul className="flex flex-col divide-y divide-border">
                {entries
                  .filter((e) => e.day.startsWith(m))
                  .map((e) => (
                    <li key={e.id} className="flex flex-col gap-1.5 py-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 text-[13px]">
                          <span className="font-medium first-letter:uppercase">{longDay(e.day)}</span>
                          <Badge tone="neutral">{JOURNAL_KIND_LABEL[e.kind as JournalKind] ?? e.kind}</Badge>
                          {e.mood ? <Badge tone={e.mood >= 4 ? "success" : e.mood <= 2 ? "warning" : "neutral"}>Ánimo {e.mood}/5</Badge> : null}
                          {e.energy ? <Badge tone="neutral">Energía {e.energy}/5</Badge> : null}
                        </div>
                        <EntryActions entry={e} prompts={prompts} kinds={kinds} />
                      </div>
                      {e.prompt ? <p className="text-[13px] italic text-text-muted">{e.prompt}</p> : null}
                      <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">{e.body}</p>
                      {e.tags.length ? <p className="text-[12px] text-text-muted">{e.tags.map((t) => `#${t}`).join(" ")}</p> : null}
                    </li>
                  ))}
              </ul>
            </BlockCard>
          ))}
          {filtering && !entries.length ? (
            <Card>
              <EmptyState icon={<Search />} title="Nada con esa búsqueda" description="Probá con otra palabra o mirá todas tus entradas." />
            </Card>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <Card className="p-4 md:p-5">
            <div className="flex items-center gap-3">
              <Flame className="size-5 text-accent" aria-hidden />
              <div>
                <p className="font-medium">
                  {stats.streak ? `${stats.streak} ${stats.streak === 1 ? "día seguido" : "días seguidos"}` : "Sin racha por ahora"}
                </p>
                <p className="text-[13px] text-text-muted">
                  Escribiste {stats.last30} de los últimos 30 días{stats.writtenToday ? ", hoy incluido" : ""}. No es una competencia: sirve para que los
                  patrones tengan datos.
                </p>
              </div>
            </div>
          </Card>

          <BlockCard icon={<Sparkles />} title="Patrones">
            {p.enough ? (
              <div className="flex flex-col gap-4">
                <p className="text-[13px] text-text-muted">
                  Últimos 90 días · {p.n} con ánimo anotado (del diario o de cómo calificaste el día). Ánimo promedio {n1(p.moodAvg ?? 0)}
                  {p.moodAvg ? ` (${MOOD_WORD[Math.round(p.moodAvg)]})` : ""}. Son asociaciones, no causas.
                </p>
                {weekly.length >= 2 ? (
                  <div>
                    <p className="mb-1 text-[12px] text-text-muted">Ánimo por semana</p>
                    <Sparkline values={weekly} />
                  </div>
                ) : null}
                <ul className="flex flex-col gap-2 text-[14px]">
                  {p.insights.map((t) => (
                    <li key={t} className="rounded-md border border-border p-3">
                      {t}
                    </li>
                  ))}
                </ul>
                {p.byWeekday.length >= 3 ? (
                  <div>
                    <p className="mb-2 text-[12px] text-text-muted">Ánimo promedio por día de la semana</p>
                    <HBars data={p.byWeekday.map((w) => ({ label: WEEKDAY[w.weekday] as string, value: w.avg, display: n1(w.avg) }))} />
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <p className="text-[14px]">
                  Con {p.needed} días con ánimo anotado te muestro patrones (qué hábitos, etiquetas o días se asocian con cómo te sentís). Tenés {p.n}.
                </p>
                <Progress value={(p.n / p.needed) * 100} label={`Días con ánimo anotado: ${p.n} de ${p.needed}`} />
                <p className="text-[12px] text-text-faint">Cuenta el ánimo del diario y la nota con la que cerrás el día en Mi día.</p>
              </div>
            )}
          </BlockCard>

          {p.weeks.length ? (
            <BlockCard icon={<BookOpen />} title="Tus semanas">
              <ul className="flex flex-col divide-y divide-border text-[13px]">
                {p.weeks.map((w) => (
                  <li key={w.week} className="flex items-center justify-between gap-3 py-2">
                    <Link href={`/vida/semana?semana=${w.week}`} className="hover:underline">
                      Semana {w.week.slice(6)} · {w.week.slice(0, 4)}
                    </Link>
                    <span className="text-text-muted">
                      {w.energy ? `Energía ${w.energy}/5` : ""}
                      {w.energy && w.balance ? " · " : ""}
                      {w.balance ? `Equilibrio ${w.balance}/5` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </BlockCard>
          ) : null}
        </div>
      </div>
    </div>
  );
}
