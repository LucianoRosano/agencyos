import { formatDate, formatPct, formatPrice, formatQty, LP, label } from "@agencyos/core";
import { journalSetups } from "@agencyos/modules/invest/journal";
import { getPlanning } from "@agencyos/modules/invest/planning";
import { getPortfolio } from "@agencyos/modules/invest/queries";
import { snapshotChanges } from "@agencyos/modules/invest/snapshots";
import { AllocationBars, BlockCard, Button, Card, EmptyState } from "@agencyos/ui";
import { BellRing, Briefcase, ChartCandlestick, Eye, FileSpreadsheet, History, PieChart, Plus } from "lucide-react";
import Link from "next/link";
import { KIND_COLORS, money, signed, signedUsd, tone, usd } from "@/components/invest/format";
import { NewAssetButton, NewTxButton, RefreshPricesButton, TargetsSheet } from "@/components/invest/invest-actions";
import { InvestHeader } from "@/components/invest/invest-header";
import { autoPricesAvailable, Change, HoldingCard, investCtx, KindChip, Stat, txAssetOf, txCapitalOf } from "@/components/invest/server";

export const metadata = { title: "Inversiones" };

const ALERT_TONE: Record<string, string> = {
  target: "text-success",
  buy: "text-success",
  stop: "text-danger",
  oversold: "text-danger",
  review: "text-warning",
  plan: "text-text",
  stale: "text-text-muted",
};

export default async function InversionesPage() {
  const ctx = await investCtx();
  const [p, planning, setups, snaps] = await Promise.all([getPortfolio(ctx), getPlanning(ctx), journalSetups(ctx), snapshotChanges(ctx)]);
  const capital = txCapitalOf(p, planning, setups);
  const auto = autoPricesAvailable();
  const brokers = p.brokers.map((b) => b.name).filter((b) => b !== "Sin broker");
  const txAssets = [...p.holdings, ...p.closed].map(txAssetOf);
  const hasAutoSource = [...p.holdings, ...p.watch].some((v) => v.priceSource !== "manual");
  const ars = (n: number) => (p.fx ? money(n * p.fx.rate, "ARS") : null);
  const hasDay = p.holdings.some((v) => v.dayChange !== null);
  const yearGain = p.totals.realizedYearUsd + p.totals.incomeYearUsd;

  const actions = (
    <>
      {auto && hasAutoSource ? <RefreshPricesButton /> : null}
      {txAssets.length ? (
        <Button asChild variant="ghost" size="sm">
          <a href="/inversiones/exportar" download aria-label="Descargar todo en Excel">
            <FileSpreadsheet className="size-4" aria-hidden />
            Excel
          </a>
        </Button>
      ) : null}
      {txAssets.length ? <NewTxButton assets={txAssets} capital={capital} /> : null}
      <NewAssetButton
        brokers={brokers}
        autoAvailable={auto}
        label="Agregar activo"
        variant={txAssets.length ? "secondary" : "primary"}
        icon={<Plus className="size-4" aria-hidden />}
      />
    </>
  );

  if (p.empty)
    return (
      <div className="mx-auto max-w-6xl">
        <InvestHeader active="resumen" title="Cartera" actions={actions} />
        <Card>
          <EmptyState
            icon={<ChartCandlestick />}
            title="Llevá el registro de tus inversiones"
            description="Cripto, CEDEARs, acciones, ETFs, bonos, FCI y plazos fijos en un solo lugar: cuánto tenés, cuánto pusiste, cómo van y tu plan para cada uno. No compra ni vende nada: es tu registro."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <NewAssetButton brokers={[]} autoAvailable={auto} label="Agregar el primero" variant="primary" />
                <NewAssetButton brokers={[]} autoAvailable={auto} watch label="Seguir uno sin tenerlo" variant="secondary" />
              </div>
            }
          />
        </Card>
      </div>
    );

  return (
    <div className="mx-auto max-w-6xl">
      <InvestHeader
        active="resumen"
        title="Cartera"
        description={
          p.fx
            ? `Totales en dólares; los activos en pesos se pasan con el dólar ${p.fx.label} ($ ${p.fx.rate.toLocaleString("es-AR")}).`
            : p.hasArs
              ? "Sin cotización del dólar: los activos en pesos no suman al total en dólares."
              : undefined
        }
        actions={actions}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat title="Valor de la cartera" hint={ars(p.totals.valueUsd) ? `≈ ${ars(p.totals.valueUsd)}` : undefined}>
          {usd(p.totals.valueUsd)}
        </Stat>
        <Stat title="Resultado sin vender" hint={p.totals.costUsd > 0 ? `Sobre ${usd(p.totals.costUsd)} invertidos` : undefined}>
          <span className={tone(p.totals.unrealizedUsd)}>{signedUsd(p.totals.unrealizedUsd)}</span>{" "}
          <span className={`text-[14px] ${tone(p.totals.unrealizedUsd)}`}>{formatPct(p.totals.unrealizedPct, { sign: true })}</span>
        </Stat>
        <Stat title="Hoy" hint={hasDay ? "Variación de las últimas 24 h" : "Con precios automáticos se ve la variación del día"}>
          <span className={tone(hasDay ? p.totals.dayChangeUsd : null)}>{hasDay ? signedUsd(p.totals.dayChangeUsd) : "—"}</span>
        </Stat>
        <Stat title={`Ganado en ${p.today.slice(0, 4)}`} hint={`Ventas ${signedUsd(p.totals.realizedYearUsd)} · rentas ${usd(p.totals.incomeYearUsd)}`}>
          <span className={tone(yearGain)}>{signedUsd(yearGain)}</span>
        </Stat>
      </div>
      {p.totals.unpriced.length || p.totals.unconverted.length ? (
        <p className="mt-2 text-[12px] text-text-muted">
          {p.totals.unpriced.length ? `Sin precio (no suman): ${p.totals.unpriced.join(", ")}. ` : ""}
          {p.totals.unconverted.length ? `En pesos sin cotización: ${p.totals.unconverted.join(", ")}.` : ""}
        </p>
      ) : null}

      {snaps.count >= 2 ? (
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 rounded-[var(--radius-card)] border border-border bg-surface px-4 py-3 text-[13px]">
          <span className="font-mono text-[11px] uppercase tracking-[0.04em] text-text-muted">Cómo cambió (sin contar lo que pusiste o sacaste)</span>
          {snaps.points
            .filter((x) => x.change !== null)
            .map((x) => (
              <span key={x.key}>
                <span className="text-text-muted">{x.label}:</span> <span className={`tabular-nums ${tone(x.change)}`}>{signedUsd(x.change)}</span>
              </span>
            ))}
          <span className="text-text-faint">Fotos diarias desde el {formatDate(snaps.first)}</span>
        </div>
      ) : null}

      {p.alerts.length ? (
        <BlockCard icon={<BellRing />} title="Para revisar" className="mt-5">
          <ul className="flex flex-col divide-y divide-border">
            {p.alerts.map((a) => (
              <li key={`${a.assetId}-${a.kind}`}>
                <Link
                  href={a.kind === "plan" ? `/inversiones/activos/${a.assetId}?operar=buy` : `/inversiones/activos/${a.assetId}`}
                  className="flex min-h-11 items-center justify-between gap-3 py-2 text-[14px] hover:text-accent"
                >
                  <span className="min-w-0">
                    <span className="font-semibold">{a.symbol}</span> <span className={ALERT_TONE[a.kind]}>· {a.text}</span>
                  </span>
                  <span className="shrink-0 text-[12px] text-text-muted">Ver</span>
                </Link>
              </li>
            ))}
          </ul>
        </BlockCard>
      ) : null}

      <BlockCard icon={<Briefcase />} title={`Lo que tenés (${p.holdings.length})`} className="mt-5">
        {p.holdings.length ? (
          <>
            <div className="flex flex-col gap-2 md:hidden">
              {p.holdings.map((v) => (
                <HoldingCard key={v.id} v={v} />
              ))}
            </div>
            <div className="hidden md:block">
              <table className="w-full text-[13px]">
                <caption className="sr-only">Posiciones abiertas</caption>
                <thead>
                  <tr className="border-b border-border text-left font-mono text-[11px] uppercase tracking-[0.04em] text-text-muted">
                    <th className="py-2 pr-3 font-normal">Activo</th>
                    <th className="px-3 py-2 text-right font-normal">Cantidad</th>
                    <th className="px-3 py-2 text-right font-normal">Precio</th>
                    <th className="px-3 py-2 text-right font-normal">Valor</th>
                    <th className="px-3 py-2 text-right font-normal">Resultado</th>
                    <th className="px-3 py-2 text-right font-normal">Anual</th>
                    <th className="py-2 pl-3 text-right font-normal">Peso</th>
                  </tr>
                </thead>
                <tbody>
                  {p.holdings.map((v) => (
                    <tr key={v.id} className="border-b border-border last:border-0 hover:bg-surface-2">
                      <td className="py-2 pr-3">
                        <Link href={`/inversiones/activos/${v.id}`} className="flex flex-col hover:text-accent">
                          <span className="font-semibold">{v.symbol}</span>
                          <span className="text-[12px] text-text-muted">
                            {label(LP.investKind, v.kind)}
                            {v.broker ? ` · ${v.broker}` : ""}
                          </span>
                        </Link>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{v.txCount ? formatQty(v.position.quantity) : "Sin operaciones"}</td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        <div>{formatPrice(v.lastPrice, v.currency)}</div>
                        <Change pct={v.changePct} />
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{money(v.position.marketValue, v.currency)}</td>
                      <td className={`px-3 py-2 text-right tabular-nums ${tone(v.position.unrealized === null ? null : Number(v.position.unrealized))}`}>
                        <div>{signed(v.position.unrealized, v.currency)}</div>
                        <div className="text-[12px]">{formatPct(v.position.unrealizedPct, { sign: true })}</div>
                      </td>
                      <td className={`px-3 py-2 text-right tabular-nums ${tone(v.annual)}`}>
                        {v.annual === null ? "—" : formatPct(v.annual * 100, { sign: true })}
                      </td>
                      <td className="py-2 pl-3 text-right tabular-nums">{v.weight === null ? "—" : formatPct(v.weight)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <EmptyState compact title="Ninguna posición abierta" description="Registrá una compra para empezar." />
        )}
      </BlockCard>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <BlockCard
          icon={<PieChart />}
          title="Cómo está repartida"
          action={
            <TargetsSheet
              targets={p.targets}
              trigger={
                <Button variant="ghost" size="sm">
                  {Object.keys(p.targets).length ? "Cambiar objetivo" : "Fijar objetivo"}
                </Button>
              }
            />
          }
        >
          {p.allocation.length ? (
            <>
              <AllocationBars
                data={p.allocation.map((r) => ({
                  key: r.key,
                  label: label(LP.investKind, r.key),
                  pct: r.pct,
                  target: r.target,
                  color: KIND_COLORS[r.key] ?? "#5F574D",
                  display: usd(r.value),
                }))}
              />
              {p.allocation.some((r) => r.move !== null && Math.abs(r.drift ?? 0) >= 5) ? (
                <div className="mt-4 border-t border-border pt-3 text-[13px]">
                  <p className="mb-1.5 font-medium">Para volver al plan</p>
                  <ul className="flex flex-col gap-1 text-text-muted">
                    {p.allocation
                      .filter((r) => r.move !== null && Math.abs(r.drift ?? 0) >= 5)
                      .map((r) => (
                        <li key={r.key}>
                          {(r.move ?? 0) > 0 ? "Sumar" : "Reducir"} {label(LP.investKind, r.key)}: {usd(Math.abs(r.move ?? 0))} (
                          {formatPct(r.drift, { sign: true })} vs. objetivo)
                        </li>
                      ))}
                  </ul>
                  <p className="mt-2 text-[12px] text-text-faint">Solo cuentas: la decisión es tuya. Cuenta lo que te desvías 5 puntos o más.</p>
                </div>
              ) : null}
            </>
          ) : (
            <EmptyState compact title="Sin valores todavía" description="Cuando tus activos tengan precio, acá ves cómo se reparten." />
          )}
        </BlockCard>

        <BlockCard icon={<Briefcase />} title="Dónde está">
          {p.brokers.length ? (
            <ul className="flex flex-col gap-2 text-[13px]">
              {p.brokers.map((b) => (
                <li key={b.name} className="flex items-center justify-between gap-3">
                  <span className="truncate">{b.name}</span>
                  <span className="tabular-nums text-text-muted">
                    {usd(b.value)} · {formatPct(b.pct)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState compact title="Sin valores todavía" description="Cargá el broker o la billetera de cada activo para ver dónde tenés cada cosa." />
          )}
        </BlockCard>
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <BlockCard
          icon={<Eye />}
          title="En seguimiento"
          action={<NewAssetButton brokers={brokers} autoAvailable={auto} watch label="Seguir" variant="ghost" />}
        >
          {p.watch.length ? (
            <ul className="flex flex-col divide-y divide-border text-[13px]">
              {p.watch.map((v) => {
                const price = v.lastPrice === null ? null : Number(v.lastPrice);
                const gap = price && v.buyBelow ? ((price - Number(v.buyBelow)) / Number(v.buyBelow)) * 100 : null;
                return (
                  <li key={v.id}>
                    <Link href={`/inversiones/activos/${v.id}`} className="flex min-h-11 items-center justify-between gap-3 py-2 hover:text-accent">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="font-semibold">{v.symbol}</span>
                        <KindChip kind={v.kind} />
                      </span>
                      <span className="text-right tabular-nums">
                        <span>{v.lastPrice ? formatPrice(v.lastPrice, v.currency) : <span className="text-text-muted">Sin precio</span>}</span>{" "}
                        {v.buyBelow ? (
                          <span className="block text-[12px] text-text-muted">
                            Comprar a {formatPrice(v.buyBelow, v.currency)}
                            {gap !== null ? (gap > 0 ? ` · falta ${formatPct(gap)}` : " · ¡llegó!") : ""}
                          </span>
                        ) : null}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState compact title="Nada en seguimiento" description="Seguí activos que te interesan y fijá a qué precio comprarías: te avisamos." />
          )}
        </BlockCard>

        {p.closed.length ? (
          <BlockCard icon={<History />} title="Posiciones cerradas">
            <ul className="flex flex-col divide-y divide-border text-[13px]">
              {p.closed.map((v) => {
                const total = Number(v.position.realized) + Number(v.position.income);
                return (
                  <li key={v.id}>
                    <Link href={`/inversiones/activos/${v.id}`} className="flex min-h-11 items-center justify-between gap-3 py-2 hover:text-accent">
                      <span className="font-semibold">{v.symbol}</span>
                      <span className={`tabular-nums ${tone(total)}`}>{signed(total, v.currency)}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </BlockCard>
        ) : null}
      </div>
      <p className="mt-6 text-[12px] text-text-faint">
        Precios con demora, de fuentes públicas gratuitas (CoinGecko y data912). Es tu registro personal, no asesoramiento financiero.
      </p>
    </div>
  );
}
