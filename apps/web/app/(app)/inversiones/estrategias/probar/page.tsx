import { normalizeArNumber } from "@agencyos/core";
import { nameOf, normalizeRules, type Rules, rulesProblem, TEMPLATES } from "@agencyos/core/strategy";
import { defaultCostPct, ensureLongHistory, normalizeSymbol, SYMBOL_RE, symbolLabel } from "@agencyos/modules/strategy/data";
import { analyzeRules } from "@agencyos/modules/strategy/queries";
import { Button, Card, EmptyState, Field, Input, PageHeader, Select } from "@agencyos/ui";
import { ArrowLeft, Database, Pencil, RefreshCw } from "lucide-react";
import Link from "next/link";
import { investCtx } from "@/components/invest/server";
import { LabFootnote, StrategyReport, TodayCard } from "@/components/strategy/report";
import { SaveRules } from "@/components/strategy/save-buttons";
import { labHref, universeGroups } from "@/components/strategy/server";

export const metadata = { title: "Probar una estrategia · Inversiones" };

type SP = { s?: string; u?: string; c?: string; plantilla?: string; r?: string; origen?: string };

function parseRules(sp: SP): { rules: Rules | null; name: string | null; template: string | null; problem: string | null } {
  const tpl = sp.plantilla ? TEMPLATES.find((t) => t.key === sp.plantilla) : undefined;
  if (tpl) return { rules: tpl.rules, name: tpl.name, template: tpl.key, problem: null };
  if (!sp.r) return { rules: null, name: null, template: null, problem: "Elegí una estrategia clásica, buscá una o armá la tuya." };
  let raw: unknown = null;
  try {
    raw = JSON.parse(sp.r);
  } catch {
    return { rules: null, name: null, template: null, problem: "Las reglas del enlace no se pueden leer." };
  }
  const problem = rulesProblem(raw);
  if (problem) return { rules: null, name: null, template: null, problem };
  const rules = normalizeRules(raw as Rules);
  return { rules, name: nameOf(rules), template: null, problem: null };
}

export default async function ProbarPage({ searchParams }: { searchParams: Promise<SP> }) {
  const ctx = await investCtx();
  const sp = await searchParams;
  const norm = sp.s ? normalizeSymbol(sp.s) : "us:SPY";
  const symbol = SYMBOL_RE.test(norm) ? norm : "us:SPY";
  const unit = sp.u === "ARS" && symbol.startsWith("ar:") ? "ARS" : "USD";
  const typed = sp.c ? Number(normalizeArNumber(sp.c)) : Number.NaN;
  const costPct = Number.isFinite(typed) && typed >= 0 && typed <= 5 ? typed : defaultCostPct(symbol);
  const { rules, name, template, problem } = parseRules(sp);
  const origin = template ? "plantilla" : sp.origen === "busqueda" ? "busqueda" : "manual";

  let result: Awaited<ReturnType<typeof analyzeRules>> | null = null;
  if (rules) {
    await ensureLongHistory(symbol);
    result = await analyzeRules(ctx, { symbol, unit, rules, costPct, name: name ?? "Estrategia", origin });
  }
  const label = symbolLabel(symbol);
  const costTxt = costPct.toLocaleString("es-AR", { maximumFractionDigits: 3 });

  return (
    <div className="mx-auto max-w-6xl">
      <Link href="/inversiones/estrategias" className="mb-3 inline-flex min-h-11 items-center gap-1.5 text-[13px] text-text-muted hover:text-text md:min-h-0">
        <ArrowLeft className="size-4" aria-hidden /> Estrategias
      </Link>
      <PageHeader
        eyebrow={`Probar · ${label}`}
        title={name ?? "Probar una estrategia"}
        description={template ? TEMPLATES.find((t) => t.key === template)?.text : "Cómo le hubiera ido con estas reglas y si se puede confiar en el resultado."}
        accent="#4F7A52"
        actions={
          rules ? (
            <Button asChild variant="secondary">
              <Link href={`${labHref.build}?${new URLSearchParams({ s: symbol, r: JSON.stringify(rules) })}`}>
                <Pencil className="size-4" aria-hidden /> Modificar las reglas
              </Link>
            </Button>
          ) : null
        }
      />

      {rules ? (
        <Card className="mb-4 p-4">
          <form
            method="get"
            className="grid gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] md:items-end"
            aria-label="Probar en otro activo"
          >
            {template ? <input type="hidden" name="plantilla" value={template} /> : <input type="hidden" name="r" value={JSON.stringify(rules)} />}
            {origin === "busqueda" ? <input type="hidden" name="origen" value="busqueda" /> : null}
            <Field label="Activo" name="s">
              <Select id="s" name="s" defaultValue={symbol}>
                {universeGroups({ key: symbol, label }).map((g) => (
                  <optgroup key={g.group} label={g.group}>
                    {g.items.map((u) => (
                      <option key={u.key} value={u.key}>
                        {u.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </Select>
            </Field>
            <Field label="Costo por operación (%)" name="c">
              <Input id="c" name="c" inputMode="decimal" defaultValue={costTxt} />
            </Field>
            <Field label="Medir en" name="u" hint={symbol.startsWith("ar:") ? undefined : "Para acciones argentinas"}>
              <Select id="u" name="u" defaultValue={unit}>
                <option value="USD">Dólares</option>
                <option value="ARS">Pesos</option>
              </Select>
            </Field>
            <Button type="submit" className="w-full md:w-auto">
              <RefreshCw className="size-4" aria-hidden /> Probar
            </Button>
          </form>
        </Card>
      ) : null}

      {!rules || !result ? (
        <Card className="p-4">
          <EmptyState
            title={problem ?? "No se pudo probar"}
            action={
              <Button asChild variant="primary">
                <Link href="/inversiones/estrategias">Ir a Estrategias</Link>
              </Button>
            }
          />
        </Card>
      ) : !result.ok ? (
        <Card className="p-4">
          <EmptyState
            icon={<Database />}
            title="No alcanzan los datos de este activo"
            description={result.reason}
            action={
              <Button asChild variant="secondary">
                <Link href={labHref.test({ s: "us:SPY", plantilla: template ?? undefined, r: template ? undefined : rules })}>Probar con el S&P 500 (SPY)</Link>
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto]">
            <TodayCard today={result.today} unit={result.unit} />
            <Card className="flex flex-col justify-center gap-2 p-4 md:p-5">
              <p className="text-[13px] text-text-muted">¿Te sirve? Guardala y, si la seguís, te avisamos cada vez que diga comprar o vender.</p>
              <SaveRules
                name={template ? (name ?? undefined) : undefined}
                symbol={symbol}
                unit={unit}
                costPct={String(costPct)}
                rules={JSON.stringify(rules)}
                origin={origin}
              />
            </Card>
          </div>
          <StrategyReport a={result} symbolLabel={label} />
        </div>
      )}
      <LabFootnote />
    </div>
  );
}
