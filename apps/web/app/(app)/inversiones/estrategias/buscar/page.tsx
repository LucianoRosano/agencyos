import { normalizeSymbol, SYMBOL_RE, symbolLabel } from "@agencyos/modules/strategy/data";
import { Card, PageHeader } from "@agencyos/ui";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { investCtx } from "@/components/invest/server";
import { SearchForm } from "@/components/strategy/search-form";
import { riskChoices, styleChoices, universeGroups } from "@/components/strategy/server";

export const metadata = { title: "Buscar estrategias · Inversiones" };

export default async function BuscarPage({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  await investCtx();
  const sp = await searchParams;
  const pre = sp.s ? normalizeSymbol(sp.s) : null;
  const symbol = pre && SYMBOL_RE.test(pre) ? pre : "us:SPY";
  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/inversiones/estrategias" className="mb-3 inline-flex min-h-11 items-center gap-1.5 text-[13px] text-text-muted hover:text-text md:min-h-0">
        <ArrowLeft className="size-4" aria-hidden /> Estrategias
      </Link>
      <PageHeader
        eyebrow="Inversiones · Estrategias"
        title="Buscar estrategias"
        description="Tres preguntas y listo. La búsqueda arma, cruza y mejora miles de reglas con la parte vieja de la historia, y después las pone a prueba con la parte que no vio."
        accent="#4F7A52"
      />
      <Card className="p-4 md:p-6">
        <SearchForm
          universe={universeGroups(symbol ? { key: symbol, label: symbolLabel(symbol) } : null)}
          styles={styleChoices}
          risks={riskChoices}
          defaultSymbol={symbol}
        />
      </Card>
      <p className="mt-6 text-[12px] leading-relaxed text-text-faint">
        La primera vez que elegís un activo se baja su historia larga (hasta 10 años o más) de fuentes públicas. Encontrar reglas que funcionaron no garantiza
        que sigan funcionando: por eso cada una trae su nota de confianza.
      </p>
    </div>
  );
}
