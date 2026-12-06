/**
 * Buscador de estrategias y pruebas de robustez (puro, repetible con una semilla).
 *
 * Buscar: programación genética sobre las reglas (población, torneo, cruce y mutación), con preferencia por lo
 * simple. Arma las reglas solo con el 70 % más viejo de la historia; el 30 % más reciente queda guardado para
 * verificarlas. Después cada candidata pasa por las pruebas y se ordenan por la nota de confianza, no por la curva
 * más linda (que suele ser la más sobreajustada).
 *
 * Pruebas: datos que no vio, walk-forward (re-elige parámetros vecinos con el pasado y prueba con lo que sigue),
 * parámetros vecinos, Monte Carlo de las operaciones, contra entradas al azar, con el doble de costos y en otros
 * activos. Todo termina en una nota de 0 a 100 con un veredicto en palabras.
 */
import {
  backtest,
  type Cond,
  type Ind,
  type Metrics,
  metricsOf,
  NICE,
  niceFor,
  type PriceSeries,
  type Rules,
  rulesKey,
  rulesLookback,
  rulesProblem,
  type Style,
} from "./strategy";

// --- Azar repetible ---

export function rng(seed: number) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
type Rand = () => number;
const pick = <T>(r: Rand, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)] as T;
const chance = (r: Rand, p: number) => r() < p;

// --- Piezas por estilo ---

const P: Ind = { k: "precio" };
const ma = (r: Rand): Ind => ({ k: chance(r, 0.5) ? "sma" : "ema", n: pick(r, NICE.ma) });

function trendEntry(r: Rand): Cond {
  const x = Math.floor(r() * 4);
  if (x === 0) return { a: P, op: chance(r, 0.6) ? "mayor" : "cruza_arriba", b: ma(r) };
  if (x === 1) {
    const [f, s] = [pick(r, NICE.ma.slice(0, 9)), pick(r, NICE.ma.slice(6))].sort((a, b) => a - b) as [number, number];
    const k = chance(r, 0.5) ? "sma" : "ema";
    return { a: { k, n: f === s ? Math.max(2, f - 5) : f }, op: chance(r, 0.6) ? "mayor" : "cruza_arriba", b: { k, n: s } };
  }
  if (x === 2) return { a: { k: "macd" }, op: chance(r, 0.5) ? "mayor" : "cruza_arriba", b: chance(r, 0.7) ? { k: "macd_senal" } : { k: "valor", v: 0 } };
  return { a: { k: "roc", n: pick(r, NICE.rocN) }, op: "mayor", b: { k: "valor", v: pick(r, NICE.rocV.slice(4)) } };
}
function trendExit(r: Rand): Cond {
  const x = Math.floor(r() * 3);
  if (x === 0) return { a: P, op: chance(r, 0.6) ? "menor" : "cruza_abajo", b: ma(r) };
  if (x === 1) {
    const [f, s] = [pick(r, NICE.ma.slice(0, 9)), pick(r, NICE.ma.slice(6))].sort((a, b) => a - b) as [number, number];
    const k = chance(r, 0.5) ? "sma" : "ema";
    return { a: { k, n: f === s ? Math.max(2, f - 5) : f }, op: "menor", b: { k, n: s } };
  }
  return { a: { k: "macd" }, op: chance(r, 0.5) ? "menor" : "cruza_abajo", b: { k: "macd_senal" } };
}
function dipEntry(r: Rand): Cond {
  const x = Math.floor(r() * 3);
  if (x === 0)
    return { a: { k: "rsi", n: pick(r, NICE.rsiN) }, op: chance(r, 0.7) ? "menor" : "cruza_abajo", b: { k: "valor", v: pick(r, NICE.rsiV.slice(0, 8)) } };
  if (x === 1) return { a: P, op: "menor", b: { k: "boll_inf", n: pick(r, NICE.bollN), d: pick(r, NICE.bollD) } };
  return { a: { k: "roc", n: pick(r, NICE.rocN.slice(0, 4)) }, op: "menor", b: { k: "valor", v: pick(r, NICE.rocV.slice(0, 5)) } };
}
function dipExit(r: Rand): Cond {
  const x = Math.floor(r() * 3);
  if (x === 0) return { a: { k: "rsi", n: pick(r, NICE.rsiN) }, op: "mayor", b: { k: "valor", v: pick(r, NICE.rsiV.slice(8)) } };
  if (x === 1) return { a: P, op: "mayor", b: { k: chance(r, 0.5) ? "sma" : "ema", n: pick(r, NICE.ma.slice(0, 6)) } };
  return { a: P, op: "mayor", b: { k: "boll_sup", n: pick(r, NICE.bollN), d: pick(r, NICE.bollD) } };
}
function breakEntry(r: Rand): Cond {
  return { a: P, op: chance(r, 0.6) ? "cruza_arriba" : "mayor", b: { k: "max", n: pick(r, NICE.chan) } };
}
function breakExit(r: Rand): Cond {
  return chance(r, 0.7) ? { a: P, op: "cruza_abajo", b: { k: "min", n: pick(r, NICE.chan) } } : { a: P, op: "menor", b: ma(r) };
}
/** Filtros que se suman a la entrada (tendencia de fondo o calma). */
function filterCond(r: Rand): Cond {
  const x = Math.floor(r() * 3);
  if (x === 0) return { a: P, op: "mayor", b: { k: "sma", n: pick(r, [100, 150, 200]) } };
  if (x === 1) return { a: { k: "vol", n: pick(r, NICE.volN) }, op: "menor", b: { k: "valor", v: pick(r, NICE.volV) } };
  return { a: { k: "roc", n: pick(r, [60, 90, 126, 180, 252]) }, op: "mayor", b: { k: "valor", v: 0 } };
}

const BUILD: Record<Style, { entry: (r: Rand) => Cond; exit: (r: Rand) => Cond }> = {
  tendencia: { entry: trendEntry, exit: trendExit },
  rebote: { entry: dipEntry, exit: dipExit },
  ruptura: { entry: breakEntry, exit: breakExit },
};

export type RiskLevel = "baja" | "media" | "alta";
export const RISK_LABEL: Record<RiskLevel, string> = {
  baja: "Cuidar el capital",
  media: "Equilibrado",
  alta: "Buscar más rendimiento",
};
export const RISK_HINT: Record<RiskLevel, string> = {
  baja: "Siempre con stop chico (hasta 7 %). Menos rendimiento, caídas más chicas.",
  media: "Con stop o stop que acompaña de hasta 15 %.",
  alta: "Sin límite de stop: más rendimiento posible y caídas más grandes.",
};

function riskBlock(r: Rand, risk: RiskLevel, style: Style): Pick<Rules, "stop" | "target" | "trail" | "maxDays"> {
  const stops = risk === "baja" ? NICE.stop.slice(0, 3) : risk === "media" ? NICE.stop.slice(0, 5) : NICE.stop;
  const trails = risk === "baja" ? NICE.trail.slice(0, 3) : risk === "media" ? NICE.trail.slice(0, 4) : NICE.trail;
  const needStop = risk !== "alta";
  let stop: number | null = chance(r, needStop ? 0.8 : 0.35) ? pick(r, stops) : null;
  let trail: number | null = chance(r, 0.3) ? pick(r, trails) : null;
  if (needStop && stop === null && trail === null) stop = pick(r, stops);
  if (stop !== null && trail !== null && trail <= stop) trail = null;
  const target = style === "rebote" ? (chance(r, 0.3) ? pick(r, NICE.target.slice(0, 4)) : null) : chance(r, 0.12) ? pick(r, NICE.target.slice(2)) : null;
  const maxDays = style === "rebote" ? (chance(r, 0.6) ? pick(r, NICE.maxDays.slice(0, 5)) : null) : chance(r, 0.1) ? pick(r, NICE.maxDays.slice(3)) : null;
  if (risk === "baja" && stop === null && trail === null) stop = pick(r, stops);
  return { stop, target, trail, maxDays };
}

/** Respeta el tope de riesgo elegido (después de cruzar o mutar). */
function enforceRisk(x: Rules, risk: RiskLevel): Rules {
  if (risk === "alta") return x;
  const max = risk === "baja" ? 0.07 : 0.15;
  const stop = x.stop !== null && x.stop > max ? max : x.stop;
  const trail = x.trail !== null && x.trail > max ? max : x.trail;
  return { ...x, stop: stop === null && trail === null ? max : stop, trail };
}

export function randomRules(r: Rand, style: Style, risk: RiskLevel, maxConds: number): Rules {
  const b = BUILD[style];
  const entry = [b.entry(r)];
  if (maxConds > 1 && chance(r, 0.45)) entry.push(filterCond(r));
  if (maxConds > 2 && chance(r, 0.15)) entry.push(filterCond(r));
  const exit = chance(r, 0.85) ? [b.exit(r)] : [];
  const rules = { entry: dedupe(entry), exit, ...riskBlock(r, risk, style) };
  if (!rules.exit.length && rules.stop === null && rules.trail === null && rules.maxDays === null && rules.target === null) rules.exit = [b.exit(r)];
  return rules;
}

const dedupe = (cs: Cond[]) => {
  const seen = new Set<string>();
  return cs.filter((c) => {
    const k = JSON.stringify(c);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};

// --- Mutación y cruce ---

const neighbor = (r: Rand, xs: readonly number[], v: number, span = 2) => {
  let idx = xs.indexOf(v);
  if (idx < 0) idx = xs.reduce((bi, x, i) => (Math.abs(x - v) < Math.abs((xs[bi] as number) - v) ? i : bi), 0);
  const step = (Math.floor(r() * span) + 1) * (chance(r, 0.5) ? 1 : -1);
  return xs[Math.min(xs.length - 1, Math.max(0, idx + step))] as number;
};

function mutateInd(r: Rand, i: Ind, other: Ind): Ind {
  if (i.k === "valor") return { k: "valor", v: neighbor(r, niceFor(i, "v", other), i.v) };
  if (i.k === "boll_sup" || i.k === "boll_inf")
    return chance(r, 0.5) ? { ...i, n: neighbor(r, niceFor(i, "n"), i.n) } : { ...i, d: neighbor(r, NICE.bollD, i.d) };
  if ("n" in i) return { ...i, n: neighbor(r, niceFor(i, "n"), i.n) };
  return i;
}

function mutateCond(r: Rand, c: Cond): Cond {
  const sideA = chance(r, 0.5) && "n" in c.a;
  const next = sideA ? { ...c, a: mutateInd(r, c.a, c.b) } : { ...c, b: mutateInd(r, c.b, c.a) };
  // Dos medias con el mismo largo no tienen sentido: se deshace.
  if ("n" in next.a && "n" in next.b && next.a.k === next.b.k && next.a.n === next.b.n) return c;
  return next;
}

function mutate(r: Rand, x: Rules, style: Style, risk: RiskLevel, maxConds: number): Rules {
  const y: Rules = { ...x, entry: [...x.entry], exit: [...x.exit] };
  const b = BUILD[style];
  const roll = r();
  if (roll < 0.35 && y.entry.length) {
    const j = Math.floor(r() * y.entry.length);
    y.entry[j] = mutateCond(r, y.entry[j] as Cond);
  } else if (roll < 0.55 && y.exit.length) {
    const j = Math.floor(r() * y.exit.length);
    y.exit[j] = mutateCond(r, y.exit[j] as Cond);
  } else if (roll < 0.65) {
    if (y.entry.length < maxConds && chance(r, 0.5)) y.entry.push(filterCond(r));
    else if (y.entry.length > 1) y.entry.splice(1 + Math.floor(r() * (y.entry.length - 1)), 1);
  } else if (roll < 0.72) {
    y.entry[0] = b.entry(r);
  } else if (roll < 0.78) {
    y.exit = chance(r, 0.8) ? [b.exit(r)] : [];
  } else {
    const field = pick(r, ["stop", "trail", "target", "maxDays"] as const);
    const list = field === "stop" ? NICE.stop : field === "trail" ? NICE.trail : field === "target" ? NICE.target : NICE.maxDays;
    const cur = y[field];
    y[field] = cur === null ? pick(r, list) : chance(r, 0.25) ? null : neighbor(r, list, cur, 1);
  }
  y.entry = dedupe(y.entry);
  if (!y.exit.length && y.stop === null && y.trail === null && y.maxDays === null && y.target === null) y.exit = [b.exit(r)];
  return enforceRisk(y, risk);
}

function crossover(r: Rand, a: Rules, b: Rules, risk: RiskLevel): Rules {
  const entry = dedupe(chance(r, 0.5) ? [...a.entry] : [a.entry[0] as Cond, ...b.entry.slice(1)]);
  const y: Rules = {
    entry,
    exit: chance(r, 0.5) ? a.exit : b.exit,
    stop: chance(r, 0.5) ? a.stop : b.stop,
    target: chance(r, 0.5) ? a.target : b.target,
    trail: chance(r, 0.5) ? a.trail : b.trail,
    maxDays: chance(r, 0.5) ? a.maxDays : b.maxDays,
  };
  if (!y.exit.length && y.stop === null && y.trail === null && y.maxDays === null && y.target === null) y.exit = a.exit.length ? a.exit : b.exit;
  return enforceRisk(y, risk);
}

// --- Aptitud ---

export const condCount = (x: Rules) => x.entry.length + x.exit.length + [x.stop, x.target, x.trail, x.maxDays].filter((v) => v !== null).length;

/**
 * Qué tan buena es en la parte de búsqueda: rendimiento sobre caída, por la regularidad de la curva, con mínimo de
 * operaciones y castigo a la complejidad (lo simple se sobreajusta menos).
 */
export function fitness(m: Metrics, x: Rules, minTrades: number): number {
  if (m.trades < minTrades || m.cagr <= 0 || m.maxDrawdown === 0) return m.cagr <= 0 ? -1 + Math.max(-1, m.cagr) : -2 + m.trades / 100;
  const rd = m.cagr / -m.maxDrawdown;
  const tradeFactor = Math.min(1, m.trades / (minTrades * 3));
  const simple = 1 - 0.04 * Math.max(0, condCount(x) - 2);
  const pf = m.profitFactor === null ? 1 : Math.min(1.2, 0.6 + m.profitFactor / 5);
  return rd * (0.4 + 0.6 * m.stability) * (0.6 + 0.4 * tradeFactor) * simple * pf;
}

export type SearchOptions = {
  style: Style | "cualquiera";
  risk: RiskLevel;
  /** Condiciones máximas para comprar (1 a 3). */
  maxConds: number;
  cost: number;
  seed: number;
  population?: number;
  generations?: number;
  /** Cuántas devuelve. */
  keep?: number;
  isShare?: number;
};

export type Candidate = { rules: Rules; fitness: number; is: Metrics; style: Style };

/** Programación genética sobre las reglas, solo con la parte de búsqueda (lo más viejo). */
export function evolve(s: PriceSeries, o: SearchOptions): { candidates: Candidate[]; evaluated: number; isEndDay: string } {
  const r = rng(o.seed);
  const pop = o.population ?? 100;
  const gens = o.generations ?? 35;
  const isShare = o.isShare ?? 0.7;
  const isEnd = Math.floor(s.c.length * isShare);
  const years = (Date.parse(s.days[isEnd] as string) - Date.parse(s.days[0] as string)) / (365.25 * 86_400_000);
  const minTrades = Math.max(6, Math.round(years * 2.5));
  const styles: Style[] = o.style === "cualquiera" ? ["tendencia", "rebote", "ruptura"] : [o.style];
  const seen = new Map<string, Candidate | null>();
  let evaluated = 0;
  const evaluate = (x: Rules, style: Style): Candidate | null => {
    const key = rulesKey(x);
    if (seen.has(key)) return seen.get(key) ?? null;
    evaluated++;
    if (rulesLookback(x) >= isEnd - 60) {
      seen.set(key, null);
      return null;
    }
    const bt = backtest(s, x, { cost: o.cost, to: isEnd });
    const m = metricsOf(s, bt);
    const c = { rules: x, fitness: fitness(m, x, minTrades), is: m, style };
    seen.set(key, c);
    return c;
  };
  let population: Candidate[] = [];
  for (let i = 0; i < pop * 2 && population.length < pop; i++) {
    const style = styles[i % styles.length] as Style;
    const c = evaluate(randomRules(r, style, o.risk, o.maxConds), style);
    if (c) population.push(c);
  }
  const tournament = () => {
    let best = population[Math.floor(r() * population.length)] as Candidate;
    for (let k = 0; k < 2; k++) {
      const c = population[Math.floor(r() * population.length)] as Candidate;
      if (c.fitness > best.fitness) best = c;
    }
    return best;
  };
  for (let g = 0; g < gens; g++) {
    population.sort((a, b) => b.fitness - a.fitness);
    const next: Candidate[] = population.slice(0, Math.max(4, Math.round(pop * 0.1)));
    let guard = 0;
    while (next.length < pop && guard++ < pop * 6) {
      const a = tournament();
      let child: Rules;
      let style = a.style;
      const roll = r();
      if (roll < 0.35) {
        const b = tournament();
        child = crossover(r, a.rules, b.style === a.style ? b.rules : a.rules, o.risk);
      } else if (roll < 0.9) child = mutate(r, a.rules, a.style, o.risk, o.maxConds);
      else {
        style = pick(r, styles);
        child = randomRules(r, style, o.risk, o.maxConds);
      }
      const c = evaluate(child, style);
      if (c && !next.some((x) => x.rules === c.rules)) next.push(c);
    }
    population = next;
  }
  // Las mejores distintas: a lo sumo 2 con la misma forma (mismos indicadores y operaciones).
  const ranked = [...seen.values()].filter((c): c is Candidate => !!c && c.fitness > 0).sort((a, b) => b.fitness - a.fitness);
  const out: Candidate[] = [];
  const shapes = new Map<string, number>();
  const shapeOf = (x: Rules) => JSON.stringify([x.entry.map((y) => [y.a.k, y.op, y.b.k]), x.exit.map((y) => [y.a.k, y.op, y.b.k])]);
  const firstEntry = new Map<string, number>();
  const sameSignals = new Set<string>();
  for (const raw of ranked) {
    const c = { ...raw, rules: simplify(s, raw.rules, o.cost, isEnd) };
    // Mismas condiciones con otro stop: queda solo la mejor; la misma entrada principal, a lo sumo dos veces.
    const sig = JSON.stringify([c.rules.entry, c.rules.exit]);
    const fe = JSON.stringify(c.rules.entry[0]);
    const k = shapeOf(c.rules);
    if (sameSignals.has(sig) || (firstEntry.get(fe) ?? 0) >= 2 || (shapes.get(k) ?? 0) >= 2) continue;
    sameSignals.add(sig);
    firstEntry.set(fe, (firstEntry.get(fe) ?? 0) + 1);
    shapes.set(k, (shapes.get(k) ?? 0) + 1);
    out.push(c);
    if (out.length >= (o.keep ?? 8) * 2) break;
  }
  return { candidates: out, evaluated, isEndDay: s.days[isEnd] as string };
}

/**
 * Navaja de Occam: saca condiciones y límites que no cambian nada (mismas operaciones y mismo resultado en la
 * parte de búsqueda). Menos piezas = menos sobreajuste y más fácil de entender.
 */
export function simplify(s: PriceSeries, x: Rules, cost: number, to?: number): Rules {
  const sig = (y: Rules) => {
    const bt = backtest(s, y, { cost, to });
    return `${bt.trades.length}:${(bt.equity[bt.equity.length - 1] ?? 1).toFixed(10)}`;
  };
  let cur = x;
  let base = sig(cur);
  const tryDrop = (y: Rules) => {
    if (rulesProblem(y) !== null) return;
    const g = sig(y);
    if (g === base) {
      cur = y;
      base = g;
    }
  };
  for (let j = cur.entry.length - 1; j >= 1; j--) tryDrop({ ...cur, entry: cur.entry.filter((_, q) => q !== j) });
  for (let j = cur.exit.length - 1; j >= 0; j--) tryDrop({ ...cur, exit: cur.exit.filter((_, q) => q !== j) });
  // El stop que acompaña solo se saca si hay stop fijo (el riesgo elegido puede pedir alguno de los dos).
  for (const f of ["target", "maxDays", "trail"] as const) if (cur[f] !== null && (f !== "trail" || cur.stop !== null)) tryDrop({ ...cur, [f]: null });
  return cur;
}

// --- Pruebas de robustez ---

/** Variantes con un parámetro movido a sus vecinos (±1 y ±2 en la lista de valores). */
export function neighborVariants(x: Rules): Rules[] {
  const out: Rules[] = [];
  const push = (y: Rules) => {
    if (rulesKey(y) !== rulesKey(x)) out.push(y);
  };
  const around = (xs: readonly number[], v: number) => {
    const i = xs.indexOf(v);
    if (i < 0) return [v * 0.8, v * 0.9, v * 1.1, v * 1.2].map((n) => (Number.isInteger(v) ? Math.max(1, Math.round(n)) : n));
    return [-2, -1, 1, 2].map((d) => xs[i + d]).filter((n): n is number => n !== undefined);
  };
  const conds = (side: "entry" | "exit") =>
    x[side].forEach((c, j) => {
      for (const which of ["a", "b"] as const) {
        const ind = c[which];
        const other = which === "a" ? c.b : c.a;
        const fields: ("n" | "d" | "v")[] = ind.k === "valor" ? ["v"] : ind.k === "boll_sup" || ind.k === "boll_inf" ? ["n", "d"] : "n" in ind ? ["n"] : [];
        for (const f of fields) {
          const cur = (ind as unknown as Record<string, number>)[f] as number;
          for (const v of around(niceFor(ind, f, other), cur)) {
            if (f !== "v" && v < (ind.k === "rsi" || ind.k === "vol" || ind.k.startsWith("boll") ? 2 : 1)) continue;
            const nextInd = { ...ind, [f]: v } as Ind;
            const nc = { ...c, [which]: nextInd } as Cond;
            if ("n" in nc.a && "n" in nc.b && nc.a.k === nc.b.k && nc.a.n === nc.b.n) continue;
            const arr = [...x[side]];
            arr[j] = nc;
            push({ ...x, [side]: arr });
          }
        }
      }
    });
  conds("entry");
  conds("exit");
  for (const f of ["stop", "target", "trail", "maxDays"] as const) {
    const cur = x[f];
    if (cur === null) continue;
    const list = f === "stop" ? NICE.stop : f === "trail" ? NICE.trail : f === "target" ? NICE.target : NICE.maxDays;
    for (const v of around(list, cur)) push({ ...x, [f]: f === "maxDays" ? Math.max(1, Math.round(v)) : v });
  }
  return out;
}

export type OtherSeries = { key: string; label: string; s: PriceSeries };

export type TestKey = "oos" | "walkforward" | "vecinos" | "montecarlo" | "azar" | "costos" | "otros";
export type TestResult = {
  key: TestKey;
  label: string;
  status: "ok" | "regular" | "mal" | "sin_datos";
  points: number;
  max: number;
  text: string;
  detail?: string;
};

export type Robustness = {
  score: number;
  verdict: "robusta" | "prometedora" | "fragil" | "suerte";
  tests: TestResult[];
  /** Por qué la nota tiene un techo (poca historia, pocas operaciones…). */
  warnings: string[];
  full: Metrics;
  is: Metrics;
  oos: Metrics | null;
  isEndDay: string;
  monteCarlo: { probLoss: number; p5Return: number; p50Return: number; p95Drawdown: number } | null;
  random: { pValue: number; runs: number } | null;
  neighbors: { total: number; profitable: number; medianRetDD: number | null };
  walkForward: { efficiency: number | null; oosReturn: number; windows: number; beatsNoSkill: boolean } | null;
  others: { key: string; label: string; totalReturn: number; buyHold: number }[];
};

export const VERDICT_LABEL: Record<Robustness["verdict"], string> = {
  robusta: "Robusta",
  prometedora: "Prometedora",
  fragil: "Frágil",
  suerte: "Probablemente suerte",
};
export const VERDICT_TEXT: Record<Robustness["verdict"], string> = {
  robusta: "Pasó casi todas las pruebas: funciona con datos que no vio, con parámetros parecidos y le gana al azar. Igual, el pasado no garantiza el futuro.",
  prometedora: "Pasa la mayoría de las pruebas, con alguna duda. Conviene seguirla un tiempo en papel antes de poner plata.",
  fragil: "Falla pruebas importantes: puede ser que funcione solo con estos datos exactos. Mejor no usarla así.",
  suerte: "Lo más probable es que el resultado sea casualidad del pasado. No la uses.",
};

const pct = (f: number) => `${(f * 100).toLocaleString("es-AR", { maximumFractionDigits: 1 })} %`;
const pctInt = (f: number) => `${(f * 100).toLocaleString("es-AR", { maximumFractionDigits: f < 0.1 ? 1 : 0 })} %`;
const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] as number;
};

/** Compone las operaciones en orden al azar (con reposición) y salteando algunas: ¿qué tan mal podría salir? */
function monteCarlo(rets: number[], r: Rand, runs = 600) {
  if (rets.length < 5) return null;
  const finals: number[] = [];
  const dds: number[] = [];
  for (let k = 0; k < runs; k++) {
    let eq = 1;
    let peak = 1;
    let dd = 0;
    for (let j = 0; j < rets.length; j++) {
      if (r() < 0.1) continue;
      eq *= 1 + (rets[Math.floor(r() * rets.length)] as number);
      peak = Math.max(peak, eq);
      dd = Math.min(dd, eq / peak - 1);
    }
    finals.push(eq - 1);
    dds.push(dd);
  }
  finals.sort((a, b) => a - b);
  dds.sort((a, b) => a - b);
  return {
    probLoss: finals.filter((f) => f < 0).length / runs,
    p5Return: finals[Math.floor(runs * 0.05)] as number,
    p50Return: finals[Math.floor(runs * 0.5)] as number,
    p95Drawdown: dds[Math.floor(runs * 0.05)] as number,
  };
}

/** Entradas al azar con la misma cantidad de operaciones y el mismo tiempo comprado: ¿cuántas veces el azar le gana? */
function randomBenchmark(s: PriceSeries, from: number, to: number, trades: number, avgBars: number, cost: number, target: number, r: Rand, runs = 400) {
  if (trades < 3 || to - from < 30) return null;
  const c = s.c;
  const span = to - from;
  const hold = Math.max(1, Math.round(avgBars));
  if (trades * hold >= span * 0.95) return null;
  let beats = 0;
  for (let k = 0; k < runs; k++) {
    // Puntos de entrada ordenados, sin superposición.
    const free = span - trades * hold;
    const cuts = Array.from({ length: trades }, () => Math.floor(r() * (free + 1))).sort((a, b) => a - b);
    let eq = 1;
    for (let j = 0; j < trades; j++) {
      const start = from + (cuts[j] as number) + j * hold;
      const end = Math.min(to, start + hold);
      eq *= ((c[end] as number) / (c[start] as number)) * (1 - cost) ** 2;
    }
    if (eq - 1 >= target) beats++;
  }
  return { pValue: beats / runs, runs };
}

/**
 * ¿Aporta algo frente a no hacer nada inteligente? En un mercado que sube a la larga casi cualquier regla que compra
 * gana plata, así que «ganó» no alcanza: tiene que ganarle a comprar y quedarse, o rendir más por cada punto de caída.
 */
export function hasEdge(m: Metrics): boolean {
  if (m.cagr <= 0) return false;
  const bh = m.buyHold;
  if (bh.cagr <= 0 || m.cagr >= bh.cagr) return true;
  const bhRD = bh.maxDrawdown < 0 ? bh.cagr / Math.abs(bh.maxDrawdown) : Number.POSITIVE_INFINITY;
  return (m.retDD ?? 0) >= bhRD;
}

/**
 * `trials`: cuántas candidatas se compararon contra los mismos datos nuevos (en una búsqueda, las que se muestran).
 * Entre muchas, alguna sale bien por casualidad: por eso la prueba contra el azar exige más evidencia (Bonferroni).
 */
export function robustness(s: PriceSeries, x: Rules, o: { cost: number; seed: number; isShare?: number; others?: OtherSeries[]; trials?: number }): Robustness {
  const trials = Math.max(1, o.trials ?? 1);
  const pOk = 0.05 / trials;
  const pMid = 0.1 / trials;
  const pFair = 0.2 / trials;
  const r = rng(o.seed ^ 0x9e3779b9);
  const isShare = o.isShare ?? 0.7;
  const isEnd = Math.floor(s.c.length * isShare);
  const full = backtest(s, x, { cost: o.cost });
  const fm = metricsOf(s, full);
  const isBt = backtest(s, x, { cost: o.cost, to: isEnd });
  const im = metricsOf(s, isBt);
  const oosOk = isEnd + 40 < s.c.length - 1;
  // Todas las pruebas de «¿aporta algo?» se miden con los datos que la búsqueda no vio (si los hay).
  const oosFrom = Math.max(isEnd, rulesLookback(x));
  const oosBt = oosOk ? backtest(s, x, { cost: o.cost, from: oosFrom }) : null;
  const om = oosBt ? metricsOf(s, oosBt) : null;
  const testFrom = (v: Rules) => (oosOk ? Math.max(isEnd, rulesLookback(v)) : undefined);
  const tests: TestResult[] = [];

  // 1. Datos que no vio
  if (!om)
    tests.push({
      key: "oos",
      label: "Con datos que no vio",
      status: "sin_datos",
      points: 0,
      max: 25,
      text: "No hay historia suficiente para separar una parte.",
    });
  else {
    const kept = im.cagr <= 0 || om.cagr >= im.cagr * 0.4;
    const edge = hasEdge(om);
    const good = edge && kept;
    const fair = !good && om.totalReturn > 0 && (edge || kept);
    tests.push({
      key: "oos",
      label: "Con datos que no vio",
      status: good ? "ok" : fair ? "regular" : "mal",
      points: good ? 25 : fair ? 12 : 0,
      max: 25,
      text: `En el ${pct(1 - isShare)} más reciente (desde ${om.from.split("-").reverse().join("/")}), que no se usó para armarla, ${om.totalReturn >= 0 ? "ganó" : "perdió"} ${pct(Math.abs(om.totalReturn))} (${pct(om.cagr)} por año, contra ${pct(im.cagr)} en la parte de búsqueda; comprar y quedarse: ${pct(om.buyHold.cagr)} por año). ${edge ? "Le ganó a comprar y quedarse, en rendimiento o por cada punto de caída." : "No le ganó a comprar y quedarse ni en rendimiento ni en riesgo."}`,
    });
  }

  // 2. Parámetros vecinos (con los datos que no vio)
  const variants = neighborVariants(x);
  const vres = variants.map((v) => ({ v, m: metricsOf(s, backtest(s, v, { cost: o.cost, from: testFrom(v) })) }));
  const profitable = vres.filter((q) => hasEdge(q.m)).length;
  const share = vres.length ? profitable / vres.length : 0;
  const medRD = median(vres.map((q) => q.m.retDD ?? 0));
  tests.push({
    key: "vecinos",
    label: "Con parámetros parecidos",
    status: !vres.length ? "sin_datos" : share >= 0.7 ? "ok" : share >= 0.45 ? "regular" : "mal",
    points: vres.length ? Math.round(15 * Math.min(1, Math.max(0, (share - 0.3) / 0.5))) : 0,
    max: 15,
    text: vres.length
      ? `${profitable} de ${vres.length} variantes (cambiando un número a la vez, por ejemplo 40 en vez de 50 días) también le ganan a comprar y quedarse ${oosOk ? "con los datos que no vio" : ""} (en rendimiento o en riesgo). ${share >= 0.7 ? "No depende de un número exacto." : "Depende bastante de los números exactos: señal de sobreajuste."}`
      : "No tiene números para mover.",
  });

  // 3. Avanzando en el tiempo: en cada tramo de los datos que no vio, elige la mejor variante con todo lo anterior
  //    y la opera en ese tramo sin mirar (walk-forward anclado).
  const pool = [x, ...variants];
  let wf: Robustness["walkForward"] = null;
  const oosBars = s.c.length - 1 - oosFrom;
  if (oosOk && oosBars >= 180) {
    const parts = 3;
    const size = Math.floor(oosBars / parts);
    let eq = 1;
    let isSum = 0;
    let oosSum = 0;
    let expBars = 0;
    for (let k = 0; k < parts; k++) {
      const trainEnd = oosFrom + k * size;
      const testEnd = k === parts - 1 ? s.c.length - 1 : oosFrom + (k + 1) * size;
      let best = x;
      let bestF = Number.NEGATIVE_INFINITY;
      let bestIs: Metrics | null = null;
      for (const v of pool) {
        if (rulesLookback(v) >= trainEnd - 60) continue;
        const m = metricsOf(s, backtest(s, v, { cost: o.cost, to: trainEnd }));
        const f = fitness(m, v, 3);
        if (f > bestF) {
          bestF = f;
          best = v;
          bestIs = m;
        }
      }
      const tm = metricsOf(s, backtest(s, best, { cost: o.cost, from: trainEnd, to: testEnd }));
      eq *= 1 + tm.totalReturn;
      expBars += tm.exposure * (testEnd - trainEnd);
      isSum += bestIs?.cagr ?? 0;
      oosSum += tm.cagr;
    }
    const isAvg = isSum / parts;
    const years = oosBars / 252;
    const bhCagr = ((s.c[s.c.length - 1] as number) / (s.c[oosFrom] as number)) ** (1 / years) - 1;
    const cagr = eq > 0 ? eq ** (1 / years) - 1 : -1;
    // Sin habilidad, estar comprado una parte del tiempo rinde más o menos esa parte de comprar y quedarse.
    const noSkill = bhCagr * (expBars / oosBars);
    wf = { efficiency: isAvg > 0 ? oosSum / parts / isAvg : null, oosReturn: eq - 1, windows: parts, beatsNoSkill: cagr > Math.max(0, noSkill) };
  }
  if (!wf)
    tests.push({
      key: "walkforward",
      label: "Avanzando en el tiempo",
      status: "sin_datos",
      points: 0,
      max: 20,
      text: "Hace falta más historia (unos 3 años) para esta prueba.",
    });
  else {
    const eff = wf.efficiency ?? 0;
    const good = wf.oosReturn > 0 && eff >= 0.5 && wf.beatsNoSkill;
    const fair = !good && wf.oosReturn > 0 && (eff >= 0.5 || wf.beatsNoSkill);
    tests.push({
      key: "walkforward",
      label: "Avanzando en el tiempo",
      status: good ? "ok" : fair ? "regular" : "mal",
      points: good ? 20 : fair ? 10 : 0,
      max: 20,
      text: `En ${wf.windows} tramos de los datos que no vio: elegir los números con todo lo anterior y operar el tramo siguiente sin mirar. Juntando esos tramos ${wf.oosReturn >= 0 ? "ganó" : "perdió"} ${pct(Math.abs(wf.oosReturn))}${wf.efficiency !== null ? ` y rindió el ${Math.round(eff * 100)} % de lo que prometía el pasado` : ""}. ${wf.beatsNoSkill ? "Rindió más que estar comprado ese mismo tiempo sin reglas." : "No rindió más que estar comprado ese mismo tiempo sin reglas."}`,
      detail: "Walk-forward anclado con parámetros vecinos.",
    });
  }

  // 4. Monte Carlo de las operaciones
  const rets = full.trades.map((t) => t.ret);
  const mc = monteCarlo(rets, r);
  tests.push(
    mc
      ? {
          key: "montecarlo",
          label: "Si las operaciones salían en otro orden",
          status: mc.probLoss <= 0.1 ? "ok" : mc.probLoss <= 0.25 ? "regular" : "mal",
          points: mc.probLoss <= 0.1 ? 10 : mc.probLoss <= 0.25 ? 5 : 0,
          max: 10,
          text: `En 600 historias posibles (mezclando el orden y salteando 1 de cada 10 operaciones) terminó perdiendo el ${Math.round(mc.probLoss * 100)} % de las veces. En el 5 % peor, la caída llegó a ${pct(Math.abs(mc.p95Drawdown))}.`,
        }
      : {
          key: "montecarlo",
          label: "Si las operaciones salían en otro orden",
          status: "sin_datos",
          points: 0,
          max: 10,
          text: "Hacen falta al menos 5 operaciones.",
        },
  );

  // 5. Contra el azar (con los datos que no vio)
  const az = oosBt && om ? { bt: oosBt, m: om } : { bt: full, m: fm };
  const rb = randomBenchmark(s, az.bt.from, az.bt.to, az.bt.trades.length, az.m.avgBars ?? 1, o.cost, az.m.totalReturn, r);
  tests.push(
    rb
      ? {
          key: "azar",
          label: "Contra comprar y vender al azar",
          status: rb.pValue <= pOk ? "ok" : rb.pValue <= pFair ? "regular" : "mal",
          points: rb.pValue <= pOk ? 20 : rb.pValue <= pMid ? 13 : rb.pValue <= pFair ? 6 : 0,
          max: 20,
          text: `${oosBt ? "Con los datos que no vio, se" : "Se"} probaron ${rb.runs} estrategias que compran en días al azar, la misma cantidad de veces y por el mismo tiempo. ${rb.pValue <= pOk ? `Solo el ${pctInt(rb.pValue)} le ganó: las reglas aportan algo.` : `El ${pctInt(rb.pValue)} le ganó: no se distingue bien del azar.`}${trials > 1 ? ` Como se compararon ${trials} candidatas, se exige más: que le gane al menos al ${pctInt(1 - pOk)} de las de azar.` : ""}`,
        }
      : {
          key: "azar",
          label: "Contra comprar y vender al azar",
          status: "sin_datos",
          points: 0,
          max: 20,
          text: "Hacen falta más operaciones (al menos 3 en los datos que no vio) o menos tiempo comprado.",
        },
  );

  // 6. Con el doble de costos (con los datos que no vio)
  const dc = metricsOf(s, backtest(s, x, { cost: o.cost * 2, from: testFrom(x) }));
  tests.push({
    key: "costos",
    label: "Con el doble de costos",
    status: dc.totalReturn > 0 ? "ok" : "mal",
    points: dc.totalReturn > 0 ? 5 : 0,
    max: 5,
    text: `Pagando el doble de comisiones${oosOk ? ", con los datos que no vio," : ""} ${dc.totalReturn >= 0 ? "gana" : "pierde"} ${pct(Math.abs(dc.totalReturn))} en total.`,
  });

  // 7. En otros activos
  const others = (o.others ?? [])
    .map((q) => {
      if (q.s.c.length < rulesLookback(x) + 60) return null;
      const m = metricsOf(q.s, backtest(q.s, x, { cost: o.cost }));
      return { key: q.key, label: q.label, totalReturn: m.totalReturn, buyHold: m.buyHold.totalReturn };
    })
    .filter((q): q is NonNullable<typeof q> => q !== null);
  if (others.length) {
    const ok = others.filter((q) => q.totalReturn > 0).length / others.length;
    tests.push({
      key: "otros",
      label: "En otros activos parecidos",
      status: ok >= 0.6 ? "ok" : ok >= 0.4 ? "regular" : "mal",
      points: Math.round(5 * ok),
      max: 5,
      text: `Las mismas reglas ganan en ${others.filter((q) => q.totalReturn > 0).length} de ${others.length} activos parecidos. ${ok >= 0.6 ? "La idea funciona más allá de este activo." : "Parece funcionar sobre todo en este activo."}`,
    });
  }

  const max = tests.reduce((a, t) => a + (t.status === "sin_datos" ? 0 : t.max), 0);
  let score = max ? Math.round((tests.reduce((a, t) => a + t.points, 0) / max) * 100) : 0;
  // Sin datos para las pruebas fuertes, la nota no puede ser alta.
  const missing = tests.filter((t) => t.status === "sin_datos" && t.max >= 15).length;
  score = Math.min(score, 100 - missing * 15);
  const warnings: string[] = [];
  if (missing) warnings.push("Faltan datos para alguna prueba importante: la nota baja hasta que haya más historia.");
  if (fm.trades < 10) {
    score = Math.min(score, 40);
    warnings.push(`Hizo solo ${fm.trades} ${fm.trades === 1 ? "operación" : "operaciones"}: no alcanza para saber si funciona (la nota no pasa de 40).`);
  }
  if (fm.years < 3) {
    score = Math.min(score, 60);
    warnings.push("Hay menos de 3 años de historia: la nota no pasa de 60.");
  }
  // Las dos pruebas decisivas: si falla con datos nuevos o no se distingue del azar, no puede ser «prometedora».
  if (tests.find((t) => t.key === "oos")?.status === "mal") {
    score = Math.min(score, 54);
    warnings.push("Falló con los datos que no vio: la nota no pasa de 54 (frágil).");
  }
  if (rb && rb.pValue > pFair) {
    score = Math.min(score, 54);
    warnings.push("No se distingue de comprar en días al azar: la nota no pasa de 54 (frágil).");
  }
  if (fm.totalReturn <= 0) {
    score = Math.min(score, 20);
    warnings.push("En todo el período perdió plata.");
  }
  const verdict: Robustness["verdict"] = score >= 75 ? "robusta" : score >= 55 ? "prometedora" : score >= 35 ? "fragil" : "suerte";
  return {
    score,
    verdict,
    tests,
    warnings,
    full: fm,
    is: im,
    oos: om,
    isEndDay: s.days[isEnd] as string,
    monteCarlo: mc,
    random: rb,
    neighbors: { total: vres.length, profitable, medianRetDD: medRD },
    walkForward: wf,
    others,
  };
}

/** Cuántas candidatas muestra una búsqueda (y por cuántas se corrige la nota de cada una). */
export const SEARCH_TRIALS = 8;
/** Semilla fija de las pruebas al azar: la misma estrategia da la misma nota en la búsqueda, al guardarla y al volver a probarla. */
export const TEST_SEED = 7;

/** Buscar y probar: devuelve las mejores ordenadas por la nota de confianza. */
export function searchStrategies(s: PriceSeries, o: SearchOptions & { others?: OtherSeries[] }) {
  const t0 = Date.now();
  const ev = evolve(s, o);
  const keep = o.keep ?? SEARCH_TRIALS;
  // Se eligen por cómo les fue en la búsqueda (sin espiar los datos nuevos) y la nota corrige por cuántas se muestran.
  const tested = ev.candidates
    .slice(0, keep)
    .map((c) => ({ ...c, robustness: robustness(s, c.rules, { cost: o.cost, seed: TEST_SEED, isShare: o.isShare, others: o.others, trials: keep }) }));
  tested.sort((a, b) => b.robustness.score - a.robustness.score || (b.robustness.full.retDD ?? 0) - (a.robustness.full.retDD ?? 0));
  return { results: tested.slice(0, keep), evaluated: ev.evaluated, isEndDay: ev.isEndDay, ms: Date.now() - t0 };
}
