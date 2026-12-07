import { formatMoney } from "@agencyos/core";
import type { TwinRun } from "@agencyos/core/twin";
import type { SimulationResult } from "@agencyos/modules/twin/service";
import { BlockCard, Card, HBars, SectionLabel } from "@agencyos/ui";
import { CalendarRange, Database, FlaskConical, Scale } from "lucide-react";
import { Stat } from "./server";

/** Formulario y resultado del simulador (docs/21 §2): servidor, sin JS de cliente salvo «Guardar». */

export type SimField = { key: string; label: string; hint?: string };
export type SimGroup = { title: string; hint?: string; fields: SimField[] };

export const SIM_GROUPS: SimGroup[] = [
  {
    title: "Línea base",
    hint: "Con un negocio elegido, dejá vacío para usar el promedio real de sus meses. Lo que escribas queda como supuesto.",
    fields: [
      { key: "sales", label: "Ventas por mes" },
      { key: "cogsPct", label: "Costo de lo vendido (% de las ventas)" },
      { key: "fixedCosts", label: "Gastos fijos por mes" },
    ],
  },
  {
    title: "Precio y demanda",
    fields: [
      { key: "priceChangePct", label: "Cambio de precio (%)", hint: "Ej.: 10 para subir 10 %, -5 para bajar." },
      { key: "elasticity", label: "Reacción de la demanda al precio", hint: "Vacío = −1: si subís 10 % el precio, vendés cerca de 10 % menos." },
      { key: "demandChangePct", label: "Cambio de demanda (%)" },
    ],
  },
  {
    title: "Costos y dólar",
    fields: [
      { key: "cogsChangePct", label: "Cambio del costo de la mercadería (%)" },
      { key: "fixedCostsChangePct", label: "Cambio de gastos fijos (%)" },
      { key: "fxChangePct", label: "Suba del dólar (%)" },
      { key: "importedCostSharePct", label: "Parte dolarizada de tu costo (%)" },
    ],
  },
  {
    title: "Publicidad y productos nuevos",
    fields: [
      { key: "adSpend", label: "Publicidad extra por mes" },
      { key: "adReturn", label: "Ventas por cada $1 de publicidad", hint: "Supuesto: medilo con tus campañas." },
      { key: "newProducts", label: "Productos nuevos (cantidad)" },
      { key: "salesPerNewProduct", label: "Venta por mes de cada producto nuevo" },
      { key: "stockPerNewProduct", label: "Stock inicial por producto (inversión)" },
    ],
  },
  {
    title: "Sucursal nueva",
    fields: [
      { key: "branchSales", label: "Ventas por mes cuando madura" },
      { key: "branchRampMonths", label: "Meses hasta madurar", hint: "Vacío = 6." },
      { key: "branchFixedCosts", label: "Gastos fijos por mes" },
      { key: "branchInvestment", label: "Inversión inicial" },
    ],
  },
  {
    title: "Personal",
    fields: [
      { key: "newStaff", label: "Personas nuevas" },
      { key: "staffMonthlyCost", label: "Costo mensual por persona" },
    ],
  },
  {
    title: "Contexto",
    hint: "Vale para todos los escenarios, también para «sin cambios».",
    fields: [
      { key: "horizonMonths", label: "Horizonte (meses)", hint: "Vacío = 12." },
      { key: "monthlyGrowthPct", label: "Crecimiento mensual de la demanda (%)" },
      { key: "inflationMonthlyPct", label: "Inflación mensual de costos (%)" },
      { key: "passThroughPct", label: "Traslado de la inflación a precios (%)", hint: "Vacío = 100." },
      { key: "spreadPct", label: "Amplitud de los escenarios (%)", hint: "Vacío = 15." },
    ],
  },
];

export const SIM_KEYS = ["ventureId", "realMonths", ...SIM_GROUPS.flatMap((g) => g.fields.map((f) => f.key))];

const money = (n: number, c: string) => formatMoney(String(Math.round(n)), c);
const signed = (n: number, c: string) => `${n > 0 ? "+" : ""}${money(n, c)}`;

const SCENARIOS: { key: "pesimista" | "base" | "optimista" | "sinCambios"; label: string }[] = [
  { key: "pesimista", label: "Pesimista" },
  { key: "base", label: "Base" },
  { key: "optimista", label: "Optimista" },
  { key: "sinCambios", label: "Sin cambios" },
];

function ScenarioCard({ label, run, currency, highlight }: { label: string; run: TwinRun; currency: string; highlight?: boolean }) {
  return (
    <Card className={`flex min-w-0 flex-col gap-1.5 p-4 ${highlight ? "border-accent/50" : ""}`}>
      <p className="font-mono text-[11px] uppercase tracking-[0.04em] text-text-muted">{label}</p>
      <p className={`break-words text-[18px] font-semibold tabular-nums ${run.totalNet < 0 ? "text-danger" : ""}`}>{money(run.totalNet, currency)}</p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-[12px]">
        <dt className="text-text-muted">Ventas</dt>
        <dd className="text-right tabular-nums">{money(run.totalSales, currency)}</dd>
        <dt className="text-text-muted">Margen</dt>
        <dd className="text-right tabular-nums">
          {run.netMarginPct === null ? "—" : `${run.netMarginPct.toLocaleString("es-AR", { maximumFractionDigits: 1 })} %`}
        </dd>
        {run.investment ? (
          <>
            <dt className="text-text-muted">Recupero</dt>
            <dd className="text-right tabular-nums">{run.paybackMonth ? `mes ${run.paybackMonth}` : "no en el período"}</dd>
          </>
        ) : null}
      </dl>
    </Card>
  );
}

export function SimulationResultView({ result }: { result: SimulationResult }) {
  const { scenarios: sc, model } = result;
  const c = model.currency;
  const H = model.context.horizonMonths;
  const diff = sc.base.totalNet - sc.sinCambios.totalNet;
  const maxAbs = Math.max(1, ...sc.base.months.map((m) => Math.abs(m.net)), ...sc.sinCambios.months.map((m) => Math.abs(m.net)));
  return (
    <div className="flex flex-col gap-5">
      <Card className="border-info/40 p-4 text-[13px] md:p-5">
        <strong>Es una estimación, no una promesa.</strong> Parte de{" "}
        {model.baseline.realMonths ? `${model.baseline.realMonths} meses reales` : "números que escribiste vos"}
        {model.ventureName ? ` de ${model.ventureName}` : ""} y de los supuestos de abajo. Usala para comparar caminos, no para predecir un número exacto.
      </Card>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 [&>*]:min-w-0">
        <Stat title={`Resultado en ${H} meses`} hint="Escenario base">
          <span className={sc.base.totalNet < 0 ? "text-danger" : undefined}>{money(sc.base.totalNet, c)}</span>
        </Stat>
        <Stat title="Contra no hacer nada" hint={`Sin cambios: ${money(sc.sinCambios.totalNet, c)}`}>
          <span className={diff < 0 ? "text-danger" : diff > 0 ? "text-success" : undefined}>{signed(diff, c)}</span>
        </Stat>
        <Stat title="Rango" hint="De pesimista a optimista">
          <span className="text-[15px] md:text-[17px]">
            {money(sc.pesimista.totalNet, c)} a {money(sc.optimista.totalNet, c)}
          </span>
        </Stat>
        <Stat title="Equilibrio" hint="Ventas por mes para no perder (mes 1)">
          {sc.base.breakEvenSales === null ? "—" : money(sc.base.breakEvenSales, c)}
        </Stat>
      </div>
      {sc.base.investment ? (
        <p className="text-[13px] text-text-muted">
          Inversión inicial {money(sc.base.investment, c)} ·{" "}
          {sc.base.paybackMonth ? `se recupera en el mes ${sc.base.paybackMonth} (escenario base)` : `no se recupera en ${H} meses (escenario base)`}
          {sc.pesimista.paybackMonth !== sc.base.paybackMonth
            ? ` · pesimista: ${sc.pesimista.paybackMonth ? `mes ${sc.pesimista.paybackMonth}` : "no se recupera"}`
            : ""}
          .
        </p>
      ) : null}

      <section aria-labelledby="sim-escenarios" className="flex flex-col gap-3">
        <SectionLabel>
          <span id="sim-escenarios">Escenarios</span>
        </SectionLabel>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 [&>*]:min-w-0">
          {SCENARIOS.map((s) => (
            <ScenarioCard key={s.key} label={s.label} run={sc[s.key]} currency={c} highlight={s.key === "base"} />
          ))}
        </div>
      </section>

      <BlockCard icon={<CalendarRange />} title="Mes a mes (base contra sin cambios)">
        <ul className="flex flex-col gap-1.5 text-[12px]" aria-label="Resultado de cada mes">
          {sc.base.months.map((m, i) => {
            const s = sc.sinCambios.months[i];
            return (
              <li key={m.month} className="grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-2">
                <span className="font-mono text-text-faint">Mes {m.month}</span>
                <span className="flex flex-col gap-0.5" aria-hidden>
                  <span
                    className={`block h-1.5 rounded-full ${m.net < 0 ? "bg-danger/80" : "bg-accent/80"}`}
                    style={{ width: `${(Math.abs(m.net) / maxAbs) * 100}%` }}
                  />
                  {s ? <span className="block h-1 rounded-full bg-text-faint/50" style={{ width: `${(Math.abs(s.net) / maxAbs) * 100}%` }} /> : null}
                </span>
                <span className="text-right tabular-nums">
                  {money(m.net, c)}
                  <span className="block text-text-faint">acum. {money(m.cumulative, c)}</span>
                </span>
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-[12px] text-text-faint">Barra de color: con el cambio. Barra gris: sin cambios. En rojo, meses con pérdida.</p>
      </BlockCard>

      <div className="grid gap-5 md:grid-cols-2 [&>*]:min-w-0">
        <BlockCard icon={<Scale />} title="Qué mueve más el resultado">
          {result.sensitivity.length ? (
            <>
              <HBars data={result.sensitivity.map((s) => ({ label: s.label, value: s.impact, display: money(s.impact, c) }))} />
              <ul className="mt-3 flex flex-col gap-1 text-[12px] text-text-muted">
                {result.sensitivity.slice(0, 4).map((s) => (
                  <li key={s.key}>
                    {s.label} ({s.step}): de {money(s.low, c)} a {money(s.high, c)}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-[13px] text-text-muted">Sin variables para analizar.</p>
          )}
        </BlockCard>
        <BlockCard icon={<Database />} title="De dónde sale cada número">
          <div className="flex flex-col gap-3 text-[13px]">
            <div>
              <SectionLabel>Datos reales</SectionLabel>
              {result.assumptions.real.length ? (
                <ul className="mt-1 flex list-disc flex-col gap-1 pl-5">
                  {result.assumptions.real.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-text-muted">Ninguno: todo lo escribiste vos.</p>
              )}
            </div>
            <div>
              <SectionLabel icon={<FlaskConical />}>Supuestos</SectionLabel>
              <ul className="mt-1 flex list-disc flex-col gap-1 pl-5 text-text-muted">
                {result.assumptions.supuestos.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>
          </div>
        </BlockCard>
      </div>
    </div>
  );
}

/** Parámetros del simulador para volver a abrir una simulación guardada (lo real queda vacío para releerlo). */
export function paramsFromModel(ventureId: string | null, model: SimulationResult["model"]): string {
  const p = new URLSearchParams();
  const put = (k: string, v: number | undefined, def?: number) => {
    if (v === undefined || v === def) return;
    p.set(k, String(Number(v.toFixed(4))).replace(".", ","));
  };
  if (ventureId) p.set("ventureId", ventureId);
  const b = model.baseline;
  if (ventureId && b.realMonths) put("realMonths", b.realMonths, 3);
  if (b.provenance.sales === "supuesto") put("sales", b.sales);
  if (b.provenance.cogsPct === "supuesto") put("cogsPct", b.cogsPct);
  if (b.provenance.fixedCosts === "supuesto") put("fixedCosts", b.fixedCosts);
  const ctx = model.context;
  put("horizonMonths", ctx.horizonMonths, 12);
  put("monthlyGrowthPct", ctx.monthlyGrowthPct, 0);
  put("inflationMonthlyPct", ctx.inflationMonthlyPct, 0);
  put("passThroughPct", ctx.passThroughPct, 100);
  put("spreadPct", ctx.spreadPct, 15);
  const l = model.levers as unknown as Record<string, number>;
  const defaults: Record<string, number> = { elasticity: -1, branchRampMonths: 6 };
  for (const [k, v] of Object.entries(l)) put(k, v, defaults[k] ?? 0);
  return p.toString();
}
