import "server-only";
import { can } from "@agencyos/core";
import type { Signal } from "@agencyos/modules/agency/engines";
import { Badge, Card, PageHeader, Tabs } from "@agencyos/ui";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { requireCtx } from "@/lib/session";

/** La Central: dueño y administradores (un colaborador no la ve). */
export async function centralCtx() {
  const ctx = await requireCtx();
  if (!can(ctx, "read", "agency")) redirect("/hoy");
  return ctx;
}

export const CENTRAL_ACCENT = "#5B5BD6";

export const CENTRAL_TABS = [
  { key: "resumen", label: "Resumen", href: "/central" },
  { key: "objetivos", label: "Objetivos", href: "/central/objetivos" },
  { key: "misiones", label: "Misiones", href: "/central/misiones" },
  { key: "simulador", label: "Simulador", href: "/central/simulador" },
  { key: "predicciones", label: "Predicciones", href: "/central/predicciones" },
  { key: "monitoreo", label: "Monitoreo", href: "/central/monitoreo" },
  { key: "riesgos", label: "Riesgos", href: "/central/riesgos" },
  { key: "compras", label: "Compras", href: "/central/compras" },
  { key: "agentes", label: "Agentes", href: "/central/agentes" },
  { key: "informes", label: "Informes", href: "/central/informes" },
  { key: "oportunidades", label: "Oportunidades", href: "/central/oportunidades" },
  { key: "investigaciones", label: "Investigaciones", href: "/central/investigaciones" },
  { key: "memoria", label: "Memoria", href: "/central/memoria" },
  { key: "integraciones", label: "Integraciones", href: "/central/integraciones" },
  { key: "observabilidad", label: "Observabilidad", href: "/central/observabilidad" },
  { key: "evolucion", label: "Evolución", href: "/central/evolucion" },
] as const;

export function CentralHeader({
  active,
  title,
  description,
  actions,
}: {
  active: (typeof CENTRAL_TABS)[number]["key"];
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <>
      <PageHeader eyebrow="Central de inteligencia" title={title} description={description} accent={CENTRAL_ACCENT} actions={actions} />
      <Tabs items={[...CENTRAL_TABS]} active={active} />
    </>
  );
}

const SIGNAL: Record<Signal, { tone: "danger" | "warning" | "success" | "neutral"; text: string }> = {
  alerta: { tone: "danger", text: "Alerta" },
  atencion: { tone: "warning", text: "Para mirar" },
  ok: { tone: "success", text: "Bien" },
  info: { tone: "neutral", text: "Informativo" },
};

export function SignalBadge({ signal }: { signal: string | null | undefined }) {
  const s = SIGNAL[(signal ?? "info") as Signal] ?? SIGNAL.info;
  return <Badge tone={s.tone}>{s.text}</Badge>;
}

export function Stat({ title, children, hint }: { title: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <Card className="flex min-w-0 flex-col gap-1.5 p-4 md:p-5">
      <p className="font-mono text-[11px] uppercase tracking-[0.04em] text-text-muted">{title}</p>
      <div className="break-words text-[20px] font-semibold leading-snug tabular-nums md:text-[24px]">{children}</div>
      {hint ? <div className="text-[12px] text-text-muted">{hint}</div> : null}
    </Card>
  );
}

const MISSION_STATUS: Record<string, { tone: "neutral" | "success" | "warning" | "danger"; text: string }> = {
  planned: { tone: "neutral", text: "Plan armado" },
  done: { tone: "success", text: "Lista" },
  partial: { tone: "warning", text: "Con partes pendientes" },
  failed: { tone: "danger", text: "Falló" },
};
export function MissionStatus({ status }: { status: string }) {
  const s = MISSION_STATUS[status] ?? MISSION_STATUS.planned;
  return <Badge tone={s?.tone}>{s?.text}</Badge>;
}

export const dateTime = (d: Date) =>
  new Intl.DateTimeFormat("es-AR", { timeZone: "America/Argentina/Buenos_Aires", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(
    d,
  );
