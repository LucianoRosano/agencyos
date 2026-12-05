import { SECTOR_LABEL, type SignalLevel } from "@agencyos/core";
import { type MarketOverview, marketOverview, type SignalRow } from "@agencyos/modules/market/queries";
import { BlockCard, Card, EmptyState, Gauge, PriceLine, Sparkline } from "@agencyos/ui";
import { Activity, Bitcoin, Flame, Gauge as GaugeIcon, Grid3x3, LineChart, ListOrdered } from "lucide-react";
import Link from "next/link";
import { InvestHeader } from "@/components/invest/invest-header";
import { autoPricesAvailable, investCtx } from "@/components/invest/server";
import { RefreshMarketButton } from "@/components/market/refresh-button";
import { detailHref, HeatTile, MarketChip, MarketFootnote, Pct, priceOf, RefCard, SignalBadge, ThermoCard } from "@/components/market/ui";

export const metadata = { title: "Mercado · Inversiones" };

type SP = { m?: string; o?: string };

const FILTERS = [
  { key: "todas", label: "Todas" },
  { key: "mio", label: "Lo mío" },
  { key: "ar", label: "Argentina" },
  { key: "us", label: "EE. UU." },
  { key: "cripto", label: "Cripto" },
] as const;
const ORDERS = [
  { key: "puntaje", label: "Puntaje" },
  { key: "hoy", label: "Hoy" },
  { key: "mes", label: "1 mes" },
  { key: "ano", label: "1 año" },
] as const;

const qs = (sp: SP, patch: Partial<SP>) => {
  const next = { ...sp, ...patch };
  const p = new URLSearchParams();
  if (next.m && next.m !== "todas") p.set("m", next.m);
  if (next.o && next.o !== "puntaje") p.set("o", next.o);
  const s = p.toString();
  return `/inversiones/mercado${s ? `?${s}` : ""}`;
};

function sortRows(rows: SignalRow[], o: string) {
  const v = (r: SignalRow) =>
    o === "hoy" ? r.signal.d1 : o === "mes" ? r.signal.m1 : o === "ano" ? r.signal.y1 : r.signal.score === null ? null : r.signal.score;
  return [...rows].sort((a, b) => (v(b) ?? Number.NEGATIVE_INFINITY) - (v(a) ?? Number.NEGATIVE_INFINITY));
}

const MARKET_LABEL: Record<SignalRow["market"], string> = { ar: "Argentina", us: "EE. UU.", cripto: "Cripto", otro: "Tuyo" };

function MineTag({ r }: { r: SignalRow }) {
  if (!r.mine) return null;
  return <span className="rounded bg-accent-soft px-1.5 text-[11px] font-medium text-accent">{r.mine === "tengo" ? "Lo tenés" : "Lo seguís"}</span>;
}

function SignalTable({ rows }: { rows: SignalRow[] }) {
  return (
    <>
      {/* Celular: tarjetas */}
      <ul className="flex flex-col gap-2 md:hidden">
        {rows.map((r) => (
          <li key={r.key}>
            <Link
              href={detailHref(r.key)}
              className="flex flex-col gap-2 rounded-[var(--radius-card)] border border-border bg-surface p-3 focus-visible:outline-2 focus-visible:outline-accent"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 font-semibold text-text">
                    {r.ticker} <MineTag r={r} />
                  </p>
                  <p className="truncate text-[12px] text-text-muted">
                    {r.name} · {MARKET_LABEL[r.market]}
                  </p>
                </div>
                <SignalBadge level={r.signal.level as SignalLevel} score={r.signal.score} compact />
              </div>
              <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] text-text-muted">
                <span>{priceOf(r.signal.price, r.unit)}</span>
                <span>
                  Hoy <Pct f={r.signal.d1} />
                </span>
                <span>
                  1 año <Pct f={r.signal.y1} />
                </span>
              </p>
              <p className="text-[13px] leading-snug text-text-muted">{r.signal.summary}</p>
            </Link>
          </li>
        ))}
      </ul>
      {/* Escritorio: tabla */}
      <div className="hidden md:block">
        <table className="w-full text-[13px]">
          <caption className="sr-only">Indicador de acciones: puntaje técnico de 0 a 100 y rendimientos</caption>
          <thead>
            <tr className="border-b border-border text-left font-mono text-[11px] uppercase tracking-[0.04em] text-text-muted">
              <th scope="col" className="py-2 pr-3 font-medium">
                Activo
              </th>
              <th scope="col" className="py-2 pr-3 font-medium">
                Señal
              </th>
              <th scope="col" className="py-2 pr-3 text-right font-medium">
                Precio
              </th>
              <th scope="col" className="py-2 pr-3 text-right font-medium">
                Hoy
              </th>
              <th scope="col" className="py-2 pr-3 text-right font-medium">
                1 mes
              </th>
              <th scope="col" className="py-2 pr-3 text-right font-medium">
                1 año
              </th>
              <th scope="col" className="py-2 pr-3 text-right font-medium">
                RSI
              </th>
              <th scope="col" className="hidden py-2 font-medium xl:table-cell">
                En una línea
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="border-b border-border/70 align-top last:border-0 hover:bg-surface-2/50">
                <th scope="row" className="py-2.5 pr-3 text-left font-normal">
                  <Link href={detailHref(r.key)} className="group flex flex-col focus-visible:outline-2 focus-visible:outline-accent">
                    <span className="flex items-center gap-2 font-semibold text-text group-hover:underline">
                      {r.ticker} <MineTag r={r} />
                    </span>
                    <span className="max-w-[14rem] truncate text-[12px] text-text-muted">
                      {r.name} · {SECTOR_LABEL[r.sector]}
                    </span>
                  </Link>
                </th>
                <td className="py-2.5 pr-3">
                  <SignalBadge level={r.signal.level as SignalLevel} score={r.signal.score} />
                </td>
                <td className="py-2.5 pr-3 text-right font-mono tabular-nums">{priceOf(r.signal.price, r.unit)}</td>
                <td className="py-2.5 pr-3 text-right">
                  <Pct f={r.signal.d1} />
                </td>
                <td className="py-2.5 pr-3 text-right">
                  <Pct f={r.signal.m1} />
                </td>
                <td className="py-2.5 pr-3 text-right">
                  <Pct f={r.signal.y1} />
                </td>
                <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-text-muted">{r.signal.rsi === null ? "—" : Math.round(r.signal.rsi)}</td>
                <td className="hidden max-w-[22rem] py-2.5 text-[12px] leading-snug text-text-muted xl:table-cell">{r.signal.summary}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function CryptoCard({ c }: { c: NonNullable<MarketOverview["thermo"]["crypto"]> }) {
  return (
    <Card className="flex min-w-0 flex-col gap-3 p-4 md:p-5">
      <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-text-muted">Cripto</p>
      <Gauge value={c.value} caption={c.label} label="Miedo y codicia cripto" />
      <p className="text-[14px] leading-relaxed text-text-muted">
        Promedio de la semana {Math.round(c.week ?? c.value)}, del mes {Math.round(c.month ?? c.value)}. En el año estuvo entre {Math.round(c.yearLow)} y{" "}
        {Math.round(c.yearHigh)}.
        {c.btcDominance ? ` Bitcoin es el ${c.btcDominance.toLocaleString("es-AR", { maximumFractionDigits: 1 })} % del mercado cripto.` : ""}
      </p>
      {c.spark.length > 5 ? <Sparkline values={c.spark} className="h-8 w-full" /> : null}
      <p className="text-[12px] text-text-faint">
        Fuente:{" "}
        <a href="https://alternative.me/crypto/fear-and-greed-index/" className="underline hover:text-text" target="_blank" rel="noopener noreferrer">
          Fear &amp; Greed Index de alternative.me
        </a>
      </p>
    </Card>
  );
}

export default async function MercadoPage({ searchParams }: { searchParams: Promise<SP> }) {
  const ctx = await investCtx();
  const sp = await searchParams;
  const o = await marketOverview(ctx);
  const auto = autoPricesAvailable();
  const filter = FILTERS.some((f) => f.key === sp.m) ? (sp.m as string) : "todas";
  const order = ORDERS.some((x) => x.key === sp.o) ? (sp.o as string) : "puntaje";
  const actions = auto ? <RefreshMarketButton /> : null;

  if (o.empty)
    return (
      <div className="mx-auto max-w-6xl">
        <InvestHeader active="mercado" title="Mercado" actions={actions} />
        <Card>
          <EmptyState
            icon={<Activity />}
            title="Todavía no hay datos del mercado"
            description={
              auto
                ? "Se bajan solos cada mañana (panel líder argentino, acciones de EE. UU., sectores, VIX, Bitcoin y el miedo y codicia cripto). Si querés verlos ya, actualizá ahora: tarda unos segundos."
                : "En este servidor los datos automáticos están apagados. Cuando se prendan, acá vas a ver el termómetro del mercado y el indicador de cada acción."
            }
            action={auto ? <RefreshMarketButton variant="primary" /> : undefined}
          />
        </Card>
        <MarketFootnote />
      </div>
    );

  const rows = sortRows(
    o.rows.filter((r) => (filter === "todas" ? true : filter === "mio" ? r.mine !== null : r.market === filter)),
    order,
  );
  const withScore = rows.filter((r) => r.signal.score !== null);
  const noData = rows.filter((r) => r.signal.score === null);
  const mineCount = o.rows.filter((r) => r.mine).length;
  const relPanel = o.charts.panelUsd.length > 1 && o.charts.spy.length > 1;

  return (
    <div className="mx-auto max-w-6xl">
      <InvestHeader
        active="mercado"
        title="Mercado"
        description="Cómo está el mercado hoy (miedo o codicia), cómo vienen los índices y el indicador de cada acción, con el porqué."
        actions={actions}
      />

      <section aria-labelledby="termometro" className="mb-6">
        <h2 id="termometro" className="mb-3 flex items-center gap-2 text-[15px] font-semibold">
          <GaugeIcon className="size-4 text-text-muted" aria-hidden /> Termómetro: ¿miedo o codicia?
        </h2>
        <div className="grid gap-3 md:grid-cols-3">
          <ThermoCard title={o.cclOk ? "Argentina (panel líder en dólares)" : "Argentina (panel líder en pesos)"} t={o.thermo.ar} />
          <ThermoCard title="EE. UU. (S&P 500)" t={o.thermo.us} />
          {o.thermo.crypto ? (
            <CryptoCard c={o.thermo.crypto} />
          ) : (
            <Card className="flex flex-col gap-2 p-4 md:p-5">
              <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-text-muted">Cripto</p>
              <p className="text-[14px] text-text-muted">Todavía no llegó el índice de miedo y codicia cripto de hoy.</p>
            </Card>
          )}
        </div>
      </section>

      {o.refs.length ? (
        <section aria-labelledby="referencias" className="mb-6">
          <h2 id="referencias" className="mb-3 flex items-center gap-2 text-[15px] font-semibold">
            <LineChart className="size-4 text-text-muted" aria-hidden /> Cómo vienen
          </h2>
          <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 lg:grid-cols-4">
            {o.refs.map((r) => (
              <RefCard key={r.key} r={r} href={r.key.startsWith("us:") || r.key.startsWith("cg:") ? detailHref(r.key) : undefined} />
            ))}
          </div>
        </section>
      ) : null}

      {relPanel ? (
        <BlockCard icon={<LineChart />} title="Argentina contra EE. UU. (último año, base 100)" className="mb-6">
          <PriceLine
            points={o.charts.panelUsd.map((p) => ({ day: p.day, value: (p.close / (o.charts.panelUsd[0]?.close ?? 1)) * 100 }))}
            lines={[
              {
                label: "S&P 500",
                color: "var(--accent-2)",
                dashed: true,
                values: o.charts.panelUsd.map((p) => {
                  const base = o.charts.spy.find((s) => s.day >= (o.charts.panelUsd[0]?.day ?? ""))?.close;
                  const v = [...o.charts.spy].reverse().find((s) => s.day <= p.day)?.close;
                  return base && v ? (v / base) * 100 : null;
                }),
              },
            ]}
            format={(v) => v.toLocaleString("es-AR", { maximumFractionDigits: 0 })}
            label="Panel líder argentino en dólares contra el S&P 500, base 100 hace un año"
            mainLabel="Panel líder (USD)"
          />
          <p className="mt-2 text-[13px] text-text-muted">
            La línea llena es el panel líder argentino medido en dólares (igual peso entre las {o.arHeat.length} acciones, dividido por el contado con liqui).
          </p>
        </BlockCard>
      ) : null}

      <section aria-labelledby="indicador" className="mb-6">
        <h2 id="indicador" className="mb-1 flex items-center gap-2 text-[15px] font-semibold">
          <ListOrdered className="size-4 text-text-muted" aria-hidden /> Indicador de acciones
        </h2>
        <p className="mb-3 text-[13px] leading-relaxed text-text-muted">
          Un puntaje de 0 a 100 con el precio de cada una: tendencia (medias de 50 y 200 días), impulso, fuerza contra su mercado, RSI, distancia al máximo y
          volatilidad. Hoy: {o.breadth.up} alcistas, {o.breadth.neutral} neutrales y {o.breadth.down} bajistas. Tocá una para ver el porqué.
        </p>
        <div className="no-scrollbar -mx-4 mb-2 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0" role="group" aria-label="Filtrar el indicador">
          {FILTERS.filter((f) => f.key !== "mio" || mineCount > 0).map((f) => (
            <MarketChip key={f.key} href={qs(sp, { m: f.key })} active={filter === f.key}>
              {f.label}
            </MarketChip>
          ))}
        </div>
        <div className="no-scrollbar -mx-4 mb-3 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0" role="group" aria-label="Ordenar por">
          {ORDERS.map((x) => (
            <MarketChip key={x.key} href={qs(sp, { o: x.key })} active={order === x.key}>
              {x.label}
            </MarketChip>
          ))}
        </div>
        <Card className="p-3 md:p-4">
          {withScore.length ? (
            <SignalTable rows={withScore} />
          ) : (
            <EmptyState
              icon={<ListOrdered />}
              title="Sin datos para este filtro"
              description="Hace falta al menos tres meses de precios para calcular el indicador."
              action={
                <Link href={qs(sp, { m: "todas" })} className="text-accent hover:underline">
                  Ver todas
                </Link>
              }
            />
          )}
          {noData.length ? (
            <p className="mt-3 text-[12px] text-text-faint">Sin historia suficiente todavía: {noData.map((r) => r.ticker).join(", ")}.</p>
          ) : null}
        </Card>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        {o.sectorsUs.length ? (
          <BlockCard icon={<Flame />} title="Sectores de EE. UU. (último mes)">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {[...o.sectorsUs]
                .sort((a, b) => (b.perf?.m1 ?? -9) - (a.perf?.m1 ?? -9))
                .map((s) => (
                  <HeatTile
                    key={s.symbol}
                    href={detailHref(`us:${s.symbol}`)}
                    title={s.name}
                    sub={`${s.symbol} · año ${s.perf?.ytd === null || s.perf?.ytd === undefined ? "—" : `${(s.perf.ytd * 100).toLocaleString("es-AR", { maximumFractionDigits: 0 })} %`}`}
                    f={s.perf?.m1 ?? null}
                  />
                ))}
            </div>
          </BlockCard>
        ) : null}
        {o.arHeat.length ? (
          <BlockCard icon={<Grid3x3 />} title={o.cclOk ? "Panel líder en dólares (último mes)" : "Panel líder en pesos (último mes)"}>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {[...o.arHeat]
                .sort((a, b) => (b.perf?.m1 ?? -9) - (a.perf?.m1 ?? -9))
                .map((s) => (
                  <HeatTile key={s.symbol} href={detailHref(`ar:${s.symbol}`)} title={s.symbol} sub={s.name} f={s.perf?.m1 ?? null} />
                ))}
            </div>
          </BlockCard>
        ) : null}
      </div>

      {o.thermo.crypto?.capMm ? (
        <p className="mt-4 flex items-center gap-2 text-[13px] text-text-muted">
          <Bitcoin className="size-4" aria-hidden />
          Todo el mercado cripto vale US$ {(o.thermo.crypto.capMm / 1000).toLocaleString("es-AR", { maximumFractionDigits: 2 })} billones.
        </p>
      ) : null}
      <MarketFootnote day={o.dataDay} />
    </div>
  );
}
