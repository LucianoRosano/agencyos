import type { Metrics } from "@agencyos/core/trading/backtest";
import { Money, Stat } from "./bits";
import { fmtNum } from "./fmt";

const pct = (v: number | null | undefined, d = 1) => (v == null ? "—" : `${fmtNum(v, d)} %`);

/** Métricas de una prueba (mismas fórmulas en pruebas, arena y repaso). */
export function MetricsGrid({ m, compact = false }: { m: Metrics; compact?: boolean }) {
  return (
    <div className={compact ? "grid grid-cols-2 gap-3 sm:grid-cols-4" : "grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6"}>
      <Stat label="Operaciones" value={fmtNum(m.trades, 0)} />
      <Stat label="Resultado neto" value={<Money v={m.netProfit} />} hint={pct(m.returnPct)} />
      <Stat label="Profit factor" value={fmtNum(m.profitFactor)} />
      <Stat label="Esperanza (R)" value={fmtNum(m.expectancyR)} />
      <Stat label="Aciertos" value={pct(m.winRate, 0)} />
      <Stat label="Caída máxima" value={pct(m.maxDrawdownPct)} />
      {compact ? null : (
        <>
          <Stat label="Ganancia bruta" value={<Money v={m.grossProfit} />} />
          <Stat label="Pérdida bruta" value={<Money v={-Math.abs(m.grossLoss)} />} />
          <Stat label="Ganancia promedio" value={fmtNum(m.avgWin)} />
          <Stat label="Pérdida promedio" value={fmtNum(m.avgLoss)} />
          <Stat label="Esperanza por operación" value={<Money v={m.expectancy} />} />
          <Stat label="Factor de recuperación" value={fmtNum(m.recoveryFactor)} />
          <Stat label="Sharpe" value={fmtNum(m.sharpe)} />
          <Stat label="Sortino" value={fmtNum(m.sortino)} />
          <Stat label="Calmar" value={fmtNum(m.calmar)} />
          <Stat label="Crecimiento anual" value={pct(m.cagrPct)} />
          <Stat label="Volatilidad anual" value={pct(m.volatilityPct)} />
          <Stat label="Velas promedio en operación" value={fmtNum(m.avgBars, 1)} />
          <Stat label="Racha ganadora máx." value={fmtNum(m.maxConsecWins, 0)} />
          <Stat label="Racha perdedora máx." value={fmtNum(m.maxConsecLosses, 0)} />
          <Stat label="Tiempo en el mercado" value={pct(m.exposurePct, 0)} />
          <Stat label="Comisiones pagadas" value={fmtNum(m.commissions)} />
          <Stat label="Caída promedio" value={pct(m.avgDrawdownPct)} />
          <Stat label="Caída más larga (días)" value={fmtNum(m.maxDrawdownDays, 0)} />
        </>
      )}
    </div>
  );
}

export function Warnings({ list }: { list: string[] }) {
  if (!list.length) return null;
  return (
    <ul className="mt-3 flex flex-col gap-1 text-[13px] text-warning">
      {list.map((w) => (
        <li key={w}>⚠ {w}</li>
      ))}
    </ul>
  );
}
