import { DOLLAR_INFO } from "@agencyos/core";
import { worldCurrencies } from "@agencyos/modules/fx/queries";
import { Card, EmptyState } from "@agencyos/ui";
import { Calculator } from "lucide-react";
import Link from "next/link";
import { type CalcRate, FxCalculator } from "@/components/fx/calculator";
import { FxFootnote, FxHeader, fxCtx } from "@/components/fx/server";

export const metadata = { title: "Calculadora de divisas" };

const ORDER = ["oficial", "bolsa", "blue", "contadoconliqui", "cripto", "tarjeta", "mayorista"];

export default async function CalculadoraPage() {
  const ctx = await fxCtx();
  const w = await worldCurrencies(ctx);
  const d = w.dollars;
  const rates: CalcRate[] = [
    ...d.dollars
      .filter((x) => x.sell || x.buy)
      .sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key))
      .map((x) => ({
        key: x.key,
        label: `Dólar ${DOLLAR_INFO[x.key].name}`,
        code: "USD",
        group: "dolar" as const,
        sell: (x.sell ?? x.buy) as number,
        buy: x.buy,
      })),
    ...w.list
      .filter((c) => c.arsOficial)
      .map((c) => ({
        key: c.code,
        label: `${c.name} (${c.bank?.sell ? "banco" : "al oficial"})`,
        code: c.code,
        group: "moneda" as const,
        sell: (c.bank?.sell ?? c.arsOficial) as number,
        buy: c.bank?.buy ?? c.arsOficial,
      })),
  ];
  return (
    <div className="mx-auto max-w-5xl">
      <FxHeader active="calculadora" title="Calculadora" description="Pasá entre pesos, cada tipo de dólar y cualquier moneda con las cotizaciones de hoy." />
      {rates.length ? (
        <FxCalculator rates={rates} />
      ) : (
        <Card>
          <EmptyState
            icon={<Calculator />}
            title="Todavía no hay cotizaciones"
            description="La calculadora usa las cotizaciones del día, que se traen solas varias veces por día."
            action={
              <Link href="/divisas/impacto" className="inline-flex min-h-11 items-center text-[14px] font-medium text-accent hover:underline">
                Mientras, ver si sube o baja
              </Link>
            }
          />
        </Card>
      )}
      <FxFootnote day={d.dollars[0]?.day ?? null} />
    </div>
  );
}
