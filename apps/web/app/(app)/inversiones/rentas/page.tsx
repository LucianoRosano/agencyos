import { retirementView } from "@agencyos/modules/invest/retirement";
import { BlockCard, Button, Card, EmptyState, HBars, PriceLine, Progress, Select } from "@agencyos/ui";
import { CalendarClock, Coins, Flag, Scale, Settings2, Sprout } from "lucide-react";
import Link from "next/link";
import { usd } from "@/components/invest/format";
import { InvestHeader } from "@/components/invest/invest-header";
import { PlanningForm } from "@/components/invest/planning-form";
import { investCtx, Stat } from "@/components/invest/server";

export const metadata = { title: "Vivir de rentas · Inversiones" };

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const monthLabel = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}`;
const pct = (v: number, d = 1) => `${(v * 100).toLocaleString("es-AR", { maximumFractionDigits: d })} %`;
const years = (v: number) => `${(Math.round(v * 10) / 10).toLocaleString("es-AR")} años`;

export default async function RentasPage({ searchParams }: { searchParams: Promise<{ esc?: string }> }) {
  const sp = await searchParams;
  const ctx = await investCtx();
  const v = await retirementView(ctx, { scenario: sp.esc });
  const pl = v.planning;

  const form = (
    <BlockCard icon={<Settings2 />} title="Tus datos para vivir de rentas" className="mt-5">
      <p className="mb-3 text-[14px] leading-relaxed text-text-muted">
        Cuánto gastás por mes (en dólares), qué porcentaje pensás sacar por año, cuántos años tiene que durar y la inflación del dólar que suponés.
      </p>
      <PlanningForm
        fields={[
          { name: "monthlyExpenseUsd", label: "Gasto por mes (US$)", value: pl.monthlyExpenseUsd, placeholder: "1.500", hint: "Lo que necesitás para vivir" },
          { name: "withdrawalPct", label: "Sacar por año (%)", value: pl.withdrawalPct, hint: "3 a 4 % es lo prudente" },
          { name: "horizonYears", label: "Que dure (años)", value: pl.horizonYears, hint: "Si te retirás joven: 40 o más" },
          { name: "usdInflationPct", label: "Inflación en dólares (%)", value: pl.usdInflationPct, hint: "Histórica: 2 a 3 %" },
        ]}
        submit="Guardar"
      />
    </BlockCard>
  );

  const header = (
    <InvestHeader
      active="rentas"
      title="Vivir de rentas"
      description="Lo que ya te pagan tus inversiones, cuánto necesitás para vivir de ellas, cuándo llegás y cómo retirar sin que se termine. Todo en dólares de hoy."
    />
  );

  if (v.empty)
    return (
      <div className="mx-auto max-w-6xl">
        {header}
        <Card>
          <EmptyState
            icon={<Sprout aria-hidden />}
            title="Primero cargá tu cartera"
            description="Con tus inversiones y lo que cobrás de dividendos e intereses calculamos cuánto te falta para vivir de rentas."
            action={
              <Button asChild variant="primary">
                <Link href="/inversiones">Ir a la cartera</Link>
              </Button>
            }
          />
        </Card>
        {form}
      </div>
    );

  const inc = v.income;
  const sims = v.sims;
  const scenarioLabel = `${v.scenario.label.toLowerCase()} (${pct(v.scenario.annualReturn)} por año)`;

  return (
    <div className="mx-auto max-w-6xl">
      {header}

      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
        <Stat title="Cobraste en 12 meses" hint={`${usd(inc.monthlyAvg)} por mes en promedio`}>
          {usd(inc.total)}
        </Stat>
        <Stat title="Cubre de tus gastos" hint={pl.monthlyExpenseUsd ? `De ${usd(pl.monthlyExpenseUsd)} por mes` : "Cargá tu gasto mensual abajo"}>
          {v.coverage === null ? "—" : pct(v.coverage, 0)}
        </Stat>
        <Stat title="Tu cartera te daría" hint={`Sacando ${pct(pl.withdrawalPct / 100)} por año`}>
          {usd(v.sustainableMonthlyUsd)} <span className="text-[13px] font-normal text-text-muted">por mes</span>
        </Stat>
        <Stat title="Te falta" hint={v.yearsToGoal === null ? undefined : v.yearsToGoal === 0 ? "Ya llegaste" : `≈ ${years(v.yearsToGoal)} con tu ahorro`}>
          {v.target === null ? "—" : usd(Math.max(0, v.target - v.valueUsd))}
        </Stat>
      </div>

      {v.target !== null && v.progress !== null ? (
        <BlockCard icon={<Flag />} title={`Tu número de libertad: ${usd(v.target)}`} className="mt-5">
          <div className="flex flex-col gap-3 text-[14px]">
            <Progress value={v.progress * 100} label={`Llevás ${Math.round(v.progress * 100)} % del capital para vivir de rentas`} />
            <p>
              Tenés <strong className="tabular-nums">{usd(v.valueUsd)}</strong> = {pct(v.progress, 0)} de lo que necesitás para sacar{" "}
              {usd(pl.monthlyExpenseUsd)} por mes al {pct(pl.withdrawalPct / 100)} anual.
            </p>
            <p className="text-text-muted">
              {v.yearsToGoal === 0
                ? "Ya tenés el capital. Mirá abajo qué tan seguro es retirar y con qué regla."
                : v.yearsToGoal === null
                  ? `Ahorrando ${usd(v.monthlySavingUsd)} por mes no llegás en 60 años con el escenario ${scenarioLabel}. Subí el ahorro o bajá el gasto.`
                  : `Ahorrando ${usd(v.monthlySavingUsd)} por mes (tu promedio del último año) y con el escenario ${scenarioLabel}, llegás en ≈ ${years(v.yearsToGoal)}, en plata de hoy.`}
            </p>
            <ul className="grid gap-2 sm:grid-cols-3">
              {v.rates.map((r) => (
                <li key={r.rate} className="rounded-[10px] border border-border px-3 py-2">
                  <p className="font-mono text-[11px] uppercase tracking-[0.04em] text-text-muted">Sacando {pct(r.rate)}</p>
                  <p className="font-semibold tabular-nums">{usd(r.capital)}</p>
                </li>
              ))}
            </ul>
            <p className="text-[12px] text-text-muted">
              Cuanto menos sacás por año, más capital necesitás pero menos riesgo de que se termine. El 4 % salió de estudiar 30 años de retiro en EE. UU.; para
              40 años o más, lo prudente es 3 a 3,5 %.
            </p>
          </div>
        </BlockCard>
      ) : null}

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <BlockCard icon={<CalendarClock />} title="Cuánto cobrarías cada mes (próximos 12)">
          {inc.nextTotal > 0 ? (
            <>
              <HBars
                color="var(--success)"
                data={inc.next12.map((m) => ({ label: monthLabel(m.month), value: m.usd, display: m.usd > 0 ? usd(m.usd) : "—" }))}
              />
              <p className="mt-3 text-[12px] text-text-muted">
                Estimado repitiendo lo que cobraste el mismo mes del año pasado ({usd(inc.nextTotal)} en total). No sabe de aumentos ni de compras nuevas.
              </p>
            </>
          ) : (
            <p className="text-[14px] text-text-muted">
              Todavía no registraste dividendos, intereses ni recompensas en los últimos 12 meses. Cargalos en cada activo («Dividendo» o «Interés») y acá vas a
              ver tu calendario de cobros.
            </p>
          )}
        </BlockCard>
        <BlockCard icon={<Coins />} title="Quién te paga">
          {inc.bySymbol.length ? (
            <HBars data={inc.bySymbol.slice(0, 10).map((s) => ({ label: s.symbol, value: s.usd, display: usd(s.usd) }))} />
          ) : (
            <p className="text-[14px] text-text-muted">Sin cobros en los últimos 12 meses.</p>
          )}
          <p className="mt-3 text-[12px] text-text-muted">
            Cobraste en {inc.paidMonths} de los últimos 12 meses. Para vivir de rentas conviene que los cobros caigan en distintos meses.
          </p>
        </BlockCard>
      </div>

      <BlockCard icon={<Scale />} title="Cómo retirar sin que se termine" className="mt-5">
        <form method="get" className="mb-4 flex flex-wrap items-end gap-3" aria-label="Escenario de mercado">
          <label className="flex flex-col gap-1.5 text-[13px] font-medium" htmlFor="esc">
            Cómo está invertida la plata
            <Select id="esc" name="esc" defaultValue={v.scenario.key} className="text-base md:text-sm">
              {v.scenarios.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label} ({pct(s.annualReturn)} por año)
                </option>
              ))}
            </Select>
          </label>
          <Button type="submit" variant="secondary">
            Recalcular
          </Button>
        </form>

        {sims ? (
          <>
            <div className="grid gap-3 md:grid-cols-2">
              {(
                [
                  ["fijo", "Retiro fijo (regla del 4 %)", "Sacás lo mismo cada año, ajustado por inflación, pase lo que pase."],
                  [
                    "barandas",
                    "Con barandas (Guyton-Klinger)",
                    "Si la cartera cae fuerte recortás 10 % el retiro; si sube mucho, lo subís 10 %. Tras un año con pérdida no ajustás por inflación.",
                  ],
                ] as const
              ).map(([k, title, text]) => {
                const s = sims[k];
                return (
                  <Card key={k} className="flex flex-col gap-2 p-4">
                    <p className="font-semibold">{title}</p>
                    <p className="text-[13px] text-text-muted">{text}</p>
                    <p className="text-[28px] font-semibold tabular-nums leading-tight">{pct(s.success, 0)}</p>
                    <p className="text-[13px] text-text-muted">
                      de los {pl.horizonYears} años simulados 1.000 veces, la plata alcanzó.
                      {s.medianDepletionYear ? ` Cuando no alcanza, se termina hacia el año ${s.medianDepletionYear}.` : ""}
                    </p>
                    <ul className="flex flex-col gap-1 text-[13px]">
                      <li className="flex justify-between gap-3">
                        <span>Al final te queda (caso del medio)</span>
                        <span className="whitespace-nowrap tabular-nums">{usd(s.endReal.p50)}</span>
                      </li>
                      <li className="flex justify-between gap-3">
                        <span>Retiro anual más bajo (caso malo)</span>
                        <span className="whitespace-nowrap tabular-nums">{s.minSpendReal.p10 < 1 ? "Se termina la plata" : usd(s.minSpendReal.p10)}</span>
                      </li>
                      {k === "barandas" ? (
                        <li className="flex justify-between gap-3">
                          <span>Caminos con algún recorte</span>
                          <span className="whitespace-nowrap tabular-nums">{pct(s.cutShare, 0)}</span>
                        </li>
                      ) : null}
                    </ul>
                  </Card>
                );
              })}
            </div>
            <div className="mt-4">
              <PriceLine
                points={sims.barandas.rows.map((r) => ({ day: r.year === 0 ? "Hoy" : `Año ${r.year}`, value: r.p50 }))}
                lines={[
                  { label: "Fijo, caso del medio", color: "var(--text-muted)", values: sims.fijo.rows.map((r) => r.p50) },
                  { label: "Fijo, caso malo", color: "var(--danger)", dashed: true, values: sims.fijo.rows.map((r) => r.p10) },
                  { label: "Barandas, caso malo", color: "var(--warning)", dashed: true, values: sims.barandas.rows.map((r) => r.p10) },
                ]}
                format={(x) => usd(x)}
                mainLabel="Barandas, caso del medio"
                label={`Capital en plata de hoy durante ${pl.horizonYears} años. Retiro fijo: alcanza en ${pct(sims.fijo.success, 0)} de los casos; con barandas: ${pct(sims.barandas.success, 0)}.`}
              />
            </div>
          </>
        ) : (
          <p className="text-[14px] text-text-muted">Cargá tu gasto por mes abajo para simular el retiro con tu número de libertad.</p>
        )}
        <p className="mt-4 text-[14px] leading-relaxed">
          Con el escenario {scenarioLabel} y {pl.horizonYears} años, la tasa más alta que alcanzó en 9 de cada 10 casos fue{" "}
          <strong className="tabular-nums">{pct(v.safe.fijo)}</strong> con retiro fijo y <strong className="tabular-nums">{pct(v.safe.barandas)}</strong> con
          barandas (aceptando recortes).
        </p>
      </BlockCard>

      {form}

      <p className="mt-6 text-[12px] leading-relaxed text-text-faint">
        Simulación con supuestos, no una promesa ni una recomendación: no incluye impuestos ni comisiones. Fuentes: Bengen (1994), «Determining Withdrawal Rates
        Using Historical Data»; Guyton y Klinger (2006), «Decision Rules and Maximum Initial Withdrawal Rates»; Kitces, «Guyton-Klinger guardrails».
      </p>
    </div>
  );
}
