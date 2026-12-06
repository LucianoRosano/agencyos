import { formatDate, formatPrice, formatQty, LP, label } from "@agencyos/core";
import { journalSetups } from "@agencyos/modules/invest/journal";
import { getPlanning } from "@agencyos/modules/invest/planning";
import { getPortfolio, investYears, listInvestTxs } from "@agencyos/modules/invest/queries";
import { Button, Card, EmptyState, Select } from "@agencyos/ui";
import { Download, FileSpreadsheet, ListOrdered } from "lucide-react";
import Link from "next/link";
import { money } from "@/components/invest/format";
import { NewTxButton, TxRowActions } from "@/components/invest/invest-actions";
import { InvestHeader } from "@/components/invest/invest-header";
import { investCtx, txAssetOf, txCapitalOf, txValuesOf } from "@/components/invest/server";

export const metadata = { title: "Operaciones · Inversiones" };

export default async function OperacionesPage({ searchParams }: { searchParams: Promise<{ anio?: string; activo?: string }> }) {
  const sp = await searchParams;
  const ctx = await investCtx();
  const year = sp.anio && /^\d{4}$/.test(sp.anio) ? sp.anio : undefined;
  const assetId = sp.activo && /^[0-9a-f-]{36}$/i.test(sp.activo) ? sp.activo : undefined;
  const [rows, years, p, planning, setups] = await Promise.all([
    listInvestTxs(ctx, { year, assetId }),
    investYears(ctx),
    getPortfolio(ctx),
    getPlanning(ctx),
    journalSetups(ctx),
  ]);
  const capital = txCapitalOf(p, planning, setups);
  const assets = [...p.holdings, ...p.closed].sort((a, b) => a.symbol.localeCompare(b.symbol));
  const txAssets = assets.map(txAssetOf);
  const csv = `/api/inversiones/operaciones?${new URLSearchParams({ ...(year ? { anio: year } : {}), ...(assetId ? { activo: assetId } : {}) })}`;
  const filtered = Boolean(year || assetId);

  return (
    <div className="mx-auto max-w-6xl">
      <InvestHeader
        active="operaciones"
        title="Operaciones"
        description="Tu registro: cada compra, venta, dividendo, interés, comisión, recompensa y split."
        actions={
          <>
            {rows.length ? (
              <Button asChild variant="ghost" size="sm">
                <a href={csv} download>
                  <Download className="size-4" aria-hidden />
                  Descargar CSV
                </a>
              </Button>
            ) : null}
            {rows.length ? (
              <Button asChild variant="ghost" size="sm">
                <a href="/inversiones/exportar" download>
                  <FileSpreadsheet className="size-4" aria-hidden />
                  Excel completo
                </a>
              </Button>
            ) : null}
            {txAssets.length ? <NewTxButton assets={txAssets} capital={capital} /> : null}
          </>
        }
      />
      {years.length || assets.length ? (
        <form method="get" className="mb-4 flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-[13px] font-medium text-text-muted">
            Año
            <Select name="anio" defaultValue={year ?? ""} className="min-w-28 text-base md:text-sm">
              <option value="">Todos</option>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </Select>
          </label>
          <label className="flex flex-col gap-1 text-[13px] font-medium text-text-muted">
            Activo
            <Select name="activo" defaultValue={assetId ?? ""} className="min-w-36 text-base md:text-sm">
              <option value="">Todos</option>
              {assets.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.symbol}
                </option>
              ))}
            </Select>
          </label>
          <Button type="submit" size="sm" variant="secondary" className="min-h-11 md:min-h-10">
            Filtrar
          </Button>
          {filtered ? (
            <Link href="/inversiones/operaciones" className="flex min-h-11 items-center px-2 text-[13px] text-text-muted hover:text-text md:min-h-10">
              Quitar filtros
            </Link>
          ) : null}
        </form>
      ) : null}
      <Card className="p-2 md:p-3">
        {rows.length ? (
          <ul className="flex flex-col divide-y divide-border text-[13px]">
            {rows.map(({ tx: t, symbol, currency }) => (
              <li key={t.id} className="flex items-center justify-between gap-3 px-2 py-2">
                <div className="min-w-0">
                  <p>
                    <Link href={`/inversiones/activos/${t.assetId}`} className="font-semibold hover:text-accent">
                      {symbol}
                    </Link>{" "}
                    <span className="font-medium">{label(LP.investTxKind, t.kind)}</span>
                    <span className="text-text-muted"> · {formatDate(t.date)}</span>
                  </p>
                  <p className="truncate text-[12px] text-text-muted tabular-nums">
                    {t.quantity ? `${formatQty(t.quantity)}${t.kind === "split" ? "×" : " u."}` : ""}
                    {t.price ? ` a ${formatPrice(t.price, currency)}` : ""}
                    {t.amount ? money(t.amount, currency) : ""}
                    {t.fee && Number(t.fee) > 0 ? ` · comisión ${money(t.fee, currency)}` : ""}
                    {t.note ? ` · ${t.note}` : ""}
                  </p>
                </div>
                <TxRowActions assets={txAssets.filter((a) => a.id === t.assetId)} tx={txValuesOf(t)} capital={capital} />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={<ListOrdered />}
            title={filtered ? "No hay operaciones con esos filtros" : "Todavía no registraste operaciones"}
            description={filtered ? undefined : "Agregá un activo en Cartera y registrá tu primera compra."}
            action={
              filtered ? (
                <Button asChild variant="secondary" size="sm">
                  <Link href="/inversiones/operaciones">Ver todas</Link>
                </Button>
              ) : (
                <Button asChild variant="primary" size="sm">
                  <Link href="/inversiones">Ir a Cartera</Link>
                </Button>
              )
            }
          />
        )}
      </Card>
    </div>
  );
}
