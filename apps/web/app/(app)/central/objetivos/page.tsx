import { formatDate, todayAR } from "@agencyos/core";
import { AUTONOMY_LEVEL_HINT, AUTONOMY_LEVEL_LABEL, AUTONOMY_LEVELS } from "@agencyos/core/autonomy";
import { OBJECTIVE_KIND_LABEL, OBJECTIVE_KINDS } from "@agencyos/modules/objectives/plan";
import { KPI_METRIC_LABEL, KPI_METRICS, listObjectives } from "@agencyos/modules/objectives/service";
import { listVentures } from "@agencyos/modules/ventures/queries";
import { Card, EmptyState, Progress } from "@agencyos/ui";
import { Flag } from "lucide-react";
import Link from "next/link";
import { NewObjectiveSheet } from "@/components/central/objectives";
import { CentralHeader, centralCtx, Stat } from "@/components/central/server";
import { ObjectiveStatusBadge } from "@/components/central/status";

export const metadata = { title: "Objetivos" };

export default async function ObjetivosPage({ searchParams }: { searchParams: Promise<{ ver?: string }> }) {
  const { ver } = await searchParams;
  const closed = ver === "cerrados";
  const ctx = await centralCtx();
  const today = todayAR();
  const [rows, open, ventures] = await Promise.all([
    listObjectives(ctx, { status: closed ? "closed" : "open" }),
    closed ? listObjectives(ctx, { status: "open" }) : null,
    listVentures(ctx),
  ]);
  const openRows = open ?? rows;
  const form = (
    <NewObjectiveSheet
      kinds={OBJECTIVE_KINDS.map((k) => ({ value: k, label: OBJECTIVE_KIND_LABEL[k] }))}
      levels={AUTONOMY_LEVELS.map((l) => ({ value: String(l), label: `${l} · ${AUTONOMY_LEVEL_LABEL[l]}`, hint: AUTONOMY_LEVEL_HINT[l] }))}
      metrics={KPI_METRICS.map((m) => ({ value: m, label: KPI_METRIC_LABEL[m] }))}
      ventures={ventures.map(({ venture: v }) => ({ value: v.id, label: v.name }))}
      parents={openRows.map((o) => ({ value: o.id, label: o.title }))}
    />
  );
  const waiting = openRows.reduce((s, o) => s + o.waiting, 0);
  const overdue = openRows.filter((o) => o.dueOn && o.dueOn < today).length;
  return (
    <div className="mx-auto max-w-5xl">
      <CentralHeader
        active="objetivos"
        title="Objetivos"
        description="Escribí lo que querés lograr: la Central arma el plan, vos lo aprobás y avanza paso a paso dentro del nivel de autonomía que elijas. Nada sale afuera ni mueve dinero."
        actions={form}
      />
      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 [&>*]:min-w-0">
          <Stat title="En marcha">{openRows.filter((o) => o.status === "active").length}</Stat>
          <Stat title="Para revisar" hint="Planes en borrador">
            {openRows.filter((o) => o.status === "draft").length}
          </Stat>
          <Stat title="Esperan tu decisión">{waiting}</Stat>
          <Stat title="Vencidos">{overdue}</Stat>
        </div>
        <nav aria-label="Filtro" className="flex gap-2 text-[13px]">
          <Link
            href="/central/objetivos"
            aria-current={closed ? undefined : "page"}
            className="inline-flex min-h-11 items-center rounded-md px-3 aria-[current=page]:bg-surface-2 aria-[current=page]:font-medium"
          >
            Abiertos
          </Link>
          <Link
            href="/central/objetivos?ver=cerrados"
            aria-current={closed ? "page" : undefined}
            className="inline-flex min-h-11 items-center rounded-md px-3 aria-[current=page]:bg-surface-2 aria-[current=page]:font-medium"
          >
            Cerrados
          </Link>
        </nav>
        {rows.length ? (
          <ul className="flex flex-col gap-3">
            {rows.map((o) => (
              <li key={o.id}>
                <Card className="p-0">
                  <Link href={`/central/objetivos/${o.id}`} className="flex flex-col gap-2.5 rounded-[inherit] p-4 hover:bg-surface-2 md:p-5">
                    <div className="flex flex-col gap-1.5 md:flex-row md:items-start md:justify-between md:gap-3">
                      <span className="min-w-0">
                        <span className="block font-medium">{o.title}</span>
                        <span className="block text-[12px] text-text-muted">
                          {OBJECTIVE_KIND_LABEL[o.kind as keyof typeof OBJECTIVE_KIND_LABEL] ?? o.kind}
                          {o.ventureName ? ` · ${o.ventureName}` : ""}
                          {o.dueOn ? ` · vence ${formatDate(o.dueOn)}` : ""}
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-wrap items-center gap-2">
                        {o.waiting ? (
                          <span className="text-[12px] text-warning">
                            {o.waiting} {o.waiting === 1 ? "espera" : "esperan"} tu decisión
                          </span>
                        ) : null}
                        {o.dueOn && o.dueOn < today && !closed ? <span className="text-[12px] text-danger">Vencido</span> : null}
                        <ObjectiveStatusBadge status={o.status} />
                      </span>
                    </div>
                    <div className="grid gap-2 md:grid-cols-2 md:gap-5 [&>*]:min-w-0">
                      <div className="flex flex-col gap-1">
                        <span className="text-[12px] text-text-muted">
                          Plan: {o.progress.finished} de {o.progress.total} pasos
                        </span>
                        <Progress value={o.progress.pct} label={`Avance del plan de «${o.title}»: ${o.progress.pct} %`} />
                      </div>
                      {o.kpiPct !== null && o.kpis[0] ? (
                        <div className="flex flex-col gap-1">
                          <span className="truncate text-[12px] text-text-muted">
                            {o.kpis[0].label}: {o.kpiPct} % del camino a la meta
                          </span>
                          <Progress value={o.kpiPct} tone="success" label={`Avance del indicador de «${o.title}»: ${o.kpiPct} %`} />
                        </div>
                      ) : null}
                    </div>
                  </Link>
                </Card>
              </li>
            ))}
          </ul>
        ) : (
          <Card>
            <EmptyState
              icon={<Flag />}
              title={closed ? "Sin objetivos cerrados" : "Sin objetivos abiertos"}
              description={
                closed
                  ? "Cuando cierres o canceles un objetivo, queda acá con su conclusión."
                  : "Ej.: «Aumentar 20 % las ventas de la librería» o «Importar la próxima tanda sin pasarme del presupuesto». La Central arma el plan y vos lo aprobás."
              }
              action={closed ? undefined : form}
            />
          </Card>
        )}
      </div>
    </div>
  );
}
