"use client";

import { DEFAULT_WEIGHTS, type ScoreWeights, WEIGHT_LABEL } from "@agencyos/core/trading/validation";
import { Checkbox, Field, Input } from "@agencyos/ui";
import { useState } from "react";
import { runCompetitionAction } from "@/app/(app)/trading/actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { TextField } from "@/components/fields";
import { InstrumentTf, type StratInstrument } from "./strategy-forms";

/** Competencia: todas las estrategias con los mismos datos, período, costos y ejecución. */
export function ArenaForm({ instruments, strategies }: { instruments: StratInstrument[]; strategies: { id: string; name: string; version: number }[] }) {
  const [w, setW] = useState<ScoreWeights>(DEFAULT_WEIGHTS);
  return (
    <ActionForm
      action={runCompetitionAction}
      successMessage="Competencia terminada"
      redirectTo={(d) => `/trading/arena/${(d as { id: string }).id}`}
      className="grid gap-3 sm:grid-cols-2"
    >
      <TextField
        id="ar-name"
        label="Nombre"
        name="name"
        required
        maxLength={80}
        placeholder="Tendencia contra reversión en EUR/USD"
        className="sm:col-span-2"
      />
      <InstrumentTf instruments={instruments} prefix="ar" />
      <TextField id="ar-from" label="Desde (opcional)" name="from" type="date" />
      <TextField id="ar-to" label="Hasta (opcional)" name="to" type="date" />
      <fieldset className="sm:col-span-2">
        <legend className="mb-1 text-[13px] font-medium text-text">Estrategias (2 a 20)</legend>
        <div className="grid gap-x-4 sm:grid-cols-2">
          {strategies.map((s) => (
            <label key={s.id} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-text">
              <Checkbox name="strategyIds" value={s.id} />
              {s.name} <span className="text-text-muted">v{s.version}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="grid gap-3 sm:col-span-2 sm:grid-cols-3">
        <legend className="mb-1 text-[13px] font-medium text-text">Peso de cada criterio en el puntaje (0 a 5)</legend>
        {(Object.keys(WEIGHT_LABEL) as (keyof ScoreWeights)[]).map((k) => (
          <Field key={k} label={WEIGHT_LABEL[k]} name={`ar-w-${k}`}>
            <Input
              id={`ar-w-${k}`}
              type="number"
              min={0}
              max={5}
              step={0.5}
              defaultValue={String(DEFAULT_WEIGHTS[k])}
              onChange={(e) => setW((x) => ({ ...x, [k]: Math.min(5, Math.max(0, Number(e.target.value) || 0)) }))}
            />
          </Field>
        ))}
      </fieldset>
      <input type="hidden" name="weights" value={JSON.stringify(w)} />
      <p className="text-[12px] text-text-muted sm:col-span-2">
        El puntaje no premia solo la ganancia: pesa más el riesgo y la robustez fuera de muestra. Las métricas sueltas se muestran siempre al lado.
      </p>
      <div className="sm:col-span-2">
        <SubmitButton>Hacer competir</SubmitButton>
      </div>
    </ActionForm>
  );
}
