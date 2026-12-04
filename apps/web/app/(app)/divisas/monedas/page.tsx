import { currencyHistory, worldCurrencies } from "@agencyos/modules/fx/queries";
import { BlockCard, Card, EmptyState, PriceLine } from "@agencyos/ui";
import { ArrowRight, ChartLine, Globe } from "lucide-react";
import Link from "next/link";
import { ars, pct } from "@/components/fx/format";
import { FxFootnote, FxHeader, fxCtx, Move } from "@/components/fx/server";

export const metadata = { title: "Monedas del mundo" };

export default async function MonedasPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const ctx = await fxCtx();
  const sp = await searchParams;
  const w = await worldCurrencies(ctx);
  const selected = w.list.find((c) => c.code === (sp.m ?? "EUR").toUpperCase()) ?? w.list[0];
  const history = selected && selected.spark.length ? await currencyHistory(ctx, selected.code, 365) : [];

  return (
    <div className="mx-auto max-w-5xl">
      <FxHeader
        active="monedas"
        title="Monedas del mundo"
        description="Euro, real, libra, yen y más: cuánto salen en pesos al oficial, al MEP y con tarjeta, y cómo vienen contra el dólar."
      />
      {w.empty ? (
        <Card>
          <EmptyState
            icon={<Globe />}
            title="Todavía no hay cotizaciones de otras monedas"
            description="Se traen solas una vez por día desde el Banco Central Europeo. Mientras, la calculadora ya funciona con los dólares."
            action={
              <Link href="/divisas/calculadora" className="inline-flex min-h-11 items-center gap-1 text-[14px] font-medium text-accent hover:underline">
                Ir a la calculadora
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            }
          />
        </Card>
      ) : (
        <div className="flex flex-col gap-5">
          {selected && history.length > 2 ? (
            <BlockCard icon={<ChartLine />} title={`${selected.name} en pesos (al oficial, último año)`}>
              <PriceLine points={history} format={(v) => ars(v)} label={`${selected.name} en pesos al dólar oficial, último año`} />
              <p className="mt-3 text-[13px] text-text-muted">
                El precio en pesos se mueve por dos cosas: el dólar en Argentina y cómo le va a esa moneda contra el dólar en el mundo
                {selected.vsUsd365 !== null ? ` (en un año, ${pct(selected.vsUsd365, { sign: true })} contra el dólar)` : ""}.
              </p>
            </BlockCard>
          ) : null}

          <Card className="overflow-hidden">
            <div className="hidden md:block">
              <table className="w-full text-[14px]">
                <caption className="sr-only">Monedas del mundo en pesos</caption>
                <thead>
                  <tr className="border-b border-border text-left font-mono text-[11px] uppercase tracking-[0.04em] text-text-muted">
                    <th className="px-4 py-2.5 font-normal">Moneda</th>
                    <th className="px-3 py-2.5 text-right font-normal">Al oficial</th>
                    <th className="px-3 py-2.5 text-right font-normal">Al MEP</th>
                    <th className="px-3 py-2.5 text-right font-normal">Con tarjeta</th>
                    <th className="px-3 py-2.5 text-right font-normal">En el banco</th>
                    <th className="px-4 py-2.5 text-right font-normal">vs. dólar 30 días</th>
                  </tr>
                </thead>
                <tbody>
                  {w.list.map((c) => (
                    <tr key={c.code} className={`border-b border-border last:border-0 ${c.code === selected?.code ? "bg-accent-soft/40" : ""}`}>
                      <td className="px-4 py-2">
                        <Link href={`/divisas/monedas?m=${c.code}`} scroll={false} className="flex items-center gap-2 hover:text-accent">
                          <span className="font-mono text-[12px] text-text-muted">{c.code}</span>
                          <span>{c.name}</span>
                        </Link>
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">{ars(c.arsOficial)}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">{ars(c.arsMep)}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">{ars(c.arsTarjeta)}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-text-muted">{c.bank?.sell ? ars(c.bank.sell) : "—"}</td>
                      <td className="px-4 py-2 text-right text-[13px]">
                        <Move v={c.vsUsd30} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="flex flex-col divide-y divide-border md:hidden">
              {w.list.map((c) => (
                <li key={c.code}>
                  <Link href={`/divisas/monedas?m=${c.code}`} scroll={false} className="flex items-center justify-between gap-3 px-4 py-3">
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate text-[15px]">{c.name}</span>
                      <span className="text-[12px] text-text-muted">
                        MEP {ars(c.arsMep)} · tarjeta {ars(c.arsTarjeta)}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end">
                      <span className="font-mono text-[15px] tabular-nums">{ars(c.arsOficial)}</span>
                      <span className="text-[12px]">
                        <Move v={c.vsUsd30} label="contra el dólar en 30 días" />
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
          <p className="text-[13px] text-text-muted">
            «Al oficial», «al MEP» y «con tarjeta» usan el precio de esa moneda contra el dólar en el mundo y el dólar de cada tipo acá. «En el banco» es lo que
            publican los bancos argentinos (euro, real, peso chileno y uruguayo). «vs. dólar»: si es positivo, esa moneda se fortaleció contra el dólar.
          </p>
        </div>
      )}
      <FxFootnote day={w.list[0]?.day ?? null} />
    </div>
  );
}
