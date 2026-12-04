import { formatDate, formatPrice, formatQty, LP, label, todayAR } from "@agencyos/core";
import { getYearReport, investYears } from "@agencyos/modules/invest/queries";
import { Button, Card, EmptyState } from "@agencyos/ui";
import { Download, FileText } from "lucide-react";
import Link from "next/link";
import { money, signed, tone } from "@/components/invest/format";
import { InvestHeader } from "@/components/invest/invest-header";
import { investCtx, Stat } from "@/components/invest/server";

export const metadata = { title: "Informe anual · Inversiones" };

export default async function InformePage({ searchParams }: { searchParams: Promise<{ anio?: string }> }) {
  const sp = await searchParams;
  const ctx = await investCtx();
  const thisYear = todayAR().slice(0, 4);
  const years = await investYears(ctx);
  const options = [...new Set([thisYear, ...years])].sort((a, b) => b.localeCompare(a));
  // De enero a mayo (época de declaraciones) abre en el año anterior si tiene datos.
  const prev = String(Number(thisYear) - 1);
  const fallback = Number(todayAR().slice(5, 7)) <= 5 && years.includes(prev) ? prev : thisYear;
  const year = sp.anio && /^\d{4}$/.test(sp.anio) ? sp.anio : fallback;
  const r = await getYearReport(ctx, year);
  const closed = year < thisYear;

  return (
    <div className="mx-auto max-w-6xl">
      <InvestHeader
        active="informe"
        title={`Informe ${year}`}
        description="Para tu contador: lo que ganaste vendiendo, lo que cobraste y lo que tenías al 31/12. Ayuda para Ganancias y Bienes Personales."
        actions={
          r.rows.length ? (
            <Button asChild variant="ghost" size="sm">
              <a href={`/api/inversiones/operaciones?anio=${year}`} download>
                <Download className="size-4" aria-hidden />
                Operaciones del año (CSV)
              </a>
            </Button>
          ) : null
        }
      />
      <nav aria-label="Año del informe" className="mb-4 flex flex-wrap gap-1.5">
        {options.map((y) => (
          <Link
            key={y}
            href={`/inversiones/informe?anio=${y}`}
            aria-current={y === year ? "page" : undefined}
            className={`flex min-h-11 items-center rounded-[10px] border px-3 text-[14px] md:min-h-9 md:text-[13px] ${y === year ? "border-accent bg-accent-soft text-text" : "border-border text-text-muted hover:text-text"}`}
          >
            {y}
          </Link>
        ))}
      </nav>

      {r.rows.length ? (
        <>
          <div className="grid gap-3 md:grid-cols-2">
            {r.totals.map((t) => (
              <Stat key={t.currency} title={t.currency === "USD" ? "En dólares" : "En pesos"} hint={`Valuado al 31/12: ${money(t.valueEnd, t.currency)}`}>
                <span className={tone(t.realized + t.income)}>{signed(t.realized + t.income, t.currency)}</span>
                <span className="block text-[12px] font-normal text-text-muted">
                  Ventas {signed(t.realized, t.currency)} · dividendos y rentas {money(t.income, t.currency)}
                </span>
              </Stat>
            ))}
          </div>
          {!closed ? <p className="mt-2 text-[12px] text-text-muted">El año está en curso: la valuación usa el último precio guardado.</p> : null}
          {r.missingPrices.length ? (
            <p className="mt-2 text-[12px] text-warning">
              Sin precio guardado hasta el 31/12 para: {r.missingPrices.join(", ")}. Cargalo con el día 31/12 desde la ficha del activo.
            </p>
          ) : null}

          <Card className="mt-5 p-2 md:p-3">
            <div className="flex flex-col divide-y divide-border md:hidden">
              {r.rows.map((x) => (
                <Link key={x.id} href={`/inversiones/activos/${x.id}`} className="flex flex-col gap-1 px-2 py-2.5 text-[13px]">
                  <span className="flex items-center justify-between gap-3">
                    <span className="font-semibold">{x.symbol}</span>
                    <span className={`tabular-nums ${tone(Number(x.realized) + Number(x.income))}`}>
                      {signed(Number(x.realized) + Number(x.income), x.currency)}
                    </span>
                  </span>
                  <span className="text-[12px] text-text-muted tabular-nums">
                    {label(LP.investKind, x.kind)} · al 31/12: {formatQty(x.quantityEnd)} u. · {money(x.valueEnd, x.currency)}
                  </span>
                </Link>
              ))}
            </div>
            <table className="hidden w-full text-[13px] md:table">
              <caption className="sr-only">Resultado y tenencia por activo en {year}</caption>
              <thead>
                <tr className="border-b border-border text-left font-mono text-[11px] uppercase tracking-[0.04em] text-text-muted">
                  <th className="px-2 py-2 font-normal">Activo</th>
                  <th className="px-2 py-2 font-normal">Broker</th>
                  <th className="px-2 py-2 text-right font-normal">Ventas</th>
                  <th className="px-2 py-2 text-right font-normal">Rentas</th>
                  <th className="px-2 py-2 text-right font-normal">Cantidad 31/12</th>
                  <th className="px-2 py-2 text-right font-normal">Precio 31/12</th>
                  <th className="px-2 py-2 text-right font-normal">Valor 31/12</th>
                </tr>
              </thead>
              <tbody>
                {r.rows.map((x) => (
                  <tr key={x.id} className="border-b border-border last:border-0">
                    <td className="px-2 py-2">
                      <Link href={`/inversiones/activos/${x.id}`} className="font-semibold hover:text-accent">
                        {x.symbol}
                      </Link>
                      <span className="block text-[12px] text-text-muted">
                        {label(LP.investKind, x.kind)} · {x.currency === "USD" ? "US$" : "$"}
                      </span>
                    </td>
                    <td className="px-2 py-2 text-text-muted">{x.broker ?? "—"}</td>
                    <td className={`px-2 py-2 text-right tabular-nums ${tone(Number(x.realized))}`}>{signed(x.realized, x.currency)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{money(x.income, x.currency)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{formatQty(x.quantityEnd)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">
                      {formatPrice(x.priceEnd, x.currency)}
                      {x.priceDay && x.priceDay !== `${year}-12-31` ? (
                        <span className="block text-[11px] text-text-muted">del {formatDate(x.priceDay)}</span>
                      ) : null}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">{money(x.valueEnd, x.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <Card className="mt-5 p-4 text-[13px] leading-relaxed text-text-muted md:p-5">
            <p className="mb-1 font-semibold text-text">Cómo se calcula</p>
            <p>
              Ventas: precio de venta menos el costo promedio ponderado de lo vendido, neto de comisiones. Rentas: dividendos e intereses cobrados, netos de sus
              gastos. Valor al 31/12: cantidad por el último precio guardado hasta ese día.
              {r.fxOficialBuy
                ? ` Dólar oficial comprador al ${formatDate(r.fxOficialBuy.day)}: $ ${Number(r.fxOficialBuy.rate).toLocaleString("es-AR")} (el que suele pedir Bienes Personales).`
                : ""}
            </p>
            <p className="mt-2">Es una ayuda para ordenar los números, no asesoramiento impositivo: confirmá los criterios con tu contador.</p>
          </Card>
        </>
      ) : (
        <Card>
          <EmptyState
            icon={<FileText />}
            title={`Sin movimientos en ${year}`}
            description="Cuando registres operaciones o tengas activos al cierre del año, acá aparece el resumen para tu contador."
            action={
              <Button asChild variant="secondary" size="sm">
                <Link href="/inversiones">Ir a Cartera</Link>
              </Button>
            }
          />
        </Card>
      )}
    </div>
  );
}
