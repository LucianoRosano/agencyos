import { formatMoney } from "@agencyos/core";
import { compareSimulations } from "@agencyos/modules/twin/service";
import { Card, EmptyState } from "@agencyos/ui";
import { ArrowLeft, GitCompare } from "lucide-react";
import Link from "next/link";
import { CentralHeader, centralCtx } from "@/components/central/server";

export const metadata = { title: "Comparar simulaciones" };

const UUID = /^[0-9a-f-]{36}$/i;

export default async function CompararPage({ searchParams }: { searchParams: Promise<{ id?: string | string[] }> }) {
  const { id } = await searchParams;
  const ids = (Array.isArray(id) ? id : id ? [id] : []).filter((x) => UUID.test(x));
  const ctx = await centralCtx();
  const sims = ids.length ? await compareSimulations(ctx, ids) : [];
  const rows: { label: string; get: (r: (typeof sims)[number]) => string }[] = [
    { label: "Horizonte", get: (r) => `${r.result.model.context.horizonMonths} meses` },
    { label: "Meses reales usados", get: (r) => (r.result.model.baseline.realMonths ? String(r.result.model.baseline.realMonths) : "Ninguno") },
    { label: "Resultado base", get: (r) => formatMoney(String(r.result.scenarios.base.totalNet), r.simulation.currency) },
    { label: "Pesimista", get: (r) => formatMoney(String(r.result.scenarios.pesimista.totalNet), r.simulation.currency) },
    { label: "Optimista", get: (r) => formatMoney(String(r.result.scenarios.optimista.totalNet), r.simulation.currency) },
    {
      label: "Contra no hacer nada",
      get: (r) => {
        const d = r.result.scenarios.base.totalNet - r.result.scenarios.sinCambios.totalNet;
        return `${d > 0 ? "+" : ""}${formatMoney(String(d), r.simulation.currency)}`;
      },
    },
    {
      label: "Inversión",
      get: (r) => (r.result.scenarios.base.investment ? formatMoney(String(r.result.scenarios.base.investment), r.simulation.currency) : "—"),
    },
    {
      label: "Recupero",
      get: (r) =>
        r.result.scenarios.base.investment ? (r.result.scenarios.base.paybackMonth ? `mes ${r.result.scenarios.base.paybackMonth}` : "no en el período") : "—",
    },
    {
      label: "Margen neto",
      get: (r) =>
        r.result.scenarios.base.netMarginPct === null ? "—" : `${r.result.scenarios.base.netMarginPct.toLocaleString("es-AR", { maximumFractionDigits: 1 })} %`,
    },
    { label: "Lo que más pesa", get: (r) => r.result.sensitivity[0]?.label ?? "—" },
  ];
  const currencies = new Set(sims.map((s) => s.simulation.currency));
  return (
    <div className="mx-auto max-w-5xl">
      <CentralHeader active="simulador" title="Comparar simulaciones" description="Lado a lado, con los mismos datos con que se guardó cada una." />
      <Link href="/central/simulador" className="mb-4 inline-flex min-h-11 items-center gap-1.5 text-[13px] text-text-muted hover:text-text">
        <ArrowLeft className="size-4" aria-hidden />
        Volver al simulador
      </Link>
      {sims.length >= 2 ? (
        <div className="flex flex-col gap-4">
          {currencies.size > 1 ? (
            <Card className="border-warning/40 p-4 text-[13px]">Hay simulaciones en monedas distintas: compará los resultados con cuidado.</Card>
          ) : null}
          <div className="grid gap-3 [&>*]:min-w-0" style={{ gridTemplateColumns: `repeat(auto-fit, minmax(min(100%, 14rem), 1fr))` }}>
            {sims.map((s) => (
              <Card key={s.simulation.id} className="flex flex-col gap-2 p-4">
                <Link href={`/central/simulador/${s.simulation.id}`} className="font-medium text-accent underline underline-offset-2">
                  {s.simulation.name}
                </Link>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[13px]">
                  {rows.map((r) => (
                    <div key={r.label} className="contents">
                      <dt className="text-text-muted">{r.label}</dt>
                      <dd className="text-right tabular-nums">{r.get(s)}</dd>
                    </div>
                  ))}
                </dl>
              </Card>
            ))}
          </div>
          <p className="text-[12px] text-text-faint">Son estimaciones con supuestos distintos: abrí cada una para ver de dónde sale cada número.</p>
        </div>
      ) : (
        <Card>
          <EmptyState
            icon={<GitCompare />}
            title="Elegí al menos dos"
            description="Marcá dos a cuatro simulaciones guardadas en el simulador y tocá «Comparar las marcadas»."
            action={
              <Link href="/central/simulador" className="text-accent underline underline-offset-2">
                Ir al simulador
              </Link>
            }
          />
        </Card>
      )}
    </div>
  );
}
