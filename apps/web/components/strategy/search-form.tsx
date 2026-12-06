"use client";

import { Field, Input, Select } from "@agencyos/ui";
import { Sparkles } from "lucide-react";
import { searchAction } from "@/app/(app)/inversiones/estrategias/actions";
import { ActionForm, SubmitButton, useFieldError } from "@/components/action-form";

type Choice = { value: string; label: string; hint: string };

/** Elegir entre opciones como tarjetas grandes (radio nativo: teclado y lector de pantalla incluidos). */
function Cards({ name, legend, choices, defaultValue, cols }: { name: string; legend: string; choices: Choice[]; defaultValue: string; cols: string }) {
  const error = useFieldError(name);
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium text-text">{legend}</legend>
      <div className={`grid gap-2 ${cols}`}>
        {choices.map((c) => (
          <label
            key={c.value}
            className="flex min-h-11 cursor-pointer gap-3 rounded-[var(--radius-card)] border border-border bg-surface p-3 transition-colors hover:bg-surface-2 has-[:checked]:border-accent has-[:checked]:bg-accent-soft has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent"
          >
            <input type="radio" name={name} value={c.value} defaultChecked={c.value === defaultValue} className="mt-1 size-4 shrink-0 accent-[var(--accent)]" />
            <span className="min-w-0">
              <span className="block text-[14px] font-medium">{c.label}</span>
              <span className="block text-[12px] leading-relaxed text-text-muted">{c.hint}</span>
            </span>
          </label>
        ))}
      </div>
      {error ? <p className="text-[13px] text-danger">{error}</p> : null}
    </fieldset>
  );
}

export type Universe = { group: string; items: { key: string; label: string }[] }[];

/** Activo agrupado por mercado (con el error del campo, si lo hay). */
export function SymbolSelect({ universe, defaultSymbol, hint }: { universe: Universe; defaultSymbol: string; hint?: string }) {
  const error = useFieldError("symbol");
  return (
    <Field label="¿Sobre qué activo?" name="symbol" error={error} hint={hint ?? "Busca reglas que hayan funcionado con este activo."}>
      <Select id="symbol" name="symbol" defaultValue={defaultSymbol} aria-invalid={error ? true : undefined}>
        {universe.map((g) => (
          <optgroup key={g.group} label={g.group}>
            {g.items.map((u) => (
              <option key={u.key} value={u.key}>
                {u.label}
              </option>
            ))}
          </optgroup>
        ))}
      </Select>
    </Field>
  );
}

export function SearchForm({ universe, styles, risks, defaultSymbol }: { universe: Universe; styles: Choice[]; risks: Choice[]; defaultSymbol: string }) {
  return (
    <ActionForm action={searchAction} redirectTo={(row: { id: string }) => `/inversiones/estrategias/buscar/${row.id}`} successMessage="Búsqueda lista">
      <div className="grid gap-4 md:grid-cols-2">
        <SymbolSelect universe={universe} defaultSymbol={defaultSymbol} />
        <Field label="¿Otro? Escribí el ticker (opcional)" name="custom" hint="Una acción o ETF de EE. UU. (por ejemplo: COST, VOO). Reemplaza al de la lista.">
          <Input id="custom" name="custom" autoCapitalize="characters" autoComplete="off" maxLength={14} placeholder="VOO" />
        </Field>
      </div>

      <Cards name="style" legend="¿Qué tipo de estrategia?" choices={styles} defaultValue="cualquiera" cols="sm:grid-cols-2" />
      <Cards name="risk" legend="¿Cuánto riesgo?" choices={risks} defaultValue="media" cols="md:grid-cols-3" />

      <details className="rounded-[var(--radius-card)] border border-border p-3">
        <summary className="flex min-h-11 cursor-pointer items-center text-[13px] font-medium">Más opciones</summary>
        <div className="mt-2 grid gap-4 md:grid-cols-3">
          <Field label="Qué tan simple" name="maxConds" hint="Más simple = menos chance de que sea casualidad.">
            <Select id="maxConds" name="maxConds" defaultValue="2">
              <option value="1">Muy simple (1 condición para comprar)</option>
              <option value="2">Simple (hasta 2)</option>
              <option value="3">Más elaborada (hasta 3)</option>
            </Select>
          </Field>
          <Field
            label="Costo por operación (%)"
            name="costPct"
            hint="Comisión + derechos + diferencia de precio, en cada compra y venta. Vacío = 0,5 % (0,25 % en cripto)."
          >
            <Input id="costPct" name="costPct" inputMode="decimal" placeholder="0,5" />
          </Field>
          <Field label="Medir en" name="unit" hint="Solo cambia algo en acciones argentinas.">
            <Select id="unit" name="unit" defaultValue="USD">
              <option value="USD">Dólares (contado con liqui)</option>
              <option value="ARS">Pesos</option>
            </Select>
          </Field>
        </div>
      </details>

      <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <p className="text-[13px] text-text-muted">
          Prueba miles de combinaciones y te muestra solo las que pasan las pruebas de confianza. Tarda unos segundos.
        </p>
        <SubmitButton className="w-full md:w-auto">
          <Sparkles className="size-4" aria-hidden /> Buscar estrategias
        </SubmitButton>
      </div>
    </ActionForm>
  );
}
