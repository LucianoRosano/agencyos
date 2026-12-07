import { formatDate, formatMoney } from "@agencyos/core";
import { IMPORT_DEFAULTS, type ImportResult } from "@agencyos/core/procurement";
import { listImportEstimates, previewImport } from "@agencyos/modules/procurement/service";
import { BlockCard, Button, Card, EmptyState } from "@agencyos/ui";
import { ArrowLeft, Calculator, FlaskConical, History, Ship } from "lucide-react";
import Link from "next/link";
import { ImportTrash, SaveImportForm } from "@/components/central/procurement-forms";
import { CentralHeader, centralCtx, Stat } from "@/components/central/server";
import { TextField } from "@/components/fields";

export const metadata = { title: "Calculadora de importación" };

type SP = Record<string, string | string[] | undefined>;

const FIELDS: { key: string; label: string; hint?: string; group: "mercaderia" | "alicuotas" | "locales" }[] = [
  { key: "fobUsd", label: "Valor FOB total (USD)", hint: "Lo que pagás al proveedor, puesto en el puerto de origen.", group: "mercaderia" },
  { key: "freightUsd", label: "Flete internacional (USD)", group: "mercaderia" },
  { key: "insuranceUsd", label: "Seguro (USD)", hint: "Vacío = 1 % de FOB + flete.", group: "mercaderia" },
  { key: "quantity", label: "Unidades", hint: "Para el costo por unidad.", group: "mercaderia" },
  { key: "fxRate", label: "Tipo de cambio (ARS por USD)", group: "mercaderia" },
  { key: "dutyPct", label: "Derecho de importación (%)", hint: `Vacío = ${IMPORT_DEFAULTS.dutyPct} % (típico, sin verificar).`, group: "alicuotas" },
  { key: "statisticsPct", label: "Tasa de estadística (%)", hint: `Vacío = ${IMPORT_DEFAULTS.statisticsPct} %.`, group: "alicuotas" },
  { key: "vatPct", label: "IVA (%)", hint: `Vacío = ${IMPORT_DEFAULTS.vatPct} %.`, group: "alicuotas" },
  { key: "additionalVatPct", label: "Percepción de IVA adicional (%)", hint: `Vacío = ${IMPORT_DEFAULTS.additionalVatPct} %.`, group: "alicuotas" },
  { key: "incomeTaxPct", label: "Percepción de Ganancias (%)", hint: `Vacío = ${IMPORT_DEFAULTS.incomeTaxPct} %.`, group: "alicuotas" },
  { key: "grossIncomePct", label: "Percepción de Ingresos Brutos (%)", hint: `Vacío = ${IMPORT_DEFAULTS.grossIncomePct} %.`, group: "alicuotas" },
  { key: "brokerArs", label: "Despachante (ARS)", group: "locales" },
  { key: "portArs", label: "Puerto y depósito (ARS)", group: "locales" },
  { key: "inlandArs", label: "Flete hasta tu depósito (ARS)", group: "locales" },
];
const GROUPS = [
  { key: "mercaderia", title: "Mercadería y cambio" },
  { key: "alicuotas", title: "Impuestos y tasas (según tu posición arancelaria)" },
  { key: "locales", title: "Gastos locales" },
] as const;

const errorText = (e: unknown): string[] => {
  if (e && typeof e === "object" && "issues" in e && Array.isArray((e as { issues: unknown }).issues))
    return (e as { issues: { message: string }[] }).issues.map((i) => i.message);
  return [e instanceof Error ? e.message : "No se pudo calcular."];
};

const ars = (n: number) => formatMoney(String(Math.round(n)), "ARS");

export default async function ImportacionPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const ctx = await centralCtx();
  const values: Record<string, string> = {};
  for (const f of FIELDS) {
    const v = sp[f.key];
    if (typeof v === "string" && v.trim() !== "") values[f.key] = v.trim();
  }
  const asked = sp.calcular === "1";
  let result: ImportResult | null = null;
  let errors: string[] = [];
  if (asked) {
    try {
      result = await previewImport(ctx, values);
    } catch (e) {
      errors = errorText(e);
    }
  }
  const saved = await listImportEstimates(ctx);
  return (
    <div className="mx-auto max-w-5xl">
      <CentralHeader
        active="compras"
        title="Calculadora de importación"
        description="Cuánto te cuesta de verdad lo que traés de afuera: de FOB a puesto en tu depósito. Es una estimación para comparar opciones, no una liquidación aduanera."
      />
      <Link href="/central/compras" className="mb-4 inline-flex min-h-11 items-center gap-1.5 text-[13px] text-text-muted hover:text-text">
        <ArrowLeft className="size-4" aria-hidden />
        Compras
      </Link>
      <div className="flex flex-col gap-5">
        <BlockCard icon={<Ship />} title="Datos de la importación">
          <form action="/central/compras/importacion" className="flex flex-col gap-4">
            <input type="hidden" name="calcular" value="1" />
            {GROUPS.map((g) => (
              <fieldset key={g.key} className="flex flex-col gap-3">
                <legend className="mb-1 font-mono text-[11px] uppercase tracking-[0.04em] text-text-muted">{g.title}</legend>
                <div className="grid gap-3 md:grid-cols-2">
                  {FIELDS.filter((f) => f.group === g.key).map((f) => (
                    <TextField
                      key={f.key}
                      label={f.label}
                      name={f.key}
                      inputMode="decimal"
                      defaultValue={values[f.key] ?? ""}
                      hint={f.hint}
                      required={f.key === "fobUsd" || f.key === "fxRate"}
                    />
                  ))}
                </div>
              </fieldset>
            ))}
            <div className="flex flex-wrap gap-2">
              <Button type="submit">
                <Calculator className="size-4" aria-hidden />
                Calcular
              </Button>
              {asked ? (
                <Link
                  href="/central/compras/importacion"
                  className="inline-flex min-h-11 items-center px-3 text-[13px] text-text-muted underline underline-offset-2"
                >
                  Empezar de cero
                </Link>
              ) : null}
            </div>
          </form>
        </BlockCard>

        {errors.length ? (
          <Card role="alert" className="border-danger/40 p-4 text-[14px] md:p-5">
            <p className="font-medium">Revisá los datos:</p>
            <ul className="mt-1 list-disc pl-5">
              {errors.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </Card>
        ) : null}

        {result ? (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4 [&>*]:min-w-0">
              <Stat title="Costo real" hint="Sin lo que recuperás (IVA y percepciones)">
                {ars(result.landedArs)}
              </Stat>
              <Stat title="Plata a poner" hint="Incluye lo recuperable">
                {ars(result.cashArs)}
              </Stat>
              <Stat title="Por unidad">
                {result.landedPerUnitArs === null ? "—" : ars(result.landedPerUnitArs)}
                {result.landedPerUnitUsd !== null ? (
                  <span className="block text-[12px] font-normal text-text-muted">
                    USD {result.landedPerUnitUsd.toLocaleString("es-AR", { maximumFractionDigits: 2 })}
                  </span>
                ) : null}
              </Stat>
              <Stat title="Multiplicador" hint="Costo real sobre FOB">
                {result.multiplier === null ? "—" : `× ${result.multiplier.toLocaleString("es-AR", { maximumFractionDigits: 2 })}`}
              </Stat>
            </div>
            <BlockCard icon={<Calculator />} title="Detalle">
              <ul className="flex flex-col divide-y divide-border text-[13px]">
                {result.lines.map((l) => (
                  <li key={l.key} className="flex items-center justify-between gap-3 py-2">
                    <span className="min-w-0">
                      {l.label}
                      {l.recoverable ? <span className="block text-[12px] text-text-faint">Recuperable si sos responsable inscripto</span> : null}
                    </span>
                    <span className="shrink-0 tabular-nums">{ars(l.ars)}</span>
                  </li>
                ))}
              </ul>
            </BlockCard>
            <BlockCard icon={<FlaskConical />} title="Supuestos">
              <ul className="flex list-disc flex-col gap-1 pl-5 text-[13px] text-text-muted">
                {result.assumptions.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            </BlockCard>
            <BlockCard icon={<History />} title="Guardar">
              <SaveImportForm values={values} />
            </BlockCard>
          </>
        ) : null}

        <BlockCard icon={<History />} title="Estimaciones guardadas">
          {saved.length ? (
            <ul className="flex flex-col divide-y divide-border">
              {saved.map((s) => {
                const r = s.result as unknown as ImportResult;
                return (
                  <li key={s.id} className="flex items-center justify-between gap-3 py-2">
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{s.name}</span>
                      <span className="block text-[12px] text-text-muted">
                        {formatDate(s.createdAt.toISOString().slice(0, 10))} · costo real {ars(r.landedArs)}
                        {r.landedPerUnitArs !== null ? ` · ${ars(r.landedPerUnitArs)} por unidad` : ""}
                      </span>
                    </span>
                    <ImportTrash id={s.id} name={s.name} />
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState
              compact
              icon={<Ship />}
              title="Sin estimaciones guardadas"
              description="Calculá una arriba y guardala para compararla con otra opción."
            />
          )}
        </BlockCard>
      </div>
    </div>
  );
}
