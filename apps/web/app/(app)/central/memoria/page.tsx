import { formatDate } from "@agencyos/core";
import { listMemory, MEMORY_SCOPE_HINT, MEMORY_SCOPE_LABEL, MEMORY_SCOPES, type MemoryScope } from "@agencyos/modules/agency/memory";
import { departmentName } from "@agencyos/modules/agency/missions";
import { AGENCY_AGENTS, agencyAgent, DEPARTMENTS } from "@agencyos/modules/agency/registry";
import { Badge, Button, Card, EmptyState, Input } from "@agencyos/ui";
import { BookMarked, Pin, Search } from "lucide-react";
import Link from "next/link";
import { MemoryActions, MemorySheet } from "@/components/central/forms";
import { CentralHeader, centralCtx } from "@/components/central/server";
import { projectOpts, ventureOpts } from "@/lib/options";

export const metadata = { title: "Memoria" };

const SOURCE: Record<string, string> = { user: "Cargado por vos", agent: "Lo guardó un agente", mission: "De una misión" };

export default async function MemoriaPage({ searchParams }: { searchParams: Promise<{ alcance?: string; q?: string; id?: string }> }) {
  const sp = await searchParams;
  const ctx = await centralCtx();
  const scope = (MEMORY_SCOPES as readonly string[]).includes(sp.alcance ?? "") ? (sp.alcance as MemoryScope) : undefined;
  const q = sp.q?.trim().slice(0, 100) || undefined;
  const [mem, projects, ventures] = await Promise.all([listMemory(ctx, { scope, q }), projectOpts(ctx), ventureOpts(ctx)]);
  const scopes = MEMORY_SCOPES.filter((s) => s !== "personal" || mem.canSeePersonal).map((s) => ({
    value: s,
    label: MEMORY_SCOPE_LABEL[s],
    hint: MEMORY_SCOPE_HINT[s],
  }));
  const departments = DEPARTMENTS.map((d) => ({ value: d.key, label: d.name }));
  const agents = AGENCY_AGENTS.map((a) => ({ value: a.key, label: a.name }));
  const projectNames = [...new Set([...ventures.map((v) => v.label), ...projects.map((p) => p.label)])];
  const total = Object.values(mem.counts).reduce((s, n) => s + (n ?? 0), 0);
  const sheet = <MemorySheet scopes={scopes} departments={departments} agents={agents} projects={projectNames} />;
  const href = (s?: string) => {
    const p = new URLSearchParams();
    if (s) p.set("alcance", s);
    if (q) p.set("q", q);
    const qs = p.toString();
    return `/central/memoria${qs ? `?${qs}` : ""}`;
  };

  return (
    <div className="mx-auto max-w-5xl">
      <CentralHeader
        active="memoria"
        title="Memoria"
        description="Lo que la Central y los agentes tienen que saber: reglas, preferencias y datos que no cambian seguido. La compartida entra al Cerebro; la personal no."
        actions={sheet}
      />
      <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <nav aria-label="Alcance" className="flex flex-wrap gap-1.5">
          <Link
            href={href()}
            aria-current={!scope ? "page" : undefined}
            className={`inline-flex min-h-9 items-center rounded-full border px-3 text-[13px] ${!scope ? "border-accent bg-accent-soft" : "border-border text-text-muted hover:text-text"}`}
          >
            Todo · {total}
          </Link>
          {scopes.map((s) => (
            <Link
              key={s.value}
              href={href(s.value)}
              aria-current={scope === s.value ? "page" : undefined}
              className={`inline-flex min-h-9 items-center rounded-full border px-3 text-[13px] ${scope === s.value ? "border-accent bg-accent-soft" : "border-border text-text-muted hover:text-text"}`}
            >
              {s.label} · {mem.counts[s.value as MemoryScope] ?? 0}
            </Link>
          ))}
        </nav>
        <form action="/central/memoria" className="flex gap-2" role="search">
          {scope ? <input type="hidden" name="alcance" value={scope} /> : null}
          <label htmlFor="memq" className="sr-only">
            Buscar en la memoria
          </label>
          <Input id="memq" name="q" defaultValue={q ?? ""} placeholder="Buscar…" className="text-base md:w-56 md:text-sm" />
          <Button type="submit" variant="secondary" size="icon" aria-label="Buscar">
            <Search className="size-4" aria-hidden />
          </Button>
        </form>
      </div>

      {mem.rows.length ? (
        <div className="grid gap-3 md:grid-cols-2 [&>*]:min-w-0">
          {mem.rows.map((m) => (
            <Card key={m.id} id={m.id} className={`flex flex-col gap-2 p-4 ${sp.id === m.id ? "ring-2 ring-accent" : ""}`}>
              <div className="flex flex-wrap items-center gap-2">
                {m.pinned ? <Pin className="size-3.5 text-accent" aria-label="Fijado" /> : null}
                <Badge tone={m.scope === "personal" ? "accent" : m.scope === "task" ? "warning" : "neutral"}>
                  {MEMORY_SCOPE_LABEL[m.scope as MemoryScope] ?? m.scope}
                </Badge>
                {m.scopeRef ? (
                  <span className="text-[12px] text-text-muted">
                    {m.scope === "department" ? departmentName(m.scopeRef) : m.scope === "agent" ? (agencyAgent(m.scopeRef)?.name ?? m.scopeRef) : m.scopeRef}
                  </span>
                ) : null}
              </div>
              <h2 className="font-semibold leading-snug">{m.title}</h2>
              <p className="whitespace-pre-line text-[14px] text-text-muted">{m.body}</p>
              <p className="text-[12px] text-text-faint">
                {SOURCE[m.source] ?? m.source} · {formatDate(m.updatedAt.toISOString().slice(0, 10))}
                {m.expiresOn ? ` · vence el ${formatDate(m.expiresOn)}` : ""}
              </p>
              <MemoryActions
                memory={{ id: m.id, scope: m.scope, scopeRef: m.scopeRef, title: m.title, body: m.body, pinned: m.pinned, expiresOn: m.expiresOn }}
                scopes={scopes}
                departments={departments}
                agents={agents}
                projects={projectNames}
              />
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <EmptyState
            icon={<BookMarked />}
            title={q || scope ? "No hay nada con ese filtro" : "La memoria está vacía"}
            description={
              q || scope
                ? "Probá con otra palabra o mirá todo."
                : "Guardá lo que la Central tiene que tener en cuenta siempre. Ej.: «Margen mínimo de Librería Uno: 35 %», «No invertir más del 10 % en cripto»."
            }
            action={sheet}
          />
        </Card>
      )}
    </div>
  );
}
