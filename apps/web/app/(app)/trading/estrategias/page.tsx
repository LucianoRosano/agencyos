import type { Metrics } from "@agencyos/core/trading/backtest";
import { TF_LABEL, type TfKey } from "@agencyos/core/trading/candles";
import { instrumentsFor, listStrategies } from "@agencyos/modules/trading/queries";
import { Badge, BlockCard, EmptyState } from "@agencyos/ui";
import { FlaskConical, LibraryBig, PencilRuler, Sparkles } from "lucide-react";
import Link from "next/link";
import { Money, STRATEGY_STATUS_LABEL, STRATEGY_STATUS_TONE } from "@/components/trading/bits";
import { fmtAt, fmtNum } from "@/components/trading/fmt";
import { TradingHeader } from "@/components/trading/header";
import { tradingCtx } from "@/components/trading/server";
import { FromTemplateForm, NewStrategyForm } from "@/components/trading/strategy-forms";

export const metadata = { title: "Estrategias" };

export default async function StrategiesPage() {
  const ctx = await tradingCtx();
  const [list, metas] = await Promise.all([listStrategies(ctx), instrumentsFor(ctx)]);
  const label = new Map(metas.map((m) => [m.key, m.label]));
  const instruments = metas.filter((m) => m.kind !== "macro").map((m) => ({ key: m.key, label: m.label, group: m.group, tfs: m.tfs }));
  return (
    <div className="mx-auto max-w-[1400px]">
      <TradingHeader
        active="estrategias"
        title="Estrategias"
        description="Reglas objetivas, versionadas y probadas con costos. Una estrategia no es rentable por su nombre: lo dice la prueba, y fuera de muestra."
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <BlockCard icon={<LibraryBig />} title={`Biblioteca (${list.length})`} className="lg:col-span-2">
          {list.length ? (
            <ul className="flex flex-col divide-y divide-border">
              {list.map((s) => {
                const m = s.lastTest?.metrics as Metrics | undefined;
                return (
                  <li key={s.id} className="flex flex-col gap-1 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/trading/estrategias/${s.id}`} className="font-medium text-text hover:underline">
                        {s.name}
                      </Link>
                      <Badge tone={STRATEGY_STATUS_TONE[s.status] ?? "neutral"}>{STRATEGY_STATUS_LABEL[s.status] ?? s.status}</Badge>
                      <span className="text-[13px] text-text-muted">
                        v{s.currentVersion} · {label.get(s.instrument) ?? s.instrument} · {TF_LABEL[s.tf as TfKey] ?? s.tf}
                      </span>
                      {m ? (
                        <span className="ml-auto text-[13px]">
                          <Money v={m.netProfit} /> · PF {fmtNum(m.profitFactor)} · {m.trades} op.
                        </span>
                      ) : null}
                    </div>
                    <p className="text-[12px] text-text-muted">
                      {s.tests ? `${s.tests} prueba${s.tests === 1 ? "" : "s"} · última ${fmtAt(s.lastTest?.createdAt)}` : "Sin probar"}
                      {s.lastTest && !s.lastTest.hasValidation ? " · sin validación fuera de muestra" : ""}
                    </p>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState
              compact
              icon={<LibraryBig />}
              title="Todavía no tenés estrategias"
              description="Empezá desde una plantilla o armá tus propias reglas."
            />
          )}
        </BlockCard>

        <BlockCard icon={<Sparkles />} title="Desde una plantilla">
          <FromTemplateForm instruments={instruments} />
        </BlockCard>

        <BlockCard icon={<FlaskConical />} title="Cómo se prueba">
          <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-text-muted">
            <li>Señal al cierre de la vela, ejecución a la apertura de la siguiente: sin mirar el futuro.</li>
            <li>Siempre con spread, comisión y deslizamiento del activo, escritos en el informe.</li>
            <li>70 % de los datos para ver cómo anda y 30 % final que no se toca (fuera de muestra).</li>
            <li>Walk-forward, Monte Carlo, sensibilidad de parámetros y resultados por régimen.</li>
            <li>No se marca «validada» sin una prueba fuera de muestra de la versión actual, y lo decidís vos.</li>
          </ul>
          <p className="mt-3 text-[12px] text-text-muted">
            Estrategias en Python: no disponibles. Ejecutar código requiere un entorno aislado que todavía no existe; nunca se corre código en el servidor
            principal.
          </p>
        </BlockCard>

        <BlockCard icon={<PencilRuler />} title="Armar reglas propias" className="lg:col-span-2">
          <details>
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-accent">Abrir el constructor</summary>
            <div className="mt-3">
              <NewStrategyForm instruments={instruments} />
            </div>
          </details>
        </BlockCard>
      </div>
    </div>
  );
}
