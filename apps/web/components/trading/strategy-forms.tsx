"use client";

import type { StrategySpec } from "@agencyos/core/trading/backtest";
import { TF_LABEL, type TfKey } from "@agencyos/core/trading/candles";
import { CATEGORY_LABEL, TRADING_TEMPLATES } from "@agencyos/core/trading/templates";
import { Button, Field, Select } from "@agencyos/ui";
import { useState } from "react";
import { createFromTemplateAction, createStrategyAction, runBacktestAction, saveVersionAction, setStrategyStatusAction } from "@/app/(app)/trading/actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { CheckField, TextAreaField, TextField } from "@/components/fields";
import { useAction } from "@/components/use-action";
import { StrategyBuilder } from "./strategy-builder";

export type StratInstrument = { key: string; label: string; group: string; tfs: TfKey[] };

/** Activo + temporalidad (las temporalidades dependen de la resolución real del activo). */
export function InstrumentTf({ instruments, prefix, defKey, defTf }: { instruments: StratInstrument[]; prefix: string; defKey?: string; defTf?: string }) {
  const [key, setKey] = useState(defKey && instruments.some((i) => i.key === defKey) ? defKey : (instruments[0]?.key ?? ""));
  const tfs = instruments.find((i) => i.key === key)?.tfs ?? [];
  const groups = [...new Set(instruments.map((i) => i.group))];
  const tfDefault = defTf && tfs.includes(defTf as TfKey) ? defTf : tfs.includes("1D") ? "1D" : (tfs.at(-1) ?? "1D");
  return (
    <>
      <Field label="Activo" name={`${prefix}-instrument`}>
        <Select id={`${prefix}-instrument`} name="instrument" value={key} onChange={(e) => setKey(e.target.value)}>
          {groups.map((g) => (
            <optgroup key={g} label={g}>
              {instruments
                .filter((i) => i.group === g)
                .map((i) => (
                  <option key={i.key} value={i.key}>
                    {i.label}
                  </option>
                ))}
            </optgroup>
          ))}
        </Select>
      </Field>
      <Field label="Temporalidad" name={`${prefix}-tf`}>
        <Select id={`${prefix}-tf`} name="tf" key={key} defaultValue={tfDefault}>
          {tfs.map((t) => (
            <option key={t} value={t}>
              {TF_LABEL[t]}
            </option>
          ))}
        </Select>
      </Field>
    </>
  );
}

export function FromTemplateForm({ instruments }: { instruments: StratInstrument[] }) {
  const cats = [...new Set(TRADING_TEMPLATES.map((t) => t.category))];
  const [tpl, setTpl] = useState(TRADING_TEMPLATES[0]?.key ?? "");
  const t = TRADING_TEMPLATES.find((x) => x.key === tpl);
  return (
    <ActionForm
      action={createFromTemplateAction}
      successMessage="Estrategia creada desde la plantilla"
      redirectTo={(d) => `/trading/estrategias/${(d as { id: string }).id}`}
      className="grid gap-3 sm:grid-cols-2"
    >
      <Field label="Plantilla" name="tp-templateKey" className="sm:col-span-2">
        <Select id="tp-templateKey" name="templateKey" value={tpl} onChange={(e) => setTpl(e.target.value)}>
          {cats.map((c) => (
            <optgroup key={c} label={CATEGORY_LABEL[c]}>
              {TRADING_TEMPLATES.filter((x) => x.category === c).map((x) => (
                <option key={x.key} value={x.key}>
                  {x.name}
                </option>
              ))}
            </optgroup>
          ))}
        </Select>
      </Field>
      {t ? <p className="text-[13px] text-text-muted sm:col-span-2">{t.description}</p> : null}
      <InstrumentTf instruments={instruments} prefix="tp" />
      <div className="sm:col-span-2">
        <SubmitButton>Crear desde la plantilla</SubmitButton>
      </div>
    </ActionForm>
  );
}

export function NewStrategyForm({ instruments }: { instruments: StratInstrument[] }) {
  return (
    <ActionForm
      action={createStrategyAction}
      successMessage="Estrategia creada"
      redirectTo={(d) => `/trading/estrategias/${(d as { id: string }).id}`}
      className="grid gap-3 sm:grid-cols-2"
    >
      <TextField id="ns-name" label="Nombre" name="name" required maxLength={80} />
      <InstrumentTf instruments={instruments} prefix="ns" />
      <TextAreaField id="ns-description" label="Descripción e hipótesis" name="description" rows={2} maxLength={2000} className="sm:col-span-2" />
      <StrategyBuilder />
      <div className="sm:col-span-2">
        <SubmitButton>Crear estrategia</SubmitButton>
      </div>
    </ActionForm>
  );
}

export function NewVersionForm({ id, spec }: { id: string; spec: StrategySpec }) {
  return (
    <ActionForm
      action={saveVersionAction.bind(null, id)}
      successMessage="Versión guardada: vuelve a borrador hasta probarla"
      className="grid gap-3 sm:grid-cols-2"
    >
      <StrategyBuilder initial={spec} />
      <TextField id="nv-note" label="Qué cambiaste y por qué" name="note" maxLength={500} className="sm:col-span-2" />
      <div className="sm:col-span-2">
        <SubmitButton>Guardar como versión nueva</SubmitButton>
      </div>
    </ActionForm>
  );
}

export function RunBacktestForm({
  strategyId,
  version,
  instruments,
  defKey,
  defTf,
}: {
  strategyId: string;
  version: number;
  instruments: StratInstrument[];
  defKey: string;
  defTf: string;
}) {
  return (
    <ActionForm
      action={runBacktestAction}
      successMessage="Prueba terminada"
      redirectTo={(d) => `/trading/estrategias/pruebas/${(d as { id: string }).id}`}
      className="grid gap-3 sm:grid-cols-2"
    >
      <input type="hidden" name="strategyId" value={strategyId} />
      <input type="hidden" name="version" value={version} />
      <InstrumentTf instruments={instruments} prefix="bt" defKey={defKey} defTf={defTf} />
      <TextField id="bt-from" label="Desde (opcional)" name="from" type="date" />
      <TextField id="bt-to" label="Hasta (opcional)" name="to" type="date" />
      <div className="sm:col-span-2">
        <input type="hidden" name="validate" value="false" />
        <CheckField label="Validar: fuera de muestra, walk-forward, Monte Carlo, sensibilidad y por régimen" name="validate" defaultChecked />
      </div>
      <p className="text-[12px] text-text-muted sm:col-span-2">
        Costos: se usan los del activo (spread, comisión y deslizamiento de referencia) y quedan escritos en el informe. Nunca se prueba sin costos.
      </p>
      <div className="sm:col-span-2">
        <SubmitButton>Probar la versión {version}</SubmitButton>
      </div>
    </ActionForm>
  );
}

const STATUS_LABEL: Record<string, string> = { borrador: "Borrador", en_prueba: "En prueba", validada: "Validada", descartada: "Descartada" };

export function StrategyStatusButtons({ id, status }: { id: string; status: string }) {
  const { exec, pending } = useAction();
  return (
    <div className="flex flex-wrap gap-2">
      {(["en_prueba", "validada", "descartada", "borrador"] as const)
        .filter((s) => s !== status)
        .map((s) => (
          <Button
            key={s}
            size="sm"
            variant="secondary"
            loading={pending}
            onClick={() => exec(() => setStrategyStatusAction(id, s), { success: `Marcada como ${STATUS_LABEL[s]?.toLowerCase()}` })}
          >
            Marcar {STATUS_LABEL[s]?.toLowerCase()}
          </Button>
        ))}
    </div>
  );
}
