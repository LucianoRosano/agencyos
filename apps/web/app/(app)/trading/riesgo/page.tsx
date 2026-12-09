import { riskView } from "@agencyos/modules/trading/queries";
import { Badge, BlockCard, EmptyState, HBars } from "@agencyos/ui";
import { Calculator, Power, ShieldAlert, SlidersHorizontal, Wallet } from "lucide-react";
import Link from "next/link";
import { Money, Stat } from "@/components/trading/bits";
import { fmtAt, fmtNum } from "@/components/trading/fmt";
import { TradingHeader } from "@/components/trading/header";
import { RiskRulesForm } from "@/components/trading/risk-rules-form";
import { tradingCtx } from "@/components/trading/server";
import { SizingCalculator } from "@/components/trading/sizing-calculator";
import { KillSwitchButton, ModeButtons } from "@/components/trading/trading-buttons";

export const metadata = { title: "Centro de riesgo" };

export default async function RiskPage() {
  const ctx = await tradingCtx();
  const { settings, accounts } = await riskView(ctx);
  return (
    <div className="mx-auto max-w-[1400px]">
      <TradingHeader
        active="riesgo"
        title="Centro de riesgo"
        description="Los límites mandan sobre cualquier señal. Cada cuenta se mide por separado: nunca se suman cuentas distintas ni simulado con real."
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <BlockCard icon={<Power />} title="Modo y freno de emergencia">
          <div className="flex flex-col gap-4">
            <ModeButtons mode={settings.mode} />
            <p className="text-[13px] text-text-muted">
              En modo análisis no se aceptan órdenes simuladas. El modo en vivo no existe: el sistema no tiene conexión con brokers ni puede mandar órdenes
              reales, y la IA no puede cambiar el modo ni los límites.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <KillSwitchButton on={settings.killSwitch} />
              {settings.killSwitch ? <Badge tone="danger">Activado</Badge> : <Badge tone="success">Desactivado</Badge>}
            </div>
            {settings.updatedAt ? <p className="text-[12px] text-text-faint">Último cambio: {fmtAt(settings.updatedAt)}</p> : null}
          </div>
        </BlockCard>

        <BlockCard icon={<SlidersHorizontal />} title="Límites">
          <RiskRulesForm rules={settings.rules} />
        </BlockCard>

        <BlockCard icon={<Calculator />} title="Tamaño de posición" className="lg:col-span-2">
          <SizingCalculator defaultRiskPct={settings.rules.maxRiskPerTradePct} maxContracts={settings.rules.maxContracts} />
        </BlockCard>

        {accounts.length ? (
          accounts.map((a) => (
            <BlockCard key={a.account.id} icon={<Wallet />} title={`Cuenta simulada: ${a.account.name}`}>
              <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Stat label="Saldo" value={`${fmtNum(a.state?.balance ?? Number(a.account.initialCapital))} ${a.account.currency}`} />
                <Stat
                  label="Riesgo abierto"
                  value={`${fmtNum(a.dash.totalRisk)} (${fmtNum(a.dash.totalRiskPct, 1)} %)`}
                  hint={a.dash.noStop ? `${a.dash.noStop} sin stop: riesgo no acotado` : undefined}
                />
                <Stat label="Caída desde el máximo" value={`${fmtNum(a.drawdownPct, 2)} %`} />
                <Stat label="Resultado hoy" value={<Money v={a.state?.pnlToday ?? 0} />} />
                <Stat label="Resultado semana" value={<Money v={a.state?.pnlWeek ?? 0} />} />
                <Stat label="Operaciones hoy" value={fmtNum(a.state?.tradesToday ?? 0, 0)} />
              </div>
              {a.dash.bySymbol.length ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <p className="mb-1 text-[12px] text-text-muted">Exposición por activo (% del saldo)</p>
                    <HBars data={a.dash.bySymbol.slice(0, 6).map((x) => ({ label: x.key, value: x.pct, display: `${fmtNum(x.pct, 1)} %` }))} />
                  </div>
                  <div>
                    <p className="mb-1 text-[12px] text-text-muted">Exposición neta por moneda</p>
                    <HBars
                      data={a.dash.byCurrency
                        .slice(0, 6)
                        .map((x) => ({ label: x.key, value: x.pct, display: `${x.net >= 0 ? "+" : "−"}${fmtNum(x.pct, 1)} %` }))}
                    />
                  </div>
                </div>
              ) : (
                <p className="text-sm text-text-muted">Sin posiciones abiertas.</p>
              )}
              {a.dash.concentration != null && a.dash.concentration > 0.6 ? (
                <p className="mt-3 text-[13px] text-warning">
                  Concentración alta: un solo activo es el {fmtNum(a.dash.concentration * 100, 0)} % de lo expuesto.
                </p>
              ) : null}
            </BlockCard>
          ))
        ) : (
          <BlockCard icon={<ShieldAlert />} title="Exposición" className="lg:col-span-2">
            <EmptyState
              compact
              title="No hay cuentas simuladas"
              description="El tablero de exposición se arma con las posiciones de tus cuentas de papel."
              action={
                <Link href="/trading/papel" className="text-sm underline">
                  Crear una cuenta de papel
                </Link>
              }
            />
          </BlockCard>
        )}
      </div>
    </div>
  );
}
