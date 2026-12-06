"use client";

import { Button, Card, Field, Input, Select } from "@agencyos/ui";
import { FlaskConical, Plus, X } from "lucide-react";
import { Fragment, useId, useState } from "react";
import { BLOCKS, type Piece, pieceCond, RISK_OPTIONS } from "./blocks";
import type { Universe } from "./search-form";

type Risk = { stop: number | null; target: number | null; trail: number | null; maxDays: number | null };
const fmt = (x: number) => x.toLocaleString("es-AR");

/** Un número para elegir dentro de la frase (select nativo, accesible y cómodo en el celular). */
function NumSelect({ value, options, onChange, label }: { value: number; options: number[]; onChange: (v: number) => void; label: string }) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="mx-1 h-11 rounded-md border border-border bg-bg-elevated px-2 font-mono text-base tabular-nums text-text md:h-9 md:text-sm"
    >
      {options.map((o) => (
        <option key={o} value={o}>
          {fmt(o)}
        </option>
      ))}
    </select>
  );
}

function PieceRow({ piece, onChange, onRemove, n }: { piece: Piece; onChange: (p: Piece) => void; onRemove: () => void; n: number }) {
  const content = (() => {
    if ("cond" in piece) return <span>{piece.text}</span>;
    const b = BLOCKS.find((x) => x.key === piece.block);
    if (!b) return null;
    const parts = b.text.split(/(\{\d\})/).filter(Boolean);
    return parts.map((part) => {
      const m = /^\{(\d)\}$/.exec(part);
      if (!m) return <Fragment key={`t-${part}`}>{part}</Fragment>;
      const idx = Number(m[1]);
      const spec = b.params[idx];
      if (!spec) return null;
      return (
        <NumSelect
          key={`p${idx}`}
          label={`Número ${idx + 1} de la condición ${n}`}
          value={piece.params[idx] ?? spec.def}
          options={spec.options}
          onChange={(v) => {
            const params = [...piece.params];
            params[idx] = v;
            onChange({ block: piece.block, params });
          }}
        />
      );
    });
  })();
  return (
    <li className="flex items-start gap-2 rounded-md border border-border bg-surface p-2 pl-3">
      <p className="flex min-w-0 flex-1 flex-wrap items-center py-1.5 text-[14px] leading-relaxed">{content}</p>
      <Button variant="ghost" aria-label={`Quitar la condición ${n}`} className="size-11 shrink-0 p-0 md:size-9" onClick={onRemove}>
        <X className="size-4" aria-hidden />
      </Button>
    </li>
  );
}

function PieceList({
  title,
  hint,
  pieces,
  setPieces,
  side,
  max,
}: {
  title: string;
  hint: string;
  pieces: Piece[];
  setPieces: (p: Piece[]) => void;
  side: "comprar" | "vender";
  max: number;
}) {
  const id = useId();
  const [pick, setPick] = useState("");
  const options = [...BLOCKS].sort((a, b) => Number(b.use === side) - Number(a.use === side));
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <div>
        <h2 id={id} className="text-[15px] font-semibold">
          {title}
        </h2>
        <p className="text-[13px] text-text-muted">{hint}</p>
      </div>
      {pieces.length ? (
        <ul className="flex flex-col gap-2">
          {pieces.map((p, i) => (
            <PieceRow
              // biome-ignore lint/suspicious/noArrayIndexKey: la lista no se reordena; la posición identifica la condición
              key={i}
              n={i + 1}
              piece={p}
              onChange={(np) => setPieces(pieces.map((x, j) => (j === i ? np : x)))}
              onRemove={() => setPieces(pieces.filter((_, j) => j !== i))}
            />
          ))}
        </ul>
      ) : null}
      {pieces.length < max ? (
        <div className="flex flex-col gap-2 sm:flex-row">
          <Select aria-label={`Agregar una condición para ${side}`} value={pick} onChange={(e) => setPick(e.target.value)} className="sm:flex-1">
            <option value="">Elegí una condición…</option>
            {options.map((b) => (
              <option key={b.key} value={b.key}>
                {b.text.replace(/\{(\d)\}/g, (_, i) => fmt(b.params[Number(i)]?.def ?? 0))}
              </option>
            ))}
          </Select>
          <Button
            variant="secondary"
            disabled={!pick}
            onClick={() => {
              const b = BLOCKS.find((x) => x.key === pick);
              if (!b) return;
              setPieces([...pieces, { block: b.key, params: b.params.map((p) => p.def) }]);
              setPick("");
            }}
          >
            <Plus className="size-4" aria-hidden /> Agregar
          </Button>
        </div>
      ) : null}
    </section>
  );
}

function RiskSelect({
  label,
  value,
  options,
  onChange,
  hint,
  unit = "%",
}: {
  label: string;
  value: number | null;
  options: number[];
  onChange: (v: number | null) => void;
  hint: string;
  unit?: string;
}) {
  const id = useId();
  const list = value !== null && !options.includes(value) ? [...options, value].sort((a, b) => a - b) : options;
  return (
    <Field label={label} name={id} hint={hint}>
      <Select id={id} value={value === null ? "" : String(value)} onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}>
        <option value="">No usar</option>
        {list.map((o) => (
          <option key={o} value={o}>
            {fmt(o)} {unit}
          </option>
        ))}
      </Select>
    </Field>
  );
}

export function StrategyBuilder({
  universe,
  initial,
}: {
  universe: Universe;
  initial: { symbol: string; cost: string; entry: Piece[]; exit: Piece[]; risk: Risk };
}) {
  const [entry, setEntry] = useState<Piece[]>(initial.entry);
  const [exit, setExit] = useState<Piece[]>(initial.exit);
  const [risk, setRisk] = useState<Risk>(initial.risk);
  const rules = {
    entry: entry.map(pieceCond),
    exit: exit.map(pieceCond),
    stop: risk.stop === null ? null : risk.stop / 100,
    target: risk.target === null ? null : risk.target / 100,
    trail: risk.trail === null ? null : risk.trail / 100,
    maxDays: risk.maxDays,
  };
  const problem = !entry.length
    ? "Poné al menos una condición para comprar."
    : !exit.length && risk.stop === null && risk.target === null && risk.trail === null && risk.maxDays === null
      ? "Poné al menos una forma de salir: una condición para vender o un stop."
      : null;
  return (
    <form method="get" action="/inversiones/estrategias/probar" className="flex flex-col gap-4">
      <input type="hidden" name="r" value={JSON.stringify(rules)} />
      <Card className="flex flex-col gap-5 p-4 md:p-5">
        <PieceList
          title="1. ¿Cuándo comprar?"
          hint="Tienen que cumplirse todas al cierre del día; compra en la rueda siguiente."
          pieces={entry}
          setPieces={setEntry}
          side="comprar"
          max={4}
        />
        <PieceList
          title="2. ¿Cuándo vender?"
          hint="Con que se cumpla una, vende en la rueda siguiente."
          pieces={exit}
          setPieces={setExit}
          side="vender"
          max={3}
        />
        <section className="flex flex-col gap-2">
          <div>
            <h2 className="text-[15px] font-semibold">3. Cuidar el riesgo</h2>
            <p className="text-[13px] text-text-muted">Opcional. Salidas automáticas además de las condiciones de venta.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <RiskSelect
              label="Stop"
              hint="Vende si cae esto desde la compra."
              value={risk.stop}
              options={RISK_OPTIONS.stop}
              onChange={(v) => setRisk({ ...risk, stop: v })}
            />
            <RiskSelect
              label="Stop que acompaña"
              hint="Vende si cae esto desde el mejor cierre."
              value={risk.trail}
              options={RISK_OPTIONS.trail}
              onChange={(v) => setRisk({ ...risk, trail: v })}
            />
            <RiskSelect
              label="Objetivo"
              hint="Vende si sube esto desde la compra."
              value={risk.target}
              options={RISK_OPTIONS.target}
              onChange={(v) => setRisk({ ...risk, target: v })}
            />
            <RiskSelect
              label="Máximo de ruedas"
              hint="Vende después de tantas ruedas."
              unit="ruedas"
              value={risk.maxDays}
              options={RISK_OPTIONS.maxDays}
              onChange={(v) => setRisk({ ...risk, maxDays: v })}
            />
          </div>
        </section>
      </Card>

      <Card className="grid gap-3 p-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] md:items-end md:p-5">
        <Field label="4. ¿En qué activo la probás?" name="s">
          <Select id="s" name="s" defaultValue={initial.symbol}>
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
        <Field label="Costo por operación (%)" name="c" hint="Vacío = 0,5 % (0,25 % en cripto)">
          <Input id="c" name="c" inputMode="decimal" defaultValue={initial.cost} placeholder="0,5" />
        </Field>
        <Button type="submit" variant="primary" disabled={!!problem} className="w-full md:w-auto">
          <FlaskConical className="size-4" aria-hidden /> Probar con el pasado
        </Button>
        {problem ? (
          <p role="status" className="text-[13px] text-warning md:col-span-3">
            {problem}
          </p>
        ) : null}
      </Card>
    </form>
  );
}
