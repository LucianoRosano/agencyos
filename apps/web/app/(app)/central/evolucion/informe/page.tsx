import { HEALTH_LABEL, type HealthState, IMPROVEMENT_STATUS_LABEL } from "@agencyos/core/evolution";
import { latestWeeklyReport } from "@agencyos/modules/evolution/queries";
import type { WeeklyEvolutionReport } from "@agencyos/modules/evolution/service";
import { BlockCard, EmptyState } from "@agencyos/ui";
import { CheckCircle2, Compass, Gauge, Lightbulb, ScrollText, ShieldCheck, Telescope } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CentralHeader, centralCtx, dateTime } from "@/components/central/server";

export const metadata = { title: "Informe semanal de evolución" };

const usd = (n: number) => `USD ${n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function List({ items, empty }: { items: string[]; empty: string }) {
  if (!items.length) return <p className="text-[13px] text-text-muted">{empty}</p>;
  return (
    <ul className="flex list-disc flex-col gap-1 pl-5 text-[13px]">
      {items.map((i) => (
        <li key={i} className="break-words">
          {i}
        </li>
      ))}
    </ul>
  );
}

export default async function InformeEvolucionPage() {
  const ctx = await centralCtx();
  if (ctx.role !== "owner" && ctx.role !== "admin") redirect("/central");
  const snap = await latestWeeklyReport(ctx);
  const r = snap?.report as WeeklyEvolutionReport | null | undefined;

  return (
    <div className="mx-auto max-w-4xl">
      <CentralHeader
        active="evolucion"
        title="Informe semanal de evolución"
        description={r ? `Semana del ${r.period.split("-").reverse().join("/")} · armado ${dateTime(new Date(r.generatedAt))}` : undefined}
      />
      <div className="mb-4">
        <Link href="/central/evolucion" className="inline-flex min-h-11 items-center text-[13px] text-text-muted hover:text-text">
          ← Volver a Evolución
        </Link>
      </div>
      {!r ? (
        <EmptyState
          icon={<ScrollText />}
          title="Todavía no hay informe"
          description="Armalo desde Evolución con «Armar informe semanal». El worker lo arma solo los lunes."
        />
      ) : (
        <div className="flex flex-col gap-5">
          <BlockCard icon={<Gauge />} title="1. Estado general">
            <p className="mb-2 text-[13px]">Estado: {HEALTH_LABEL[r.health.state as HealthState] ?? r.health.state}</p>
            <List
              items={r.health.components
                .filter((c) => c.state !== "operational")
                .map((c) => `${c.name}: ${HEALTH_LABEL[c.state as HealthState] ?? c.state} — ${c.detail}`)}
              empty="Todos los componentes con evidencia de funcionar."
            />
          </BlockCard>
          <BlockCard icon={<CheckCircle2 />} title="2. Mejoras realizadas">
            <p className="mb-2 text-[12px] text-text-muted">
              Solo lo que decidió una persona o lo que, según las métricas, dejó de pasar. No incluye recomendaciones.
            </p>
            <List items={r.done.map((d) => `${d.title} (${IMPROVEMENT_STATUS_LABEL[d.status] ?? d.status})`)} empty="Ninguna decisión esta semana." />
            <div className="mt-3">
              <List items={r.resolved.map((d) => `${d.title}: dejó de detectarse`)} empty="Nada se resolvió solo esta semana." />
            </div>
          </BlockCard>
          <BlockCard icon={<Telescope />} title="3. Nuevos descubrimientos">
            <List items={r.discovered.map((d) => `${d.title} (${d.area}, prioridad ${d.priority})`)} empty="Nada nuevo detectado esta semana." />
          </BlockCard>
          <BlockCard icon={<Lightbulb />} title="4. Oportunidades de mejora (recomendaciones, sin implementar)">
            <List items={r.open.map((o) => `${o.title} — beneficio: ${o.benefit} · costo: ${o.cost}`)} empty="Sin propuestas abiertas." />
          </BlockCard>
          <BlockCard icon={<ShieldCheck />} title="5. Seguridad">
            {r.security.checkedAt ? (
              <p className="text-[13px]">
                {r.security.withVulns} dependencias con avisos ({r.security.critical} altos o críticos), {r.security.deprecated} discontinuadas,{" "}
                {r.security.outdated} con versión nueva y {r.security.licenseRisk} con licencia a revisar. Revisado {dateTime(new Date(r.security.checkedAt))}.
              </p>
            ) : (
              <p className="text-[13px] text-text-muted">Las dependencias todavía no se revisaron.</p>
            )}
          </BlockCard>
          <BlockCard icon={<Gauge />} title="6. Eficiencia">
            <p className="text-[13px]">
              Costo de IA del mes: {usd(r.efficiency.aiCostMonthUsd)} en {r.efficiency.aiRuns} ejecuciones.{" "}
              {r.efficiency.jobFailRate != null
                ? `Trabajos programados: ${Math.round(r.efficiency.jobFailRate * 100)} % con error, ${r.efficiency.avgJobMs ?? 0} ms en promedio.`
                : "Sin corridas de trabajos programados para medir."}
            </p>
          </BlockCard>
          <BlockCard icon={<Compass />} title="7. Próximos pasos">
            <List items={r.next} empty="Nada pendiente con prioridad." />
            {r.notes.length ? (
              <div className="mt-3">
                <List items={r.notes} empty="" />
              </div>
            ) : null}
          </BlockCard>
        </div>
      )}
    </div>
  );
}
