import { formatDate, LP, label } from "@agencyos/core";
import type { Insight } from "@agencyos/core/journal";
import { journalView } from "@agencyos/modules/invest/journal";
import { BlockCard, Card, EmptyState, HBars, PriceLine, Select } from "@agencyos/ui";
import { Calculator, Flame, Lightbulb, NotebookPen, ScrollText, ShieldAlert, Tags } from "lucide-react";
import Link from "next/link";
import { signedUsd, tone, usd } from "@/components/invest/format";
import { InvestHeader } from "@/components/invest/invest-header";
import { PlanningForm } from "@/components/invest/planning-form";
import { RiskCalculator } from "@/components/invest/risk-calculator";
import { investCtx, Stat } from "@/components/invest/server";

export const metadata = { title: "Diario y riesgo · Inversiones" };

const INSIGHT_TONE: Record<Insight["tone"], string> = {
  good: "border-success/40",
  warn: "border-warning/50",
  bad: "border-danger/40",
  info: "border-border",
};
const INSIGHT_LABEL: Record<Insight["tone"], string> = { good: "Bien", warn: "Ojo", bad: "Te cuesta", info: "Dato" };
const fmt = (v: number | null, d = 1) => (v === null ? "—" : v.toLocaleString("es-AR", { maximumFractionDigits: d }));
const rText = (v: number | null) => (v === null ? "—" : `${v > 0 ? "+" : ""}${fmt(v, 2)} R`);

export default async function DiarioPage({ searchParams }: { searchParams: Promise<{ anio?: string }> }) {
  const sp = await searchParams;
  const ctx = await investCtx();
  const year = sp.anio && /^\d{4}$/.test(sp.anio) ? sp.anio : undefined;
  const j = await journalView(ctx, { year });
  const s = j.stats;
  const pl = j.planning;

  const header = (
    <InvestHeader
      active="diario"
      title="Diario y riesgo"
      description="Aprendé de tus operaciones: qué te sale bien, qué te cuesta plata y cuánto estás arriesgando. Los profesionales viven de esto."
    />
  );

  const rules = (
    <BlockCard icon={<Calculator />} title="Cuánto comprar: tus reglas de riesgo" className="mt-5">
      <p className="mb-3 text-[14px] text-text-muted">
        La regla de los que duran: arriesgar poco en cada operación (1 % o menos de la cartera) para que una mala racha no te saque del juego. Con el stop de
        cada compra se calcula cuánto comprar; también lo ves al cargar una compra.
      </p>
      <PlanningForm
        fields={[
          { name: "riskPct", label: "Arriesgar por operación (%)", value: pl.riskPct, hint: "Lo habitual: 0,5 a 2 %" },
          { name: "maxPositionPct", label: "Tope por posición (%)", value: pl.maxPositionPct, hint: "Ninguna puede pesar más que esto" },
        ]}
        submit="Guardar reglas"
      />
      <div className="mt-5 border-t border-border pt-4">
        <p className="mb-3 font-mono text-[11px] uppercase tracking-[0.04em] text-text-muted">Calculadora</p>
        <RiskCalculator capital={j.capitalUsd} riskPct={pl.riskPct} maxPositionPct={pl.maxPositionPct} />
      </div>
      {j.kelly ? (
        <p className="mt-3 text-[13px] text-text-muted">
          Con tus números (aciertos {fmt(s.winRate * 100, 0)} %, ganás {fmt(s.payoff)} veces lo que perdés), el criterio de Kelly diría arriesgar hasta{" "}
          {fmt(j.kelly.full * 100)} % por operación; usá un cuarto: <strong className="text-text">{fmt(j.kelly.suggested * 100)} %</strong> como máximo.
        </p>
      ) : null}
    </BlockCard>
  );

  const heat = (
    <BlockCard icon={<Flame />} title="Riesgo abierto: si todo tocara su precio de revisión" className="mt-5">
      {j.heat.rows.length ? (
        <>
          <p className="text-[14px]">
            Perderías <strong className="tabular-nums">{usd(j.heat.riskUsd)}</strong> ({fmt(j.heat.riskPct)} % de la cartera)
            {j.heat.withoutStop.length ? (
              <>
                , y hay <strong>{usd(j.heat.withoutStopUsd)}</strong> sin precio de revisión (riesgo desconocido): {j.heat.withoutStop.join(", ")}.
              </>
            ) : (
              "."
            )}
          </p>
          <p className="mt-1 text-[13px] text-text-muted">
            El «precio de revisión» de cada activo funciona como stop. Ponelo en la ficha (Editar). Si el riesgo abierto pasa del 6–10 % de la cartera, estás
            muy expuesto a un mal día.
          </p>
          <ul className="mt-3 flex flex-col divide-y divide-border">
            {j.heat.rows.map((r) => (
              <li key={r.symbol} className="flex min-h-11 items-center justify-between gap-3 py-1.5 text-[14px]">
                <span className="font-semibold">{r.symbol}</span>
                <span className="text-right text-[13px] tabular-nums text-text-muted">
                  {r.riskUsd === null ? (
                    <span className="text-warning">Sin precio de revisión · {usd(r.valueUsd)}</span>
                  ) : (
                    `${usd(r.riskUsd)} en riesgo (${fmt(r.riskPct)} %) · stop ${fmt(r.stop, 2)}`
                  )}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="text-[14px] text-text-muted">Cuando tengas posiciones con precio, acá ves cuánto perderías si todas tocaran su stop.</p>
      )}
    </BlockCard>
  );

  if (!s.n && !j.years.length)
    return (
      <div className="mx-auto max-w-6xl">
        {header}
        <Card>
          <EmptyState
            icon={<NotebookPen />}
            title="Tu diario empieza con tu primera venta"
            description="Cada venta es una operación cerrada: acá vas a ver cuántas ganás, cuánto ganás contra cuánto perdés, en qué te equivocás más caro y qué jugada te sale mejor. Al cargar una compra, abrí «Plan y diario» y anotá el stop, el setup y cómo te sentías."
            action={
              <Link href="/inversiones/operaciones" className="text-[14px] font-medium text-accent hover:underline">
                Ir a Operaciones
              </Link>
            }
          />
        </Card>
        {rules}
        {heat}
      </div>
    );

  return (
    <div className="mx-auto max-w-6xl">
      {header}
      {j.years.length > 1 ? (
        <form method="get" className="mb-4 flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-[13px] font-medium text-text-muted">
            Año
            <Select name="anio" defaultValue={year ?? ""} className="min-w-28 text-base md:text-sm">
              <option value="">Todos</option>
              {j.years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </Select>
          </label>
          <button type="submit" className="min-h-11 rounded-md border border-border px-3 text-[14px] md:min-h-10">
            Ver
          </button>
        </form>
      ) : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat title="Operaciones cerradas" hint={`${s.wins} ganaron · ${s.losses} perdieron`}>
          {s.n}
        </Stat>
        <Stat title="Aciertos" hint={s.payoff !== null ? `Ganás ${fmt(s.payoff)} veces lo que perdés` : "Falta una ganadora y una perdedora"}>
          {fmt(s.winRate * 100, 0)} %
        </Stat>
        <Stat title="Por operación" hint={s.expectancyR !== null ? `${rText(s.expectancyR)} (con stop: ${s.withRisk})` : "Anotá el stop para medir en R"}>
          <span className={tone(s.expectancyUsd)}>{signedUsd(s.expectancyUsd)}</span>
        </Stat>
        <Stat title="Resultado" hint={s.profitFactor !== null ? `Factor de ganancia ${fmt(s.profitFactor, 2)}` : undefined}>
          <span className={tone(s.totalUsd)}>{signedUsd(s.totalUsd)}</span>
        </Stat>
      </div>

      <BlockCard icon={<Lightbulb />} title="Lo que dicen tus números" className="mt-5">
        <ul className="grid gap-2 md:grid-cols-2">
          {j.insights.map((x) => (
            <li key={x.title} className={`rounded-[10px] border p-3 ${INSIGHT_TONE[x.tone]}`}>
              <p className="text-[14px] font-medium">
                <span className="mr-2 font-mono text-[11px] uppercase tracking-[0.04em] text-text-muted">{INSIGHT_LABEL[x.tone]}</span>
                {x.title}
              </p>
              <p className="mt-1 text-[13px] text-text-muted">{x.text}</p>
            </li>
          ))}
        </ul>
      </BlockCard>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <BlockCard icon={<ScrollText />} title="Lo realizado, operación por operación">
          {s.curve.length >= 2 ? (
            <PriceLine points={s.curve} format={(v) => signedUsd(v)} label="Resultado acumulado de las operaciones cerradas" mainLabel="Acumulado" />
          ) : (
            <p className="text-[14px] text-text-muted">Con dos operaciones cerradas aparece la curva.</p>
          )}
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[13px]">
            <dt className="text-text-muted">Ganancia promedio</dt>
            <dd className="text-right tabular-nums">{s.wins ? signedUsd(s.avgWinUsd) : "—"}</dd>
            <dt className="text-text-muted">Pérdida promedio</dt>
            <dd className="text-right tabular-nums">{s.losses ? signedUsd(s.avgLossUsd) : "—"}</dd>
            <dt className="text-text-muted">Mejor / peor</dt>
            <dd className="text-right tabular-nums">
              {signedUsd(s.bestUsd)} / {signedUsd(s.worstUsd)}
            </dd>
            <dt className="text-text-muted">Rachas (ganadas / perdidas)</dt>
            <dd className="text-right tabular-nums">
              {s.maxWinStreak} / {s.maxLossStreak}
            </dd>
            <dt className="text-text-muted">Peor caída de lo realizado</dt>
            <dd className="text-right tabular-nums">{s.maxDrawdownUsd > 0 ? `−${usd(s.maxDrawdownUsd)}` : "—"}</dd>
            <dt className="text-text-muted">Días abiertas (ganadoras / perdedoras)</dt>
            <dd className="text-right tabular-nums">
              {fmt(s.avgDaysWin, 0)} / {fmt(s.avgDaysLoss, 0)}
            </dd>
          </dl>
        </BlockCard>

        <BlockCard icon={<Tags />} title="Por setup (qué jugada)">
          {s.bySetup.length ? (
            <ul className="flex flex-col divide-y divide-border">
              {s.bySetup.map((g) => (
                <li key={g.key} className="flex flex-wrap items-center justify-between gap-2 py-2 text-[14px]">
                  <span className="font-medium">{g.key}</span>
                  <span className="text-[13px] tabular-nums text-text-muted">
                    {g.n} · aciertos {fmt(g.winRate * 100, 0)} % · <span className={tone(g.avgUsd)}>{signedUsd(g.avgUsd)}</span> c/u
                    {g.avgR !== null ? ` · ${rText(g.avgR)}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          {s.byEmotion.length ? (
            <>
              <p className="mb-1 mt-4 font-mono text-[11px] uppercase tracking-[0.04em] text-text-muted">Según cómo te sentías al comprar</p>
              <ul className="flex flex-col divide-y divide-border">
                {s.byEmotion.map((g) => (
                  <li key={g.key} className="flex flex-wrap items-center justify-between gap-2 py-2 text-[14px]">
                    <span>{label(LP.journalEmotion, g.key)}</span>
                    <span className="text-[13px] tabular-nums text-text-muted">
                      {g.n} · <span className={tone(g.avgUsd)}>{signedUsd(g.avgUsd)}</span> c/u
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </BlockCard>
      </div>

      {s.byMistake.length ? (
        <BlockCard icon={<ShieldAlert />} title="Cuánto te costaron tus errores" className="mt-5">
          <HBars
            color="var(--danger)"
            data={s.byMistake
              .filter((m) => m.pnlUsd < 0)
              .map((m) => ({ label: `${label(LP.journalMistake, m.key)} (${m.n})`, value: -m.pnlUsd, display: signedUsd(m.pnlUsd) }))}
          />
          {s.byMistake.every((m) => m.pnlUsd >= 0) ? (
            <p className="text-[14px] text-text-muted">Los errores que marcaste no te costaron plata (todavía). Igual: anotalos como reglas.</p>
          ) : null}
        </BlockCard>
      ) : null}

      {rules}
      {heat}

      <BlockCard icon={<NotebookPen />} title={`Operaciones cerradas (${j.trades.length})`} className="mt-5">
        <ul className="flex flex-col divide-y divide-border">
          {j.trades.map((t) => (
            <li key={`${t.assetId}-${t.id ?? t.exitDate}`} className="flex flex-col gap-1 py-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link href={`/inversiones/activos/${t.assetId}`} className="font-semibold hover:text-accent">
                  {t.symbol}
                </Link>
                <span className={`text-[14px] font-semibold tabular-nums ${tone(t.pnlUsd)}`}>
                  {signedUsd(t.pnlUsd)} <span className="text-[12px] font-normal">({fmt(t.returnPct * 100)} %)</span>
                  {t.r !== null ? <span className="ml-2 text-[12px] font-normal">{rText(t.r)}</span> : null}
                </span>
              </div>
              <p className="text-[12px] text-text-muted">
                {formatDate(t.entryDate)} → {formatDate(t.exitDate)} · {t.days} días{t.setup ? ` · ${t.setup}` : ""}
                {t.emotion ? ` · ${label(LP.journalEmotion, t.emotion).toLowerCase()}` : ""}
                {t.mistakes.length ? ` · ${t.mistakes.map((m) => label(LP.journalMistake, m).toLowerCase()).join(", ")}` : ""}
                {t.discipline ? ` · plan ${t.discipline}/5` : ""}
              </p>
              {t.lesson ? <p className="text-[13px]">«{t.lesson}»</p> : null}
            </li>
          ))}
        </ul>
      </BlockCard>
      <p className="mt-4 text-[12px] text-text-faint">
        Cada venta es una operación: el resultado sale del precio promedio (como el resto de Inversiones y el informe para el contador); las fechas, el stop y
        el setup, de las compras que se venden primero. Los resultados en pesos se pasan a dólares con el MEP del día de la venta. Ideas de Van Tharp
        (R-múltiplos y expectativa) y del efecto disposición (Shefrin y Statman, 1985).
      </p>
    </div>
  );
}
