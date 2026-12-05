import { formatDate, formatPct, LP, label, type PeriodKey } from "@agencyos/core";
import { type PortfolioAnalysis, portfolioAnalysis } from "@agencyos/modules/market/queries";
import { AllocationBars, BlockCard, Card, EmptyState, PriceLine } from "@agencyos/ui";
import { CalendarRange, CircleAlert, CircleCheck, CircleX, Coins, HeartPulse, Layers, LineChart, Network, PieChart, ShieldAlert, Wallet } from "lucide-react";
import Link from "next/link";
import { KIND_COLORS, usd } from "@/components/invest/format";
import { InvestHeader } from "@/components/invest/invest-header";
import { investCtx, Stat } from "@/components/invest/server";
import { heatBg, MarketChip, MarketFootnote, Pct, pctF, toneOf } from "@/components/market/ui";

export const metadata = { title: "Análisis · Inversiones" };

const PERIOD_KEYS: PeriodKey[] = ["1m", "3m", "ytd", "1a", "todo"];
const COLORS = ["#4F7A52", "#5F7FA0", "#B7791F", "#7A4E7E", "#C2703D", "#2F6F6A", "#8C6A4F", "#9C6B5A", "#857B70"];

const TONE_ICON = {
  good: <CircleCheck className="size-4 text-success" aria-hidden />,
  warn: <CircleAlert className="size-4 text-warning" aria-hidden />,
  bad: <CircleX className="size-4 text-danger" aria-hidden />,
};

function Explain({ children }: { children: string }) {
  return (
    <details className="text-[12px]">
      <summary className="inline-flex min-h-11 cursor-pointer items-center text-accent hover:underline md:min-h-0">¿Qué es?</summary>
      <p className="mt-1 leading-relaxed text-text-muted">{children}</p>
    </details>
  );
}

function Exposure({ title, items, kind }: { title: string; items: PortfolioAnalysis["exposure"]["moneda"]; kind?: boolean }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-text-muted">{title}</p>
      <AllocationBars
        data={items.map((x, i) => ({
          key: x.key,
          label: kind ? label(LP.investKind, x.key) : x.key,
          pct: x.pct,
          target: null,
          color: kind ? (KIND_COLORS[x.key] ?? "#5F574D") : (COLORS[i % COLORS.length] as string),
          display: `${formatPct(x.pct, { decimals: 0 })} · ${usd(x.value)}`,
        }))}
      />
    </div>
  );
}

function Correlation({ corr }: { corr: NonNullable<PortfolioAnalysis["corr"]> }) {
  const pairs: { a: string; b: string; v: number }[] = [];
  corr.m.forEach((row, i) => {
    row.forEach((v, j) => {
      if (j > i && v !== null) pairs.push({ a: corr.keys[i]?.label ?? "", b: corr.keys[j]?.label ?? "", v });
    });
  });
  pairs.sort((x, y) => y.v - x.v);
  const word = (v: number) =>
    v >= 0.7 ? "se mueven casi igual" : v >= 0.4 ? "se parecen bastante" : v >= 0.1 ? "se parecen poco" : v > -0.1 ? "no tienen relación" : "van al revés";
  return (
    <>
      <ul className="flex flex-col divide-y divide-border md:hidden">
        {pairs.slice(0, 8).map((p) => (
          <li key={`${p.a}-${p.b}`} className="flex items-center justify-between gap-3 py-2 text-[13px]">
            <span>
              {p.a} y {p.b} <span className="text-text-muted">· {word(p.v)}</span>
            </span>
            <span className="font-mono tabular-nums">{p.v.toLocaleString("es-AR", { maximumFractionDigits: 2 })}</span>
          </li>
        ))}
      </ul>
      <table className="hidden w-full text-[12px] md:table">
        <caption className="sr-only">Correlación de los rendimientos diarios del último año (1 = se mueven igual, 0 = sin relación, −1 = al revés)</caption>
        <thead>
          <tr>
            <td />
            {corr.keys.map((k) => (
              <th key={k.key} scope="col" className="px-1 py-1 text-center font-mono font-medium text-text-muted">
                {k.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {corr.keys.map((k, i) => (
            <tr key={k.key}>
              <th scope="row" className="py-1 pr-2 text-left font-mono font-medium text-text-muted">
                {k.label}
              </th>
              {corr.m[i]?.map((v, j) => (
                <td
                  key={corr.keys[j]?.key}
                  className="px-1 py-1.5 text-center font-mono tabular-nums text-text"
                  style={{ background: v === null || i === j ? "var(--surface-2)" : heatBg(v, 1) }}
                >
                  {v === null ? "—" : v.toLocaleString("es-AR", { maximumFractionDigits: 2 })}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-[12px] leading-relaxed text-text-muted">
        Si todo se mueve igual (cerca de 1), cuando cae una caen todas. Para que la cartera aguante mejor, conviene tener cosas que se muevan distinto.
      </p>
    </>
  );
}

function Monthly({ m }: { m: PortfolioAnalysis["monthly"] }) {
  return (
    <div className="flex flex-col gap-4">
      {m.years.slice(0, 4).map((y) => (
        <div key={y.year} className="flex flex-col gap-1.5">
          <p className="flex items-baseline justify-between text-[13px]">
            <span className="font-semibold">{y.year}</span>
            <span>
              Año <Pct f={y.values[12]} />
            </span>
          </p>
          <ul className="grid grid-cols-4 gap-1 sm:grid-cols-6 lg:grid-cols-12">
            {m.months.map((name, i) => {
              const v = y.values[i] ?? null;
              return (
                <li
                  key={name}
                  className="flex flex-col items-center rounded-md px-1 py-1.5 text-[11px]"
                  style={{ background: v === null ? "var(--surface-2)" : heatBg(v, 0.08) }}
                >
                  <span className="text-text">{name}</span>
                  <span className="font-mono tabular-nums text-text">{v === null ? "—" : pctF(v)}</span>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

export default async function AnalisisPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const ctx = await investCtx();
  const sp = await searchParams;
  const period = PERIOD_KEYS.includes(sp.p as PeriodKey) ? (sp.p as PeriodKey) : "1a";
  const a = await portfolioAnalysis(ctx, { period });

  if (a.empty)
    return (
      <div className="mx-auto max-w-6xl">
        <InvestHeader active="analisis" title="Análisis" />
        <Card>
          <EmptyState
            icon={<LineChart />}
            title="Cargá tus operaciones para ver el análisis"
            description="Con tus compras y ventas armamos cuánto rindió tu cartera de verdad (sin que los aportes lo inflen), contra el S&P 500, el panel líder, Bitcoin, la inflación y el dólar; el riesgo, la exposición real y un chequeo de salud."
            action={
              <Link href="/inversiones" className="text-accent hover:underline">
                Ir a la cartera
              </Link>
            }
          />
        </Card>
      </div>
    );

  const spy = a.vsBenches.find((b) => b.key === "spy");
  const beat = a.ret !== null && spy ? a.ret - spy.ret : null;
  const periodLabel = a.periods.find((p) => p.key === a.period)?.label ?? "";
  const r = a.risk;

  return (
    <div className="mx-auto max-w-6xl">
      <InvestHeader active="analisis" title="Análisis" description="Cuánto rindió tu cartera de verdad, contra qué, con cuánto riesgo y qué conviene mirar." />
      <div className="no-scrollbar -mx-4 mb-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0" role="group" aria-label="Período">
        {a.periods.map((p) => (
          <MarketChip key={p.key} href={`/inversiones/analisis${p.key === "1a" ? "" : `?p=${p.key}`}`} active={p.key === a.period}>
            {p.label}
          </MarketChip>
        ))}
      </div>

      <div className="mb-4 grid grid-cols-2 gap-2.5 md:grid-cols-4">
        <Stat title="Tu cartera hoy">{usd(a.valueUsd)}</Stat>
        <Stat title={`Rendimiento · ${periodLabel}`} hint={`Desde el ${formatDate(a.start)}, sin contar aportes`}>
          <span className={toneOf(a.ret)}>{pctF(a.ret)}</span>
        </Stat>
        <Stat title="Contra el S&P 500" hint={spy ? `El S&P 500 hizo ${pctF(spy.ret)}` : "Sin datos del S&P 500"}>
          <span className={toneOf(beat)}>{beat === null ? "—" : `${pctF(beat)}`}</span>
        </Stat>
        <Stat title="En pesos" hint={a.ars.inflation !== null ? `Inflación del período: ${pctF(a.ars.inflation)}` : "Sin datos de inflación"}>
          <span className={toneOf(a.ars.ret)}>{pctF(a.ars.ret)}</span>
        </Stat>
      </div>

      <BlockCard icon={<LineChart />} title="Tu cartera contra el mercado (base 100)" className="mb-4">
        {a.index.length > 1 ? (
          <>
            <PriceLine
              points={a.index.map((x) => ({ day: x.day, value: x.close }))}
              lines={a.benches.map((b) => ({ label: b.label, color: b.color, dashed: true, values: b.series.map((s) => s.close) }))}
              format={(v) => v.toLocaleString("es-AR", { maximumFractionDigits: 0 })}
              label={`Rendimiento de tu cartera contra ${a.benches.map((b) => b.label).join(", ")}, base 100`}
              mainLabel="Tu cartera"
            />
            <ul className="mt-3 grid grid-cols-2 gap-2 text-[13px] md:grid-cols-5">
              <li className="flex flex-col">
                <span className="text-text-muted">Tu cartera</span>
                <Pct f={a.ret} />
              </li>
              {a.vsBenches.map((b) => (
                <li key={b.key} className="flex flex-col">
                  <span className="text-text-muted">{b.label}</span>
                  <Pct f={b.ret} />
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[12px] leading-relaxed text-text-muted">
              Es el rendimiento «ponderado por tiempo» (el que usan los fondos): mide cómo rindió lo que tenías cada día, sin que una compra o un retiro lo
              inflen o lo achiquen.
            </p>
          </>
        ) : (
          <p className="text-[14px] text-text-muted">Todavía hay pocos días para comparar. Probá con un período más largo.</p>
        )}
      </BlockCard>

      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <BlockCard icon={<Wallet />} title="Lo que vale contra lo que pusiste">
          {a.evolution.length > 1 ? (
            <PriceLine
              points={a.evolution.map((x) => ({ day: x.day, value: x.value }))}
              lines={[{ label: "Plata puesta", color: "var(--text-muted)", dashed: true, values: a.evolution.map((x) => x.invested) }]}
              format={(v) => usd(v)}
              label="Valor de la cartera en dólares contra la plata puesta"
              mainLabel="Lo que vale"
            />
          ) : (
            <p className="text-[14px] text-text-muted">Todavía hay pocos días.</p>
          )}
        </BlockCard>
        <BlockCard icon={<Coins />} title="¿Le ganaste a la inflación y al dólar?">
          <ul className="flex flex-col gap-3 text-[14px]">
            <li className="flex items-baseline justify-between gap-3">
              <span>Tu cartera, medida en pesos</span>
              <Pct f={a.ars.ret} />
            </li>
            <li className="flex items-baseline justify-between gap-3">
              <span>Inflación del período (INDEC)</span>
              <Pct f={a.ars.inflation} />
            </li>
            <li className="flex items-baseline justify-between gap-3">
              <span>Dólar MEP</span>
              <Pct f={a.ars.mep} />
            </li>
          </ul>
          <p className="mt-3 text-[13px] leading-relaxed text-text-muted">
            {a.ars.ret === null || a.ars.inflation === null
              ? "Faltan datos del dólar o de la inflación para comparar."
              : a.ars.ret > a.ars.inflation
                ? `Le ganaste a la inflación por ${pctF((1 + a.ars.ret) / (1 + a.ars.inflation) - 1)}: tu plata compra más que antes.`
                : `La inflación te ganó por ${pctF((1 + a.ars.inflation) / (1 + a.ars.ret) - 1)}: en pesos, tu plata compra menos que antes.`}
            {a.ars.mep !== null && a.ret !== null ? ` En dólares, tu cartera hizo ${pctF(a.ret)}.` : ""}
          </p>
        </BlockCard>
      </div>

      <BlockCard icon={<HeartPulse />} title={`Chequeo de salud: ${a.health.score} de 100 · ${a.health.label}`} className="mb-4">
        <ul className="flex flex-col divide-y divide-border">
          {a.health.findings.map((f) => (
            <li key={f.key} className="flex gap-3 py-3 first:pt-0 last:pb-0">
              <span className="mt-0.5 shrink-0">{TONE_ICON[f.tone]}</span>
              <div className="flex min-w-0 flex-col gap-0.5">
                <p className="text-[15px] font-medium leading-snug">{f.title}</p>
                <p className="text-[14px] leading-relaxed text-text-muted">{f.text}</p>
              </div>
            </li>
          ))}
        </ul>
      </BlockCard>

      <BlockCard icon={<ShieldAlert />} title={`Riesgo · ${periodLabel}`} className="mb-4">
        <div className="grid grid-cols-2 gap-x-4 gap-y-4 md:grid-cols-3">
          <div className="flex flex-col gap-0.5">
            <span className="text-[12px] text-text-muted">Rendimiento anual equivalente</span>
            <span className="text-[18px] font-semibold">
              <Pct f={r.annualReturn} />
            </span>
            <Explain>Lo que rendiría por año si siguiera al mismo ritmo. Con menos de 3 meses no se calcula.</Explain>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-[12px] text-text-muted">Volatilidad anual</span>
            <span className="text-[18px] font-semibold tabular-nums">{r.vol === null ? "—" : formatPct(r.vol * 100, { decimals: 0 })}</span>
            <Explain>Cuánto sube y baja en un año normal. El S&P 500 ronda el 15 a 20 %; Bitcoin, más del 50 %.</Explain>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-[12px] text-text-muted">Peor caída</span>
            <span className="text-[18px] font-semibold">
              <Pct f={r.maxDrawdown} />
            </span>
            <Explain>Lo máximo que cayó desde un pico hasta el fondo en el período. Preguntate si lo aguantarías sin vender.</Explain>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-[12px] text-text-muted">Relación riesgo-rendimiento (Sharpe)</span>
            <span className="text-[18px] font-semibold tabular-nums">
              {r.sharpe === null ? "—" : r.sharpe.toLocaleString("es-AR", { maximumFractionDigits: 2 })}
            </span>
            <Explain>
              Cuánto rendimiento extra (sobre una tasa segura del 4 % en dólares) consigue por cada unidad de riesgo. Más de 1 es muy bueno; menos de 0, rindió
              menos que lo seguro.
            </Explain>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-[12px] text-text-muted">Beta contra el S&P 500</span>
            <span className="text-[18px] font-semibold tabular-nums">
              {r.beta === null ? "—" : r.beta.toLocaleString("es-AR", { maximumFractionDigits: 2 })}
            </span>
            <Explain>
              Si el S&P 500 se mueve 1 %, tu cartera se mueve en promedio esto. 1 = igual; más de 1 = exagera los movimientos; menos = es más tranquila.
            </Explain>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-[12px] text-text-muted">Mejor y peor día</span>
            <span className="text-[14px]">
              <Pct f={r.best?.pct} /> · <Pct f={r.worst?.pct} />
            </span>
            {r.worst ? <span className="text-[12px] text-text-muted">El peor fue el {formatDate(r.worst.day)}</span> : null}
          </div>
        </div>
      </BlockCard>

      <BlockCard icon={<PieChart />} title="Exposición real" className="mb-4">
        <p className="mb-4 text-[13px] leading-relaxed text-text-muted">
          Los CEDEARs, las acciones de afuera y la cripto siguen al dólar aunque los pagues en pesos: si el dólar sube, valen más pesos. Por eso se cuentan como
          dólar.{" "}
          {a.concentration.count > 0
            ? `Tenés ${a.concentration.count} posiciones; equivalen a ${a.concentration.effectiveN.toLocaleString("es-AR", { maximumFractionDigits: 1 })} iguales.`
            : ""}
        </p>
        <div className="grid gap-6 md:grid-cols-2">
          <Exposure title="Moneda real" items={a.exposure.moneda} />
          <Exposure title="Región" items={a.exposure.region} />
          <Exposure title="Sector" items={a.exposure.sector} />
          <Exposure title="Tipo" items={a.exposure.tipo} kind />
          {a.exposure.broker.length > 1 ? <Exposure title="Broker" items={a.exposure.broker} /> : null}
        </div>
      </BlockCard>

      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <BlockCard icon={<Network />} title="¿Se mueven juntas? (último año)">
          {a.corr ? (
            <Correlation corr={a.corr} />
          ) : (
            <p className="text-[14px] text-text-muted">Hace falta tener al menos dos activos con 2 meses de precios.</p>
          )}
        </BlockCard>
        <BlockCard icon={<Layers />} title="Dividendos y rentas">
          <div className="flex flex-col gap-3 text-[14px]">
            <p className="flex items-baseline justify-between gap-3">
              <span>Cobrados en los últimos 12 meses</span>
              <span className="font-semibold tabular-nums">{usd(a.dividends.receivedUsd)}</span>
            </p>
            {a.dividends.estimates.length ? (
              <>
                <p className="flex items-baseline justify-between gap-3">
                  <span>Estimado por año (según lo que pagaron)</span>
                  <span className="font-semibold tabular-nums">{usd(a.dividends.estimatedUsd)}</span>
                </p>
                <ul className="flex flex-col divide-y divide-border text-[13px]">
                  {a.dividends.estimates.map((e) => (
                    <li key={e.symbol} className="flex items-baseline justify-between gap-3 py-2">
                      <span>
                        <span className="font-semibold">{e.symbol}</span>{" "}
                        <span className="text-text-muted">
                          rinde {formatPct(e.yieldPct, { decimals: 1 })} {e.frequency ? `· pago ${e.frequency}` : ""}
                          {e.next ? ` · próximo ≈ ${formatDate(e.next)}` : ""}
                        </span>
                      </span>
                      <span className="font-mono tabular-nums">{usd(e.annualUsd)}</span>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
            {a.dividends.received.length ? (
              <ul className="flex flex-col divide-y divide-border text-[13px]">
                {a.dividends.received.slice(0, 6).map((d) => (
                  <li key={`${d.symbol}-${d.day}`} className="flex items-baseline justify-between gap-3 py-2">
                    <span>
                      {d.symbol} <span className="text-text-muted">· {formatDate(d.day)}</span>
                    </span>
                    <span className="font-mono tabular-nums">{d.currency === "USD" ? usd(d.amount) : `$ ${d.amount.toLocaleString("es-AR")}`}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-text-muted">No registraste cobros de dividendos o rentas en el último año.</p>
            )}
          </div>
        </BlockCard>
      </div>

      {a.monthly.years.length ? (
        <BlockCard icon={<CalendarRange />} title="Mes a mes">
          <Monthly m={a.monthly} />
        </BlockCard>
      ) : null}
      <MarketFootnote />
    </div>
  );
}
