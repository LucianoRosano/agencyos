"use client";

import {
  DECISION_FIELDS,
  DECISION_KINDS,
  type DecisionField,
  type DecisionKind,
  type DecisionResult,
  evaluateDecision,
  LP,
  type ProCon,
  proConScore,
} from "@agencyos/core";
import { Button, Card, Checkbox, Input, Select } from "@agencyos/ui";
import { CircleAlert, CircleCheck, CircleX, Minus, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { createEvalAction, updateEvalAction } from "@/app/(app)/conviene/actions";
import { ActionForm, SubmitButton, useFieldError } from "@/components/action-form";
import { SelectField, TextAreaField, TextField } from "@/components/fields";

export type EvalValues = {
  id: string;
  kind: string;
  title: string;
  currency: string;
  inputs: Record<string, string>;
  pros: ProCon[];
  notesMd: string | null;
};

const KIND_HINT: Record<DecisionKind, string> = {
  sale: "¿El precio deja ganancia? Margen, punto de equilibrio y precio mínimo.",
  purchase: "Equipo, software o curso: ¿en cuánto se paga solo? ¿Rinde más que un plazo fijo?",
  installments: "¿Conviene pagar en cuotas o de contado, con la inflación de hoy?",
  business: "Inversión, ingresos y costos: valor de hoy, rendimiento, cuándo recuperás y qué pasa si va peor.",
};

const VERDICT_STYLE = {
  good: { icon: <CircleCheck className="size-6" aria-hidden />, box: "border-success/50 bg-success-soft", text: "text-success" },
  doubt: { icon: <CircleAlert className="size-6" aria-hidden />, box: "border-warning/50 bg-warning-soft", text: "text-warning" },
  bad: { icon: <CircleX className="size-6" aria-hidden />, box: "border-danger/50 bg-danger-soft", text: "text-danger" },
} as const;

const SUFFIX: Record<NonNullable<DecisionField["suffix"]>, (c: string) => string> = {
  money: (c) => (c === "USD" ? "US$" : "$"),
  "%": () => "%",
  meses: () => "meses",
  horas: () => "h",
  unidades: () => "u.",
};

function NumberInput({ f, value, currency, onChange }: { f: DecisionField; value: string; currency: string; onChange: (v: string) => void }) {
  const name = `in_${f.key}`;
  const error = useFieldError(name);
  const suffix = f.suffix ? SUFFIX[f.suffix](currency) : null;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={name} className="text-[13px] font-medium text-text-muted">
        {f.label}
      </label>
      <div className="relative">
        {f.suffix === "money" ? (
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-[13px] text-text-muted">{suffix}</span>
        ) : null}
        <Input
          id={name}
          name={name}
          inputMode="decimal"
          autoComplete="off"
          value={value}
          placeholder={f.def ?? "0"}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={f.hint ? `${name}-hint` : undefined}
          className={`text-base tabular-nums md:text-sm ${f.suffix === "money" ? (currency === "USD" ? "pl-12" : "pl-7") : ""} ${f.suffix && f.suffix !== "money" ? "pr-16" : ""}`}
        />
        {f.suffix && f.suffix !== "money" ? (
          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[13px] text-text-muted">{suffix}</span>
        ) : null}
      </div>
      {error ? (
        <p className="text-[13px] text-danger" role="alert">
          {error}
        </p>
      ) : f.hint ? (
        <p id={`${name}-hint`} className="text-[12px] text-text-muted">
          {f.hint}
        </p>
      ) : null}
    </div>
  );
}

/** Veredicto, motivos y números clave (en la pantalla y en la ficha). */
export function VerdictPanel({ result, pros }: { result: DecisionResult; pros?: ProCon[] }) {
  const v = VERDICT_STYLE[result.verdict.level];
  const score = pros?.length ? proConScore(pros) : null;
  return (
    <div className="flex flex-col gap-3" aria-live="polite">
      <div className={`rounded-[var(--radius-card)] border p-4 ${v.box}`}>
        <p className={`flex items-center gap-2 font-serif text-[22px] font-semibold ${v.text}`}>
          {v.icon}
          {result.verdict.title}
        </p>
        <ul className="mt-2 flex flex-col gap-1.5 text-[14px] leading-relaxed text-text">
          {result.verdict.reasons.map((r) => (
            <li key={r} className="flex gap-2">
              <span aria-hidden className="text-text-muted">
                ·
              </span>
              <span>{r}</span>
            </li>
          ))}
        </ul>
      </div>
      <dl className="grid grid-cols-2 gap-2">
        {result.metrics.map((m) => (
          <div key={m.key} className="rounded-[10px] border border-border bg-surface p-3">
            <dt className="text-[12px] text-text-muted">{m.label}</dt>
            <dd
              className={`mt-0.5 text-[16px] font-semibold tabular-nums ${m.tone === "good" ? "text-success" : m.tone === "bad" ? "text-danger" : "text-text"}`}
            >
              {m.value}
            </dd>
            {m.hint ? <dd className="text-[11px] text-text-muted">{m.hint}</dd> : null}
          </div>
        ))}
      </dl>
      {result.table?.rows.length ? (
        <table className="w-full text-[13px]">
          <caption className="mb-1 text-left text-[12px] font-medium text-text-muted">Cómo evoluciona</caption>
          <thead>
            <tr className="border-b border-border text-left text-[12px] text-text-muted">
              {result.table.head.map((h, i) => (
                <th key={h} className={`py-1 font-normal ${i ? "text-right" : ""}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {result.table.rows.map((r) => (
              <tr key={r[0]} className="border-b border-border last:border-0">
                {r.map((c, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: columnas fijas de la tabla
                  <td key={`${r[0]}-${i}`} className={`py-1 tabular-nums ${i ? "text-right" : ""}`}>
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {score ? (
        <p className="rounded-[10px] border border-border px-3 py-2 text-[13px]">
          Pros y contras: {score.pro} {score.pro === 1 ? "punto" : "puntos"} a favor y {score.con} en contra ·{" "}
          <span className={score.balance > 0 ? "text-success" : score.balance < 0 ? "text-danger" : "text-text-muted"}>
            {score.balance > 0 ? "pesan más los pros" : score.balance < 0 ? "pesan más los contras" : "empatados"}
          </span>
        </p>
      ) : null}
      <p className="text-[12px] text-text-muted">Son estimaciones con los números que cargaste, para pensar. La decisión es tuya.</p>
    </div>
  );
}

/** Alta y edición de una evaluación con el resultado recalculado en vivo. */
export function DecisionEditor({ initial, defaultKind }: { initial?: EvalValues; defaultKind?: DecisionKind }) {
  const [kind, setKind] = useState<DecisionKind>((initial?.kind as DecisionKind) ?? defaultKind ?? "sale");
  const [currency, setCurrency] = useState(initial?.currency ?? "ARS");
  const [values, setValues] = useState<Record<string, string>>(initial?.inputs ?? {});
  const [pros, setPros] = useState<ProCon[]>(initial?.pros ?? []);
  const [draft, setDraft] = useState<ProCon>({ text: "", kind: "pro", weight: 2 });
  const fields = DECISION_FIELDS[kind];
  const withDefaults = Object.fromEntries(fields.map((f) => [f.key, values[f.key] ?? (f.check ? "" : (f.def ?? ""))]));
  const result = evaluateDecision(kind, withDefaults, currency);
  const action = initial ? updateEvalAction.bind(null, initial.id) : createEvalAction;
  const addPro = () => {
    if (!draft.text.trim()) return;
    setPros((p) => [...p, { ...draft, text: draft.text.trim() }]);
    setDraft((d) => ({ ...d, text: "" }));
  };
  return (
    <ActionForm
      action={action}
      successMessage={initial ? "Evaluación guardada" : "Evaluación guardada"}
      redirectTo={initial ? undefined : (row) => `/conviene/${(row as { id: string }).id}`}
      className="grid gap-5 lg:grid-cols-[1fr_400px] lg:items-start"
    >
      <div className="flex min-w-0 flex-col gap-5">
        <Card className="flex flex-col gap-4 p-4 md:p-5">
          <fieldset>
            <legend className="mb-2 text-[13px] font-semibold text-text">¿Qué querés evaluar?</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {DECISION_KINDS.map((k) => (
                <label
                  key={k}
                  className={`flex min-h-11 cursor-pointer flex-col gap-0.5 rounded-[10px] border px-3 py-2.5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent ${kind === k ? "border-accent bg-accent-soft" : "border-border hover:border-border-strong"}`}
                >
                  <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="sr-only" />
                  <span className="text-[14px] font-medium text-text">{LP.decisionKind[k]}</span>
                  <span className="text-[12px] leading-snug text-text-muted">{KIND_HINT[k]}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid gap-3 md:grid-cols-[1fr_180px]">
            <TextField
              label="Nombre"
              name="title"
              required
              maxLength={120}
              defaultValue={initial?.title ?? ""}
              placeholder="Ej.: Vender plantillas de Canva, comprar una notebook…"
              className="[&_input]:text-base md:[&_input]:text-sm"
            />
            <SelectField
              label="Moneda"
              name="currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              options={[
                { value: "ARS", label: "Pesos ($)" },
                { value: "USD", label: "Dólares (US$)" },
              ]}
            />
          </div>
        </Card>

        <Card className="flex flex-col gap-4 p-4 md:p-5">
          <p className="text-[13px] font-semibold text-text">Los números</p>
          <div className="grid gap-3 md:grid-cols-2">
            {fields.map((f) =>
              f.check ? (
                <label key={f.key} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm md:col-span-2">
                  <Checkbox
                    name={`in_${f.key}`}
                    checked={values[f.key] === "on"}
                    onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.checked ? "on" : "" }))}
                  />
                  {f.label}
                </label>
              ) : (
                <NumberInput key={f.key} f={f} currency={currency} value={values[f.key] ?? ""} onChange={(v) => setValues((s) => ({ ...s, [f.key]: v }))} />
              ),
            )}
          </div>
          <p className="text-[12px] text-text-muted">Usá coma para los decimales. Lo que dejes vacío cuenta como el valor gris de ejemplo o cero.</p>
        </Card>

        <Card className="flex flex-col gap-3 p-4 md:p-5">
          <p className="text-[13px] font-semibold text-text">Pros y contras</p>
          <p className="text-[12px] text-text-muted">
            Lo que los números no muestran: tiempo, riesgo, cómo te sentís, qué dejás de hacer. Cada uno pesa de 1 a 3.
          </p>
          <input type="hidden" name="pros" value={JSON.stringify(pros)} />
          {pros.length ? (
            <ul className="flex flex-col gap-1.5">
              {pros.map((p, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: pros y contras sin id propio; el texto puede repetirse
                <li key={`${p.text}-${i}`} className="flex items-center gap-2 rounded-[10px] border border-border px-3 py-1.5 text-[14px]">
                  <span className={`shrink-0 text-[12px] font-semibold ${p.kind === "pro" ? "text-success" : "text-danger"}`}>
                    {p.kind === "pro" ? "A favor" : "En contra"} · {p.weight}
                  </span>
                  <span className="min-w-0 flex-1 break-words">{p.text}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="size-11 shrink-0 p-0 md:size-8"
                    aria-label={`Quitar «${p.text}»`}
                    onClick={() => setPros((all) => all.filter((_, j) => j !== i))}
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex min-w-48 flex-1 flex-col gap-1.5">
              <label htmlFor="pro-text" className="text-[13px] font-medium text-text-muted">
                Nuevo punto
              </label>
              <Input
                id="pro-text"
                value={draft.text}
                maxLength={200}
                placeholder="Ej.: me saca tiempo de los clientes"
                onChange={(e) => setDraft((d) => ({ ...d, text: e.target.value }))}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addPro();
                  }
                }}
                className="text-base md:text-sm"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="pro-kind" className="text-[13px] font-medium text-text-muted">
                Tipo
              </label>
              <Select
                id="pro-kind"
                value={draft.kind}
                onChange={(e) => setDraft((d) => ({ ...d, kind: e.target.value as "pro" | "con" }))}
                className="text-base md:text-sm"
              >
                <option value="pro">A favor</option>
                <option value="con">En contra</option>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="pro-weight" className="text-[13px] font-medium text-text-muted">
                Peso
              </label>
              <Select
                id="pro-weight"
                value={String(draft.weight)}
                onChange={(e) => setDraft((d) => ({ ...d, weight: Number(e.target.value) }))}
                className="text-base md:text-sm"
              >
                <option value="1">1 · poco</option>
                <option value="2">2 · medio</option>
                <option value="3">3 · mucho</option>
              </Select>
            </div>
            <Button type="button" variant="secondary" onClick={addPro} disabled={!draft.text.trim()} className="min-h-11 md:min-h-10">
              <Plus className="size-4" aria-hidden />
              Agregar
            </Button>
          </div>
        </Card>

        <Card className="p-4 md:p-5">
          <TextAreaField
            label="Notas para pensar"
            name="notesMd"
            rows={4}
            maxLength={5000}
            defaultValue={initial?.notesMd ?? ""}
            placeholder="Qué tendría que pasar para que salga bien, qué te preocupa, a quién le podés preguntar…"
          />
        </Card>
      </div>

      <div className="flex flex-col gap-3 lg:sticky lg:top-20">
        <VerdictPanel result={result} pros={pros} />
        <SubmitButton className="w-full">{initial ? "Guardar cambios" : "Guardar evaluación"}</SubmitButton>
        {!initial ? (
          <p className="flex items-center gap-1.5 text-[12px] text-text-muted">
            <Minus className="size-3" aria-hidden />
            Al guardar podés marcar qué decidiste y te recordamos revisar cómo salió.
          </p>
        ) : null}
      </div>
    </ActionForm>
  );
}
