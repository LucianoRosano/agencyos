import "server-only";
import { can, formatPct, formatPrice, formatQty, LP, label } from "@agencyos/core";
import type { AssetView } from "@agencyos/modules/invest/queries";
import { Card, EntityChip } from "@agencyos/ui";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { requireCtx } from "@/lib/session";
import { KIND_COLORS, money, signed, tone } from "./format";
import type { TxAsset, TxCapital, TxValues } from "./tx-sheet";

/** Inversiones es personal: solo la ve el dueño del espacio. */
export async function investCtx() {
  const ctx = await requireCtx();
  if (!can(ctx, "read", "investment")) redirect("/hoy");
  return ctx;
}

/** Si el servidor trae precios automáticos (en las pruebas y sin internet se apagan). */
export const autoPricesAvailable = () => process.env.INVEST_PRICES_DISABLED !== "1";

export const txAssetOf = (v: AssetView): TxAsset => ({
  id: v.id,
  symbol: v.symbol,
  currency: v.currency,
  pricePer: v.pricePer,
  quantity: v.position.quantity,
  lastPrice: v.lastPrice,
});

/** Una operación guardada → valores del formulario (incluido el diario). */
export const txValuesOf = (t: typeof import("@agencyos/db").schema.investTx.$inferSelect): TxValues => ({
  id: t.id,
  assetId: t.assetId,
  kind: t.kind,
  date: t.date,
  quantity: t.quantity,
  price: t.price,
  fee: t.fee,
  amount: t.amount,
  note: t.note,
  setup: t.setup,
  plannedStop: t.plannedStop,
  plannedTarget: t.plannedTarget,
  emotion: t.emotion,
  mistakes: t.mistakes,
  discipline: t.discipline,
  lesson: t.lesson,
});

/** Tu cartera y tus reglas de riesgo, para medir cada compra al cargarla. */
export const txCapitalOf = (
  p: { totals: { valueUsd: number }; fx: { rate: number } | null },
  planning: { riskPct: number; maxPositionPct: number },
  setups: string[],
): TxCapital => ({ usd: p.totals.valueUsd, fxRate: p.fx?.rate ?? null, riskPct: planning.riskPct, maxPositionPct: planning.maxPositionPct, setups });

export function Stat({ title, children, hint }: { title: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <Card className="flex min-w-0 flex-col gap-1.5 p-4 md:p-5">
      <p className="font-mono text-[11px] uppercase tracking-[0.04em] text-text-muted">{title}</p>
      <div className="break-words text-[18px] font-semibold leading-snug tabular-nums md:text-[24px]">{children}</div>
      {hint ? <div className="text-[12px] text-text-muted">{hint}</div> : null}
    </Card>
  );
}

export function KindChip({ kind }: { kind: string }) {
  return <EntityChip color={KIND_COLORS[kind] ?? "#5F574D"}>{label(LP.investKind, kind)}</EntityChip>;
}

/** Variación del día con signo (el color acompaña, no reemplaza). */
export function Change({ pct }: { pct: string | number | null }) {
  if (pct === null || pct === undefined) return null;
  const n = Number(pct);
  return <span className={`text-[12px] tabular-nums ${tone(n)}`}>{formatPct(n, { sign: true, decimals: 2 })}</span>;
}

/** Tarjeta de una posición para el celular (la tabla se ve desde md). */
export function HoldingCard({ v }: { v: AssetView }) {
  const p = v.position;
  return (
    <Link
      href={`/inversiones/activos/${v.id}`}
      className="flex flex-col gap-2 rounded-[var(--radius-card)] border border-border bg-surface p-3 focus-visible:outline-2 focus-visible:outline-accent"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-text">{v.symbol}</p>
          <p className="truncate text-[12px] text-text-muted">{v.name || label(LP.investKind, v.kind)}</p>
        </div>
        <div className="text-right">
          <p className="font-semibold tabular-nums">{p.marketValue === null ? "Sin precio" : money(p.marketValue, v.currency)}</p>
          <p className={`text-[12px] tabular-nums ${tone(p.unrealized === null ? null : Number(p.unrealized))}`}>
            {p.unrealized === null ? "—" : `${signed(p.unrealized, v.currency)} (${formatPct(p.unrealizedPct, { sign: true })})`}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-text-muted">
        <span>{formatQty(p.quantity)} u.</span>
        <span>
          {formatPrice(v.lastPrice, v.currency)} <Change pct={v.changePct} />
        </span>
        {v.weight !== null ? <span>{formatPct(v.weight)} de la cartera</span> : null}
      </div>
    </Link>
  );
}
