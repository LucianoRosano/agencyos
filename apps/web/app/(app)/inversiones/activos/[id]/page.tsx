import { formatDate, formatPct, formatPrice, formatQty, LP, label, todayAR } from "@agencyos/core";
import { journalSetups } from "@agencyos/modules/invest/journal";
import { getPlanning } from "@agencyos/modules/invest/planning";
import { getAssetDetail, getPortfolio } from "@agencyos/modules/invest/queries";
import { STUDYABLE_KINDS } from "@agencyos/modules/invest/study";
import { BlockCard, Button, Card, EmptyState, PageHeader, PriceLine } from "@agencyos/ui";
import { CalendarClock, ChartLine, Compass, ListOrdered, NotebookPen, Target } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { money, signed, tone, typed } from "@/components/invest/format";
import { AssetMenu, NewTxButton, TxRowActions } from "@/components/invest/invest-actions";
import { autoPricesAvailable, Change, investCtx, KindChip, Stat, txAssetOf, txCapitalOf, txValuesOf } from "@/components/invest/server";

export const metadata = { title: "Activo · Inversiones" };

const SOURCE_HINT: Record<string, string> = {
  manual: "Precio cargado a mano",
  coingecko: "Precio de CoinGecko",
  byma: "Precio del mercado argentino (data912)",
  usa: "Precio del mercado de EE. UU. (data912)",
  operation: "Precio de tu última operación",
};

const ago = (d: Date | null) => {
  if (!d) return null;
  const min = Math.floor((Date.now() - d.getTime()) / 60_000);
  if (min < 2) return "recién";
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `hace ${h} h`;
  return `el ${formatDate(todayAR(d))}`;
};

export default async function AssetPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ operar?: string; monto?: string }>;
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const ctx = await investCtx();
  const [d, portfolio, planning, setups] = await Promise.all([getAssetDetail(ctx, id), getPortfolio(ctx), getPlanning(ctx), journalSetups(ctx)]);
  if (!d) notFound();
  const capital = txCapitalOf(portfolio, planning, setups);
  const a = d.asset;
  const pos = a.position;
  const cur = a.currency;
  const fmt = (v: number) => formatPrice(String(v), cur);
  const points = d.prices.map((p) => ({ day: p.day, value: Number(p.price) }));
  const refs = [
    pos.avgCost ? { label: "Tu promedio", value: Number(pos.avgCost), tone: "muted" as const } : null,
    a.targetPrice ? { label: "Objetivo", value: Number(a.targetPrice), tone: "success" as const } : null,
    a.stopPrice ? { label: "Revisar", value: Number(a.stopPrice), tone: "danger" as const } : null,
    a.buyBelow && a.watch ? { label: "Comprar", value: Number(a.buyBelow), tone: "success" as const } : null,
  ].filter((r) => r !== null);
  const txAsset = txAssetOf(a);
  const formValues = {
    id: a.id,
    kind: a.kind,
    symbol: a.symbol,
    name: a.name,
    currency: a.currency,
    broker: a.broker,
    priceSource: a.priceSource,
    priceKey: a.priceKey,
    watch: a.watch,
    strategy: a.strategy,
    thesisMd: a.thesisMd,
    targetPrice: a.targetPrice,
    stopPrice: a.stopPrice,
    buyBelow: a.buyBelow,
    reviewDate: a.reviewDate,
    targetWeight: a.targetWeight,
  };
  const plan = a.plan ? { amount: a.plan.amount, frequency: a.plan.frequency, nextDate: a.plan.nextDate, active: a.plan.active } : null;
  const wantsBuy = sp.operar === "buy";
  const budget = sp.monto && /^\d+(\.\d{1,2})?$/.test(sp.monto) ? sp.monto : wantsBuy && plan?.active ? plan.amount : undefined;
  const per = a.pricePer === 100 ? " cada 100" : "";
  const totalReturn = pos.totalReturn === null ? null : Number(pos.totalReturn);
  const hasPosition = Number(pos.quantity) > 0;

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        eyebrow={
          <Link href="/inversiones" className="hover:text-text">
            Personal · Inversiones
          </Link>
        }
        title={a.name ? `${a.symbol} · ${a.name}` : a.symbol}
        accent="#4F7A52"
        description={
          <span className="flex flex-wrap items-center gap-2">
            <KindChip kind={a.kind} />
            {a.watch ? <span>En seguimiento</span> : null}
            {a.broker ? <span>{a.broker}</span> : null}
            {a.strategy ? <span>· {label(LP.investStrategy, a.strategy)}</span> : null}
          </span>
        }
        actions={
          <>
            {a.watch ? null : (
              <NewTxButton
                assets={[txAsset]}
                defaultAssetId={a.id}
                budget={budget}
                capital={capital}
                autoOpen={wantsBuy}
                label={hasPosition ? "Registrar operación" : "Registrar compra"}
              />
            )}
            {STUDYABLE_KINDS.includes(a.kind as never) ? (
              <Button asChild variant="ghost">
                <Link href={`/inversiones/estudiar?activo=${a.id}`}>
                  <Compass className="size-4" aria-hidden />
                  Estudiar
                </Link>
              </Button>
            ) : null}
            <AssetMenu asset={formValues} brokers={d.brokers} autoAvailable={autoPricesAvailable()} pricePer={a.pricePer} lastPrice={a.lastPrice} plan={plan} />
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          title={`Precio${per}`}
          hint={
            a.lastPrice ? (
              <>
                {SOURCE_HINT[a.priceSource] ?? ""} · {ago(a.lastPriceAt)}
              </>
            ) : (
              "Cargalo desde «Más»"
            )
          }
        >
          {formatPrice(a.lastPrice, cur)} <Change pct={a.changePct} />
        </Stat>
        {a.watch ? (
          <Stat title="Comprarías a" hint={a.buyBelow ? "Te avisamos al llegar" : "Fijalo en «Editar datos y plan»"}>
            {formatPrice(a.buyBelow, cur)}
          </Stat>
        ) : (
          <Stat title="Tenés" hint={pos.avgCost ? `Promedio ${formatPrice(pos.avgCost, cur)}${per}` : undefined}>
            {formatQty(pos.quantity)}
          </Stat>
        )}
        {a.watch ? null : (
          <>
            <Stat title="Vale" hint={`Te costó ${money(pos.costBasis, cur)}`}>
              {money(pos.marketValue, cur)}
            </Stat>
            <Stat
              title="Resultado total"
              hint={`Sin vender ${signed(pos.unrealized, cur)} · ventas ${signed(pos.realized, cur)} · rentas ${money(pos.income, cur)}`}
            >
              <span className={tone(totalReturn)}>{signed(pos.totalReturn, cur)}</span>
              {a.annual !== null ? <span className={`ml-1 text-[13px] ${tone(a.annual)}`}>{formatPct(a.annual * 100, { sign: true })} anual</span> : null}
            </Stat>
          </>
        )}
      </div>
      {pos.oversold ? (
        <p className="mt-3 rounded-[10px] border border-danger/40 px-3 py-2 text-[13px] text-danger">
          El {formatDate(pos.oversold.date)} hay una venta mayor a lo que tenías. Revisá las operaciones: puede faltar una compra.
        </p>
      ) : null}

      <div className="mt-5 grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <BlockCard icon={<ChartLine />} title="Cómo viene el precio">
          {points.length >= 2 ? (
            <PriceLine points={points} refs={refs} format={fmt} label={`Precio de ${a.symbol}${per} en ${cur}`} />
          ) : (
            <EmptyState
              compact
              title="Todavía no hay historial"
              description={
                a.priceSource === "manual"
                  ? "Cada precio que cargues (o el de cada operación) suma un punto al gráfico."
                  : "Se arma solo: cada media hora se guarda el precio del día."
              }
            />
          )}
        </BlockCard>

        <BlockCard icon={<Target />} title="Tu plan">
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-[13px]">
            <dt className="text-text-muted">Estrategia</dt>
            <dd>{a.strategy ? label(LP.investStrategy, a.strategy) : "Sin definir"}</dd>
            <dt className="text-text-muted">Objetivo</dt>
            <dd className="tabular-nums">{formatPrice(a.targetPrice, cur)}</dd>
            <dt className="text-text-muted">Revisar si baja a</dt>
            <dd className="tabular-nums">{formatPrice(a.stopPrice, cur)}</dd>
            {a.buyBelow ? (
              <>
                <dt className="text-text-muted">Comprar si baja a</dt>
                <dd className="tabular-nums">{formatPrice(a.buyBelow, cur)}</dd>
              </>
            ) : null}
            {a.targetWeight ? (
              <>
                <dt className="text-text-muted">Peso objetivo</dt>
                <dd>{typed(a.targetWeight)} %</dd>
              </>
            ) : null}
            <dt className="text-text-muted">Revisar el plan</dt>
            <dd>{a.reviewDate ? formatDate(a.reviewDate) : "Sin fecha"}</dd>
          </dl>
          {a.thesisMd ? (
            <div className="mt-3 border-t border-border pt-3">
              <p className="mb-1 flex items-center gap-1.5 text-[12px] font-medium text-text-muted">
                <NotebookPen className="size-3.5" aria-hidden /> Por qué lo tenés
              </p>
              <p className="whitespace-pre-wrap text-[13px] leading-relaxed">{a.thesisMd}</p>
            </div>
          ) : (
            <p className="mt-3 border-t border-border pt-3 text-[12px] text-text-muted">
              Escribí por qué lo tenés y qué te haría vender: ayuda a no decidir en caliente. Está en «Más» → «Editar datos y plan».
            </p>
          )}
          {plan ? (
            <p className="mt-3 flex items-start gap-1.5 border-t border-border pt-3 text-[13px]">
              <CalendarClock className="mt-0.5 size-4 shrink-0 text-text-muted" aria-hidden />
              <span>
                {plan.active
                  ? `Aporte ${label(LP.planFrequency, plan.frequency).toLowerCase()} de ${money(plan.amount, cur)}. Próximo: ${formatDate(plan.nextDate)}.`
                  : `Aporte de ${money(plan.amount, cur)} en pausa.`}
              </span>
            </p>
          ) : null}
        </BlockCard>
      </div>

      <BlockCard icon={<ListOrdered />} title={`Operaciones (${d.txs.length})`} className="mt-5">
        {d.txs.length ? (
          <ul className="flex flex-col divide-y divide-border text-[13px]">
            {d.txs.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p>
                    <span className="font-medium">{label(LP.investTxKind, t.kind)}</span>
                    <span className="text-text-muted"> · {formatDate(t.date)}</span>
                  </p>
                  <p className="truncate text-[12px] text-text-muted tabular-nums">
                    {t.quantity ? `${formatQty(t.quantity)}${t.kind === "split" ? "×" : " u."}` : ""}
                    {t.price ? ` a ${formatPrice(t.price, cur)}` : ""}
                    {t.amount ? money(t.amount, cur) : ""}
                    {t.fee && Number(t.fee) > 0 ? ` · comisión ${money(t.fee, cur)}` : ""}
                    {t.note ? ` · ${t.note}` : ""}
                  </p>
                </div>
                <TxRowActions assets={[txAsset]} tx={txValuesOf(t)} capital={capital} />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            compact
            title={a.watch ? "Lo estás siguiendo" : "Sin operaciones"}
            description={
              a.watch
                ? "Cuando lo compres, editalo y destildá «Solo lo sigo» para registrar la compra."
                : "Registrá la primera compra para ver cuánto tenés y cómo va."
            }
          />
        )}
      </BlockCard>
      {Object.keys(pos.realizedByYear).length || Object.keys(pos.incomeByYear).length ? (
        <Card className="mt-5 p-4 text-[13px] md:p-5">
          <p className="mb-2 font-semibold">Por año</p>
          <ul className="flex flex-col gap-1">
            {[...new Set([...Object.keys(pos.realizedByYear), ...Object.keys(pos.incomeByYear)])]
              .sort((x, y) => y.localeCompare(x))
              .map((y) => (
                <li key={y} className="flex justify-between gap-3 tabular-nums">
                  <span className="text-text-muted">{y}</span>
                  <span>
                    Ventas {signed(pos.realizedByYear[y] ?? "0", cur)} · rentas {money(pos.incomeByYear[y] ?? "0", cur)}
                  </span>
                </li>
              ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
