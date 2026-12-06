/**
 * Diario de operaciones y gestión de riesgo (puro, seguro para el cliente).
 *
 * - `closedTrades`: cada venta es una operación cerrada. La plata sale del precio promedio ponderado (igual que el
 *   resto de Inversiones y que el informe para el contador); las fechas, el plan (stop, setup) y el tiempo, de los
 *   lotes que se venden por orden de llegada (FIFO).
 * - `journalStats`: tasa de acierto, ganancia y pérdida promedio, relación entre ambas (payoff), factor de ganancia,
 *   expectativa por operación (en dólares y en R), rachas, peor caída de lo realizado, por setup, por emoción y por error.
 * - `journalInsights`: lo que dicen tus números, en castellano (dejar correr las pérdidas, operar sin stop, etc.).
 * - Riesgo: tamaño de posición por riesgo fijo (regla del 1 %), Kelly fraccionado y «calor» de la cartera.
 *
 * Fuentes: Van Tharp (R-múltiplos y expectativa), Kelly (1956), Shefrin y Statman (1985, efecto disposición).
 */

export const JOURNAL_EMOTIONS = ["tranquilo", "confiado", "ansioso", "miedo", "euforia", "apurado", "revancha"] as const;
export type JournalEmotion = (typeof JOURNAL_EMOTIONS)[number];

export const JOURNAL_MISTAKES = [
  "sin_plan",
  "sin_stop",
  "movi_stop",
  "no_respete_stop",
  "fomo",
  "muy_grande",
  "vendi_por_miedo",
  "sali_antes",
  "promedie_perdiendo",
  "sobreoperar",
] as const;
export type JournalMistake = (typeof JOURNAL_MISTAKES)[number];

/** Setups sugeridos (además de los que escribas y de los nombres de tus estrategias). */
export const JOURNAL_SETUPS = ["Largo plazo", "Aporte periódico", "Tendencia", "Compra en baja", "Ruptura", "Rebote", "Por noticia", "Dividendos"];

export type JournalTx = {
  id?: string;
  date: string;
  kind: string;
  quantity?: string | null;
  price?: string | null;
  fee?: string | null;
  setup?: string | null;
  plannedStop?: string | null;
  plannedTarget?: string | null;
  emotion?: string | null;
  mistakes?: string[] | null;
  discipline?: number | null;
  lesson?: string | null;
  note?: string | null;
};

export type ClosedTrade = {
  /** Id de la venta. */
  id: string | null;
  entryDate: string;
  exitDate: string;
  quantity: number;
  /** Precio promedio de entrada (por 1 o por 100, como el activo). */
  entryPrice: number;
  exitPrice: number;
  /** Resultado neto en la moneda del activo (con comisiones). */
  pnl: number;
  /** Resultado sobre lo puesto. */
  returnPct: number;
  /** Lo que pusiste (costo de lo vendido). */
  cost: number;
  /** Días en promedio que estuvo abierta (ponderado por cantidad). */
  days: number;
  /** Riesgo planeado (si había stop en las compras): cuánto ibas a perder si tocaba el stop. */
  risk: number | null;
  /** Resultado en R (resultado ÷ riesgo planeado). */
  r: number | null;
  setup: string | null;
  emotion: string | null;
  exitEmotion: string | null;
  mistakes: string[];
  discipline: number | null;
  lesson: string | null;
  hadStop: boolean;
};

type Lot = { qty: number; price: number; date: string; stop: number | null; tx: JournalTx; reward: boolean };

const num = (v: string | null | undefined) => (v === null || v === undefined || v === "" ? 0 : Number(v));
const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const order = (a: JournalTx, b: JournalTx) => a.date.localeCompare(b.date) || (a.kind === "sell" ? 1 : 0) - (b.kind === "sell" ? 1 : 0);

/** Operaciones cerradas de UN activo (cada venta, una). Las recompensas (staking, airdrop) no cuentan como operación. */
export function closedTrades(txs: JournalTx[], opts: { pricePer?: number } = {}): ClosedTrade[] {
  const per = opts.pricePer ?? 1;
  const lots: Lot[] = [];
  let qty = 0;
  let cost = 0;
  const out: ClosedTrade[] = [];
  for (const t of [...txs].sort(order)) {
    const q = num(t.quantity);
    const p = num(t.price);
    const fee = num(t.fee);
    if (t.kind === "buy") {
      lots.push({ qty: q, price: p, date: t.date, stop: t.plannedStop ? Number(t.plannedStop) : null, tx: t, reward: false });
      qty += q;
      cost += (q * p) / per + fee;
    } else if (t.kind === "reward") {
      lots.push({ qty: q, price: 0, date: t.date, stop: null, tx: t, reward: true });
      qty += q;
    } else if (t.kind === "split" && q > 0) {
      for (const l of lots) {
        l.qty *= q;
        l.price /= q;
        if (l.stop !== null) l.stop /= q;
      }
      qty *= q;
    } else if (t.kind === "sell" && q > 0 && qty > 0) {
      const sold = Math.min(q, qty);
      const avgCost = (cost * sold) / qty;
      const proceeds = (q * p) / per - fee;
      // Lotes que salen (FIFO): fechas, plan y si eran recompensas.
      let left = sold;
      let daysW = 0;
      let riskSum = 0;
      let riskKnown = true;
      let rewardQty = 0;
      let firstLot: Lot | null = null;
      while (left > 1e-12 && lots.length) {
        const l = lots[0] as Lot;
        const take = Math.min(l.qty, left);
        firstLot ??= l;
        daysW += take * dayDiff(l.date, t.date);
        if (l.reward) rewardQty += take;
        else if (l.stop !== null && l.price > l.stop) riskSum += (take * (l.price - l.stop)) / per;
        else riskKnown = false;
        l.qty -= take;
        left -= take;
        if (l.qty <= 1e-12) lots.shift();
      }
      cost -= avgCost;
      qty -= sold;
      if (qty <= 1e-12) {
        qty = 0;
        cost = 0;
      }
      // Ventas de lo que vino gratis (recompensas) no son operaciones de trading.
      if (rewardQty >= sold - 1e-12) continue;
      const pnl = proceeds - avgCost;
      const entry = firstLot?.tx;
      const mistakes = [...new Set([...(entry?.mistakes ?? []), ...(t.mistakes ?? [])])];
      const risk = riskKnown && riskSum > 0 ? riskSum : null;
      out.push({
        id: t.id ?? null,
        entryDate: firstLot?.date ?? t.date,
        exitDate: t.date,
        quantity: sold,
        entryPrice: sold > 0 ? (avgCost * per) / sold : 0,
        exitPrice: p,
        pnl,
        returnPct: avgCost > 0 ? pnl / avgCost : 0,
        cost: avgCost,
        days: sold > 0 ? Math.round(daysW / sold) : 0,
        risk,
        r: risk ? pnl / risk : null,
        setup: (entry?.setup || t.setup || null)?.trim() || null,
        emotion: entry?.emotion ?? null,
        exitEmotion: t.emotion ?? null,
        mistakes,
        discipline: t.discipline ?? entry?.discipline ?? null,
        lesson: t.lesson ?? entry?.lesson ?? null,
        hadStop: risk !== null,
      });
    }
  }
  return out;
}

export type TradeForStats = ClosedTrade & { symbol: string; pnlUsd: number };

export type GroupStat = { key: string; n: number; winRate: number; pnlUsd: number; avgUsd: number; avgR: number | null };

export type JournalStats = {
  n: number;
  wins: number;
  losses: number;
  winRate: number;
  avgWinUsd: number;
  avgLossUsd: number;
  /** Ganancia promedio ÷ pérdida promedio. */
  payoff: number | null;
  /** Ganancias brutas ÷ pérdidas brutas. */
  profitFactor: number | null;
  /** Lo que ganás (o perdés) en promedio por operación. */
  expectancyUsd: number;
  /** Expectativa en R (solo las que tenían stop). */
  expectancyR: number | null;
  withRisk: number;
  totalUsd: number;
  bestUsd: number;
  worstUsd: number;
  maxWinStreak: number;
  maxLossStreak: number;
  /** Peor caída de la curva de lo realizado (en dólares, desde su máximo). */
  maxDrawdownUsd: number;
  avgDaysWin: number | null;
  avgDaysLoss: number | null;
  /** Curva de lo realizado, operación por operación. */
  curve: { day: string; value: number }[];
  bySetup: GroupStat[];
  byEmotion: GroupStat[];
  /** Por error marcado: cuántas y cuánto te costaron. */
  byMistake: GroupStat[];
  byMonth: { month: string; pnlUsd: number; n: number }[];
  /** Resultado promedio con disciplina alta (4–5) y baja (1–2). */
  discipline: { high: number | null; low: number | null; nHigh: number; nLow: number };
};

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

function group(trades: TradeForStats[], keys: (t: TradeForStats) => string[]): GroupStat[] {
  const m = new Map<string, TradeForStats[]>();
  for (const t of trades) for (const k of keys(t)) m.set(k, [...(m.get(k) ?? []), t]);
  return [...m]
    .map(([key, ts]) => {
      const rs = ts.map((t) => t.r).filter((x): x is number => x !== null);
      const pnl = ts.reduce((s, t) => s + t.pnlUsd, 0);
      return { key, n: ts.length, winRate: ts.filter((t) => t.pnlUsd > 0).length / ts.length, pnlUsd: pnl, avgUsd: pnl / ts.length, avgR: mean(rs) };
    })
    .sort((a, b) => b.n - a.n || b.pnlUsd - a.pnlUsd);
}

export function journalStats(trades: TradeForStats[]): JournalStats {
  const ts = [...trades].sort((a, b) => a.exitDate.localeCompare(b.exitDate));
  const wins = ts.filter((t) => t.pnlUsd > 0);
  const losses = ts.filter((t) => t.pnlUsd <= 0);
  const gross = (xs: TradeForStats[]) => xs.reduce((s, t) => s + t.pnlUsd, 0);
  const avgWin = wins.length ? gross(wins) / wins.length : 0;
  const avgLoss = losses.length ? gross(losses) / losses.length : 0;
  let run = 0;
  let maxW = 0;
  let maxL = 0;
  let eq = 0;
  let peak = 0;
  let dd = 0;
  const curve: { day: string; value: number }[] = [];
  for (const t of ts) {
    run = t.pnlUsd > 0 ? Math.max(1, run + 1) : Math.min(-1, run - 1);
    maxW = Math.max(maxW, run);
    maxL = Math.max(maxL, -run);
    eq += t.pnlUsd;
    peak = Math.max(peak, eq);
    dd = Math.max(dd, peak - eq);
    curve.push({ day: t.exitDate, value: eq });
  }
  const rs = ts.map((t) => t.r).filter((x): x is number => x !== null);
  const months = new Map<string, { pnlUsd: number; n: number }>();
  for (const t of ts) {
    const k = t.exitDate.slice(0, 7);
    const m = months.get(k) ?? { pnlUsd: 0, n: 0 };
    m.pnlUsd += t.pnlUsd;
    m.n++;
    months.set(k, m);
  }
  const hi = ts.filter((t) => (t.discipline ?? 0) >= 4);
  const lo = ts.filter((t) => t.discipline !== null && t.discipline <= 2);
  return {
    n: ts.length,
    wins: wins.length,
    losses: losses.length,
    winRate: ts.length ? wins.length / ts.length : 0,
    avgWinUsd: avgWin,
    avgLossUsd: avgLoss,
    payoff: wins.length && losses.length && avgLoss < 0 ? avgWin / -avgLoss : null,
    profitFactor: losses.length && gross(losses) < 0 ? gross(wins) / -gross(losses) : null,
    expectancyUsd: ts.length ? gross(ts) / ts.length : 0,
    expectancyR: mean(rs),
    withRisk: rs.length,
    totalUsd: gross(ts),
    bestUsd: ts.length ? Math.max(...ts.map((t) => t.pnlUsd)) : 0,
    worstUsd: ts.length ? Math.min(...ts.map((t) => t.pnlUsd)) : 0,
    maxWinStreak: maxW,
    maxLossStreak: maxL,
    maxDrawdownUsd: dd,
    avgDaysWin: mean(wins.map((t) => t.days)),
    avgDaysLoss: mean(losses.map((t) => t.days)),
    curve,
    bySetup: group(ts, (t) => [t.setup ?? "Sin setup"]),
    byEmotion: group(ts, (t) => (t.emotion ? [t.emotion] : [])),
    byMistake: group(ts, (t) => t.mistakes).sort((a, b) => a.pnlUsd - b.pnlUsd),
    byMonth: [...months].map(([month, v]) => ({ month, ...v })),
    discipline: { high: mean(hi.map((t) => t.pnlUsd)), low: mean(lo.map((t) => t.pnlUsd)), nHigh: hi.length, nLow: lo.length },
  };
}

export type Insight = { tone: "good" | "warn" | "bad" | "info"; title: string; text: string };

const usd = (v: number) => `US$ ${Math.abs(v).toLocaleString("es-AR", { maximumFractionDigits: 0 })}`;
const pct = (v: number) => `${Math.round(v * 100)} %`;

/** Lo que dicen tus números (lo más importante primero). Necesita al menos 5 operaciones cerradas. */
export function journalInsights(
  s: JournalStats,
  trades: TradeForStats[],
  labels: { emotion: (k: string) => string; mistake: (k: string) => string },
): Insight[] {
  if (s.n < 5)
    return [
      {
        tone: "info",
        title: "Todavía son pocas",
        text: `Con ${s.n} ${s.n === 1 ? "operación cerrada" : "operaciones cerradas"} los números dicen poco. A partir de 20 empiezan a mostrar tu forma de operar; anotá el stop, el setup y cómo te sentías en cada compra.`,
      },
    ];
  const out: Insight[] = [];
  if (s.expectancyUsd > 0)
    out.push({
      tone: "good",
      title: "Tu forma de operar gana",
      text: `En promedio ganás ${usd(s.expectancyUsd)} por operación (aciertos ${pct(s.winRate)}${s.payoff ? `, ganás ${s.payoff.toLocaleString("es-AR", { maximumFractionDigits: 1 })} veces lo que perdés` : ""}). Cuidá que siga así con más operaciones.`,
    });
  else
    out.push({
      tone: "bad",
      title: "Hoy, operar te cuesta plata",
      text: `En promedio perdés ${usd(s.expectancyUsd)} por operación. Con aciertos de ${pct(s.winRate)}${s.payoff ? ` y ganancias de ${s.payoff.toLocaleString("es-AR", { maximumFractionDigits: 1 })} veces las pérdidas` : ""}, la cuenta no da: hay que ganar más cuando acertás o perder menos cuando no.`,
    });
  if (s.avgDaysWin !== null && s.avgDaysLoss !== null && s.avgDaysLoss > s.avgDaysWin * 1.5 && s.avgDaysLoss - s.avgDaysWin >= 3)
    out.push({
      tone: "warn",
      title: "Dejás correr las pérdidas y cortás las ganancias",
      text: `Las que perdieron estuvieron abiertas ${Math.round(s.avgDaysLoss)} días y las que ganaron ${Math.round(s.avgDaysWin)}. Es el error más común (efecto disposición): poné el stop al comprar y respetalo.`,
    });
  const noStop = trades.filter((t) => !t.hadStop).length;
  if (noStop / s.n >= 0.5)
    out.push({
      tone: "warn",
      title: `${pct(noStop / s.n)} de tus operaciones no tenía stop`,
      text: "Sin stop no sabés cuánto arriesgás ni podés medir en R. Anotalo al comprar (aunque sea mental): «si baja a X, salgo».",
    });
  const worstMistake = s.byMistake.find((m) => m.pnlUsd < 0);
  if (worstMistake)
    out.push({
      tone: "bad",
      title: `Tu error más caro: ${labels.mistake(worstMistake.key).toLowerCase()}`,
      text: `Pasó en ${worstMistake.n} ${worstMistake.n === 1 ? "operación" : "operaciones"} y te costó ${usd(worstMistake.pnlUsd)}. Escribilo como regla y leelo antes de cada compra.`,
    });
  const emo = s.byEmotion.filter((e) => e.n >= 2).sort((a, b) => a.avgUsd - b.avgUsd)[0];
  if (emo && emo.avgUsd < 0)
    out.push({
      tone: "warn",
      title: `Cuando comprás ${labels.emotion(emo.key).toLowerCase()}, te va mal`,
      text: `En promedio ${usd(emo.avgUsd)} de pérdida por operación (${emo.n} operaciones). Si te sentís así, esperá un día antes de comprar.`,
    });
  const best = s.bySetup.filter((x) => x.n >= 3 && x.key !== "Sin setup").sort((a, b) => b.avgUsd - a.avgUsd)[0];
  if (best && best.avgUsd > 0)
    out.push({
      tone: "good",
      title: `Lo que mejor te sale: ${best.key}`,
      text: `${best.n} operaciones, aciertos ${pct(best.winRate)} y ${usd(best.avgUsd)} de ganancia promedio. Hacé más de esto y menos de lo que pierde.`,
    });
  const d = s.discipline;
  if (d.high !== null && d.low !== null && d.nHigh >= 2 && d.nLow >= 2 && d.high > d.low)
    out.push({
      tone: "info",
      title: "Seguir tu plan paga",
      text: `Cuando lo seguiste (4–5) ${d.high >= 0 ? "ganaste" : "perdiste"} en promedio ${usd(d.high)} por operación; cuando no (1–2), ${d.low >= 0 ? "ganaste" : "perdiste"} ${usd(d.low)}.`,
    });
  if (s.maxLossStreak >= 5)
    out.push({
      tone: "info",
      title: `Llegaste a ${s.maxLossStreak} pérdidas seguidas`,
      text: "Es normal en cualquier método: por eso conviene arriesgar poco por operación (1 % o menos), para que una mala racha no te saque del juego.",
    });
  return out;
}

// --- Gestión de riesgo ---

/**
 * Tamaño de posición por riesgo fijo: con un capital y el % que aceptás perder si toca el stop, cuántas unidades
 * comprar. Respeta un tope de posición (% del capital). `pricePer` = 100 para bonos (precio cada 100 nominales).
 */
export function positionSize(p: { capital: number; riskPct: number; entry: number; stop: number; maxPositionPct?: number; pricePer?: number }) {
  const per = p.pricePer ?? 1;
  if (!(p.capital > 0) || !(p.entry > 0) || !(p.stop >= 0) || p.stop >= p.entry || !(p.riskPct > 0)) return null;
  const riskMoney = p.capital * (p.riskPct / 100);
  const perUnit = (p.entry - p.stop) / per;
  let units = riskMoney / perUnit;
  const capped = p.maxPositionPct ? (p.capital * (p.maxPositionPct / 100)) / (p.entry / per) : Number.POSITIVE_INFINITY;
  const limitedBy: "riesgo" | "tope" = units > capped ? "tope" : "riesgo";
  units = Math.min(units, capped);
  const value = (units * p.entry) / per;
  return {
    units,
    value,
    positionPct: (value / p.capital) * 100,
    riskMoney: units * perUnit,
    riskPct: ((units * perUnit) / p.capital) * 100,
    stopDistancePct: ((p.entry - p.stop) / p.entry) * 100,
    limitedBy,
  };
}

/**
 * Kelly: fracción del capital que maximiza el crecimiento con tu tasa de acierto y tu relación ganancia/pérdida.
 * Se usa una fracción (¼ por defecto) porque el Kelly completo es muy volátil y los números del pasado no son exactos.
 */
export function kellyFraction(winRate: number, payoff: number | null, fraction = 0.25) {
  if (payoff === null || payoff <= 0) return null;
  const k = winRate - (1 - winRate) / payoff;
  return { full: k, suggested: Math.max(0, k * fraction) };
}

/** Cuánto caería tu capital con N pérdidas seguidas arriesgando `riskPct` en cada una. */
export const lossStreakDrawdown = (riskPct: number, n: number) => 1 - (1 - riskPct / 100) ** n;

export type HeatPosition = { symbol: string; valueUsd: number; price: number; stop: number | null };

/**
 * «Calor» de la cartera: si todas tocaran su precio de revisión (stop) a la vez, cuánto perderías. Las posiciones
 * sin stop se listan aparte (su riesgo es desconocido).
 */
export function portfolioHeat(positions: HeatPosition[], totalUsd: number) {
  const rows = positions.map((p) => {
    const risk = p.stop !== null && p.stop > 0 && p.price > 0 ? Math.max(0, p.valueUsd * (1 - p.stop / p.price)) : null;
    return { ...p, riskUsd: risk, riskPct: risk !== null && totalUsd > 0 ? (risk / totalUsd) * 100 : null };
  });
  const known = rows.filter((r) => r.riskUsd !== null);
  const riskUsd = known.reduce((s, r) => s + (r.riskUsd ?? 0), 0);
  return {
    rows: rows.sort((a, b) => (b.riskUsd ?? -1) - (a.riskUsd ?? -1)),
    riskUsd,
    riskPct: totalUsd > 0 ? (riskUsd / totalUsd) * 100 : 0,
    withoutStop: rows.filter((r) => r.riskUsd === null).map((r) => r.symbol),
    withoutStopUsd: rows.filter((r) => r.riskUsd === null).reduce((s, r) => s + r.valueUsd, 0),
  };
}
