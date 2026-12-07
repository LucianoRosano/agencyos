/**
 * Gemelo digital y planificación de escenarios (docs/21 §2): un modelo mensual de un negocio que parte de una línea
 * base (idealmente **real**, de los meses cargados) y aplica cambios («palancas») y supuestos explícitos.
 *
 * Todo lo que devuelve es **estimación**: el resultado separa siempre los datos reales de los supuestos usados.
 * Los montos son estimaciones en números (no contabilidad); se muestran redondeados a la unidad.
 */

export type TwinBaseline = {
  /** Ventas por mes. */
  sales: number;
  /** Costo de lo vendido como % de las ventas (0–100). */
  cogsPct: number;
  /** Gastos fijos por mes. */
  fixedCosts: number;
  /** De dónde salió cada número: `real` (promedio de N meses cargados) o `supuesto` (lo escribiste vos). */
  provenance: { sales: Provenance; cogsPct: Provenance; fixedCosts: Provenance };
  /** Meses reales promediados (0 si todo es supuesto). */
  realMonths: number;
};
export type Provenance = "real" | "supuesto";

/** Contexto que vale para todos los escenarios (incluida la línea «sin cambios»). */
export type TwinContext = {
  horizonMonths: number;
  /** Crecimiento mensual de la demanda (%). */
  monthlyGrowthPct: number;
  /** Inflación mensual de costos (%). */
  inflationMonthlyPct: number;
  /** Qué parte de la inflación trasladás a precios (0–100 %). */
  passThroughPct: number;
  /** Amplitud de los escenarios pesimista y optimista (%). */
  spreadPct: number;
};

/** Cambios a simular. Todos en 0 = «sin cambios». */
export type TwinLevers = {
  priceChangePct: number;
  /** Elasticidad precio de la demanda (supuesto). −1: si subís 10 % el precio, vendés ~10 % menos unidades. */
  elasticity: number;
  demandChangePct: number;
  cogsChangePct: number;
  fixedCostsChangePct: number;
  /** Publicidad extra por mes y cuánto vendés por cada $1 invertido (supuesto). */
  adSpend: number;
  adReturn: number;
  /** Productos nuevos, venta mensual estimada de cada uno y stock inicial por producto (inversión). */
  newProducts: number;
  salesPerNewProduct: number;
  stockPerNewProduct: number;
  /** Sucursal nueva: ventas mensuales cuando madura, meses hasta madurar, gastos fijos e inversión inicial. */
  branchSales: number;
  branchRampMonths: number;
  branchFixedCosts: number;
  branchInvestment: number;
  /** Personal nuevo. */
  newStaff: number;
  staffMonthlyCost: number;
  /** Suba del dólar (%) y qué parte de tu costo está dolarizada. */
  fxChangePct: number;
  importedCostSharePct: number;
};

export const NO_CHANGES: TwinLevers = {
  priceChangePct: 0,
  elasticity: -1,
  demandChangePct: 0,
  cogsChangePct: 0,
  fixedCostsChangePct: 0,
  adSpend: 0,
  adReturn: 0,
  newProducts: 0,
  salesPerNewProduct: 0,
  stockPerNewProduct: 0,
  branchSales: 0,
  branchRampMonths: 6,
  branchFixedCosts: 0,
  branchInvestment: 0,
  newStaff: 0,
  staffMonthlyCost: 0,
  fxChangePct: 0,
  importedCostSharePct: 0,
};

export const DEFAULT_CONTEXT: TwinContext = { horizonMonths: 12, monthlyGrowthPct: 0, inflationMonthlyPct: 0, passThroughPct: 100, spreadPct: 15 };

export type TwinMonth = { month: number; sales: number; cogs: number; fixed: number; net: number; cumulative: number };
export type TwinRun = {
  months: TwinMonth[];
  totalSales: number;
  totalNet: number;
  /** Margen neto sobre ventas del período (%), null si no hay ventas. */
  netMarginPct: number | null;
  investment: number;
  /** Mes en que se recupera la inversión (null si no hay inversión o no se recupera en el horizonte). */
  paybackMonth: number | null;
  /** Ventas mensuales necesarias para no perder plata en el mes 1. */
  breakEvenSales: number | null;
};

type Uncertainty = { demand: number; cost: number; upside: number };
const CENTER: Uncertainty = { demand: 1, cost: 1, upside: 1 };

const r0 = (x: number) => Math.round(x);

function simulate(b: TwinBaseline, ctx: TwinContext, l: TwinLevers, u: Uncertainty = CENTER): TwinRun {
  const H = Math.max(1, Math.min(60, Math.round(ctx.horizonMonths)));
  const cogsRatio0 = Math.max(0, b.cogsPct) / 100;
  const p = 1 + l.priceChangePct / 100;
  const units = p > 0 ? p ** l.elasticity : 0;
  const unitCost = (1 + l.cogsChangePct / 100) * (1 + (l.importedCostSharePct / 100) * (l.fxChangePct / 100)) * u.cost;
  const investment = l.newProducts * l.stockPerNewProduct + l.branchInvestment;
  const months: TwinMonth[] = [];
  let cumulative = -investment;
  let paybackMonth: number | null = null;
  for (let t = 1; t <= H; t++) {
    const infl = (1 + ctx.inflationMonthlyPct / 100) ** (t - 1);
    const priceInfl = 1 + (ctx.passThroughPct / 100) * (infl - 1);
    const demand = (1 + l.demandChangePct / 100) * (1 + ctx.monthlyGrowthPct / 100) ** (t - 1) * u.demand;
    // Ventas y costo del negocio actual: unidades × precio; el costo sigue a las unidades y a la inflación.
    const coreSales = b.sales * p * units * demand * priceInfl;
    const coreCogs = b.sales * cogsRatio0 * units * demand * unitCost * infl;
    const cogsRatio = coreSales > 0 ? coreCogs / coreSales : cogsRatio0 * unitCost;
    // Lo nuevo vende con el mismo margen bruto que el negocio actual (supuesto declarado).
    const adSales = l.adSpend * l.adReturn * u.upside * priceInfl;
    const productSales = l.newProducts * l.salesPerNewProduct * u.upside * priceInfl;
    const ramp = l.branchRampMonths > 0 ? Math.min(1, t / l.branchRampMonths) : 1;
    const branchSales = l.branchSales * ramp * u.upside * priceInfl;
    const extraSales = adSales + productSales + branchSales;
    const sales = coreSales + extraSales;
    const cogs = coreCogs + extraSales * cogsRatio;
    const fixed = (b.fixedCosts * (1 + l.fixedCostsChangePct / 100) + l.newStaff * l.staffMonthlyCost + l.branchFixedCosts + l.adSpend) * infl;
    const net = sales - cogs - fixed;
    cumulative += net;
    if (investment > 0 && paybackMonth === null && cumulative >= 0) paybackMonth = t;
    months.push({ month: t, sales: r0(sales), cogs: r0(cogs), fixed: r0(fixed), net: r0(net), cumulative: r0(cumulative) });
  }
  const totalSales = months.reduce((s, m) => s + m.sales, 0);
  const totalNet = months.reduce((s, m) => s + m.net, 0);
  const first = months[0];
  const grossRatio = first && first.sales > 0 ? 1 - first.cogs / first.sales : null;
  return {
    months,
    totalSales,
    totalNet,
    netMarginPct: totalSales > 0 ? (totalNet / totalSales) * 100 : null,
    investment: r0(investment),
    paybackMonth,
    breakEvenSales: first && grossRatio && grossRatio > 0 ? r0(first.fixed / grossRatio) : null,
  };
}

export type TwinScenarios = { pesimista: TwinRun; base: TwinRun; optimista: TwinRun; sinCambios: TwinRun };

/** Los tres escenarios del cambio y la línea «sin cambios» (mismo contexto) para comparar. */
export function runScenarios(b: TwinBaseline, ctx: TwinContext, l: TwinLevers): TwinScenarios {
  const s = Math.max(0, Math.min(80, ctx.spreadPct)) / 100;
  return {
    pesimista: simulate(b, ctx, l, { demand: 1 - s, cost: 1 + s / 2, upside: 1 - s }),
    base: simulate(b, ctx, l),
    optimista: simulate(b, ctx, l, { demand: 1 + s, cost: 1 - s / 2, upside: 1 + s }),
    sinCambios: simulate(b, ctx, { ...NO_CHANGES, elasticity: l.elasticity }),
  };
}

export type Sensitivity = { key: string; label: string; low: number; high: number; impact: number; step: string };

/**
 * Qué variable mueve más el resultado: cada una se corre hacia abajo y hacia arriba un paso razonable y se mide
 * el resultado total del período. Ordenado de mayor a menor impacto.
 */
export function sensitivity(b: TwinBaseline, ctx: TwinContext, l: TwinLevers): Sensitivity[] {
  type V = { key: string; label: string; step: string; apply: (d: -1 | 1) => [TwinBaseline, TwinContext, TwinLevers]; when?: boolean };
  const vars: V[] = [
    { key: "sales", label: "Ventas actuales", step: "±10 %", apply: (d) => [{ ...b, sales: b.sales * (1 + d * 0.1) }, ctx, l] },
    { key: "cogsPct", label: "Costo de lo vendido", step: "±10 %", apply: (d) => [{ ...b, cogsPct: b.cogsPct * (1 + d * 0.1) }, ctx, l] },
    { key: "fixedCosts", label: "Gastos fijos", step: "±10 %", apply: (d) => [{ ...b, fixedCosts: b.fixedCosts * (1 + d * 0.1) }, ctx, l] },
    { key: "price", label: "Precio", step: "±5 puntos", apply: (d) => [b, ctx, { ...l, priceChangePct: l.priceChangePct + d * 5 }] },
    {
      key: "elasticity",
      label: "Reacción de la demanda al precio",
      step: "±0,5",
      apply: (d) => [b, ctx, { ...l, elasticity: l.elasticity + d * 0.5 }],
      when: l.priceChangePct !== 0,
    },
    { key: "demand", label: "Demanda", step: "±10 puntos", apply: (d) => [b, ctx, { ...l, demandChangePct: l.demandChangePct + d * 10 }] },
    {
      key: "growth",
      label: "Crecimiento mensual",
      step: "±1 punto",
      apply: (d) => [b, { ...ctx, monthlyGrowthPct: ctx.monthlyGrowthPct + d }, l],
    },
    {
      key: "fx",
      label: "Dólar",
      step: "±10 puntos",
      apply: (d) => [b, ctx, { ...l, fxChangePct: l.fxChangePct + d * 10 }],
      when: l.importedCostSharePct > 0,
    },
    {
      key: "adReturn",
      label: "Retorno de la publicidad",
      step: "±20 %",
      apply: (d) => [b, ctx, { ...l, adReturn: l.adReturn * (1 + d * 0.2) }],
      when: l.adSpend > 0,
    },
    {
      key: "newProducts",
      label: "Venta de los productos nuevos",
      step: "±20 %",
      apply: (d) => [b, ctx, { ...l, salesPerNewProduct: l.salesPerNewProduct * (1 + d * 0.2) }],
      when: l.newProducts > 0,
    },
    {
      key: "branch",
      label: "Ventas de la sucursal",
      step: "±20 %",
      apply: (d) => [b, ctx, { ...l, branchSales: l.branchSales * (1 + d * 0.2) }],
      when: l.branchSales > 0,
    },
    {
      key: "inflation",
      label: "Inflación (lo que no trasladás)",
      step: "±1 punto",
      apply: (d) => [b, { ...ctx, inflationMonthlyPct: Math.max(0, ctx.inflationMonthlyPct + d) }, l],
      when: ctx.passThroughPct < 100,
    },
  ];
  return vars
    .filter((v) => v.when !== false)
    .map((v) => {
      const low = simulate(...v.apply(-1)).totalNet;
      const high = simulate(...v.apply(1)).totalNet;
      return { key: v.key, label: v.label, step: v.step, low, high, impact: Math.abs(high - low) };
    })
    .sort((a, b2) => b2.impact - a.impact);
}

const pctTxt = (x: number) => `${x > 0 ? "+" : ""}${Number(x.toFixed(1)).toLocaleString("es-AR")} %`;
const numTxt = (x: number) => Math.round(x).toLocaleString("es-AR");

/** Lista legible de lo que es dato real y lo que es supuesto, para mostrar junto a cada resultado. */
export function describeAssumptions(b: TwinBaseline, ctx: TwinContext, l: TwinLevers): { real: string[]; supuestos: string[] } {
  const real: string[] = [];
  const supuestos: string[] = [];
  const put = (prov: Provenance, txt: string) => (prov === "real" ? real : supuestos).push(txt);
  const from = b.realMonths ? ` (promedio de ${b.realMonths} ${b.realMonths === 1 ? "mes" : "meses"} cargados)` : "";
  put(b.provenance.sales, `Ventas por mes: ${numTxt(b.sales)}${b.provenance.sales === "real" ? from : ""}`);
  put(
    b.provenance.cogsPct,
    `Costo de lo vendido: ${Number(b.cogsPct.toFixed(1)).toLocaleString("es-AR")} % de las ventas${b.provenance.cogsPct === "real" ? from : ""}`,
  );
  put(b.provenance.fixedCosts, `Gastos fijos por mes: ${numTxt(b.fixedCosts)}${b.provenance.fixedCosts === "real" ? from : ""}`);
  if (ctx.monthlyGrowthPct) supuestos.push(`La demanda crece ${pctTxt(ctx.monthlyGrowthPct)} por mes`);
  if (ctx.inflationMonthlyPct) supuestos.push(`Inflación de costos ${pctTxt(ctx.inflationMonthlyPct)} por mes; trasladás a precios el ${ctx.passThroughPct} %`);
  if (l.priceChangePct) supuestos.push(`Precio ${pctTxt(l.priceChangePct)} con elasticidad ${l.elasticity.toLocaleString("es-AR")}`);
  if (l.demandChangePct) supuestos.push(`Demanda ${pctTxt(l.demandChangePct)}`);
  if (l.cogsChangePct) supuestos.push(`Costo de la mercadería ${pctTxt(l.cogsChangePct)}`);
  if (l.fixedCostsChangePct) supuestos.push(`Gastos fijos ${pctTxt(l.fixedCostsChangePct)}`);
  if (l.adSpend) supuestos.push(`Publicidad extra ${numTxt(l.adSpend)} por mes que vende ${l.adReturn.toLocaleString("es-AR")} por cada 1 invertido`);
  if (l.newProducts)
    supuestos.push(
      `${l.newProducts} productos nuevos que venden ${numTxt(l.salesPerNewProduct)} por mes cada uno, con ${numTxt(l.stockPerNewProduct)} de stock inicial cada uno`,
    );
  if (l.branchSales || l.branchFixedCosts || l.branchInvestment)
    supuestos.push(
      `Sucursal: ventas de ${numTxt(l.branchSales)} por mes al madurar (en ${l.branchRampMonths} meses), gastos fijos ${numTxt(l.branchFixedCosts)} e inversión ${numTxt(l.branchInvestment)}`,
    );
  if (l.newStaff) supuestos.push(`${l.newStaff} ${l.newStaff === 1 ? "persona" : "personas"} más a ${numTxt(l.staffMonthlyCost)} por mes`);
  if (l.fxChangePct && l.importedCostSharePct) supuestos.push(`Dólar ${pctTxt(l.fxChangePct)} sobre el ${l.importedCostSharePct} % dolarizado de tu costo`);
  if (l.adSpend || l.newProducts || l.branchSales) supuestos.push("Lo nuevo vende con el mismo margen bruto que el negocio actual");
  supuestos.push(`Escenarios pesimista y optimista: demanda y ventas nuevas ±${ctx.spreadPct} %, costo ±${ctx.spreadPct / 2} %`);
  return { real, supuestos };
}

/** Línea base desde meses reales (los últimos `n`); lo que falta queda como supuesto que completa la persona. */
export function baselineFromMonths(
  rows: { sales: number; cogs: number; expenses: number }[],
  n = 3,
  fallback: Partial<Pick<TwinBaseline, "sales" | "cogsPct" | "fixedCosts">> = {},
): TwinBaseline {
  const last = rows.slice(-n);
  const k = last.length;
  const sum = (f: (r: (typeof last)[number]) => number) => last.reduce((s, r) => s + f(r), 0);
  const realSales = k ? sum((r) => r.sales) / k : null;
  const realCogsPct = k && sum((r) => r.sales) > 0 ? (sum((r) => r.cogs) / sum((r) => r.sales)) * 100 : null;
  const realFixed = k ? sum((r) => r.expenses) / k : null;
  const pick = (real: number | null, fb: number | undefined): [number, Provenance] =>
    fb !== undefined ? [fb, "supuesto"] : real !== null ? [real, "real"] : [0, "supuesto"];
  const [sales, ps] = pick(realSales, fallback.sales);
  const [cogsPct, pc] = pick(realCogsPct, fallback.cogsPct);
  const [fixedCosts, pf] = pick(realFixed, fallback.fixedCosts);
  return {
    sales,
    cogsPct,
    fixedCosts,
    provenance: { sales: ps, cogsPct: pc, fixedCosts: pf },
    realMonths: ps === "real" || pc === "real" || pf === "real" ? k : 0,
  };
}
