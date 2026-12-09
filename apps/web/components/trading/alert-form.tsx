"use client";

import { ALERT_KINDS, ALERT_LABEL, ALERT_PARAMS, type AlertKind } from "@agencyos/core/trading/alerts";
import { TF_LABEL, type TfKey } from "@agencyos/core/trading/candles";
import { Field, Select } from "@agencyos/ui";
import { useState } from "react";
import { createAlertAction } from "@/app/(app)/trading/actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { TextField } from "@/components/fields";

export type AlertInstrument = { key: string; label: string; group: string; tfs: TfKey[]; hasVolume: boolean };

/** Crear una alerta: qué activo, en qué temporalidad y qué condición vigilar sobre la última vela cerrada. */
export function AlertForm({ instruments }: { instruments: AlertInstrument[] }) {
  const [key, setKey] = useState(instruments[0]?.key ?? "");
  const [kind, setKind] = useState<AlertKind>("precio_arriba");
  const inst = instruments.find((i) => i.key === key);
  const tfs = inst?.tfs ?? [];
  const groups = [...new Set(instruments.map((i) => i.group))];
  const kinds = ALERT_KINDS.filter((k) => k !== "volumen_alto" || inst?.hasVolume);
  return (
    <ActionForm action={createAlertAction} successMessage="Alerta creada" className="grid gap-3 sm:grid-cols-2">
      <Field label="Activo" name="al-instrument">
        <Select id="al-instrument" name="instrument" value={key} onChange={(e) => setKey(e.target.value)} required>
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
      <Field label="Temporalidad" name="al-tf">
        <Select id="al-tf" name="tf" key={key} defaultValue={tfs.includes("1h") ? "1h" : (tfs.at(-1) ?? "1D")}>
          {tfs.map((t) => (
            <option key={t} value={t}>
              {TF_LABEL[t]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Qué vigilar" name="al-kind" className="sm:col-span-2">
        <Select id="al-kind" name="kind" value={kind} onChange={(e) => setKind(e.target.value as AlertKind)}>
          {kinds.map((k) => (
            <option key={k} value={k}>
              {ALERT_LABEL[k]}
            </option>
          ))}
        </Select>
      </Field>
      {ALERT_PARAMS[kind].map((p) =>
        p.key === "dir" ? (
          <Field key={`${kind}-${p.key}`} label={p.label} name="al-dir">
            <Select id="al-dir" name="dir" defaultValue={String(p.def)}>
              <option value="arriba">Hacia arriba</option>
              <option value="abajo">Hacia abajo</option>
            </Select>
          </Field>
        ) : (
          <TextField
            key={`${kind}-${p.key}`}
            id={`al-${p.key}`}
            label={p.label}
            name={p.key}
            inputMode="decimal"
            defaultValue={p.key === "level" && (kind === "precio_arriba" || kind === "precio_abajo") ? "" : String(p.def)}
            required={p.key === "level"}
          />
        ),
      )}
      <TextField id="al-cooldown" label="Espera mínima entre avisos (minutos)" name="cooldownMin" inputMode="numeric" defaultValue="240" />
      <TextField id="al-note" label="Nota (opcional)" name="note" maxLength={200} />
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <SubmitButton>Crear alerta</SubmitButton>
        <span className="text-[12px] text-text-muted">
          Avisa cuando la condición pasa de falsa a verdadera, no mientras sigue. No es una señal de compra o venta.
        </span>
      </div>
    </ActionForm>
  );
}
