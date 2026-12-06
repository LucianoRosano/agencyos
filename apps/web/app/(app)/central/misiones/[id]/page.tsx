import { formatDate } from "@agencyos/core";
import { departmentName, getMission, STATUS_TEXT } from "@agencyos/modules/agency/missions";
import { AGENCY_AGENTS, DEPARTMENTS, ENGINE_LABEL } from "@agencyos/modules/agency/registry";
import { Badge, BlockCard, Card, SectionLabel } from "@agencyos/ui";
import { ArrowLeft, Split, Users } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MissionActions, MissionPlanForm } from "@/components/central/forms";
import { CENTRAL_ACCENT, centralCtx, dateTime, MissionStatus, SignalBadge } from "@/components/central/server";
import { MarkdownView } from "@/components/markdown";
import { renderMarkdown } from "@/lib/markdown";

export const metadata = { title: "Misión" };

const RANK: Record<string, number> = { alerta: 0, atencion: 1, ok: 2, info: 3 };

export default async function MisionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const ctx = await centralCtx();
  const d = await getMission(ctx, id);
  if (!d) notFound();
  const { mission: m, tasks } = d;
  const planned = m.status === "planned";
  const queued = tasks.some((t) => t.status === "queued");
  const groups = DEPARTMENTS.map((dep) => ({
    department: dep.name,
    agents: AGENCY_AGENTS.filter((a) => a.department === dep.key).map((a) => ({ value: a.key, label: a.name })),
  }));
  const results = [...tasks].filter((t) => t.resultMd).sort((a, b) => (RANK[a.signal ?? "info"] ?? 3) - (RANK[b.signal ?? "info"] ?? 3) || a.index - b.index);

  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/central/misiones" className="mb-3 inline-flex min-h-11 items-center gap-1.5 text-[13px] text-text-muted hover:text-text">
        <ArrowLeft className="size-4" aria-hidden />
        Misiones
      </Link>
      <header className="mb-5 flex flex-col gap-3 border-l-[3px] pl-4" style={{ borderColor: CENTRAL_ACCENT }}>
        <SectionLabel>Misión · {dateTime(m.createdAt)}</SectionLabel>
        <h1 className="text-[24px] font-semibold leading-tight md:text-[28px]">{m.title}</h1>
        <blockquote className="text-[14px] text-text-muted">«{m.request}»</blockquote>
        <div className="flex flex-wrap items-center gap-2">
          <MissionStatus status={m.status} />
          {m.executedAt ? <span className="text-[12px] text-text-faint">Ejecutada el {formatDate(m.executedAt.toISOString().slice(0, 10))}</span> : null}
        </div>
        <MissionActions id={m.id} title={m.title} canRefresh={queued} />
      </header>

      <div className="flex flex-col gap-5">
        {planned ? (
          <BlockCard icon={<Users />} title="Plan: quién interviene">
            <MissionPlanForm id={m.id} groups={groups} selected={tasks.map((t) => t.agentKey)} />
          </BlockCard>
        ) : (
          <BlockCard icon={<Users />} title="Quién intervino">
            <ul className="flex flex-col divide-y divide-border">
              {tasks.map((t) => (
                <li key={t.id} className="flex flex-col gap-1 py-2.5 md:flex-row md:items-center md:justify-between md:gap-3">
                  <span className="min-w-0">
                    <Link href={`/central/agentes/${t.agentKey}`} className="font-medium hover:text-accent">
                      {t.agent?.name ?? t.agentKey}
                    </Link>
                    <span className="block text-[12px] text-text-muted">
                      {departmentName(t.department)} · {t.agent ? ENGINE_LABEL[t.agent.engine.kind] : "—"}
                      {t.ms ? ` · ${(t.ms / 1000).toLocaleString("es-AR", { maximumFractionDigits: 1 })} s` : ""}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-wrap items-center gap-2 text-[12px]">
                    <span className="text-text-muted">{STATUS_TEXT[t.status] ?? t.status}</span>
                    {t.runId ? (
                      <Link href={`/ia/ejecuciones/${t.runId}`} className="text-accent underline underline-offset-2">
                        Ver ejecución
                      </Link>
                    ) : null}
                    {t.taskId ? (
                      <Link href={`/tareas/${t.taskId}`} className="text-accent underline underline-offset-2">
                        Ver tarea
                      </Link>
                    ) : null}
                    {t.signal && t.status === "done" ? <SignalBadge signal={t.signal} /> : null}
                  </span>
                </li>
              ))}
            </ul>
          </BlockCard>
        )}

        {m.conflicts.length ? (
          <Card className="flex flex-col gap-2 border-warning/40 p-4 md:p-5">
            <SectionLabel icon={<Split />}>Dónde no coinciden</SectionLabel>
            <ul className="flex list-disc flex-col gap-1.5 pl-5 text-[14px]">
              {m.conflicts.map((c) => (
                <li key={`${c.a}-${c.b}`}>{c.detail}</li>
              ))}
            </ul>
            <p className="text-[12px] text-text-muted">La Central no elige por vos: te marca la contradicción para que la mires con los datos.</p>
          </Card>
        ) : null}

        {results.map((t) => (
          <Card key={t.id} className="flex flex-col gap-3 p-4 md:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SectionLabel>{t.agent?.name ?? t.agentKey}</SectionLabel>
              {t.status === "failed" ? <Badge tone="danger">Falló</Badge> : t.status === "done" ? <SignalBadge signal={t.signal} /> : null}
            </div>
            <MarkdownView html={renderMarkdown(t.resultMd)} className="text-[14px]" />
          </Card>
        ))}
      </div>
    </div>
  );
}
