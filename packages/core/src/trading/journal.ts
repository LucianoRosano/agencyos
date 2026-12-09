/**
 * Diario de trading: estadísticas personales y patrones de comportamiento (puro).
 * Detecta patrones **en el registro** (sobreoperar, operar enseguida después de una pérdida subiendo el riesgo,
 * fuera de horario, cambiar de estrategia seguido). No es un diagnóstico psicológico.
 */
import { AR_TZ, primarySession, SESSION_LABEL, wallClock } from "./sessions";

export const TRADE_MISTAKES = [
  "Entré sin setup",
  "Entré tarde",
  "Moví el stop",
  "Salí antes de tiempo",
  "Sobre-tamaño",
  "Fuera de horario",
  "Operé por revancha",
  "Operé por miedo a perderme el movimiento",
  "Ignoré una noticia",
  "No respeté el plan",
] as const;

export const TRADE_EMOTIONS = ["tranquilo", "confiado", "ansioso", "miedo", "euforia", "apurado", "revancha", "aburrido"] as const;

export type JournalTrade = {
  id: string;
  symbol: string;
  side: "long" | "short";
  entryAt: number;
  exitAt: number | null;
  pnl: number | null;
  r: number | null;
  riskMoney: number | null;
  strategy: string | null;
  timeframe: string | null;
  planFollowed: boolean | null;
  mistakes: string[];
  emotion: string | null;
};

const WEEKDAY = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

type Row = { key: string; n: number; pnl: number; winRate: number; avgR: number | null };

function group(trades: JournalTrade[], key: (t: JournalTrade) => string | null): Row[] {
  const m = new Map<string, JournalTrade[]>();
  for (const t of trades) {
    const k = key(t);
    if (k === null) continue;
    m.set(k, [...(m.get(k) ?? []), t]);
  }
  return [...m.entries()]
    .map(([k, list]) => {
      const rs = list.map((t) => t.r).filter((r): r is number => r !== null);
      return {
        key: k,
        n: list.length,
        pnl: list.reduce((s, t) => s + (t.pnl ?? 0), 0),
        winRate: (100 * list.filter((t) => (t.pnl ?? 0) > 0).length) / list.length,
        avgR: rs.length ? rs.reduce((a, b) => a + b, 0) / rs.length : null,
      };
    })
    .sort((a, b) => b.pnl - a.pnl);
}

export function journalStats(all: JournalTrade[]) {
  const closed = all.filter((t) => t.exitAt !== null && t.pnl !== null).sort((a, b) => (a.exitAt as number) - (b.exitAt as number));
  const wins = closed.filter((t) => (t.pnl as number) > 0);
  const gp = wins.reduce((s, t) => s + (t.pnl as number), 0);
  const gl = -closed.filter((t) => (t.pnl as number) <= 0).reduce((s, t) => s + (t.pnl as number), 0);
  const rs = closed.map((t) => t.r).filter((r): r is number => r !== null);
  let v = 0;
  let peak = 0;
  let mdd = 0;
  for (const t of closed) {
    v += t.pnl as number;
    peak = Math.max(peak, v);
    mdd = Math.max(mdd, peak - v);
  }
  const withPlan = closed.filter((t) => t.planFollowed !== null);
  const mistakes = new Map<string, number>();
  for (const t of closed) for (const m of t.mistakes) mistakes.set(m, (mistakes.get(m) ?? 0) + 1);
  const ar = (t: number) => wallClock(AR_TZ, t);
  const byStrategy = group(closed, (t) => t.strategy ?? "Sin estrategia");
  const bySymbol = group(closed, (t) => t.symbol);
  const byHour = group(closed, (t) => `${String(ar(t.entryAt).hh).padStart(2, "0")} h`);
  return {
    n: closed.length,
    open: all.length - closed.length,
    net: gp - gl,
    winRate: closed.length ? (100 * wins.length) / closed.length : null,
    profitFactor: gl > 0 ? gp / gl : null,
    expectancy: closed.length ? (gp - gl) / closed.length : null,
    avgR: rs.length ? rs.reduce((a, b) => a + b, 0) / rs.length : null,
    maxDrawdown: mdd,
    planRate: withPlan.length ? (100 * withPlan.filter((t) => t.planFollowed).length) / withPlan.length : null,
    byStrategy,
    bySymbol,
    byHour,
    bySession: group(closed, (t) => SESSION_LABEL[primarySession(t.entryAt)]),
    byWeekday: group(closed, (t) => WEEKDAY[ar(t.entryAt).dow] as string),
    byEmotion: group(closed, (t) => t.emotion),
    mistakes: [...mistakes.entries()].map(([k, n]) => ({ key: k, n })).sort((a, b) => b.n - a.n),
    best: { strategy: byStrategy[0] ?? null, symbol: bySymbol[0] ?? null, hour: byHour[0] ?? null },
    worst: { strategy: byStrategy.at(-1) ?? null, symbol: bySymbol.at(-1) ?? null, hour: byHour.at(-1) ?? null },
  };
}

export type Pattern = {
  key: "sobreoperar" | "revancha" | "fuera_de_horario" | "cambio_de_estrategia" | "despues_de_perdidas" | "sin_plan";
  title: string;
  text: string;
  evidence: string[];
};

/**
 * Patrones en el registro. Cada uno dice qué operaciones lo muestran.
 * - Sobreoperar: días con más de `maxPerDay` operaciones (o el doble de tu promedio).
 * - Revancha: operación abierta ≤ 15 min después de cerrar una pérdida, con más riesgo que la anterior.
 * - Fuera de horario: operaciones fuera de las ventanas que definiste.
 * - Cambio de estrategia: 3 o más estrategias distintas en 5 operaciones seguidas.
 * - Después de pérdidas: resultado promedio de la operación siguiente a 2 pérdidas seguidas.
 */
export function behaviorPatterns(all: JournalTrade[], opts: { maxPerDay?: number; outsideHours?: (t: number) => boolean } = {}): Pattern[] {
  const t = [...all].sort((a, b) => a.entryAt - b.entryAt);
  const out: Pattern[] = [];
  const day = (x: number) => new Date(x - 3 * 3_600_000).toISOString().slice(0, 10);
  const perDay = new Map<string, JournalTrade[]>();
  for (const x of t) perDay.set(day(x.entryAt), [...(perDay.get(day(x.entryAt)) ?? []), x]);
  const avg = perDay.size ? t.length / perDay.size : 0;
  const limit = opts.maxPerDay ?? Math.max(4, Math.ceil(avg * 2));
  const heavy = [...perDay.entries()].filter(([, l]) => l.length > limit);
  if (heavy.length) {
    const pnlHeavy = heavy.flatMap(([, l]) => l).reduce((s, x) => s + (x.pnl ?? 0), 0);
    out.push({
      key: "sobreoperar",
      title: "Días con muchas operaciones",
      text: `${heavy.length} días superaron ${limit} operaciones; en esos días el resultado fue ${pnlHeavy.toFixed(2)}.`,
      evidence: heavy.map(([d, l]) => `${d}: ${l.length} operaciones`),
    });
  }
  const revenge: string[] = [];
  const closedSorted = t.filter((x) => x.exitAt !== null);
  for (const x of t) {
    const prev = closedSorted.filter((p) => (p.exitAt as number) <= x.entryAt).at(-1);
    if (prev && (prev.pnl ?? 0) < 0 && x.entryAt - (prev.exitAt as number) <= 15 * 60_000 && (x.riskMoney ?? 0) > (prev.riskMoney ?? Infinity))
      revenge.push(`${x.symbol} ${new Date(x.entryAt).toISOString().slice(0, 16)}`);
  }
  if (revenge.length)
    out.push({
      key: "revancha",
      title: "Entradas rápidas después de perder, con más riesgo",
      text: `${revenge.length} operaciones se abrieron a menos de 15 minutos de una pérdida y arriesgando más que la anterior.`,
      evidence: revenge.slice(0, 10),
    });
  if (opts.outsideHours) {
    const off = t.filter((x) => opts.outsideHours?.(x.entryAt));
    if (off.length)
      out.push({
        key: "fuera_de_horario",
        title: "Operaciones fuera de tu horario",
        text: `${off.length} operaciones fuera de las ventanas que definiste; resultado ${off.reduce((s, x) => s + (x.pnl ?? 0), 0).toFixed(2)}.`,
        evidence: off.slice(0, 10).map((x) => `${x.symbol} ${new Date(x.entryAt).toISOString().slice(0, 16)}`),
      });
  }
  for (let i = 4; i < t.length; i++) {
    const set = new Set(t.slice(i - 4, i + 1).map((x) => x.strategy ?? "—"));
    if (set.size >= 3) {
      out.push({
        key: "cambio_de_estrategia",
        title: "Cambios seguidos de estrategia",
        text: `En 5 operaciones seguidas usaste ${set.size} estrategias distintas. Cuesta saber cuál funciona si cambian tan seguido.`,
        evidence: [...set],
      });
      break;
    }
  }
  const after: number[] = [];
  const closed = t.filter((x) => x.pnl !== null);
  for (let i = 2; i < closed.length; i++) if ((closed[i - 1]?.pnl ?? 0) < 0 && (closed[i - 2]?.pnl ?? 0) < 0) after.push(closed[i]?.r ?? 0);
  if (after.length >= 3) {
    const m = after.reduce((a, b) => a + b, 0) / after.length;
    out.push({
      key: "despues_de_perdidas",
      title: "Qué pasa después de 2 pérdidas seguidas",
      text: `En ${after.length} casos, la operación siguiente promedió ${m.toFixed(2)} R.`,
      evidence: [],
    });
  }
  const noPlan = closed.filter((x) => x.planFollowed === false);
  if (noPlan.length >= 3) {
    const a = noPlan.reduce((s, x) => s + (x.pnl ?? 0), 0);
    out.push({
      key: "sin_plan",
      title: "Operaciones sin respetar el plan",
      text: `${noPlan.length} operaciones marcadas «no respeté el plan»; resultado ${a.toFixed(2)}.`,
      evidence: noPlan.slice(0, 10).map((x) => `${x.symbol} ${new Date(x.entryAt).toISOString().slice(0, 16)}`),
    });
  }
  return out;
}
