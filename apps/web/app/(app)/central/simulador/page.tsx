import { formatDate, formatMoney } from "@agencyos/core";
import { listSimulations, previewSimulation, type SimulationResult } from "@agencyos/modules/twin/service";
import { listVentures } from "@agencyos/modules/ventures/queries";
import { BlockCard, Button, Card, EmptyState } from "@agencyos/ui";
import { Calculator, GitCompare, History, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { CentralHeader, centralCtx } from "@/components/central/server";
import { SIM_GROUPS, SIM_KEYS, SimulationResultView } from "@/components/central/simulation";
import { SaveSimulationForm } from "@/components/central/simulator-forms";
import { SelectField, TextField } from "@/components/fields";

export const metadata = { title: "Simulador" };

type SP = Record<string, string | string[] | undefined>;

const errorText = (e: unknown): string[] => {
  if (e && typeof e === "object" && "issues" in e && Array.isArray((e as { issues: unknown }).issues))
    return (e as { issues: { message: string }[] }).issues.map((i) => i.message);
  return [e instanceof Error ? e.message : "No se pudo calcular."];
};

export default async function SimuladorPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const ctx = await centralCtx();
  const values: Record<string, string> = {};
  for (const k of SIM_KEYS) {
    const v = sp[k];
    if (typeof v === "string" && v.trim() !== "") values[k] = v.trim();
  }
  const asked = sp.calcular === "1" || Object.keys(values).length > 0;
  const [ventures, history] = await Promise.all([listVentures(ctx), listSimulations(ctx, { limit: 50 })]);
  let result: SimulationResult | null = null;
  let errors: string[] = [];
  if (asked) {
    try {
      result = await previewSimulation(ctx, values);
    } catch (e) {
      errors = errorText(e);
    }
  }
  const ventureOptions = ventures.map(({ venture: v }) => ({ value: v.id, label: v.name }));

  return (
    <div className="mx-auto max-w-5xl">
      <CentralHeader
        active="simulador"
        title="Simulador de negocios"
        description="Probá un cambio antes de hacerlo: subir precios, más publicidad, un producto nuevo, una sucursal, el dólar. Parte de los números reales del negocio y separa lo real de lo supuesto."
      />
      <div className="flex flex-col gap-5">
        <BlockCard icon={<SlidersHorizontal />} title="Qué querés probar">
          <form action="/central/simulador" className="flex flex-col gap-4">
            <input type="hidden" name="calcular" value="1" />
            <div className="grid gap-3 md:grid-cols-2">
              <SelectField
                label="Negocio"
                name="ventureId"
                options={ventureOptions}
                placeholder="Ninguno (escribo los números)"
                defaultValue={values.ventureId ?? ""}
                hint={
                  ventureOptions.length
                    ? "Usa el promedio de sus últimos meses cargados."
                    : "Cargá un negocio con sus meses en Negocios para partir de datos reales."
                }
              />
              <TextField label="Meses reales a promediar" name="realMonths" inputMode="numeric" defaultValue={values.realMonths ?? ""} hint="Vacío = 3." />
            </div>
            {SIM_GROUPS.map((g, i) => {
              const filled = g.fields.some((f) => values[f.key] !== undefined);
              return (
                <details key={g.title} open={i === 0 || filled} className="group rounded-md border border-border">
                  <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 px-3 text-[14px] font-medium">
                    {g.title}
                    {filled ? <span className="text-[12px] font-normal text-accent">con cambios</span> : null}
                  </summary>
                  <div className="flex flex-col gap-3 px-3 pb-3">
                    {g.hint ? <p className="text-[12px] text-text-muted">{g.hint}</p> : null}
                    <div className="grid gap-3 md:grid-cols-2">
                      {g.fields.map((f) => (
                        <TextField key={f.key} label={f.label} name={f.key} inputMode="decimal" defaultValue={values[f.key] ?? ""} hint={f.hint} />
                      ))}
                    </div>
                  </div>
                </details>
              );
            })}
            <div className="flex flex-wrap gap-2">
              <Button type="submit">
                <Calculator className="size-4" aria-hidden />
                Calcular
              </Button>
              {asked ? (
                <Link href="/central/simulador" className="inline-flex min-h-11 items-center px-3 text-[13px] text-text-muted underline underline-offset-2">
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

        {result?.empty ? (
          <Card>
            <EmptyState
              icon={<Calculator />}
              title="Falta la línea base"
              description="Sin ventas no hay nada que simular. Elegí un negocio con meses cargados o escribí las ventas por mes."
            />
          </Card>
        ) : result ? (
          <>
            <SimulationResultView result={result} />
            <BlockCard icon={<History />} title="Guardar esta simulación">
              <SaveSimulationForm values={values} />
            </BlockCard>
          </>
        ) : null}

        <BlockCard icon={<History />} title="Simulaciones guardadas">
          {history.length ? (
            <form action="/central/simulador/comparar" className="flex flex-col gap-3">
              <ul className="flex flex-col divide-y divide-border">
                {history.map((s) => (
                  <li key={s.id} className="flex items-center gap-3 py-2">
                    <input type="checkbox" name="id" value={s.id} aria-label={`Comparar «${s.name}»`} className="size-5 shrink-0 accent-[var(--accent)]" />
                    <Link
                      href={`/central/simulador/${s.id}`}
                      className="flex min-h-11 min-w-0 flex-1 flex-col justify-center hover:text-accent md:flex-row md:items-center md:justify-between md:gap-3"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{s.name}</span>
                        <span className="block text-[12px] text-text-muted">
                          {formatDate(s.createdAt.toISOString().slice(0, 10))}
                          {s.ventureName ? ` · ${s.ventureName}` : ""} · {s.summary.horizon} meses
                        </span>
                      </span>
                      <span className="shrink-0 text-[13px] tabular-nums">
                        {formatMoney(String(Math.round(s.summary.base)), s.currency)}
                        <span className={`ml-2 text-[12px] ${s.summary.diff < 0 ? "text-danger" : "text-success"}`}>
                          {s.summary.diff > 0 ? "+" : ""}
                          {formatMoney(String(Math.round(s.summary.diff)), s.currency)}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              {history.length > 1 ? (
                <div>
                  <Button type="submit" variant="secondary" size="sm">
                    <GitCompare className="size-4" aria-hidden />
                    Comparar las marcadas
                  </Button>
                  <p className="mt-1 text-[12px] text-text-faint">Hasta 4, lado a lado.</p>
                </div>
              ) : null}
            </form>
          ) : (
            <EmptyState
              compact
              icon={<History />}
              title="Sin simulaciones guardadas"
              description="Calculá un escenario arriba y guardalo para compararlo con otros. Los objetivos también guardan las suyas acá."
            />
          )}
        </BlockCard>
      </div>
    </div>
  );
}
