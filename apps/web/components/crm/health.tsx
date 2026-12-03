import { L, label } from "@agencyos/core";
import type { ClientHealth, ClientHealthRow, HealthLevel } from "@agencyos/modules/crm/health";
import { Badge, BlockCard, cn, EmptyState, Progress } from "@agencyos/ui";
import { ArrowRight, Check, HeartPulse } from "lucide-react";
import Link from "next/link";

/** Salud del cliente: insignia, tarjeta de la ficha y bloque de Negocio (sin JS en el cliente). */

export const HEALTH_TONE: Record<HealthLevel, "success" | "warning" | "danger"> = { healthy: "success", attention: "warning", risk: "danger" };
const TEXT_TONE: Record<HealthLevel, string> = { healthy: "text-success", attention: "text-warning", risk: "text-danger" };
const HINT: Record<HealthLevel, string> = {
  healthy: "Todo en orden: seguí así.",
  attention: "Hay cosas para atender antes de que se compliquen.",
  risk: "Conviene ocuparse esta semana.",
};

/** «En riesgo · 42» con el color del nivel. */
export function HealthBadge({ health, className }: { health: ClientHealth; className?: string }) {
  return (
    <Badge tone={HEALTH_TONE[health.level]} className={className}>
      <HeartPulse className="size-3.5" aria-hidden />
      <span>
        {label(L.clientHealth, health.level)} · <span className="font-mono tabular-nums">{health.score}</span>
        <span className="sr-only"> de 100</span>
      </span>
    </Badge>
  );
}

/** Celda de la tabla de clientes: insignia con el motivo principal al pasar el mouse; «—» si no se mide (prospectos). */
export function HealthCell({ health }: { health: ClientHealth | undefined }) {
  if (!health) return <span className="text-text-faint">—</span>;
  return (
    <span title={health.reasons[0]?.text ?? "Sin alertas"}>
      <HealthBadge health={health} />
    </span>
  );
}

/** Motivo con su acción sugerida (lleva a donde se resuelve). */
function ReasonItem({ text, action, href, points }: { text: string; action: string; href: string; points: number }) {
  return (
    <li className="flex gap-3 border-b border-border py-2.5 last:border-0">
      <span
        aria-hidden
        className={cn("mt-1.5 inline-block size-2 shrink-0 rounded-full", points >= 20 ? "bg-danger" : points >= 10 ? "bg-warning" : "bg-text-faint")}
      />
      <div className="min-w-0 flex-1">
        <p className="text-[14px] text-text">{text}</p>
        <Link href={href} className="mt-0.5 inline-flex min-h-8 items-center gap-1 text-[13px] text-accent-text hover:underline">
          {action} <ArrowRight className="size-3.5" aria-hidden />
        </Link>
      </div>
      <span className="shrink-0 font-mono text-[12px] text-text-faint tabular-nums" title="Puntos que resta">
        −{points}
      </span>
    </li>
  );
}

/** Tarjeta de la ficha del cliente (pestaña Resumen). */
export function HealthCard({ health }: { health: ClientHealth }) {
  return (
    <BlockCard icon={<HeartPulse />} title="Salud del cliente" action={<HealthBadge health={health} />}>
      <div data-testid="client-health">
        <div className="flex items-end gap-3">
          <p className={cn("font-mono text-[34px] leading-none tabular-nums", TEXT_TONE[health.level])}>{health.score}</p>
          <p className="pb-1 text-[13px] text-text-muted">de 100 · {HINT[health.level]}</p>
        </div>
        <Progress
          value={health.score}
          tone={health.level === "healthy" ? "success" : health.level === "attention" ? "warning" : "danger"}
          label={`Salud del cliente: ${health.score} de 100 (${label(L.clientHealth, health.level)})`}
          className="mt-3"
        />
        {health.reasons.length ? (
          <ul className="mt-3" aria-label="Qué baja la salud">
            {health.reasons.map((r) => (
              <ReasonItem key={r.text} {...r} />
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-[14px] text-text-muted">Sin alertas: conversaciones al día, sin cobros vencidos ni proyectos frenados.</p>
        )}
        {health.good.length ? (
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-[13px] text-text-muted" aria-label="Lo que va bien">
            {health.good.map((g) => (
              <li key={g} className="inline-flex items-center gap-1.5">
                <Check className="size-3.5 text-success" aria-hidden /> {g}
              </li>
            ))}
          </ul>
        ) : null}
        <p className="mt-3 text-[12px] text-text-faint">
          Arranca en 100 y baja por señales concretas: conversaciones, cobros vencidos, encuesta, proyectos, entregas, sitios y abonos.
        </p>
      </div>
    </BlockCard>
  );
}

/** Bloque de Negocio: cuántos clientes hay en cada nivel y los que necesitan atención. */
export function HealthOverviewBlock({
  total,
  counts,
  needsAttention,
}: {
  total: number;
  counts: Record<HealthLevel, number>;
  needsAttention: ClientHealthRow[];
}) {
  return (
    <BlockCard
      icon={<HeartPulse />}
      title="Salud de clientes"
      action={
        counts.attention + counts.risk ? (
          <Link href="/crm/clientes?salud=atencion" className="text-[13px] text-text-muted hover:text-text">
            ver todos →
          </Link>
        ) : null
      }
    >
      <div data-testid="health-overview">
        {total ? (
          <>
            <p className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-text-muted">
              {(["healthy", "attention", "risk"] as const).map((lv) => (
                <span key={lv} className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden
                    className={cn("inline-block size-2 rounded-full", lv === "healthy" ? "bg-success" : lv === "attention" ? "bg-warning" : "bg-danger")}
                  />
                  {label(L.clientHealth, lv)}: <span className="font-mono text-text tabular-nums">{counts[lv]}</span>
                </span>
              ))}
            </p>
            {needsAttention.length ? (
              <ul className="flex flex-col text-[14px]">
                {needsAttention.map((r) => (
                  <li key={r.clientId} className="flex items-start justify-between gap-3 border-b border-border py-2 last:border-0">
                    <span className="min-w-0">
                      <Link href={`/crm/clientes/${r.clientId}`} className="block truncate font-medium text-text hover:underline">
                        {r.name}
                      </Link>
                      {r.health.reasons[0] ? <span className="block text-[13px] text-text-muted">{r.health.reasons[0].text}</span> : null}
                    </span>
                    <HealthBadge health={r.health} className="shrink-0" />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[14px] text-text-muted">Todos tus clientes activos están sanos.</p>
            )}
          </>
        ) : (
          <EmptyState
            compact
            icon={<HeartPulse />}
            title="Sin clientes activos"
            description="Cuando un cliente pasa a «Activo», acá ves si necesita atención."
            action={
              <Link href="/crm/clientes" className="text-[13px] text-accent-text underline underline-offset-2">
                Ir a Clientes
              </Link>
            }
          />
        )}
      </div>
    </BlockCard>
  );
}
