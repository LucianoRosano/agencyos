"use client";

import type { RiskRules } from "@agencyos/core/trading/risk";
import { updateRiskRulesAction } from "@/app/(app)/trading/actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { TextField } from "@/components/fields";

const v = (x: number | null) => (x == null ? "" : String(x).replace(".", ","));

/** Límites de riesgo. Vacío = sin límite. Solo los cambia una persona desde la app (nunca la IA). */
export function RiskRulesForm({ rules }: { rules: RiskRules }) {
  const h = rules.allowedHours[0];
  return (
    <ActionForm action={updateRiskRulesAction} successMessage="Límites guardados" className="grid gap-3 sm:grid-cols-2">
      <TextField label="Riesgo máximo por operación (%)" name="maxRiskPerTradePct" inputMode="decimal" defaultValue={v(rules.maxRiskPerTradePct)} />
      <TextField label="Caída máxima de la cuenta (%)" name="maxDrawdownPct" inputMode="decimal" defaultValue={v(rules.maxDrawdownPct)} />
      <TextField label="Pérdida diaria máxima (moneda de la cuenta)" name="maxDailyLoss" inputMode="decimal" defaultValue={v(rules.maxDailyLoss)} />
      <TextField label="Pérdida semanal máxima" name="maxWeeklyLoss" inputMode="decimal" defaultValue={v(rules.maxWeeklyLoss)} />
      <TextField label="Operaciones por día" name="maxTradesPerDay" inputMode="numeric" defaultValue={v(rules.maxTradesPerDay)} />
      <TextField label="Posiciones abiertas a la vez" name="maxOpenPositions" inputMode="numeric" defaultValue={v(rules.maxOpenPositions)} />
      <TextField label="Contratos máximos por orden (futuros)" name="maxContracts" inputMode="numeric" defaultValue={v(rules.maxContracts)} />
      <div className="grid grid-cols-2 gap-3">
        <TextField label="Operar desde (AR)" name="allowedHoursFrom" type="time" defaultValue={h?.from ?? ""} />
        <TextField label="Hasta (AR)" name="allowedHoursTo" type="time" defaultValue={h?.to ?? ""} />
      </div>
      <p className="text-[12px] text-text-muted sm:col-span-2">
        Dejá vacío lo que no quieras limitar. Si una orden simulada viola un límite, se rechaza y queda registrada con el motivo. Los límites nunca se cambian
        solos.
      </p>
      <div className="sm:col-span-2">
        <SubmitButton>Guardar límites</SubmitButton>
      </div>
    </ActionForm>
  );
}
