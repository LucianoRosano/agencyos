import { centralOverview } from "@agencyos/modules/agency/queries";
import { AUTONOMY_LABEL, ENGINE_LABEL } from "@agencyos/modules/agency/registry";
import { Badge, Card } from "@agencyos/ui";
import Link from "next/link";
import { CentralHeader, centralCtx, dateTime } from "@/components/central/server";

export const metadata = { title: "Agentes" };

export default async function AgentesPage({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  const { d } = await searchParams;
  const ctx = await centralCtx();
  const o = await centralOverview(ctx);
  const dept = o.departments.find((x) => x.key === d);
  const shown = dept ? o.departments.filter((x) => x.key === dept.key) : o.departments;

  return (
    <div className="mx-auto max-w-6xl">
      <CentralHeader
        active="agentes"
        title="Agentes"
        description={`${o.agents.length} agentes en ${o.departments.length} departamentos. Cada uno reutiliza una parte de AGENCYOS: ninguno duplica a otro.`}
      />
      <nav aria-label="Departamentos" className="-mx-1 mb-5 flex flex-wrap gap-1.5">
        <Link
          href="/central/agentes"
          aria-current={!dept ? "page" : undefined}
          className={`inline-flex min-h-9 items-center rounded-full border px-3 text-[13px] ${!dept ? "border-accent bg-accent-soft text-text" : "border-border text-text-muted hover:text-text"}`}
        >
          Todos
        </Link>
        {o.departments.map((x) => (
          <Link
            key={x.key}
            href={`/central/agentes?d=${x.key}`}
            aria-current={dept?.key === x.key ? "page" : undefined}
            className={`inline-flex min-h-9 items-center rounded-full border px-3 text-[13px] ${dept?.key === x.key ? "border-accent bg-accent-soft text-text" : "border-border text-text-muted hover:text-text"}`}
          >
            {x.short}
          </Link>
        ))}
      </nav>

      <div className="flex flex-col gap-8">
        {shown.map((dep) => (
          <section key={dep.key} aria-labelledby={`dep-${dep.key}`} className="flex flex-col gap-3">
            <div>
              <h2 id={`dep-${dep.key}`} className="text-[18px] font-semibold">
                {dep.name}
              </h2>
              <p className="text-[13px] text-text-muted">{dep.description}</p>
            </div>
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {o.agents
                .filter((a) => a.department === dep.key)
                .map((a) => (
                  <Link key={a.key} href={`/central/agentes/${a.key}`} className="group">
                    <Card className="flex h-full flex-col gap-2 p-4 transition-colors group-hover:border-accent/50">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold leading-snug">{a.name}</span>
                        {a.ready ? <Badge tone="success">Listo</Badge> : <Badge tone="warning">Falta configurar</Badge>}
                      </div>
                      <p className="text-[13px] text-text-muted">{a.specialty}</p>
                      <div className="mt-auto flex flex-wrap gap-x-3 gap-y-1 pt-1 text-[12px] text-text-faint">
                        <span>{ENGINE_LABEL[a.engine.kind]}</span>
                        <span>
                          Nivel {a.autonomy}: {AUTONOMY_LABEL[a.autonomy]}
                        </span>
                        {a.runs30 ? (
                          <span>
                            {a.runs30} en 30 días{a.lastRun ? ` · último ${dateTime(new Date(a.lastRun))}` : ""}
                          </span>
                        ) : null}
                      </div>
                    </Card>
                  </Link>
                ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
