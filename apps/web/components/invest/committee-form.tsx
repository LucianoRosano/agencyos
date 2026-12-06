"use client";

import { Button } from "@agencyos/ui";
import { Gavel, Trash2 } from "lucide-react";
import { useState } from "react";
import { convokeCommitteeAction, deleteCommitteeAction, restoreCommitteeAction } from "@/app/(app)/inversiones/actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { SelectField, TextField } from "@/components/fields";
import { useAction } from "@/components/use-action";

type Opt = { value: string; label: string };

/** Elegís un activo tuyo o escribís tipo y símbolo; el comité vota y queda guardado. */
export function CommitteeForm({ mine, kinds }: { mine: Opt[]; kinds: Opt[] }) {
  const [mode, setMode] = useState<"mine" | "other">(mine.length ? "mine" : "other");
  return (
    <ActionForm action={convokeCommitteeAction} successMessage="El comité ya votó" redirectTo={(d) => `/inversiones/comite/${d.id}`}>
      {mine.length ? (
        <div className="flex gap-2" role="radiogroup" aria-label="Qué activo">
          {(
            [
              ["mine", "Uno de mi cartera"],
              ["other", "Otro activo"],
            ] as const
          ).map(([k, t]) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={mode === k}
              onClick={() => setMode(k)}
              className={`min-h-11 rounded-md border px-3 text-[14px] md:min-h-9 ${mode === k ? "border-accent bg-accent-soft" : "border-border text-text-muted"}`}
            >
              {t}
            </button>
          ))}
        </div>
      ) : null}
      {mode === "mine" ? (
        <SelectField label="Activo" name="activo" options={mine} />
      ) : (
        <div className="grid gap-3 md:grid-cols-[200px_1fr_180px]">
          <SelectField label="Tipo" name="tipo" defaultValue="crypto" options={kinds} />
          <TextField
            label="Símbolo"
            name="simbolo"
            required
            maxLength={20}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            placeholder="BTC, AAPL, GGAL, SPY…"
          />
          <SelectField
            label="Moneda"
            name="moneda"
            defaultValue=""
            options={[
              { value: "", label: "La habitual" },
              { value: "ARS", label: "En pesos" },
              { value: "USD", label: "En dólares" },
            ]}
          />
        </div>
      )}
      <div>
        <SubmitButton>
          <Gavel className="size-4" aria-hidden />
          Convocar al comité
        </SubmitButton>
      </div>
    </ActionForm>
  );
}

export function CommitteeTrash({ id, symbol }: { id: string; symbol: string }) {
  const { exec } = useAction();
  return (
    <Button
      variant="ghost"
      size="sm"
      aria-label={`Mandar la reunión sobre ${symbol} a la papelera`}
      onClick={() =>
        confirm(`¿Mandar la reunión sobre ${symbol} a la papelera?`) &&
        exec(() => deleteCommitteeAction(id), { success: "Reunión en la papelera", undo: () => restoreCommitteeAction(id), redirectTo: "/inversiones/comite" })
      }
    >
      <Trash2 className="size-4" aria-hidden />
      Papelera
    </Button>
  );
}
