"use client";

import { TRADE_EMOTIONS, TRADE_MISTAKES } from "@agencyos/core/trading/journal";
import { Checkbox, Field, Select } from "@agencyos/ui";
import { closeManualTradeAction, createManualTradeAction, updateJournalAction } from "@/app/(app)/trading/actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { SelectField, TextAreaField, TextField } from "@/components/fields";

type JournalValues = {
  entryReason: string | null;
  exitReason: string | null;
  emotion: string | null;
  confidence: number | null;
  planFollowed: boolean | null;
  mistakes: string[];
  notes: string | null;
};

const EMOTION_OPTIONS = TRADE_EMOTIONS.map((e) => ({ value: e, label: e }));

function JournalFields({ id, v }: { id: string; v?: Partial<JournalValues> }) {
  return (
    <>
      <TextAreaField id={`er-${id}`} label="Motivo de entrada" name="entryReason" rows={2} maxLength={1000} defaultValue={v?.entryReason ?? ""} />
      <TextAreaField id={`xr-${id}`} label="Motivo de salida" name="exitReason" rows={2} maxLength={1000} defaultValue={v?.exitReason ?? ""} />
      <SelectField id={`em-${id}`} label="Cómo estaba (opcional)" name="emotion" options={EMOTION_OPTIONS} placeholder="—" defaultValue={v?.emotion ?? ""} />
      <TextField
        id={`cf-${id}`}
        label="Confianza (1 a 5, opcional)"
        name="confidence"
        type="number"
        min={1}
        max={5}
        inputMode="numeric"
        defaultValue={v?.confidence ?? ""}
      />
      <Field label="¿Seguí el plan?" name={`pf-${id}`}>
        <Select id={`pf-${id}`} name="planFollowed" defaultValue={v?.planFollowed == null ? "" : String(v.planFollowed)}>
          <option value="">Sin responder</option>
          <option value="true">Sí</option>
          <option value="false">No</option>
        </Select>
      </Field>
      <fieldset className="sm:col-span-2">
        <legend className="mb-1 text-[13px] font-medium text-text">Errores (si hubo)</legend>
        <div className="grid gap-x-4 sm:grid-cols-2">
          {TRADE_MISTAKES.map((m) => (
            <label key={m} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-text">
              <Checkbox name="mistakes" value={m} defaultChecked={v?.mistakes?.includes(m)} />
              {m}
            </label>
          ))}
        </div>
      </fieldset>
      <TextAreaField id={`nt-${id}`} label="Notas" name="notes" rows={3} maxLength={4000} defaultValue={v?.notes ?? ""} className="sm:col-span-2" />
    </>
  );
}

/** Completar el diario de una operación: lo que pensaste y cómo te fue. Los precios y el resultado no se tocan. */
export function JournalEditForm({ id, v }: { id: string; v: JournalValues }) {
  return (
    <ActionForm action={updateJournalAction.bind(null, id)} successMessage="Diario guardado" className="grid gap-3 sm:grid-cols-2">
      <JournalFields id={id} v={v} />
      <div className="sm:col-span-2">
        <SubmitButton>Guardar diario</SubmitButton>
      </div>
    </ActionForm>
  );
}

/** Registrar una operación REAL hecha en otra plataforma. El sistema no ejecuta nada: solo la anota. */
export function ManualTradeForm({ instruments }: { instruments: { key: string; label: string; group: string }[] }) {
  const groups = [...new Set(instruments.map((i) => i.group))];
  return (
    <ActionForm action={createManualTradeAction} successMessage="Operación real registrada en el diario" resetOnSuccess className="grid gap-3 sm:grid-cols-2">
      <Field label="Activo" name="mt-instrument">
        <Select id="mt-instrument" name="instrument" required>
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
      <SelectField
        id="mt-side"
        label="Dirección"
        name="side"
        options={[
          { value: "long", label: "Compra (largo)" },
          { value: "short", label: "Venta (corto)" },
        ]}
      />
      <TextField id="mt-openedAt" label="Entrada (hora de Argentina)" name="openedAt" type="datetime-local" required />
      <TextField id="mt-closedAt" label="Salida (si ya cerró)" name="closedAt" type="datetime-local" />
      <TextField id="mt-entry" label="Precio de entrada" name="entry" inputMode="decimal" required />
      <TextField id="mt-exit" label="Precio de salida" name="exit" inputMode="decimal" />
      <TextField id="mt-stop" label="Stop" name="stop" inputMode="decimal" />
      <TextField id="mt-target" label="Objetivo" name="target" inputMode="decimal" />
      <TextField id="mt-qty" label="Cantidad" name="qty" inputMode="decimal" required />
      <TextField
        id="mt-pv"
        label="Valor por punto"
        name="pointValue"
        inputMode="decimal"
        hint="Cuánto ganás o perdés por 1 punto de precio y 1 unidad. Ej.: ES = 50, MES = 5, 1 lote de EUR/USD = 100000."
      />
      <TextField id="mt-fees" label="Comisiones pagadas" name="fees" inputMode="decimal" />
      <JournalFields id="mt" />
      <div className="sm:col-span-2">
        <SubmitButton>Registrar operación real</SubmitButton>
      </div>
    </ActionForm>
  );
}

export function CloseManualForm({ id }: { id: string }) {
  return (
    <ActionForm action={closeManualTradeAction.bind(null, id)} successMessage="Operación cerrada en el diario" className="grid gap-3 sm:grid-cols-3">
      <TextField id={`cx-${id}`} label="Precio de salida" name="exit" inputMode="decimal" required />
      <TextField id={`ca-${id}`} label="Salida (hora de Argentina)" name="closedAt" type="datetime-local" required />
      <TextField id={`cfz-${id}`} label="Comisiones de salida" name="fees" inputMode="decimal" />
      <div className="sm:col-span-3">
        <SubmitButton>Cerrar en el diario</SubmitButton>
      </div>
    </ActionForm>
  );
}
