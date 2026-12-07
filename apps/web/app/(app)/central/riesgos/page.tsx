import { formatDate, todayAR } from "@agencyos/core";
import {
  IMPACT_LABEL,
  PROBABILITY_LABEL,
  RISK_CATEGORIES,
  RISK_CATEGORY_LABEL,
  RISK_STATUS_LABEL,
  RISK_STATUSES,
  type RiskCategory,
  type RiskStatus,
  riskLevel,
} from "@agencyos/core/risk";
import { listObjectives } from "@agencyos/modules/objectives/service";
import { riskOverview } from "@agencyos/modules/risk/service";
import { listVentures } from "@agencyos/modules/ventures/queries";
import { BlockCard, Card, EmptyState } from "@agencyos/ui";
import { Grid3x3, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { type RiskOptions, RiskRowActions, RiskSheet } from "@/components/central/risk-forms";
import { CentralHeader, centralCtx, Stat } from "@/components/central/server";
import { RiskLevelBadge } from "@/components/central/status";

export const metadata = { title: "Riesgos" };

const CELL: Record<string, string> = {
  bajo: "bg-success/15",
  medio: "bg-info/15",
  alto: "bg-warning/25",
  critico: "bg-danger/25",
};

export default async function RiesgosPage({ searchParams }: { searchParams: Promise<{ ver?: string }> }) {
  const { ver } = await searchParams;
  const all = ver === "todos";
  const ctx = await centralCtx();
  const today = todayAR();
  const [ov, ventures, objectives] = await Promise.all([riskOverview(ctx, today), listVentures(ctx), listObjectives(ctx)]);
  const options: RiskOptions = {
    categories: RISK_CATEGORIES.map((c) => ({ value: c, label: RISK_CATEGORY_LABEL[c] })),
    statuses: RISK_STATUSES.map((s) => ({ value: s, label: RISK_STATUS_LABEL[s] })),
    probability: [1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: `${n} · ${PROBABILITY_LABEL[n]}` })),
    impact: [1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: `${n} · ${IMPACT_LABEL[n]}` })),
    ventures: ventures.map(({ venture: v }) => ({ value: v.id, label: v.name })),
    objectives: objectives.map((o) => ({ value: o.id, label: o.title })),
  };
  const risks = all ? ov.risks : ov.risks.filter((r) => r.status === "abierto" || r.status === "mitigando");
  const newRisk = <RiskSheet options={options} />;
  return (
    <div className="mx-auto max-w-5xl">
      <CentralHeader
        active="riesgos"
        title="Riesgos"
        description="Lo que puede salir mal antes de que pase: probabilidad, impacto, cómo lo prevenís y qué hacés si pasa. Lo que ya pasó va a Monitoreo como incidente."
        actions={newRisk}
      />
      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 [&>*]:min-w-0">
          <Stat title="Activos">{ov.counts.active}</Stat>
          <Stat title="Críticos y altos">
            <span className={ov.counts.critico ? "text-danger" : undefined}>{ov.counts.critico + ov.counts.alto}</span>
          </Stat>
          <Stat title="Revisión vencida">{ov.counts.reviewDue}</Stat>
          <Stat title="Altos sin prevención">{ov.counts.noPlan}</Stat>
        </div>

        <BlockCard icon={<Grid3x3 />} title="Mapa de riesgos activos">
          <div className="flex gap-2">
            <div className="flex w-5 items-center justify-center">
              <span className="-rotate-90 whitespace-nowrap font-mono text-[11px] uppercase tracking-[0.04em] text-text-muted">Impacto</span>
            </div>
            <div className="min-w-0 flex-1">
              <table className="w-full table-fixed border-separate border-spacing-1 text-center text-[13px]">
                <caption className="sr-only">Cantidad de riesgos activos por impacto (filas, de 5 a 1) y probabilidad (columnas, de 1 a 5)</caption>
                <thead className="sr-only">
                  <tr>
                    <th scope="col">Impacto</th>
                    {[1, 2, 3, 4, 5].map((p) => (
                      <th key={p} scope="col">
                        Probabilidad {p}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[5, 4, 3, 2, 1].map((imp) => (
                    <tr key={imp}>
                      <th scope="row" className="w-6 font-mono text-[11px] font-normal text-text-faint">
                        {imp}
                      </th>
                      {[1, 2, 3, 4, 5].map((p) => {
                        const n = ov.matrix[imp - 1]?.[p - 1] ?? 0;
                        return (
                          <td key={p} className={`h-11 rounded-md ${CELL[riskLevel(p * imp)]} ${n ? "font-semibold" : "text-text-faint"}`}>
                            {n || "·"}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                  <tr aria-hidden>
                    <td />
                    {[1, 2, 3, 4, 5].map((p) => (
                      <td key={p} className="font-mono text-[11px] text-text-faint">
                        {p}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
              <p className="text-center font-mono text-[11px] uppercase tracking-[0.04em] text-text-muted">Probabilidad</p>
            </div>
          </div>
        </BlockCard>

        <nav aria-label="Filtro" className="flex gap-2 text-[13px]">
          <Link
            href="/central/riesgos"
            aria-current={all ? undefined : "page"}
            className="inline-flex min-h-11 items-center rounded-md px-3 aria-[current=page]:bg-surface-2 aria-[current=page]:font-medium"
          >
            Activos
          </Link>
          <Link
            href="/central/riesgos?ver=todos"
            aria-current={all ? "page" : undefined}
            className="inline-flex min-h-11 items-center rounded-md px-3 aria-[current=page]:bg-surface-2 aria-[current=page]:font-medium"
          >
            Todos
          </Link>
        </nav>

        {risks.length ? (
          <ul className="flex flex-col gap-3">
            {risks.map((r) => (
              <li key={r.id}>
                <Card className="flex flex-col gap-2 p-4 md:p-5">
                  <div className="flex flex-col gap-1.5 md:flex-row md:items-start md:justify-between md:gap-3">
                    <span className="min-w-0">
                      <span className="block font-medium">{r.title}</span>
                      <span className="block text-[12px] text-text-muted">
                        {RISK_CATEGORY_LABEL[r.category as RiskCategory] ?? r.category} · probabilidad {r.probability} × impacto {r.impact} = {r.score}
                        {r.ventureName ? ` · ${r.ventureName}` : ""}
                        {r.owner ? ` · ${r.owner}` : ""}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-wrap items-center gap-2">
                      <span className="text-[12px] text-text-muted">{RISK_STATUS_LABEL[r.status as RiskStatus] ?? r.status}</span>
                      <RiskLevelBadge level={r.level} />
                    </span>
                  </div>
                  {r.description ? <p className="text-[13px] text-text-muted">{r.description}</p> : null}
                  <dl className="grid gap-2 text-[13px] md:grid-cols-2 [&>*]:min-w-0">
                    <div>
                      <dt className="text-[12px] text-text-muted">Prevención</dt>
                      <dd className={r.mitigation ? undefined : "text-warning"}>{r.mitigation ?? "Sin plan todavía"}</dd>
                    </div>
                    <div>
                      <dt className="text-[12px] text-text-muted">Si pasa</dt>
                      <dd className={r.contingency ? undefined : "text-text-faint"}>{r.contingency ?? "Sin plan de contingencia"}</dd>
                    </div>
                  </dl>
                  <p className={`text-[12px] ${r.reviewOn && r.reviewOn <= today ? "text-warning" : "text-text-faint"}`}>
                    {r.reviewOn ? `Revisar el ${formatDate(r.reviewOn)}` : "Sin fecha de revisión"}
                    {r.objectiveId ? (
                      <>
                        {" · "}
                        <Link href={`/central/objetivos/${r.objectiveId}`} className="text-accent underline underline-offset-2">
                          ver el objetivo
                        </Link>
                      </>
                    ) : null}
                  </p>
                  <RiskRowActions
                    options={options}
                    risk={{
                      id: r.id,
                      title: r.title,
                      description: r.description,
                      category: r.category,
                      probability: r.probability,
                      impact: r.impact,
                      status: r.status,
                      ventureId: r.ventureId,
                      objectiveId: r.objectiveId,
                      owner: r.owner,
                      mitigation: r.mitigation,
                      contingency: r.contingency,
                      reviewOn: r.reviewOn,
                    }}
                  />
                </Card>
              </li>
            ))}
          </ul>
        ) : (
          <Card>
            <EmptyState
              icon={<ShieldAlert />}
              title={all ? "Sin riesgos registrados" : "Sin riesgos activos"}
              description="Ej.: «Se corta el proveedor principal», «Sube el dólar 30 %», «Se cae la tienda online en temporada alta»."
              action={newRisk}
            />
          </Card>
        )}
      </div>
    </div>
  );
}
