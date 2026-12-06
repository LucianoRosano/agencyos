import { agentHistory, STATUS_TEXT } from "@agencyos/modules/agency/missions";
import { centralOverview } from "@agencyos/modules/agency/queries";
import { AUTONOMY_HINT, AUTONOMY_LABEL, departmentOf, ENGINE_LABEL } from "@agencyos/modules/agency/registry";
import { Badge, BlockCard, Card, EmptyState, SectionLabel } from "@agencyos/ui";
import { ArrowLeft, History, ShieldCheck, Wrench } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CENTRAL_ACCENT, centralCtx, dateTime, SignalBadge } from "@/components/central/server";

export const metadata = { title: "Agente" };

export default async function AgentePage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const ctx = await centralCtx();
  const o = await centralOverview(ctx);
  const a = o.agents.find((x) => x.key === key);
  if (!a) notFound();
  const history = await agentHistory(ctx, a.key, 20);
  const dep = departmentOf(a.department);
  const href = a.engine.href;

  return (
    <div className="mx-auto max-w-4xl">
      <Link href={`/central/agentes?d=${a.department}`} className="mb-3 inline-flex min-h-11 items-center gap-1.5 text-[13px] text-text-muted hover:text-text">
        <ArrowLeft className="size-4" aria-hidden />
        {dep?.name ?? "Agentes"}
      </Link>
      <header className="mb-5 flex flex-col gap-2 border-l-[3px] pl-4" style={{ borderColor: CENTRAL_ACCENT }}>
        <SectionLabel>{dep?.name}</SectionLabel>
        <h1 className="text-[24px] font-semibold leading-tight md:text-[28px]">{a.name}</h1>
        <p className="text-[15px] text-text-muted">{a.specialty}</p>
        <div className="flex flex-wrap items-center gap-2">
          {a.ready ? <Badge tone="success">Listo</Badge> : <Badge tone="warning">Falta configurar</Badge>}
          <Badge tone="neutral">{ENGINE_LABEL[a.engine.kind]}</Badge>
          {href ? (
            <Link href={href} className="inline-flex min-h-9 items-center text-[13px] font-medium text-accent hover:underline">
              Ir a su sección
            </Link>
          ) : null}
        </div>
      </header>

      <div className="flex flex-col gap-5">
        <Card className="flex flex-col gap-3 p-4 md:p-5">
          <p className="text-[14px]">{a.description}</p>
          {a.reuses ? <p className="text-[13px] text-text-muted">Reutiliza: {a.reuses}</p> : null}
        </Card>

        <div className="grid gap-5 md:grid-cols-2 [&>*]:min-w-0">
          <BlockCard icon={<ShieldCheck />} title="Autonomía y permisos">
            <p className="text-[14px] font-medium">
              Nivel {a.autonomy}: {AUTONOMY_LABEL[a.autonomy]}
            </p>
            <p className="text-[13px] text-text-muted">{AUTONOMY_HINT[a.autonomy]}</p>
            <p className="mt-2 text-[12px] text-text-faint">
              El nivel lo fija el registro, no el agente: ningún agente puede cambiar sus permisos. Pagos, publicaciones y operaciones financieras siempre
              esperan tu aprobación.
            </p>
          </BlockCard>
          <BlockCard icon={<Wrench />} title="Herramientas">
            {a.tools.length ? (
              <ul className="flex flex-wrap gap-1.5">
                {a.tools.map((t) => (
                  <li key={t}>
                    <code className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[12px]">{t}</code>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-text-muted">Usa los datos de su sección.</p>
            )}
            {a.needs?.length ? <p className="mt-2 text-[12px] text-text-muted">Necesita: {a.needs.join(", ")} (ver Integraciones).</p> : null}
          </BlockCard>
        </div>

        <BlockCard icon={<History />} title="Historial">
          {history.length ? (
            <ul className="flex flex-col divide-y divide-border">
              {history.map(({ t, title }) => (
                <li key={t.id}>
                  <Link
                    href={`/central/misiones/${t.missionId}`}
                    className="flex min-h-11 flex-col gap-0.5 py-2 hover:text-accent md:flex-row md:items-center md:justify-between md:gap-3"
                  >
                    <span className="min-w-0 truncate text-[14px]">{title}</span>
                    <span className="flex shrink-0 items-center gap-2 text-[12px] text-text-muted">
                      {dateTime(t.createdAt)} · {STATUS_TEXT[t.status] ?? t.status}
                      {t.status === "done" && t.signal ? <SignalBadge signal={t.signal} /> : null}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState compact icon={<History />} title="Todavía no intervino" description="Aparece acá cuando una misión de la Central lo use." />
          )}
        </BlockCard>
      </div>
    </div>
  );
}
