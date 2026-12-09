"use client";

import { type Cond, type CondOp, OP_LABEL, type Operand, type StrategySpec, specProblem } from "@agencyos/core/trading/backtest";
import { GROUP_LABEL, INDICATOR_BY_KEY, INDICATORS } from "@agencyos/core/trading/indicators";
import { Button, Checkbox, Field, Input, Select } from "@agencyos/ui";
import { Plus, X } from "lucide-react";
import { useId, useState } from "react";

const RULE_INDICATORS = INDICATORS.filter((d) => d.needs !== "buyVolume" && d.outputs.some((o) => !d.plotOnly?.includes(o.key)));
const GROUPS = [...new Set(RULE_INDICATORS.map((d) => d.group))];

export const EMPTY_SPEC: StrategySpec = {
  version: 1,
  longEntry: [],
  shortEntry: [],
  longExit: [],
  shortExit: [],
  stop: { kind: "atr", mult: 2, n: 14 },
  target: { kind: "r", v: 2 },
  trail: null,
  maxBars: null,
  sessions: [],
  weekdays: null,
  trendFilter: null,
  volFilter: null,
  sizing: { kind: "risk", pct: 1 },
};

const num = (s: string, d = 0) => {
  const v = Number(s.replace(",", "."));
  return Number.isFinite(v) ? v : d;
};

function defaultInd(key: string): Operand {
  const def = INDICATOR_BY_KEY.get(key);
  if (!def) return { k: "value", v: 0 };
  const out = def.outputs.find((o) => !def.plotOnly?.includes(o.key))?.key ?? "v";
  return { k: "ind", ind: key, out, params: Object.fromEntries(def.params.map((p) => [p.key, p.def])) };
}

function OperandEditor({ value, onChange, label }: { value: Operand; onChange: (o: Operand) => void; label: string }) {
  const id = useId();
  const def = value.k === "ind" ? INDICATOR_BY_KEY.get(value.ind) : null;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
      <Select
        aria-label={`${label}: tipo`}
        id={`${id}-k`}
        value={value.k}
        className="h-10 w-auto"
        onChange={(e) => {
          const k = e.target.value;
          onChange(k === "price" ? { k: "price", f: "c" } : k === "value" ? { k: "value", v: 0 } : defaultInd("ema"));
        }}
      >
        <option value="price">Precio</option>
        <option value="ind">Indicador</option>
        <option value="value">Número</option>
      </Select>
      {value.k === "price" ? (
        <Select
          aria-label={`${label}: campo`}
          value={value.f}
          className="h-10 w-auto"
          onChange={(e) => onChange({ k: "price", f: e.target.value as "o" | "h" | "l" | "c" })}
        >
          <option value="c">Cierre</option>
          <option value="o">Apertura</option>
          <option value="h">Máximo</option>
          <option value="l">Mínimo</option>
        </Select>
      ) : null}
      {value.k === "value" ? (
        <Input
          aria-label={`${label}: número`}
          inputMode="decimal"
          defaultValue={String(value.v)}
          className="h-10 w-24"
          onChange={(e) => onChange({ k: "value", v: num(e.target.value) })}
        />
      ) : null}
      {value.k === "ind" && def ? (
        <>
          <Select aria-label={`${label}: indicador`} value={value.ind} className="h-10 w-auto" onChange={(e) => onChange(defaultInd(e.target.value))}>
            {GROUPS.map((g) => (
              <optgroup key={g} label={GROUP_LABEL[g]}>
                {RULE_INDICATORS.filter((d) => d.group === g).map((d) => (
                  <option key={d.key} value={d.key}>
                    {d.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </Select>
          {def.outputs.filter((o) => !def.plotOnly?.includes(o.key)).length > 1 ? (
            <Select aria-label={`${label}: salida`} value={value.out} className="h-10 w-auto" onChange={(e) => onChange({ ...value, out: e.target.value })}>
              {def.outputs
                .filter((o) => !def.plotOnly?.includes(o.key))
                .map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.label}
                  </option>
                ))}
            </Select>
          ) : null}
          {def.params.map((p) => (
            <Input
              key={`${value.ind}-${p.key}`}
              aria-label={`${label}: ${p.label}`}
              title={p.label}
              inputMode="decimal"
              defaultValue={String(value.params?.[p.key] ?? p.def)}
              className="h-10 w-16"
              onChange={(e) => onChange({ ...value, params: { ...(value.params ?? {}), [p.key]: num(e.target.value, p.def) } })}
            />
          ))}
        </>
      ) : null}
    </div>
  );
}

function CondList({ title, hint, list, onChange }: { title: string; hint: string; list: Cond[]; onChange: (l: Cond[]) => void }) {
  return (
    <fieldset className="rounded-[var(--radius-control)] border border-border p-3">
      <legend className="px-1 text-[13px] font-medium text-text">{title}</legend>
      <p className="mb-2 text-[12px] text-text-muted">{hint}</p>
      <ul className="flex flex-col gap-3">
        {list.map((c, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: las condiciones no tienen id; el orden es su identidad
          <li key={i} className="flex flex-col gap-1.5 border-b border-border pb-3 last:border-b-0">
            <OperandEditor label={`${title} ${i + 1}, lado A`} value={c.a} onChange={(a) => onChange(list.map((x, j) => (j === i ? { ...x, a } : x)))} />
            <div className="flex items-center gap-2">
              <Select
                aria-label={`${title} ${i + 1}: comparación`}
                value={c.op}
                className="h-10 w-auto"
                onChange={(e) => onChange(list.map((x, j) => (j === i ? { ...x, op: e.target.value as CondOp } : x)))}
              >
                {(Object.keys(OP_LABEL) as CondOp[]).map((o) => (
                  <option key={o} value={o}>
                    {OP_LABEL[o]}
                  </option>
                ))}
              </Select>
              <Button size="sm" variant="ghost" aria-label={`Quitar condición ${i + 1}`} onClick={() => onChange(list.filter((_, j) => j !== i))}>
                <X />
              </Button>
            </div>
            <OperandEditor label={`${title} ${i + 1}, lado B`} value={c.b} onChange={(b) => onChange(list.map((x, j) => (j === i ? { ...x, b } : x)))} />
          </li>
        ))}
      </ul>
      <Button
        size="sm"
        variant="secondary"
        className="mt-2"
        onClick={() => onChange([...list, { a: { k: "price", f: "c" }, op: "crossAbove", b: defaultInd("ema") }])}
      >
        <Plus /> Agregar condición
      </Button>
    </fieldset>
  );
}

const WEEKDAYS = ["Lu", "Ma", "Mi", "Ju", "Vi", "Sá", "Do"];

/** Constructor de reglas sin programar. Escribe la especificación en un campo oculto `spec` del formulario que lo contiene. */
export function StrategyBuilder({ initial }: { initial?: StrategySpec }) {
  const [s, setS] = useState<StrategySpec>(initial ?? EMPTY_SPEC);
  const set = (p: Partial<StrategySpec>) => setS((x) => ({ ...x, ...p }));
  const problem = specProblem(s);
  const stopKind = s.stop?.kind ?? "none";
  const targetKind = s.target?.kind ?? "none";
  const sess = s.sessions[0];
  return (
    <div className="flex flex-col gap-3 sm:col-span-2">
      <input type="hidden" name="spec" value={JSON.stringify(s)} />
      <div className="grid gap-3 lg:grid-cols-2">
        <CondList
          title="Entrada en compra"
          hint="Se cumplen todas (Y) al cierre de una vela; entra a la apertura de la siguiente."
          list={s.longEntry}
          onChange={(l) => set({ longEntry: l })}
        />
        <CondList title="Entrada en venta (corto)" hint="Vacío = no opera en corto." list={s.shortEntry} onChange={(l) => set({ shortEntry: l })} />
        <CondList
          title="Salida de compras"
          hint="Con que se cumpla una (O), sale. Además del stop y el objetivo."
          list={s.longExit}
          onChange={(l) => set({ longExit: l })}
        />
        <CondList title="Salida de cortos" hint="Con que se cumpla una (O), sale." list={s.shortExit} onChange={(l) => set({ shortExit: l })} />
      </div>

      <fieldset className="grid gap-3 rounded-[var(--radius-control)] border border-border p-3 sm:grid-cols-2 lg:grid-cols-4">
        <legend className="px-1 text-[13px] font-medium text-text">Riesgo y salida</legend>
        <Field label="Stop" name="sb-stop">
          <Select
            id="sb-stop"
            value={stopKind}
            onChange={(e) => {
              const k = e.target.value;
              set({
                stop: k === "none" ? null : k === "atr" ? { kind: "atr", mult: 2, n: 14 } : k === "points" ? { kind: "points", v: 10 } : { kind: "pct", v: 1 },
              });
            }}
          >
            <option value="none">Sin stop</option>
            <option value="atr">Veces el ATR</option>
            <option value="points">Puntos de precio</option>
            <option value="pct">% del precio</option>
          </Select>
        </Field>
        {s.stop ? (
          <Field label={s.stop.kind === "atr" ? "Veces el ATR (14)" : s.stop.kind === "points" ? "Puntos" : "%"} name="sb-stopv">
            <Input
              id="sb-stopv"
              inputMode="decimal"
              key={stopKind}
              defaultValue={String(s.stop.kind === "atr" ? s.stop.mult : s.stop.v)}
              onChange={(e) => {
                const v = num(e.target.value);
                set({ stop: s.stop?.kind === "atr" ? { ...s.stop, mult: v } : s.stop ? { ...s.stop, v } : null });
              }}
            />
          </Field>
        ) : (
          <div />
        )}
        <Field label="Objetivo" name="sb-target">
          <Select
            id="sb-target"
            value={targetKind}
            onChange={(e) => {
              const k = e.target.value;
              set({
                target:
                  k === "none"
                    ? null
                    : k === "r"
                      ? { kind: "r", v: 2 }
                      : k === "atr"
                        ? { kind: "atr", mult: 3, n: 14 }
                        : k === "points"
                          ? { kind: "points", v: 20 }
                          : { kind: "pct", v: 2 },
              });
            }}
          >
            <option value="none">Sin objetivo</option>
            <option value="r">Múltiplo del riesgo (R)</option>
            <option value="atr">Veces el ATR</option>
            <option value="points">Puntos de precio</option>
            <option value="pct">% del precio</option>
          </Select>
        </Field>
        {s.target ? (
          <Field label={s.target.kind === "r" ? "R" : s.target.kind === "atr" ? "Veces el ATR" : s.target.kind === "points" ? "Puntos" : "%"} name="sb-targetv">
            <Input
              id="sb-targetv"
              inputMode="decimal"
              key={targetKind}
              defaultValue={String(s.target.kind === "atr" ? s.target.mult : s.target.v)}
              onChange={(e) => {
                const v = num(e.target.value);
                set({ target: s.target?.kind === "atr" ? { ...s.target, mult: v } : s.target ? { ...s.target, v } : null });
              }}
            />
          </Field>
        ) : (
          <div />
        )}
        <Field label="Stop que acompaña (veces el ATR, vacío = no)" name="sb-trail">
          <Input
            id="sb-trail"
            inputMode="decimal"
            defaultValue={s.trail ? String(s.trail.mult) : ""}
            onChange={(e) => set({ trail: e.target.value.trim() ? { kind: "atr", mult: num(e.target.value, 3), n: 14 } : null })}
          />
        </Field>
        <Field label="Máximo de velas en la operación" name="sb-maxbars">
          <Input
            id="sb-maxbars"
            inputMode="numeric"
            defaultValue={s.maxBars ? String(s.maxBars) : ""}
            onChange={(e) => set({ maxBars: e.target.value.trim() ? Math.max(1, Math.round(num(e.target.value, 1))) : null })}
          />
        </Field>
        <Field label="Tamaño" name="sb-sizing">
          <Select
            id="sb-sizing"
            value={s.sizing.kind}
            onChange={(e) => set({ sizing: e.target.value === "risk" ? { kind: "risk", pct: 1 } : { kind: "fixed", qty: 1 } })}
          >
            <option value="risk">Arriesgar un % del capital</option>
            <option value="fixed">Cantidad fija</option>
          </Select>
        </Field>
        <Field label={s.sizing.kind === "risk" ? "% del capital por operación" : "Cantidad"} name="sb-sizingv">
          <Input
            id="sb-sizingv"
            inputMode="decimal"
            key={s.sizing.kind}
            defaultValue={String(s.sizing.kind === "risk" ? s.sizing.pct : s.sizing.qty)}
            onChange={(e) => {
              const v = num(e.target.value);
              set({ sizing: s.sizing.kind === "risk" ? { kind: "risk", pct: v } : { kind: "fixed", qty: v } });
            }}
          />
        </Field>
      </fieldset>

      <fieldset className="grid gap-3 rounded-[var(--radius-control)] border border-border p-3 sm:grid-cols-2 lg:grid-cols-4">
        <legend className="px-1 text-[13px] font-medium text-text">Filtros</legend>
        <Field label="Tendencia: solo a favor de la EMA (n, vacío = no)" name="sb-trend">
          <Input
            id="sb-trend"
            inputMode="numeric"
            defaultValue={s.trendFilter ? String(s.trendFilter.n) : ""}
            onChange={(e) => set({ trendFilter: e.target.value.trim() ? { n: Math.max(2, Math.round(num(e.target.value, 200))) } : null })}
          />
        </Field>
        <Field label="Volatilidad: percentil mínimo del ATR" name="sb-volmin">
          <Input
            id="sb-volmin"
            inputMode="numeric"
            defaultValue={s.volFilter?.min != null ? String(s.volFilter.min) : ""}
            onChange={(e) => {
              const min = e.target.value.trim() ? num(e.target.value) : null;
              const max = s.volFilter?.max ?? null;
              set({ volFilter: min == null && max == null ? null : { min, max } });
            }}
          />
        </Field>
        <Field label="Volatilidad: percentil máximo del ATR" name="sb-volmax">
          <Input
            id="sb-volmax"
            inputMode="numeric"
            defaultValue={s.volFilter?.max != null ? String(s.volFilter.max) : ""}
            onChange={(e) => {
              const max = e.target.value.trim() ? num(e.target.value) : null;
              const min = s.volFilter?.min ?? null;
              set({ volFilter: min == null && max == null ? null : { min, max } });
            }}
          />
        </Field>
        <div className="flex gap-2">
          <Field label="Entrar desde (AR)" name="sb-from" className="flex-1">
            <Input
              id="sb-from"
              type="time"
              defaultValue={sess?.from ?? ""}
              onChange={(e) => {
                const from = e.target.value;
                const to = sess?.to ?? "";
                set({ sessions: from && to ? [{ tz: "America/Argentina/Buenos_Aires", from, to }] : [] });
              }}
            />
          </Field>
          <Field label="hasta" name="sb-to" className="flex-1">
            <Input
              id="sb-to"
              type="time"
              defaultValue={sess?.to ?? ""}
              onChange={(e) => {
                const to = e.target.value;
                const from = sess?.from ?? "";
                set({ sessions: from && to ? [{ tz: "America/Argentina/Buenos_Aires", from, to }] : [] });
              }}
            />
          </Field>
        </div>
        <fieldset className="sm:col-span-2 lg:col-span-4">
          <legend className="mb-1 text-[13px] text-text">Días para entrar (ninguno marcado = todos)</legend>
          <div className="flex flex-wrap gap-x-4">
            {WEEKDAYS.map((d, i) => {
              const day = i + 1;
              return (
                <label key={d} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-text">
                  <Checkbox
                    checked={s.weekdays?.includes(day) ?? false}
                    onChange={(e) => {
                      const cur = new Set(s.weekdays ?? []);
                      if (e.target.checked) cur.add(day);
                      else cur.delete(day);
                      set({ weekdays: cur.size ? [...cur].sort() : null });
                    }}
                  />
                  {d}
                </label>
              );
            })}
          </div>
        </fieldset>
      </fieldset>
      {problem ? (
        <p className="text-sm text-warning" role="status">
          {problem}
        </p>
      ) : (
        <p className="text-[12px] text-text-muted" role="status">
          Reglas completas. Todas se evalúan con velas cerradas: nada mira el futuro.
        </p>
      )}
    </div>
  );
}
