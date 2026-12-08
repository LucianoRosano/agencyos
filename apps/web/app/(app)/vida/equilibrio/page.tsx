import { monthName } from "@agencyos/core";
import { BALANCE_LABEL } from "@agencyos/core/lifeintel";
import { balanceView } from "@agencyos/modules/life/intel";
import { BlockCard, Card, PageHeader, Progress } from "@agencyos/ui";
import { History, Scale, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { BalanceWeightsForm } from "@/components/life/intel-forms";
import { LIFE_ACCENT, lifeCtx } from "@/components/life/server";

export const metadata = { title: "Equilibrio" };

export default async function EquilibrioPage() {
  const ctx = await lifeCtx();
  const b = await balanceView(ctx);
  const withData = b.dims.filter((d) => d.score !== null && !b.prefs.hidden.includes(d.dim));
  const without = b.dims.filter((d) => d.score === null);

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        eyebrow={
          <Link href="/vida" className="hover:text-text">
            Vida · Resumen
          </Link>
        }
        title="Equilibrio"
        description="Cómo venís en cada parte de tu vida, medido con tus datos. Sin datos no hay puntaje: no se inventa."
        accent={LIFE_ACCENT}
      />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <Card className="p-4 md:p-5">
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-text-muted">General</p>
            {b.total.score !== null ? (
              <>
                <p className="mt-1 text-[32px] font-medium tabular-nums text-text">{b.total.score}</p>
                <p className="text-[13px] text-text-muted">
                  Con {b.total.used} dimensiones.
                  {b.total.strongest ? ` Lo que más te sostiene: ${BALANCE_LABEL[b.total.strongest].toLowerCase()}.` : ""}
                  {b.total.weakest && b.total.weakest !== b.total.strongest
                    ? ` Lo que más pide atención: ${BALANCE_LABEL[b.total.weakest].toLowerCase()}.`
                    : ""}
                </p>
              </>
            ) : (
              <p className="mt-1 text-[14px] text-text-muted">
                Hacen falta al menos 3 dimensiones con datos para un puntaje general (hay {b.total.used}). Abajo ves qué falta en cada una.
              </p>
            )}
          </Card>

          <BlockCard icon={<Scale />} title="Por dimensión">
            <ul className="flex flex-col gap-4">
              {withData.map((d) => (
                <li key={d.dim} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2 text-[14px]">
                    <span className="text-text">{BALANCE_LABEL[d.dim]}</span>
                    <span className="tabular-nums text-text">{d.score}</span>
                  </div>
                  <Progress value={d.score as number} label={`${BALANCE_LABEL[d.dim]}: ${d.score}`} tone={(d.score as number) < 50 ? "warning" : "gradient"} />
                  <span className="text-[12px] text-text-muted">{d.why}</span>
                </li>
              ))}
            </ul>
            {without.length ? (
              <div className={withData.length ? "mt-5 border-t border-border pt-4" : ""}>
                <p className="mb-2 font-mono text-[11px] uppercase tracking-[0.14em] text-text-faint">Sin datos todavía</p>
                <ul className="flex flex-col gap-1.5 text-[13px]">
                  {without.map((d) => (
                    <li key={d.dim}>
                      <span className="text-text">{BALANCE_LABEL[d.dim]}:</span> <span className="text-text-muted">{d.why}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </BlockCard>
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <BlockCard icon={<History />} title="Mes a mes">
            {b.history.length ? (
              <ul className="flex flex-col divide-y divide-border text-[14px]">
                {b.history.map((h) => (
                  <li key={h.month} className="flex items-center justify-between py-2">
                    <span className="text-text">
                      {monthName(Number(h.month.slice(5, 7)))} {h.month.slice(0, 4)}
                    </span>
                    <span className="tabular-nums text-text-muted">{h.score ?? "Sin puntaje"}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[14px] text-text-muted">La evolución empieza este mes: se guarda una foto por mes cuando mirás esta pantalla.</p>
            )}
          </BlockCard>
          <BlockCard icon={<SlidersHorizontal />} title="Qué pesa más para vos">
            <BalanceWeightsForm weights={b.prefs.weights} />
          </BlockCard>
        </div>
      </div>
    </div>
  );
}
