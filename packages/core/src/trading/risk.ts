/**
 * Reglas de riesgo (puras). Son independientes de las señales: una orden simulada que viola un límite se bloquea.
 * Los límites los pone la persona; nada en el sistema los cambia solo (ni agentes, ni estrategias).
 */
import { inWindows } from "./sessions";

export type RiskRules = {
  maxRiskPerTradePct: number | null;
  maxDailyLoss: number | null;
  maxWeeklyLoss: number | null;
  maxDrawdownPct: number | null;
  maxTradesPerDay: number | null;
  maxOpenPositions: number | null;
  maxContracts: number | null;
  /** Ventanas horarias permitidas (vacío = siempre). */
  allowedHours: { tz: string; from: string; to: string }[];
  /** Freno de emergencia: bloquea toda orden nueva. */
  killSwitch: boolean;
};

export const DEFAULT_RULES: RiskRules = {
  maxRiskPerTradePct: 1,
  maxDailyLoss: null,
  maxWeeklyLoss: null,
  maxDrawdownPct: 20,
  maxTradesPerDay: 10,
  maxOpenPositions: 3,
  maxContracts: null,
  allowedHours: [],
  killSwitch: false,
};

export type RiskState = {
  balance: number;
  peakBalance: number;
  /** Resultado realizado de hoy y de la semana (negativo = pérdida). */
  pnlToday: number;
  pnlWeek: number;
  tradesToday: number;
  openPositions: number;
};

export type OrderIntent = { qty: number; unit: "lotes" | "contratos" | "unidades"; riskMoney: number | null; at: number };

export type Violation = { key: keyof RiskRules | "sin_stop"; text: string };

export function checkOrder(rules: RiskRules, st: RiskState, o: OrderIntent): { allowed: boolean; violations: Violation[]; warnings: string[] } {
  const v: Violation[] = [];
  const warnings: string[] = [];
  if (rules.killSwitch) v.push({ key: "killSwitch", text: "El freno de emergencia está activado: no se aceptan órdenes nuevas." });
  if (rules.maxRiskPerTradePct !== null) {
    if (o.riskMoney === null) v.push({ key: "sin_stop", text: "La orden no tiene stop: no se puede medir el riesgo." });
    else if ((100 * o.riskMoney) / st.balance > rules.maxRiskPerTradePct + 1e-9)
      v.push({ key: "maxRiskPerTradePct", text: `Arriesga ${((100 * o.riskMoney) / st.balance).toFixed(2)} % y tu máximo es ${rules.maxRiskPerTradePct} %.` });
  }
  if (rules.maxDailyLoss !== null && -st.pnlToday >= rules.maxDailyLoss)
    v.push({ key: "maxDailyLoss", text: `Llegaste a la pérdida diaria máxima (${rules.maxDailyLoss}).` });
  if (rules.maxWeeklyLoss !== null && -st.pnlWeek >= rules.maxWeeklyLoss)
    v.push({ key: "maxWeeklyLoss", text: `Llegaste a la pérdida semanal máxima (${rules.maxWeeklyLoss}).` });
  const dd = st.peakBalance > 0 ? (100 * (st.peakBalance - st.balance)) / st.peakBalance : 0;
  if (rules.maxDrawdownPct !== null && dd >= rules.maxDrawdownPct)
    v.push({ key: "maxDrawdownPct", text: `El drawdown es ${dd.toFixed(1)} % y tu máximo es ${rules.maxDrawdownPct} %.` });
  if (rules.maxTradesPerDay !== null && st.tradesToday >= rules.maxTradesPerDay)
    v.push({ key: "maxTradesPerDay", text: `Ya hiciste ${st.tradesToday} operaciones hoy (máximo ${rules.maxTradesPerDay}).` });
  if (rules.maxOpenPositions !== null && st.openPositions >= rules.maxOpenPositions)
    v.push({ key: "maxOpenPositions", text: `Tenés ${st.openPositions} posiciones abiertas (máximo ${rules.maxOpenPositions}).` });
  if (rules.maxContracts !== null && o.unit === "contratos" && o.qty > rules.maxContracts)
    v.push({ key: "maxContracts", text: `${o.qty} contratos supera tu máximo de ${rules.maxContracts}.` });
  if (rules.allowedHours.length && !inWindows(o.at, rules.allowedHours)) v.push({ key: "allowedHours", text: "Fuera de tu horario permitido." });
  if (rules.maxDailyLoss !== null && -st.pnlToday >= 0.8 * rules.maxDailyLoss && -st.pnlToday < rules.maxDailyLoss)
    warnings.push("Estás cerca de la pérdida diaria máxima.");
  if (rules.maxDrawdownPct !== null && dd >= 0.8 * rules.maxDrawdownPct && dd < rules.maxDrawdownPct) warnings.push("Estás cerca del drawdown máximo.");
  return { allowed: v.length === 0, violations: v, warnings };
}

export type OpenRisk = {
  symbol: string;
  side: "long" | "short";
  qty: number;
  riskMoney: number | null;
  notional: number;
  market: string;
  currencies: string[];
};

/** Riesgo abierto, exposición por activo, mercado y moneda, y concentración. */
export function riskDashboard(positions: OpenRisk[], balance: number) {
  const totalRisk = positions.reduce((s, p) => s + (p.riskMoney ?? 0), 0);
  const noStop = positions.filter((p) => p.riskMoney === null).length;
  const sum = (key: (p: OpenRisk) => string[]) => {
    const m = new Map<string, number>();
    for (const p of positions) for (const k of key(p)) m.set(k, (m.get(k) ?? 0) + (p.side === "long" ? 1 : -1) * p.notional);
    return [...m.entries()]
      .map(([k, v]) => ({ key: k, net: v, pct: balance > 0 ? (100 * Math.abs(v)) / balance : 0 }))
      .sort((a, b) => Math.abs(b.net) - Math.abs(a.net));
  };
  const bySymbol = sum((p) => [p.symbol]);
  const top = bySymbol[0];
  return {
    totalRisk,
    totalRiskPct: balance > 0 ? (100 * totalRisk) / balance : 0,
    noStop,
    bySymbol,
    byMarket: sum((p) => [p.market]),
    byCurrency: sum((p) => p.currencies),
    concentration: top && positions.length > 1 ? Math.abs(top.net) / positions.reduce((s, p) => s + p.notional, 0) : null,
  };
}
