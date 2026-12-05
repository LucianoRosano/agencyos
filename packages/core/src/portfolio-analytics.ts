/**
 * Análisis de la cartera (puro, sin red): evolución del valor en dólares, rendimiento ponderado por tiempo
 * (el que usan los fondos y los brokers para comparar, sin que los aportes lo inflen), riesgo, concentración,
 * correlación, chequeo de salud, dividendos estimados y proyección con interés compuesto.
 */
import { addDays } from "./dates";
import type { InvestTx } from "./invest";
import { correlation, type DailyPoint, maxDrawdown, pairedReturns, returns } from "./invest-study";
import { closeAt } from "./market";

type Bar = DailyPoint;

export type PaAsset = {
  id: string;
  symbol: string;
  kind: string;
  currency: string;
  pricePer: number;
  txs: InvestTx[];
  /** Precios por día en la moneda del activo (precio por 1 o por 100 según `pricePer`). */
  prices: Bar[];
};

export type PortfolioDay = {
  day: string;
  /** Valor de la cartera en dólares. */
  value: number;
  /** Plata neta puesta hasta ese día (aportes − retiros − cobros), en dólares. */
  invested: number;
  /** Aportes (+) y retiros/cobros (−) de ese día, en dólares. */
  flow: number;
};

const num = (v: string | null | undefined) => Number(v ?? 0) || 0;
const isWeekday = (day: string) => {
  const d = new Date(`${day}T12:00:00Z`).getUTCDay();
  return d !== 0 && d !== 6;
};

/** Flujo de una operación en la moneda del activo: + entra plata a la cartera, − sale. */
export function txFlow(t: InvestTx, pricePer = 1): number {
  const q = num(t.quantity);
  const p = num(t.price);
  const fee = num(t.fee);
  const amount = num(t.amount);
  switch (t.kind) {
    case "buy":
      return (q * p) / pricePer + fee;
    case "sell":
      return -((q * p) / pricePer - fee);
    case "dividend":
    case "interest":
      return -(amount - fee);
    case "fee":
      return amount + fee;
    default:
      return 0;
  }
}

/** Cantidad después de aplicar una operación. */
function applyQty(qty: number, t: InvestTx): number {
  const q = num(t.quantity);
  if (t.kind === "buy" || t.kind === "reward") return qty + q;
  if (t.kind === "sell") return Math.max(0, qty - q);
  if (t.kind === "split" && q > 0) return qty * q;
  return qty;
}

/**
 * Valor diario de la cartera en dólares (días hábiles), desde la primera operación hasta `to`.
 * Si un activo no tiene precio ese día usa el último conocido (o el de su última compra o venta).
 * Los activos en pesos se pasan con `fx` (pesos por dólar, MEP); sin cotización se usa la más cercana.
 */
export function portfolioHistory(assets: PaAsset[], fx: Bar[], opts: { to: string; from?: string }): PortfolioDay[] {
  const all = assets.flatMap((a) => a.txs.map((t) => t.date));
  if (!all.length) return [];
  const start = opts.from && opts.from > (all.sort()[0] as string) ? opts.from : (all.sort()[0] as string);
  const firstFx = fx[0]?.close ?? null;
  const rate = (day: string) => closeAt(fx, day) ?? firstFx;
  const prepared = assets.map((a) => ({
    a,
    txs: [...a.txs].sort((x, y) => x.date.localeCompare(y.date)),
    i: 0,
    qty: 0,
    lastTxPrice: null as number | null,
  }));
  // Antes de `from`: aplicar las operaciones viejas sin contarlas como flujo del período.
  const out: PortfolioDay[] = [];
  let invested = 0;
  for (let day = start; day <= opts.to; day = addDays(day, 1)) {
    let value = 0;
    let flow = 0;
    const fxDay = rate(day);
    for (const p of prepared) {
      const toUsd = (v: number) => (p.a.currency === "USD" ? v : fxDay ? v / fxDay : 0);
      while (p.i < p.txs.length && (p.txs[p.i] as InvestTx).date <= day) {
        const t = p.txs[p.i] as InvestTx;
        p.qty = applyQty(p.qty, t);
        if ((t.kind === "buy" || t.kind === "sell") && num(t.price) > 0) p.lastTxPrice = num(t.price);
        flow += toUsd(txFlow(t, p.a.pricePer));
        p.i++;
      }
      if (p.qty <= 0) continue;
      const price = closeAt(p.a.prices, day) ?? p.lastTxPrice ?? (p.a.kind === "cash" ? 1 : null);
      if (price === null) continue;
      value += toUsd((p.qty * price) / p.a.pricePer);
    }
    invested += flow;
    if (!isWeekday(day) && day !== opts.to) {
      // Los flujos de fin de semana pasan al lunes.
      const last = out.at(-1);
      if (last && flow) {
        last.flow += flow;
        last.invested = invested;
      }
      continue;
    }
    out.push({ day, value, invested, flow });
  }
  return out;
}

/**
 * Índice de rendimiento ponderado por tiempo (base 100): cada día, (valor − aportes del día) ÷ valor anterior.
 * Así un aporte grande no parece ganancia y un retiro no parece pérdida.
 */
export function twrIndex(days: PortfolioDay[]): Bar[] {
  const out: Bar[] = [];
  let level = 100;
  let prev: PortfolioDay | null = null;
  for (const d of days) {
    if (prev && prev.value > 0) {
      const r = (d.value - d.flow) / prev.value - 1;
      if (Number.isFinite(r) && r > -0.95) level *= 1 + r;
    }
    if (d.value > 0 || out.length) out.push({ day: d.day, close: level });
    prev = d;
  }
  return out;
}

/** Variación de una serie desde una fecha (último cierre en o antes) hasta el final. */
export function changeBetween(series: Bar[], from: string, to?: string): number | null {
  const first = series[0];
  if (!first || first.day > from) return null;
  const a = closeAt(series, from);
  const b = to ? closeAt(series, to) : (series.at(-1)?.close ?? null);
  return a && b ? b / a - 1 : null;
}

export const PERIODS = [
  { key: "1m", label: "1 mes", days: 30 },
  { key: "3m", label: "3 meses", days: 91 },
  { key: "ytd", label: "En el año", days: 0 },
  { key: "1a", label: "1 año", days: 365 },
  { key: "todo", label: "Desde el inicio", days: -1 },
] as const;
export type PeriodKey = (typeof PERIODS)[number]["key"];

export function periodStart(key: PeriodKey, today: string, first: string): string {
  const p = PERIODS.find((x) => x.key === key) ?? PERIODS[4];
  if (p.days === -1) return first;
  if (p.days === 0) return addDays(`${today.slice(0, 4)}-01-01`, -1);
  return addDays(today, -p.days);
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : 0);
const sd = (xs: number[]) => {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1));
};

export type RiskStats = {
  days: number;
  /** Rendimiento anual equivalente del índice (fracción). */
  annualReturn: number | null;
  /** Volatilidad anual (fracción). */
  vol: number | null;
  maxDrawdown: number | null;
  /** Rendimiento extra por unidad de riesgo (contra la tasa libre de riesgo). */
  sharpe: number | null;
  beta: number | null;
  correlation: number | null;
  best: { day: string; pct: number } | null;
  worst: { day: string; pct: number } | null;
};

/** Riesgo de un índice de rendimiento (días hábiles). `rf`: tasa libre de riesgo anual en dólares. */
export function riskStats(index: Bar[], bench?: Bar[] | null, rf = 0.04): RiskStats {
  const closes = index.map((p) => p.close);
  const r = returns(closes);
  const first = index[0];
  const last = index.at(-1);
  const years = first && last ? (Date.parse(last.day) - Date.parse(first.day)) / (365.25 * 86_400_000) : 0;
  const annualReturn = first && last && years >= 0.25 ? (last.close / first.close) ** (1 / years) - 1 : null;
  const vol = r.length >= 20 ? sd(r) * Math.sqrt(252) : null;
  let best: RiskStats["best"] = null;
  let worst: RiskStats["worst"] = null;
  for (let i = 1; i < index.length; i++) {
    const pct = (index[i] as Bar).close / (index[i - 1] as Bar).close - 1;
    if (!best || pct > best.pct) best = { day: (index[i] as Bar).day, pct };
    if (!worst || pct < worst.pct) worst = { day: (index[i] as Bar).day, pct };
  }
  let b: number | null = null;
  let c: number | null = null;
  if (bench?.length) {
    const pr = pairedReturns(index, bench);
    c = correlation(pr.ra, pr.rb);
    if (pr.ra.length >= 20) {
      const mx = mean(pr.ra);
      const my = mean(pr.rb);
      let cov = 0;
      let vy = 0;
      pr.ra.forEach((x, i) => {
        cov += (x - mx) * ((pr.rb[i] as number) - my);
        vy += ((pr.rb[i] as number) - my) ** 2;
      });
      b = vy ? cov / vy : null;
    }
  }
  return {
    days: index.length,
    annualReturn,
    vol,
    maxDrawdown: closes.length > 1 ? maxDrawdown(closes) : null,
    sharpe: annualReturn !== null && vol ? (annualReturn - rf) / vol : null,
    beta: b,
    correlation: c,
    best,
    worst,
  };
}

export type Weight = { key: string; label: string; value: number };

export function concentration(items: Weight[]) {
  const total = items.reduce((a, x) => a + Math.max(0, x.value), 0);
  const sorted = [...items].filter((x) => x.value > 0).sort((a, b) => b.value - a.value);
  const w = sorted.map((x) => x.value / (total || 1));
  const hhi = w.reduce((a, x) => a + x * x, 0);
  return {
    count: sorted.length,
    top: sorted[0] ? { label: sorted[0].label, pct: (w[0] as number) * 100 } : null,
    top3Pct: w.slice(0, 3).reduce((a, x) => a + x, 0) * 100,
    hhi,
    /** Cantidad «efectiva» de posiciones: 1 ÷ HHI (10 posiciones iguales = 10; una que pesa 90 % ≈ 1,2). */
    effectiveN: hhi > 0 ? 1 / hhi : 0,
  };
}

/** Reparto por una clave (moneda, país, sector…) en %, de mayor a menor. */
export function shareBy<T>(items: T[], key: (x: T) => string, value: (x: T) => number) {
  const m = new Map<string, number>();
  for (const x of items) m.set(key(x), (m.get(key(x)) ?? 0) + Math.max(0, value(x)));
  const total = [...m.values()].reduce((a, v) => a + v, 0);
  return [...m.entries()].map(([k, v]) => ({ key: k, value: v, pct: total ? (v / total) * 100 : 0 })).sort((a, b) => b.value - a.value);
}

/** Matriz de correlación de los rendimientos diarios (último año). Null si hay pocos días en común. */
export function correlationMatrix(series: { key: string; label: string; bars: Bar[] }[], since?: string) {
  const keys = series.map((s) => ({ key: s.key, label: s.label }));
  const m = series.map((a, i) =>
    series.map((b, j) => {
      if (i === j) return 1;
      const pr = pairedReturns(a.bars, b.bars, since);
      return correlation(pr.ra, pr.rb);
    }),
  );
  return { keys, m };
}

// --- Chequeo de salud ---

export type HealthTone = "good" | "warn" | "bad";
export type HealthFinding = { key: string; tone: HealthTone; title: string; text: string };
export type HealthInput = {
  totalUsd: number;
  positions: { label: string; pct: number; kind: string; currency: string; hasPlan: boolean; unrealizedPct: number | null; stale: boolean }[];
  effectiveN: number;
  arsPct: number;
  cashPct: number;
  cryptoPct: number;
  driftMax: number | null;
  vol: number | null;
  vsBench1y: number | null;
};

/** Chequeo de la cartera: qué está bien, qué conviene mirar y qué hay que revisar, con un puntaje de 0 a 100. */
export function portfolioHealth(h: HealthInput): { score: number; label: string; findings: HealthFinding[] } {
  const f: HealthFinding[] = [];
  const fmt = (n: number) => `${Math.round(n)} %`;
  const top = [...h.positions].sort((a, b) => b.pct - a.pct)[0];
  if (top) {
    if (top.pct > 40 && top.kind !== "cash")
      f.push({
        key: "concentracion",
        tone: "bad",
        title: `${top.label} pesa ${fmt(top.pct)} de tu cartera`,
        text: "Si a esa sola posición le va mal, te arrastra todo. Una regla común: que ninguna pase del 20–25 % (salvo un ETF diversificado).",
      });
    else if (top.pct > 25 && top.kind !== "etf" && top.kind !== "cash")
      f.push({
        key: "concentracion",
        tone: "warn",
        title: `${top.label} pesa ${fmt(top.pct)}`,
        text: "Está bien si es a propósito; si no, sumá otras posiciones antes de agrandarla.",
      });
    else f.push({ key: "concentracion", tone: "good", title: "Ninguna posición domina la cartera", text: `La más grande pesa ${fmt(top.pct)}.` });
  }
  if (h.positions.length) {
    const n = h.effectiveN;
    f.push(
      n < 3
        ? {
            key: "diversificacion",
            tone: "bad",
            title: "Poco diversificada",
            text: `Es como tener ${n.toLocaleString("es-AR", { maximumFractionDigits: 1 })} posiciones iguales. Un ETF amplio (por ejemplo SPY) diversifica con una sola compra.`,
          }
        : n < 6
          ? {
              key: "diversificacion",
              tone: "warn",
              title: "Diversificación justa",
              text: `Equivale a ${n.toLocaleString("es-AR", { maximumFractionDigits: 1 })} posiciones iguales: sumar activos de otros sectores o mercados baja el riesgo.`,
            }
          : { key: "diversificacion", tone: "good", title: "Bien diversificada", text: `Equivale a ${Math.round(n)} posiciones iguales.` },
    );
  }
  if (h.arsPct > 50)
    f.push({
      key: "pesos",
      tone: "warn",
      title: `${fmt(h.arsPct)} está en pesos`,
      text: "Lo que está en pesos sufre la inflación y las subas del dólar. Si es para gastar pronto está bien; si es ahorro de largo plazo, pensá en CEDEARs, bonos en dólares o ETFs.",
    });
  if (h.cashPct > 30)
    f.push({
      key: "efectivo",
      tone: "warn",
      title: `${fmt(h.cashPct)} está quieto en efectivo`,
      text: "Si no es tu fondo de emergencia, esa plata podría estar rindiendo (caución, fondo money market, bonos cortos).",
    });
  if (h.cryptoPct > 40)
    f.push({
      key: "cripto",
      tone: "warn",
      title: `${fmt(h.cryptoPct)} está en cripto`,
      text: "La cripto puede caer 50–80 % en un mal año. Asegurate de poder aguantar esa caída sin vender.",
    });
  const noPlan = h.positions.filter((p) => !p.hasPlan && p.kind !== "cash");
  if (noPlan.length)
    f.push({
      key: "plan",
      tone: "warn",
      title: `${noPlan.length} ${noPlan.length === 1 ? "posición sin plan" : "posiciones sin plan"}`,
      text: `${noPlan
        .slice(0, 4)
        .map((p) => p.label)
        .join(", ")}${noPlan.length > 4 ? "…" : ""}: anotá por qué lo tenés y a qué precio lo revisarías. Evita decidir con el estómago.`,
    });
  else if (h.positions.length) f.push({ key: "plan", tone: "good", title: "Todo tiene su plan", text: "Cada posición tiene su tesis u objetivo." });
  for (const p of h.positions.filter((x) => x.unrealizedPct !== null && (x.unrealizedPct as number) <= -25).slice(0, 3))
    f.push({
      key: `perdida-${p.label}`,
      tone: "warn",
      title: `${p.label} pierde ${fmt(Math.abs(p.unrealizedPct as number))}`,
      text: "Preguntate: ¿la compraría hoy a este precio? Si la respuesta es sí, la tesis sigue; si es no, quizás es momento de salir.",
    });
  const stale = h.positions.filter((p) => p.stale);
  if (stale.length)
    f.push({
      key: "precios",
      tone: "warn",
      title: `${stale.length} sin precio actualizado`,
      text: `${stale.map((p) => p.label).join(", ")}: los números pueden no estar al día.`,
    });
  if (h.driftMax !== null && h.driftMax > 10)
    f.push({
      key: "rebalanceo",
      tone: "warn",
      title: "Te alejaste del reparto objetivo",
      text: `Un grupo está ${Math.round(h.driftMax)} puntos lejos de lo que querías: mirá «Cómo volver al plan» en Cartera.`,
    });
  if (h.vol !== null && h.vol > 0.4)
    f.push({
      key: "volatilidad",
      tone: "warn",
      title: "Cartera muy movida",
      text: `Se mueve ${fmt(h.vol * 100)} al año: en un mal año podría caer bastante. Bonos o efectivo la calman.`,
    });
  if (h.vsBench1y !== null)
    f.push(
      h.vsBench1y < -0.1
        ? {
            key: "benchmark",
            tone: "warn",
            title: `En un año le perdiste al S&P 500 por ${fmt(Math.abs(h.vsBench1y) * 100)}`,
            text: "Pasa seguido, incluso a profesionales. Si se repite, un ETF del índice (SPY) da el rendimiento del mercado con menos trabajo.",
          }
        : h.vsBench1y >= 0
          ? { key: "benchmark", tone: "good", title: "Le ganaste al S&P 500 en el año", text: `Por ${fmt(h.vsBench1y * 100)}.` }
          : { key: "benchmark", tone: "good", title: "Cerca del S&P 500 en el año", text: `${fmt(Math.abs(h.vsBench1y) * 100)} abajo.` },
    );
  const bad = f.filter((x) => x.tone === "bad").length;
  const warn = f.filter((x) => x.tone === "warn").length;
  const score = Math.max(0, Math.min(100, 100 - bad * 18 - warn * 7));
  const order: Record<HealthTone, number> = { bad: 0, warn: 1, good: 2 };
  return { score, label: score >= 80 ? "Sana" : score >= 60 ? "Mejorable" : "Para revisar", findings: f.sort((a, b) => order[a.tone] - order[b.tone]) };
}

// --- Dividendos ---

/** Dividendo por acción de los últimos 12 meses, frecuencia y próximo pago estimado (por la historia). */
export function dividendProfile(divs: { day: string; amount: number }[], today: string) {
  const sorted = [...divs].filter((d) => d.amount > 0).sort((a, b) => a.day.localeCompare(b.day));
  const yearAgo = addDays(today, -365);
  const last12 = sorted.filter((d) => d.day > yearAgo && d.day <= today);
  const perYear = last12.reduce((a, d) => a + d.amount, 0);
  const gaps: number[] = [];
  for (let i = 1; i < sorted.length; i++)
    gaps.push((Date.parse((sorted[i] as { day: string }).day) - Date.parse((sorted[i - 1] as { day: string }).day)) / 86_400_000);
  const recent = gaps.slice(-4);
  const gap = recent.length ? recent.reduce((a, x) => a + x, 0) / recent.length : null;
  const lastPay = sorted.at(-1) ?? null;
  let next = lastPay && gap ? addDays(lastPay.day, Math.round(gap)) : null;
  while (next && gap && next < today) next = addDays(next, Math.round(gap));
  return {
    perYear,
    payments: last12.length,
    frequency: last12.length >= 11 ? "mensual" : last12.length >= 4 ? "trimestral" : last12.length >= 2 ? "semestral" : last12.length === 1 ? "anual" : null,
    lastPay,
    next: perYear > 0 ? next : null,
  };
}

// --- Proyección ---

const monthlyRate = (annual: number) => (1 + annual) ** (1 / 12) - 1;

export type ProjectionRow = { year: number; contributed: number; value: number; gains: number; real: number };

/** Interés compuesto mensual con aportes (que pueden crecer cada año) y el valor «de hoy» descontando inflación. */
export function projectSavings(p: {
  initial: number;
  monthly: number;
  years: number;
  annualReturn: number;
  inflation?: number;
  raise?: number;
}): ProjectionRow[] {
  const rm = monthlyRate(p.annualReturn);
  let value = p.initial;
  let contributed = p.initial;
  let monthly = p.monthly;
  const rows: ProjectionRow[] = [{ year: 0, contributed, value, gains: 0, real: value }];
  for (let y = 1; y <= Math.min(60, Math.max(0, Math.round(p.years))); y++) {
    for (let m = 0; m < 12; m++) {
      value = value * (1 + rm) + monthly;
      contributed += monthly;
    }
    monthly *= 1 + (p.raise ?? 0);
    const real = value / (1 + (p.inflation ?? 0)) ** y;
    rows.push({ year: y, contributed, value, gains: value - contributed, real });
  }
  return rows;
}

/** Aporte mensual necesario para llegar a `target` en `years` años. */
export function monthlyNeeded(p: { target: number; years: number; initial: number; annualReturn: number }): number {
  const n = Math.round(p.years * 12);
  if (n <= 0) return Math.max(0, p.target - p.initial);
  const rm = monthlyRate(p.annualReturn);
  const fvInitial = p.initial * (1 + rm) ** n;
  const factor = rm === 0 ? n : ((1 + rm) ** n - 1) / rm;
  return Math.max(0, (p.target - fvInitial) / factor);
}

/** Años hasta llegar a `target` (null si no se llega en 60 años). */
export function yearsToTarget(p: { target: number; initial: number; monthly: number; annualReturn: number }): number | null {
  const rm = monthlyRate(p.annualReturn);
  let v = p.initial;
  for (let m = 1; m <= 720; m++) {
    v = v * (1 + rm) + p.monthly;
    if (v >= p.target) return m / 12;
  }
  return null;
}

/** Capital para vivir de rentas con la regla del 4 % (gasto anual ÷ tasa de retiro). */
export const freedomNumber = (monthlyExpense: number, withdrawal = 0.04) => (monthlyExpense * 12) / withdrawal;

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Simulación de muchos futuros posibles (Monte Carlo) con rendimientos mensuales aleatorios de la media y
 * volatilidad dadas: devuelve, por año, el caso malo (10 % peor), el del medio y el bueno (10 % mejor), y la
 * probabilidad de llegar a `target`. Semilla fija: mismo resultado con los mismos datos.
 */
export function monteCarlo(p: {
  initial: number;
  monthly: number;
  years: number;
  annualReturn: number;
  annualVol: number;
  runs?: number;
  seed?: number;
  target?: number;
}) {
  const runs = Math.max(50, Math.min(2000, p.runs ?? 500));
  const years = Math.min(60, Math.max(1, Math.round(p.years)));
  const rnd = mulberry32(p.seed ?? 7);
  const sm = p.annualVol / Math.sqrt(12);
  const mu = Math.log(1 + p.annualReturn) / 12 - (sm * sm) / 2;
  const byYear: number[][] = Array.from({ length: years + 1 }, () => []);
  for (let r = 0; r < runs; r++) {
    let v = p.initial;
    (byYear[0] as number[]).push(v);
    for (let y = 1; y <= years; y++) {
      for (let m = 0; m < 12; m++) {
        const u1 = Math.max(rnd(), 1e-12);
        const u2 = rnd();
        const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
        v = v * Math.exp(mu + sm * z) + p.monthly;
      }
      (byYear[y] as number[]).push(v);
    }
  }
  const q = (xs: number[], k: number) => {
    const s = [...xs].sort((a, b) => a - b);
    return s[Math.min(s.length - 1, Math.max(0, Math.floor(k * (s.length - 1))))] as number;
  };
  const rows = byYear.map((xs, year) => ({ year, p10: q(xs, 0.1), p50: q(xs, 0.5), p90: q(xs, 0.9) }));
  const last = byYear[years] as number[];
  return { rows, probability: p.target ? last.filter((v) => v >= (p.target as number)).length / last.length : null };
}

/** Escenarios de rendimiento anual en dólares (referencias históricas largas, antes de inflación). */
export const RETURN_SCENARIOS = [
  { key: "conservador", label: "Conservador", annualReturn: 0.04, annualVol: 0.06, text: "Bonos y plazo fijo en dólares: rinde poco y se mueve poco." },
  { key: "moderado", label: "Moderado", annualReturn: 0.07, annualVol: 0.11, text: "Mitad acciones y mitad bonos (una cartera 60/40)." },
  { key: "agresivo", label: "Agresivo", annualReturn: 0.1, annualVol: 0.17, text: "Todo en acciones (como el S&P 500 en los últimos 100 años)." },
  { key: "cripto", label: "Muy agresivo", annualReturn: 0.15, annualVol: 0.45, text: "Con mucha cripto o acciones chicas: puede rendir mucho o caer fuerte." },
] as const;
