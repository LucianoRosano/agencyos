import { condText, normalizeRules, type Rules, rulesProblem, TEMPLATES } from "@agencyos/core/strategy";
import { normalizeSymbol, SYMBOL_RE, symbolLabel } from "@agencyos/modules/strategy/data";
import { PageHeader } from "@agencyos/ui";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { investCtx } from "@/components/invest/server";
import { type BlockCond, toPieces } from "@/components/strategy/blocks";
import { StrategyBuilder } from "@/components/strategy/builder";
import { LabFootnote } from "@/components/strategy/report";
import { universeGroups } from "@/components/strategy/server";

export const metadata = { title: "Armar una estrategia · Inversiones" };

const START: Rules = TEMPLATES[0]?.rules as Rules;
const pctOf = (f: number | null) => (f === null ? null : Math.round(f * 1000) / 10);

export default async function ArmarPage({ searchParams }: { searchParams: Promise<{ s?: string; r?: string; plantilla?: string; c?: string }> }) {
  await investCtx();
  const sp = await searchParams;
  const norm = sp.s ? normalizeSymbol(sp.s) : "us:SPY";
  const symbol = SYMBOL_RE.test(norm) ? norm : "us:SPY";
  let rules = START;
  const tpl = sp.plantilla ? TEMPLATES.find((t) => t.key === sp.plantilla) : undefined;
  if (tpl) rules = tpl.rules;
  else if (sp.r) {
    try {
      const raw = JSON.parse(sp.r);
      if (!rulesProblem(raw)) rules = normalizeRules(raw as Rules);
    } catch {
      // Enlace roto: se arranca del ejemplo.
    }
  }
  const text = (c: BlockCond) => condText(c as Rules["entry"][number]);
  return (
    <div className="mx-auto max-w-6xl">
      <Link href="/inversiones/estrategias" className="mb-3 inline-flex min-h-11 items-center gap-1.5 text-[13px] text-text-muted hover:text-text md:min-h-0">
        <ArrowLeft className="size-4" aria-hidden /> Estrategias
      </Link>
      <PageHeader
        eyebrow="Inversiones · Estrategias"
        title="Armar una estrategia"
        description="Elegí cuándo comprar y cuándo vender con frases simples y cambiá los números. Arranca con un ejemplo clásico (la media de 200): modificalo a tu gusto y probalo."
        accent="#4F7A52"
      />
      <StrategyBuilder
        universe={universeGroups({ key: symbol, label: symbolLabel(symbol) })}
        initial={{
          symbol,
          cost: sp.c ?? "",
          entry: toPieces(rules.entry as BlockCond[], text),
          exit: toPieces(rules.exit as BlockCond[], text),
          risk: { stop: pctOf(rules.stop), target: pctOf(rules.target), trail: pctOf(rules.trail), maxDays: rules.maxDays },
        }}
      />
      <LabFootnote />
    </div>
  );
}
