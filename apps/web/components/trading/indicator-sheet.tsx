"use client";

import { GROUP_LABEL, INDICATOR_BY_KEY, INDICATORS, type IndicatorDef, resolveParams, supports } from "@agencyos/core/trading/indicators";
import { Button, Input, Select, Sheet } from "@agencyos/ui";
import { Eye, EyeOff, Plus, Sigma, Trash2 } from "lucide-react";
import { useState } from "react";
import { saveIndicatorTemplateAction } from "@/app/(app)/trading/actions";
import { useAction } from "@/components/use-action";
import type { IndicatorCfg } from "./price-chart";
import type { IndicatorTemplate, InstrumentOption } from "./terminal";

const uid = () => Math.random().toString(36).slice(2, 10);

/** Biblioteca de indicadores: agregar, configurar (parámetros, colores, grosor), ocultar y guardar plantillas. */
export function IndicatorSheet({
  indicators,
  templates,
  meta,
  onChange,
}: {
  indicators: IndicatorCfg[];
  templates: IndicatorTemplate[];
  meta: InstrumentOption | undefined;
  onChange: (i: IndicatorCfg[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [doc, setDoc] = useState<IndicatorDef | null>(null);
  const [tpls, setTpls] = useState(templates);
  const { exec, pending } = useAction();
  const data = { ohlc: meta?.hasRange ?? true, volume: meta?.hasVolume ?? false, buyVolume: meta?.hasBuyVolume ?? false };
  const groups = Object.keys(GROUP_LABEL) as IndicatorDef["group"][];
  const set = (id: string, patch: Partial<IndicatorCfg>) => onChange(indicators.map((i) => (i.id === id ? { ...i, ...patch } : i)));

  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title="Indicadores"
      description="Cada indicador está documentado y testeado. Los que necesitan datos que este activo no tiene aparecen deshabilitados."
      trigger={
        <Button variant="outline" className="gap-1.5">
          <Sigma className="size-4" aria-hidden /> Indicadores{indicators.length ? ` (${indicators.length})` : ""}
        </Button>
      }
    >
      <div className="flex flex-col gap-5">
        {indicators.length ? (
          <section aria-label="Indicadores del gráfico" className="flex flex-col gap-3">
            {indicators.map((ind) => {
              const def = INDICATOR_BY_KEY.get(ind.key);
              if (!def) return null;
              const p = resolveParams(def, ind.params);
              return (
                <div key={ind.id} className="rounded-lg border border-border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <button type="button" className="text-left text-sm font-semibold hover:underline" onClick={() => setDoc(def)}>
                      {def.label}
                    </button>
                    <div className="flex gap-1">
                      <Button size="icon" variant="ghost" aria-label={ind.hidden ? "Mostrar" : "Ocultar"} onClick={() => set(ind.id, { hidden: !ind.hidden })}>
                        {ind.hidden ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
                      </Button>
                      <Button size="icon" variant="ghost" aria-label="Quitar" onClick={() => onChange(indicators.filter((x) => x.id !== ind.id))}>
                        <Trash2 className="size-4" aria-hidden />
                      </Button>
                    </div>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {def.params.map((pd) => (
                      <label key={pd.key} className="flex flex-col gap-1 text-[12px] text-text-muted">
                        {pd.label}
                        <Input
                          type="number"
                          inputMode="decimal"
                          min={pd.min}
                          max={pd.max}
                          step={pd.step}
                          value={p[pd.key]}
                          onChange={(e) => set(ind.id, { params: { ...ind.params, [pd.key]: Number(e.target.value) } })}
                          className="h-10"
                        />
                      </label>
                    ))}
                    <label className="flex flex-col gap-1 text-[12px] text-text-muted">
                      Grosor
                      <Select value={String(ind.width)} onChange={(e) => set(ind.id, { width: Number(e.target.value) })} className="h-10">
                        {[1, 1.5, 2, 3, 4].map((w) => (
                          <option key={w} value={w}>
                            {w}
                          </option>
                        ))}
                      </Select>
                    </label>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-3">
                    {def.outputs
                      .filter((o) => !def.hidden?.includes(o.key))
                      .map((o) => (
                        <label key={o.key} className="flex items-center gap-1.5 text-[12px] text-text-muted">
                          <input
                            type="color"
                            className="size-8 cursor-pointer rounded border border-border bg-transparent"
                            value={ind.colors[o.key] ?? o.color}
                            onChange={(e) => set(ind.id, { colors: { ...ind.colors, [o.key]: e.target.value } })}
                          />
                          {o.label}
                        </label>
                      ))}
                  </div>
                </div>
              );
            })}
            <Button
              variant="outline"
              loading={pending}
              onClick={() => {
                const name = window.prompt("Nombre de la plantilla:")?.trim();
                if (!name) return;
                exec(() => saveIndicatorTemplateAction(name, indicators), {
                  success: `Plantilla «${name}» guardada`,
                  onDone: (row) => setTpls((t) => [...t, { ...(row as { id: string }), name, indicators }]),
                });
              }}
            >
              Guardar como plantilla
            </Button>
          </section>
        ) : (
          <p className="text-sm text-text-muted">El gráfico no tiene indicadores.</p>
        )}
        {tpls.length ? (
          <section aria-label="Plantillas" className="flex flex-col gap-2">
            <h3 className="text-[13px] font-semibold">Plantillas guardadas</h3>
            <div className="flex flex-wrap gap-2">
              {tpls.map((t) => (
                <Button key={t.id} size="sm" variant="secondary" onClick={() => onChange(t.indicators.map((i) => ({ ...i, id: uid() })))}>
                  {t.name}
                </Button>
              ))}
            </div>
          </section>
        ) : null}
        {doc ? (
          <section className="rounded-lg border border-accent/40 bg-accent/5 p-3 text-[13px] leading-relaxed" aria-label={`Cómo se calcula ${doc.label}`}>
            <p className="font-semibold">{doc.label}: cómo se calcula</p>
            <p className="mt-1 text-text-muted">{doc.doc}</p>
            <Button size="sm" variant="ghost" className="mt-1" onClick={() => setDoc(null)}>
              Cerrar
            </Button>
          </section>
        ) : null}
        {groups.map((g) => (
          <section key={g} aria-label={GROUP_LABEL[g]}>
            <h3 className="mb-2 text-[13px] font-semibold">{GROUP_LABEL[g]}</h3>
            <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {INDICATORS.filter((d) => d.group === g).map((d) => {
                const ok = supports(d, data);
                return (
                  <li key={d.key}>
                    <button
                      type="button"
                      disabled={!ok || indicators.length >= 12}
                      onClick={() => onChange([...indicators, { id: uid(), key: d.key, params: {}, colors: {}, width: 1.5, hidden: false }])}
                      className="flex min-h-11 w-full items-center justify-between gap-2 rounded-md border border-border px-3 text-left text-[13px] hover:bg-surface-2 disabled:opacity-50"
                      title={
                        ok
                          ? d.doc
                          : `Necesita ${d.needs === "volume" ? "volumen" : d.needs === "buyVolume" ? "volumen comprador/vendedor" : "máximos y mínimos"}: este activo no lo tiene.`
                      }
                    >
                      <span>
                        {d.label}
                        {!ok ? <span className="block text-[11px] text-text-faint">Sin los datos necesarios</span> : null}
                      </span>
                      <Plus className="size-4 shrink-0 text-text-muted" aria-hidden />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </Sheet>
  );
}
