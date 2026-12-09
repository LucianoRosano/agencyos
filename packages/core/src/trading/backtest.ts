/**
 * Motor de backtesting intradía (puro, determinístico, reproducible).
 *
 * Supuestos (se muestran con cada resultado):
 * 1. Las señales se calculan **al cierre** de la vela i con datos hasta i; la orden se ejecuta a la **apertura de i+1**.
 *    Los indicadores son causales (ver `indicators.ts`): no hay look-ahead.
 * 2. La serie se toma como precio medio: comprar paga medio spread más deslizamiento; vender cobra medio spread menos
 *    deslizamiento.
 * 3. Stop y objetivo se revisan dentro de cada vela con máximo y mínimo. Si una vela toca **los dos**, se asume que
 *    tocó primero el stop (supuesto conservador) y se cuenta como «vela ambigua».
 * 4. Si el precio abre más allá del stop (gap), se ejecuta a la apertura, no al stop.
 * 5. El tamaño sale del riesgo: (capital × % riesgo) / (distancia al stop × valor del punto + costos), redondeado hacia
 *    abajo al paso del instrumento. Si no entra ni el mínimo, la operación se saltea y se cuenta.
 * 6. Una posición por vez. Lo que queda abierto al final se cierra al último cierre («fin de datos»).
 */
import type { Candle } from "./candles";
import { atr, computeIndicator, ema, INDICATOR_BY_KEY, type Series } from "./indicators";
import { AR_TZ, type FxSessionKey, inWindows, primarySession, wallClock } from "./sessions";
import { atrPct } from "./stats";

// --- Especificación de la estrategia (versionable, es JSON) ---

export type Operand =
  | { k: "price"; f: "o" | "h" | "l" | "c" }
  | { k: "ind"; ind: string; params?: Record<string, number>; out: string }
  | { k: "value"; v: number };
export type CondOp = "gt" | "lt" | "crossAbove" | "crossBelow";
export type Cond = { a: Operand; op: CondOp; b: Operand };
export type StopSpec = { kind: "atr"; mult: number; n: number } | { kind: "points"; v: number } | { kind: "pct"; v: number };
export type TargetSpec = StopSpec | { kind: "r"; v: number };

export type StrategySpec = {
  version: 1;
  /** Todas tienen que cumplirse (Y). Vacío = no opera en ese sentido. */
  longEntry: Cond[];
  shortEntry: Cond[];
  /** Con que se cumpla una (O) se sale a la apertura siguiente. */
  longExit: Cond[];
  shortExit: Cond[];
  stop: StopSpec | null;
  target: TargetSpec | null;
  trail: { kind: "atr"; mult: number; n: number } | null;
  maxBars: number | null;
  /** Ventanas horarias permitidas para entrar (vacío = siempre). */
  sessions: { tz: string; from: string; to: string }[];
  /** Días permitidos para entrar (1 = lunes … 7 = domingo, en hora de Argentina). `null` = todos. */
  weekdays: number[] | null;
  /** Filtro de tendencia: largos solo con cierre sobre la EMA n, cortos solo debajo. */
  trendFilter: { n: number } | null;
  /** Filtro de volatilidad por percentil del ATR % (0–100). */
  volFilter: { min: number | null; max: number | null } | null;
  sizing: { kind: "risk"; pct: number } | { kind: "fixed"; qty: number };
};

export const OP_LABEL: Record<CondOp, string> = {
  gt: "está arriba de",
  lt: "está debajo de",
  crossAbove: "cruza hacia arriba",
  crossBelow: "cruza hacia abajo",
};

export type ExecConfig = {
  capital: number;
  /** Valor de 1 punto de precio por unidad de cantidad (contrato: el multiplicador; Forex: 100.000 × conversión; cripto: 1). */
  pointValue: number;
  qtyStep: number;
  minQty: number;
  /** Comisión fija por unidad y por lado (contrato o lote). */
  commissionPerUnit: number;
  /** Comisión porcentual del nominal por lado (cripto). */
  commissionPct: number;
  /** Spread total en precio. */
  spread: number;
  /** Deslizamiento por lado en precio. */
  slippage: number;
  /** Días por año para anualizar (252 mercados con feriados; 365 cripto). */
  annualDays: number;
};

export type ExitReason = "stop" | "objetivo" | "regla" | "tiempo" | "fin";
export const EXIT_LABEL: Record<ExitReason, string> = {
  stop: "Stop",
  objetivo: "Objetivo",
  regla: "Regla de salida",
  tiempo: "Máximo de velas",
  fin: "Fin de datos",
};

export type Trade = {
  side: "long" | "short";
  entryI: number;
  entryT: number;
  entryPrice: number;
  exitI: number;
  exitT: number;
  exitPrice: number;
  qty: number;
  stop: number | null;
  target: number | null;
  /** Riesgo inicial en dinero (distancia al stop × punto × cantidad + costos). */
  risk: number | null;
  pnl: number;
  r: number | null;
  commission: number;
  bars: number;
  reason: ExitReason;
  ambiguous: boolean;
  /** Excursión máxima en contra y a favor, en precio. */
  mae: number;
  mfe: number;
  session: FxSessionKey | "fuera";
};

export type BacktestResult = {
  trades: Trade[];
  equity: { t: number; v: number }[];
  skippedNoSize: number;
  ambiguousBars: number;
  barsInMarket: number;
  bars: number;
  from: number | null;
  to: number | null;
};

// --- Evaluación de condiciones ---

type Ctx = { c: Candle[]; cache: Map<string, Series> };

export function operandSeries(ctx: Ctx, o: Operand): Series {
  if (o.k === "price") return ctx.c.map((x) => x[o.f]);
  if (o.k === "value") return ctx.c.map(() => o.v);
  const key = `${o.ind}:${JSON.stringify(o.params ?? {})}:${o.out}`;
  const hit = ctx.cache.get(key);
  if (hit) return hit;
  const def = INDICATOR_BY_KEY.get(o.ind);
  if (!def) throw new Error(`Indicador desconocido: ${o.ind}`);
  if (def.plotOnly?.includes(o.out)) throw new Error(`«${o.out}» de ${def.label} mira el futuro: no se puede usar en reglas.`);
  const all = computeIndicator(o.ind, ctx.c, o.params ?? {});
  const s = all[o.out];
  if (!s) throw new Error(`Salida desconocida: ${o.ind}.${o.out}`);
  ctx.cache.set(key, s);
  return s;
}

function condAt(ctx: Ctx, cd: Cond, i: number): boolean {
  const a = operandSeries(ctx, cd.a);
  const b = operandSeries(ctx, cd.b);
  const ai = a[i];
  const bi = b[i];
  if (ai == null || bi == null) return false;
  if (cd.op === "gt") return ai > bi;
  if (cd.op === "lt") return ai < bi;
  const ap = a[i - 1];
  const bp = b[i - 1];
  if (ap == null || bp == null) return false;
  return cd.op === "crossAbove" ? ap <= bp && ai > bi : ap >= bp && ai < bi;
}

const allTrue = (ctx: Ctx, list: Cond[], i: number) => list.length > 0 && list.every((c) => condAt(ctx, c, i));
const anyTrue = (ctx: Ctx, list: Cond[], i: number) => list.some((c) => condAt(ctx, c, i));

/** Problemas de una especificación (texto para la pantalla) o `null` si está bien. */
export function specProblem(s: StrategySpec): string | null {
  if (s.longEntry.length === 0 && s.shortEntry.length === 0) return "Definí al menos una condición de entrada (compra o venta).";
  if (s.sizing.kind === "risk" && !s.stop) return "Para dimensionar por riesgo hace falta un stop.";
  if (s.sizing.kind === "risk" && !(s.sizing.pct > 0 && s.sizing.pct <= 10)) return "El riesgo por operación tiene que estar entre 0 y 10 %.";
  if (s.sizing.kind === "fixed" && !(s.sizing.qty > 0)) return "La cantidad fija tiene que ser mayor a cero.";
  if (s.target?.kind === "r" && !s.stop) return "Un objetivo en R necesita stop.";
  for (const c of [...s.longEntry, ...s.shortEntry, ...s.longExit, ...s.shortExit]) {
    for (const o of [c.a, c.b]) {
      if (o.k !== "ind") continue;
      const def = INDICATOR_BY_KEY.get(o.ind);
      if (!def) return `Indicador desconocido: ${o.ind}.`;
      if (!def.outputs.some((x) => x.key === o.out)) return `${def.label} no tiene la salida «${o.out}».`;
      if (def.plotOnly?.includes(o.out)) return `«${o.out}» de ${def.label} usa datos futuros: no sirve para reglas.`;
    }
  }
  return null;
}

const stopDistance = (s: StopSpec, price: number, a: number | null): number | null => {
  if (s.kind === "points") return s.v;
  if (s.kind === "pct") return (price * s.v) / 100;
  return a === null ? null : a * s.mult;
};

const floorStep = (x: number, step: number) => Math.floor(x / step + 1e-9) * step;

/** Corre el backtest. `from`/`to` (índices) limitan dónde se puede **entrar**; los indicadores usan toda la historia previa. */
export function runBacktest(c: Candle[], s: StrategySpec, x: ExecConfig, range: { from?: number; to?: number } = {}): BacktestResult {
  const problem = specProblem(s);
  if (problem) throw new Error(problem);
  const ctx: Ctx = { c, cache: new Map() };
  const from = Math.max(1, range.from ?? 1);
  const to = Math.min(c.length, range.to ?? c.length);
  const atrStop = s.stop?.kind === "atr" ? atr(c, s.stop.n) : null;
  const atrTarget = s.target && s.target.kind === "atr" ? atr(c, s.target.n) : null;
  const atrTrail = s.trail ? atr(c, s.trail.n) : null;
  const trend = s.trendFilter
    ? ema(
        c.map((k) => k.c),
        s.trendFilter.n,
      )
    : null;
  const volPct = s.volFilter ? atrPct(c, 14) : null;
  const half = x.spread / 2;
  const trades: Trade[] = [];
  const equity: { t: number; v: number }[] = [];
  let cash = x.capital;
  let skipped = 0;
  let ambiguousBars = 0;
  let barsInMarket = 0;

  type Pos = {
    side: 1 | -1;
    entryI: number;
    entryT: number;
    entry: number;
    qty: number;
    stop: number | null;
    target: number | null;
    risk: number | null;
    commission: number;
    mae: number;
    mfe: number;
    ambiguous: boolean;
  };
  let pos: Pos | null = null;
  let pendingEntry: { side: 1 | -1; signalI: number } | null = null;
  let pendingExit: ExitReason | null = null;

  const commissionOf = (price: number, qty: number) => x.commissionPerUnit * qty + (x.commissionPct / 100) * price * qty * x.pointValue;

  const close = (p: Pos, i: number, price: number, reason: ExitReason) => {
    const commission = p.commission + commissionOf(price, p.qty);
    const pnl = (price - p.entry) * p.side * p.qty * x.pointValue - commission;
    cash += pnl;
    trades.push({
      side: p.side === 1 ? "long" : "short",
      entryI: p.entryI,
      entryT: p.entryT,
      entryPrice: p.entry,
      exitI: i,
      exitT: (c[i] as Candle).t,
      exitPrice: price,
      qty: p.qty,
      stop: p.stop,
      target: p.target,
      risk: p.risk,
      pnl,
      r: p.risk ? pnl / p.risk : null,
      commission,
      bars: i - p.entryI + 1,
      reason,
      ambiguous: p.ambiguous,
      mae: p.mae,
      mfe: p.mfe,
      session: primarySession(p.entryT),
    });
  };

  for (let i = 1; i < c.length; i++) {
    const k = c[i] as Candle;
    // 1) Órdenes pendientes a la apertura.
    if (pos && pendingExit) {
      const price = pos.side === 1 ? k.o - half - x.slippage : k.o + half + x.slippage;
      close(pos, i, price, pendingExit);
      pos = null;
      pendingExit = null;
    }
    if (!pos && pendingEntry) {
      const side = pendingEntry.side;
      const j = pendingEntry.signalI;
      pendingEntry = null;
      const fill = side === 1 ? k.o + half + x.slippage : k.o - half - x.slippage;
      const dist = s.stop ? stopDistance(s.stop, fill, atrStop ? (atrStop[j] ?? null) : null) : null;
      const stop = dist !== null ? fill - side * dist : null;
      let target: number | null = null;
      if (s.target) {
        const td = s.target.kind === "r" ? (dist === null ? null : dist * s.target.v) : stopDistance(s.target, fill, atrTarget ? (atrTarget[j] ?? null) : null);
        target = td !== null ? fill + side * td : null;
      }
      let qty: number;
      let risk: number | null = null;
      if (s.sizing.kind === "fixed") qty = s.sizing.qty;
      else {
        const budget = (cash * s.sizing.pct) / 100;
        const perUnit = (dist ?? 0) * x.pointValue + 2 * x.commissionPerUnit + (x.commissionPct / 100) * fill * x.pointValue * 2 + x.slippage * x.pointValue;
        qty = perUnit > 0 ? floorStep(budget / perUnit, x.qtyStep) : 0;
      }
      if (qty < x.minQty - 1e-12 || (dist === null && s.sizing.kind === "risk")) skipped++;
      else {
        if (dist !== null) risk = dist * x.pointValue * qty + commissionOf(fill, qty) * 2;
        pos = { side, entryI: i, entryT: k.t, entry: fill, qty, stop, target, risk, commission: commissionOf(fill, qty), mae: 0, mfe: 0, ambiguous: false };
      }
    }
    // 2) Stop y objetivo dentro de la vela.
    if (pos) {
      barsInMarket++;
      const p: Pos = pos;
      const bidLow = k.l - half;
      const bidHigh = k.h - half;
      const askLow = k.l + half;
      const askHigh = k.h + half;
      p.mae = Math.max(p.mae, p.side === 1 ? p.entry - bidLow : askHigh - p.entry);
      p.mfe = Math.max(p.mfe, p.side === 1 ? bidHigh - p.entry : p.entry - askLow);
      const stopHit = p.stop !== null && (p.side === 1 ? bidLow <= p.stop : askHigh >= p.stop);
      const tgtHit = p.target !== null && (p.side === 1 ? bidHigh >= p.target : askLow <= p.target);
      if (stopHit && tgtHit) {
        ambiguousBars++;
        p.ambiguous = true;
      }
      if (stopHit) {
        const price = p.side === 1 ? Math.min(k.o - half, p.stop as number) - x.slippage : Math.max(k.o + half, p.stop as number) + x.slippage;
        close(p, i, price, "stop");
        pos = null;
      } else if (tgtHit) {
        const price = p.side === 1 ? Math.max(k.o - half, p.target as number) : Math.min(k.o + half, p.target as number);
        close(p, i, price, "objetivo");
        pos = null;
      }
    }
    // 3) Decisiones al cierre.
    if (pos) {
      const p: Pos = pos;
      const exitConds = p.side === 1 ? s.longExit : s.shortExit;
      if (i === c.length - 1) {
        close(p, i, k.c, "fin");
        pos = null;
      } else if (i >= to - 1) {
        pendingExit = "fin";
      } else if (exitConds.length && anyTrue(ctx, exitConds, i)) pendingExit = "regla";
      else if (s.maxBars && i - p.entryI + 1 >= s.maxBars) pendingExit = "tiempo";
      if (pos && s.trail && atrTrail) {
        const a = atrTrail[i];
        if (a != null) {
          const ns = k.c - p.side * a * s.trail.mult;
          p.stop = p.stop === null ? ns : p.side === 1 ? Math.max(p.stop, ns) : Math.min(p.stop, ns);
        }
      }
    } else if (!pendingEntry && i >= from && i < to - 1 && i < c.length - 1) {
      const nextT = (c[i + 1] as Candle).t;
      let allowed = inWindows(nextT, s.sessions);
      if (allowed && s.weekdays) {
        const w = wallClock(AR_TZ, nextT);
        allowed = s.weekdays.includes(w.dow === 0 ? 7 : w.dow);
      }
      if (allowed && s.volFilter && volPct) {
        const hist = volPct.slice(Math.max(0, i - 200), i).filter((v): v is number => v !== null);
        const cur = volPct[i];
        if (cur == null || hist.length < 30) allowed = false;
        else {
          const q = (100 * hist.filter((h) => h < cur).length) / hist.length;
          if ((s.volFilter.min !== null && q < s.volFilter.min) || (s.volFilter.max !== null && q > s.volFilter.max)) allowed = false;
        }
      }
      if (allowed) {
        const trendOk = (side: 1 | -1) => {
          if (!trend) return true;
          const e = trend[i];
          return e != null && (side === 1 ? k.c > e : k.c < e);
        };
        if (s.longEntry.length && trendOk(1) && allTrue(ctx, s.longEntry, i)) pendingEntry = { side: 1, signalI: i };
        else if (s.shortEntry.length && trendOk(-1) && allTrue(ctx, s.shortEntry, i)) pendingEntry = { side: -1, signalI: i };
      }
    }
    const open = pos as Pos | null;
    const unreal = open ? (k.c - open.entry) * open.side * open.qty * x.pointValue - open.commission : 0;
    equity.push({ t: k.t, v: cash + unreal });
  }
  return {
    trades,
    equity,
    skippedNoSize: skipped,
    ambiguousBars,
    barsInMarket,
    bars: Math.max(0, c.length - 1),
    from: c[from]?.t ?? null,
    to: c[to - 1]?.t ?? null,
  };
}

// --- Métricas ---

export type Metrics = {
  trades: number;
  netProfit: number;
  grossProfit: number;
  grossLoss: number;
  returnPct: number;
  cagrPct: number | null;
  winRate: number | null;
  profitFactor: number | null;
  avgWin: number | null;
  avgLoss: number | null;
  payoff: number | null;
  expectancy: number | null;
  expectancyR: number | null;
  maxDrawdown: number;
  maxDrawdownPct: number;
  avgDrawdownPct: number;
  maxDrawdownDays: number;
  recoveryFactor: number | null;
  sharpe: number | null;
  sortino: number | null;
  calmar: number | null;
  volatilityPct: number | null;
  avgBars: number | null;
  maxConsecWins: number;
  maxConsecLosses: number;
  exposurePct: number;
  commissions: number;
  ambiguousBars: number;
  skippedNoSize: number;
  /** Advertencias de muestra o de supuestos. */
  warnings: string[];
};

function drawdowns(eq: number[]) {
  let peak = eq[0] ?? 0;
  let maxDd = 0;
  let maxDdPct = 0;
  let sumPct = 0;
  let n = 0;
  let longest = 0;
  let curLen = 0;
  for (const v of eq) {
    if (v >= peak) {
      peak = v;
      curLen = 0;
    } else curLen++;
    const dd = peak - v;
    const ddPct = peak > 0 ? (100 * dd) / peak : 0;
    maxDd = Math.max(maxDd, dd);
    maxDdPct = Math.max(maxDdPct, ddPct);
    sumPct += ddPct;
    n++;
    longest = Math.max(longest, curLen);
  }
  return { maxDd, maxDdPct, avgPct: n ? sumPct / n : 0, longest };
}

/** Retornos diarios (UTC) de una curva de capital. */
export function dailyReturns(equity: { t: number; v: number }[]): { day: string; r: number }[] {
  const byDay = new Map<string, number>();
  for (const p of equity) byDay.set(new Date(p.t).toISOString().slice(0, 10), p.v);
  const days = [...byDay.entries()];
  const out: { day: string; r: number }[] = [];
  for (let i = 1; i < days.length; i++) {
    const a = (days[i - 1] as [string, number])[1];
    const b = (days[i] as [string, number])[1];
    if (a > 0) out.push({ day: (days[i] as [string, number])[0], r: b / a - 1 });
  }
  return out;
}

export function metricsOf(
  res: BacktestResult,
  x: Pick<ExecConfig, "capital" | "annualDays" | "spread" | "slippage" | "commissionPerUnit" | "commissionPct">,
): Metrics {
  const t = res.trades;
  const wins = t.filter((z) => z.pnl > 0);
  const losses = t.filter((z) => z.pnl <= 0);
  const grossProfit = wins.reduce((s, z) => s + z.pnl, 0);
  const grossLoss = -losses.reduce((s, z) => s + z.pnl, 0);
  const net = grossProfit - grossLoss;
  const eq = [x.capital, ...res.equity.map((p) => p.v)];
  const dd = drawdowns(eq);
  const dr = dailyReturns(res.equity).map((d) => d.r);
  const mean = dr.length ? dr.reduce((s, v) => s + v, 0) / dr.length : 0;
  const sd = dr.length > 1 ? Math.sqrt(dr.reduce((s, v) => s + (v - mean) ** 2, 0) / (dr.length - 1)) : 0;
  const down = dr.length > 1 ? Math.sqrt(dr.reduce((s, v) => s + Math.min(0, v) ** 2, 0) / (dr.length - 1)) : 0;
  const days = res.equity.length > 1 ? ((res.equity.at(-1) as { t: number }).t - (res.equity[0] as { t: number }).t) / 86_400_000 : 0;
  const final = eq.at(-1) as number;
  const years = days / 365.25;
  const cagr = years >= 0.25 && final > 0 ? 100 * ((final / x.capital) ** (1 / years) - 1) : null;
  let cw = 0;
  let cl = 0;
  let mw = 0;
  let ml = 0;
  for (const z of t) {
    if (z.pnl > 0) {
      cw++;
      cl = 0;
    } else {
      cl++;
      cw = 0;
    }
    mw = Math.max(mw, cw);
    ml = Math.max(ml, cl);
  }
  const rs = t.map((z) => z.r).filter((r): r is number => r !== null);
  const warnings: string[] = [];
  if (t.length < 30) warnings.push(`Solo ${t.length} operaciones: la muestra es chica y las métricas pueden cambiar mucho.`);
  if (x.spread === 0 && x.slippage === 0 && x.commissionPerUnit === 0 && x.commissionPct === 0)
    warnings.push("Sin costos de operación: el resultado no es realista.");
  if (res.ambiguousBars > 0) warnings.push(`${res.ambiguousBars} velas tocaron stop y objetivo a la vez: se asumió el stop.`);
  if (res.skippedNoSize > 0) warnings.push(`${res.skippedNoSize} señales no se operaron porque el riesgo no alcanzaba para la cantidad mínima.`);
  if (dr.length < 20) warnings.push("Menos de 20 días de datos: Sharpe y Sortino no son confiables.");
  return {
    trades: t.length,
    netProfit: net,
    grossProfit,
    grossLoss,
    returnPct: (100 * net) / x.capital,
    cagrPct: cagr,
    winRate: t.length ? (100 * wins.length) / t.length : null,
    profitFactor: grossLoss > 0 ? grossProfit / grossLoss : null,
    avgWin: wins.length ? grossProfit / wins.length : null,
    avgLoss: losses.length ? -grossLoss / losses.length : null,
    payoff: wins.length && losses.length && grossLoss > 0 ? grossProfit / wins.length / (grossLoss / losses.length) : null,
    expectancy: t.length ? net / t.length : null,
    expectancyR: rs.length ? rs.reduce((s, v) => s + v, 0) / rs.length : null,
    maxDrawdown: dd.maxDd,
    maxDrawdownPct: dd.maxDdPct,
    avgDrawdownPct: dd.avgPct,
    maxDrawdownDays: Math.round((dd.longest * days) / Math.max(1, res.equity.length)),
    recoveryFactor: dd.maxDd > 0 ? net / dd.maxDd : null,
    sharpe: sd > 0 && dr.length >= 2 ? (mean / sd) * Math.sqrt(x.annualDays) : null,
    sortino: down > 0 && dr.length >= 2 ? (mean / down) * Math.sqrt(x.annualDays) : null,
    calmar: cagr !== null && dd.maxDdPct > 0 ? cagr / dd.maxDdPct : null,
    volatilityPct: sd > 0 ? 100 * sd * Math.sqrt(x.annualDays) : null,
    avgBars: t.length ? t.reduce((s, z) => s + z.bars, 0) / t.length : null,
    maxConsecWins: mw,
    maxConsecLosses: ml,
    exposurePct: res.bars ? (100 * res.barsInMarket) / res.bars : 0,
    commissions: t.reduce((s, z) => s + z.commission, 0),
    ambiguousBars: res.ambiguousBars,
    skippedNoSize: res.skippedNoSize,
    warnings,
  };
}

export type GroupRow = { key: string; n: number; winRate: number; pnl: number; expectancyR: number | null };

export function groupTrades(trades: Trade[], keyOf: (z: Trade) => string): GroupRow[] {
  const m = new Map<string, Trade[]>();
  for (const z of trades) {
    const k = keyOf(z);
    m.set(k, [...(m.get(k) ?? []), z]);
  }
  return [...m.entries()].map(([key, list]) => {
    const rs = list.map((z) => z.r).filter((r): r is number => r !== null);
    return {
      key,
      n: list.length,
      winRate: (100 * list.filter((z) => z.pnl > 0).length) / list.length,
      pnl: list.reduce((s, z) => s + z.pnl, 0),
      expectancyR: rs.length ? rs.reduce((s, v) => s + v, 0) / rs.length : null,
    };
  });
}

const WEEKDAY = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

/** Cortes: por sesión, hora y día de la semana (hora de Argentina), mes y año. */
export function breakdowns(trades: Trade[]) {
  const ar = (t: number) => wallClock(AR_TZ, t);
  return {
    session: groupTrades(trades, (z) => z.session),
    hour: groupTrades(trades, (z) => String(ar(z.entryT).hh).padStart(2, "0")).sort((a, b) => a.key.localeCompare(b.key)),
    weekday: groupTrades(trades, (z) => WEEKDAY[ar(z.entryT).dow] as string),
    month: groupTrades(trades, (z) => new Date(z.exitT).toISOString().slice(0, 7)).sort((a, b) => a.key.localeCompare(b.key)),
    year: groupTrades(trades, (z) => new Date(z.exitT).toISOString().slice(0, 4)).sort((a, b) => a.key.localeCompare(b.key)),
    side: groupTrades(trades, (z) => (z.side === "long" ? "Largos" : "Cortos")),
    reason: groupTrades(trades, (z) => EXIT_LABEL[z.reason]),
  };
}

/** Histograma de resultados en R (cajas de 0,5 R entre −3 y +5). */
export function rHistogram(trades: Trade[]): { from: number; n: number }[] {
  const bins = new Map<number, number>();
  for (const z of trades) {
    if (z.r === null) continue;
    const b = Math.max(-3, Math.min(5, Math.floor(z.r * 2) / 2));
    bins.set(b, (bins.get(b) ?? 0) + 1);
  }
  return [...bins.entries()].map(([from, n]) => ({ from, n })).sort((a, b) => a.from - b.from);
}

/** Texto de supuestos para mostrar junto al resultado. */
export function assumptionsText(x: ExecConfig, dataLabel: string): string[] {
  return [
    `Datos: ${dataLabel}.`,
    "Señal al cierre de la vela; ejecución a la apertura de la siguiente.",
    `Spread ${x.spread} y deslizamiento ${x.slippage} por lado (en precio); comisión ${x.commissionPerUnit} por unidad y lado${x.commissionPct ? ` + ${x.commissionPct} % del nominal por lado` : ""}.`,
    "Si una vela toca stop y objetivo, se asume el stop. Los gaps se ejecutan a la apertura.",
    `Capital inicial ${x.capital}; valor del punto ${x.pointValue}; paso de cantidad ${x.qtyStep}.`,
    `Sharpe y Sortino con retornos diarios anualizados por √${x.annualDays}.`,
  ];
}
