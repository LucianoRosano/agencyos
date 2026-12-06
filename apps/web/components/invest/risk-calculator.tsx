"use client";

import { parseDecimalInput } from "@agencyos/core";
import { lossStreakDrawdown, positionSize } from "@agencyos/core/journal";
import { Field, Input } from "@agencyos/ui";
import { useId, useState } from "react";

const n = (s: string) => {
  const v = parseDecimalInput(s);
  return v === null ? Number.NaN : Number(v);
};
const fmt = (v: number, d = 2) => v.toLocaleString("es-AR", { maximumFractionDigits: d });

/**
 * Calculadora de tamaño de posición: con tu capital, cuánto aceptás perder por operación y dónde salís si sale mal
 * (stop), te dice cuánto comprar. Todo en la misma moneda del precio.
 */
export function RiskCalculator({ capital, riskPct, maxPositionPct }: { capital: number; riskPct: number; maxPositionPct: number }) {
  const id = useId();
  const [cap, setCap] = useState(capital > 0 ? String(Math.round(capital)) : "");
  const [risk, setRisk] = useState(String(riskPct).replace(".", ","));
  const [entry, setEntry] = useState("");
  const [stop, setStop] = useState("");
  const [cap2, setCap2] = useState(String(maxPositionPct));
  const r = positionSize({ capital: n(cap), riskPct: n(risk), entry: n(entry), stop: n(stop), maxPositionPct: n(cap2) || undefined });
  const field = (label: string, value: string, set: (v: string) => void, hint?: string) => {
    const fid = `${id}-${label.replace(/\W+/g, "")}`;
    return (
      <Field label={label} name={fid} hint={hint}>
        <Input id={fid} inputMode="decimal" autoComplete="off" value={value} onChange={(e) => set(e.target.value)} className="text-base md:text-sm" />
      </Field>
    );
  };
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {field("Capital", cap, setCap, "Tu cartera, en la moneda del precio")}
        {field("Arriesgar por operación (%)", risk, setRisk)}
        {field("Precio de compra", entry, setEntry)}
        {field("Stop (salgo si baja a)", stop, setStop)}
        {field("Tope por posición (%)", cap2, setCap2)}
      </div>
      <div aria-live="polite" className="rounded-[10px] border border-border px-3 py-2.5 text-[14px]">
        {r ? (
          <>
            <p>
              Comprá <strong className="tabular-nums">{fmt(r.units, 4)}</strong> unidades (≈ <span className="tabular-nums">{fmt(r.value)}</span>,{" "}
              {fmt(r.positionPct, 1)} % del capital).
            </p>
            <p className="text-[13px] text-text-muted">
              Si toca el stop ({fmt(r.stopDistancePct, 1)} % abajo) perdés {fmt(r.riskMoney)} = {fmt(r.riskPct, 2)} % del capital.
              {r.limitedBy === "tope" ? " Lo limita el tope por posición: con un stop tan cerca, el riesgo daría una posición demasiado grande." : ""}
            </p>
          </>
        ) : (
          <p className="text-[13px] text-text-muted">Completá el precio de compra y un stop más bajo para ver cuánto comprar.</p>
        )}
        {n(risk) > 0 ? (
          <p className="mt-1 text-[13px] text-text-muted">
            Arriesgando {fmt(n(risk), 2)} % por operación, 10 pérdidas seguidas te bajarían {fmt(lossStreakDrawdown(n(risk), 10) * 100, 1)} % del capital.
          </p>
        ) : null}
      </div>
    </div>
  );
}
