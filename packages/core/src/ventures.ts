/**
 * Mis negocios (docs/20 §4): cuentas puras sobre los resultados mensuales, la competencia, los proveedores y el estudio
 * de viabilidad de una idea. Seguro para el cliente. Montos en números (estimaciones para mirar; lo registrado vive en
 * la base como numeric).
 */

export type MonthRow = { month: string; sales: number; cogs: number; expenses: number; orders?: number | null; newCustomers?: number | null };

export type MonthMetrics = {
  month: string;
  sales: number;
  grossProfit: number;
  /** Margen bruto % (ventas − costo de lo vendido) / ventas. */
  grossMargin: number | null;
  net: number;
  netMargin: number | null;
  avgTicket: number | null;
};

export function monthMetrics(r: MonthRow): MonthMetrics {
  const gross = r.sales - r.cogs;
  const net = gross - r.expenses;
  return {
    month: r.month,
    sales: r.sales,
    grossProfit: gross,
    grossMargin: r.sales > 0 ? (gross / r.sales) * 100 : null,
    net,
    netMargin: r.sales > 0 ? (net / r.sales) * 100 : null,
    avgTicket: r.orders && r.orders > 0 ? r.sales / r.orders : null,
  };
}

const pctChange = (a: number, b: number) => (b !== 0 ? ((a - b) / Math.abs(b)) * 100 : null);

/** Resumen de un negocio: último mes con datos, contra el anterior y contra el mismo mes del año pasado; 12 meses. */
export function ventureSummary(rows: MonthRow[]) {
  const sorted = [...rows].sort((a, b) => a.month.localeCompare(b.month));
  const metrics = sorted.map(monthMetrics);
  const last = metrics.at(-1) ?? null;
  const prev = metrics.at(-2) ?? null;
  const yearAgo = last ? (metrics.find((m) => m.month === shiftMonth(last.month, -12)) ?? null) : null;
  const last12 = metrics.slice(-12);
  const sum = (f: (m: MonthMetrics) => number) => last12.reduce((s, m) => s + f(m), 0);
  const sales12 = sum((m) => m.sales);
  const net12 = sum((m) => m.net);
  const problems: string[] = [];
  if (last && last.net < 0) problems.push(`Perdió plata en ${monthName(last.month)}: el resultado fue negativo.`);
  if (last && prev && last.sales < prev.sales * 0.85)
    problems.push(`Las ventas cayeron ${Math.round(Math.abs(pctChange(last.sales, prev.sales) ?? 0))} % contra el mes anterior.`);
  if (last?.grossMargin !== null && last?.grossMargin !== undefined && prev?.grossMargin !== null && prev?.grossMargin !== undefined) {
    if (last.grossMargin < prev.grossMargin - 5)
      problems.push(`El margen bruto bajó de ${prev.grossMargin.toFixed(0)} % a ${last.grossMargin.toFixed(0)} %: revisá costos o precios.`);
  }
  const negatives = last12.filter((m) => m.net < 0).length;
  if (negatives >= 3) problems.push(`${negatives} de los últimos ${last12.length} meses dieron pérdida.`);
  return {
    last,
    prev,
    yearAgo,
    vsPrev: last && prev ? pctChange(last.sales, prev.sales) : null,
    vsYearAgo: last && yearAgo ? pctChange(last.sales, yearAgo.sales) : null,
    sales12,
    net12,
    netMargin12: sales12 > 0 ? (net12 / sales12) * 100 : null,
    series: metrics,
    problems,
  };
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export const monthName = (month: string) => {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return `${MONTHS[m - 1]} ${y}`;
};

export type PriceRow = {
  product: string;
  contactId: string;
  contactName: string;
  kind: "competitor" | "supplier";
  price: number;
  ourPrice: number | null;
  checkedOn: string;
};

/** Por producto: tu precio contra el de cada competidor (último relevamiento de cada uno). */
export function priceGaps(rows: PriceRow[]) {
  const latest = new Map<string, PriceRow>();
  for (const r of rows.filter((x) => x.kind === "competitor")) {
    const k = `${r.product.toLowerCase().trim()}|${r.contactId}`;
    const cur = latest.get(k);
    if (!cur || r.checkedOn > cur.checkedOn) latest.set(k, r);
  }
  const byProduct = new Map<string, PriceRow[]>();
  for (const r of latest.values()) {
    const k = r.product.toLowerCase().trim();
    byProduct.set(k, [...(byProduct.get(k) ?? []), r]);
  }
  return [...byProduct.values()]
    .map((list) => {
      const ours = list.map((r) => r.ourPrice).find((p) => p !== null && p > 0) ?? null;
      const prices = list.map((r) => r.price).filter((p) => p > 0);
      const min = prices.length ? Math.min(...prices) : null;
      const avg = prices.length ? prices.reduce((s, p) => s + p, 0) / prices.length : null;
      const gap = ours !== null && avg ? ((ours - avg) / avg) * 100 : null;
      const position: "caro" | "barato" | "en_linea" | null = gap === null ? null : gap > 10 ? "caro" : gap < -10 ? "barato" : "en_linea";
      return {
        product: list[0]?.product ?? "",
        ourPrice: ours,
        min,
        avg,
        gapPct: gap,
        position,
        competitors: list.map((r) => ({ name: r.contactName, price: r.price, checkedOn: r.checkedOn })).sort((a, b) => a.price - b.price),
        lastChecked: list.reduce((m, r) => (r.checkedOn > m ? r.checkedOn : m), ""),
      };
    })
    .sort((a, b) => Math.abs(b.gapPct ?? 0) - Math.abs(a.gapPct ?? 0));
}

/** Por producto: el proveedor más barato y cuánto ahorrás contra el promedio de los que cotizaron. */
export function bestSuppliers(rows: PriceRow[]) {
  const byProduct = new Map<string, PriceRow[]>();
  for (const r of rows.filter((x) => x.kind === "supplier")) {
    const k = r.product.toLowerCase().trim();
    byProduct.set(k, [...(byProduct.get(k) ?? []), r]);
  }
  return [...byProduct.values()]
    .map((list) => {
      // El último precio de cada proveedor.
      const last = new Map<string, PriceRow>();
      for (const r of list) {
        const cur = last.get(r.contactId);
        if (!cur || r.checkedOn > cur.checkedOn) last.set(r.contactId, r);
      }
      const quotes = [...last.values()].sort((a, b) => a.price - b.price);
      const best = quotes[0] ?? null;
      const avg = quotes.length ? quotes.reduce((s, q) => s + q.price, 0) / quotes.length : null;
      return {
        product: list[0]?.product ?? "",
        best: best ? { name: best.contactName, price: best.price, checkedOn: best.checkedOn } : null,
        savingPct: best && avg && quotes.length > 1 ? ((avg - best.price) / avg) * 100 : null,
        quotes: quotes.map((q) => ({ name: q.contactName, price: q.price, checkedOn: q.checkedOn })),
      };
    })
    .sort((a, b) => (b.savingPct ?? 0) - (a.savingPct ?? 0));
}

/** Estudio de viabilidad: 8 dimensiones de 1 a 5 (5 = favorable). Riesgo, barreras, competencia e inversión van invertidos en la pregunta. */
export const VIABILITY_FIELDS = [
  { key: "demanda", label: "Demanda", hint: "¿Hay gente buscando y pagando por esto? 5 = mucha y probada." },
  { key: "competencia", label: "Competencia", hint: "5 = poca competencia o fácil de diferenciarse." },
  { key: "inversion", label: "Inversión inicial", hint: "5 = poca plata para arrancar." },
  { key: "costos", label: "Costos operativos", hint: "5 = costos fijos bajos y previsibles." },
  { key: "ingresos", label: "Modelo de ingresos", hint: "5 = ingresos recurrentes o margen alto." },
  { key: "crecimiento", label: "Potencial de crecimiento", hint: "5 = puede crecer mucho sin que crezcan igual los costos." },
  { key: "barreras", label: "Barreras de entrada", hint: "5 = fácil entrar para vos (permisos, saber, contactos)." },
  { key: "riesgos", label: "Riesgos", hint: "5 = riesgos bajos y controlables." },
] as const;

export function viabilityScore(v: Record<string, string | undefined>) {
  const scores = VIABILITY_FIELDS.map((f) => ({ ...f, score: Math.min(5, Math.max(0, Number(v[f.key] ?? 0) || 0)) })).filter((f) => f.score > 0);
  if (scores.length < 4)
    return { score: null, level: null as null | "alta" | "media" | "baja", weakest: [] as string[], strongest: [] as string[], answered: scores.length };
  const avg = scores.reduce((s, f) => s + f.score, 0) / scores.length;
  const score = Math.round(((avg - 1) / 4) * 100);
  const sorted = [...scores].sort((a, b) => a.score - b.score);
  return {
    score,
    level: (score >= 65 ? "alta" : score >= 45 ? "media" : "baja") as "alta" | "media" | "baja",
    weakest: sorted.filter((f) => f.score <= 2).map((f) => f.label),
    strongest: sorted.filter((f) => f.score >= 4).map((f) => f.label),
    answered: scores.length,
  };
}

/** Agrega pedidos de WooCommerce por mes (solo los que cuentan como venta). */
export type WooOrder = {
  id: number;
  status: string;
  date_created: string;
  total: string;
  customer_id?: number;
  line_items?: { product_id: number; name: string; quantity: number; total: string }[];
};
export const WOO_SALE_STATUSES = ["completed", "processing", "on-hold"];

export function wooMonthly(orders: WooOrder[]) {
  const by = new Map<string, { sales: number; orders: number }>();
  for (const o of orders) {
    if (!WOO_SALE_STATUSES.includes(o.status)) continue;
    const m = o.date_created.slice(0, 7);
    const cur = by.get(m) ?? { sales: 0, orders: 0 };
    cur.sales += Number(o.total) || 0;
    cur.orders += 1;
    by.set(m, cur);
  }
  return [...by].map(([month, v]) => ({ month, sales: Math.round(v.sales * 100) / 100, orders: v.orders })).sort((a, b) => a.month.localeCompare(b.month));
}

/** Más vendidos (unidades e ingresos) en los pedidos desde `since` (YYYY-MM-DD). */
export function wooTopProducts(orders: WooOrder[], since: string, limit = 10) {
  const by = new Map<number, { name: string; units: number; revenue: number }>();
  for (const o of orders) {
    if (!WOO_SALE_STATUSES.includes(o.status) || o.date_created.slice(0, 10) < since) continue;
    for (const li of o.line_items ?? []) {
      const cur = by.get(li.product_id) ?? { name: li.name, units: 0, revenue: 0 };
      cur.units += li.quantity;
      cur.revenue += Number(li.total) || 0;
      by.set(li.product_id, cur);
    }
  }
  return [...by.values()].sort((a, b) => b.units - a.units || b.revenue - a.revenue).slice(0, limit);
}

export type WooProduct = {
  id: number;
  name: string;
  stock_quantity: number | null;
  stock_status: string;
  manage_stock?: boolean;
  low_stock_amount?: number | null;
  price?: string;
};

/** Sin stock o por debajo del mínimo (el de la tienda o 3 unidades). */
export function wooLowStock(products: WooProduct[]) {
  return products
    .filter((p) => p.stock_status === "outofstock" || (p.manage_stock && p.stock_quantity !== null && p.stock_quantity <= (p.low_stock_amount ?? 3)))
    .map((p) => ({ name: p.name, stock: p.stock_quantity, out: p.stock_status === "outofstock" }))
    .sort((a, b) => (a.stock ?? -1) - (b.stock ?? -1));
}

export const VENTURE_KIND_LABEL: Record<string, string> = {
  libreria: "Librería",
  editorial: "Editorial",
  mayorista: "Mayorista",
  tienda: "Tienda",
  servicios: "Servicios",
  otro: "Otro",
};
export const VENTURE_STATUS_LABEL: Record<string, string> = { activo: "Activo", idea: "Idea", pausado: "Pausado", cerrado: "Cerrado" };
