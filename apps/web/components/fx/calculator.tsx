"use client";

import { Card, Field, Input, Select } from "@agencyos/ui";
import { ArrowDownUp } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { ars, money } from "./format";

/** Una cotización en pesos: `sell` = lo que pagás al comprar; `buy` = lo que te pagan al vender. */
export type CalcRate = { key: string; label: string; code: string; group: "dolar" | "moneda"; sell: number; buy: number | null };

/** «1.250,50», «45.000» o «1234.5» → número (formato argentino). */
function parseAmount(s: string): number | null {
  const t = s
    .trim()
    .replace(/^\$\s*/, "")
    .replace(/\s/g, "");
  if (!t) return null;
  let norm = t;
  if (t.includes(",")) norm = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) norm = t.replace(/\./g, "");
  const n = Number(norm);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

const ARS: CalcRate = { key: "ars", label: "Pesos argentinos", code: "ARS", group: "moneda", sell: 1, buy: 1 };

export function FxCalculator({ rates }: { rates: CalcRate[] }) {
  const all = useMemo(() => [ARS, ...rates], [rates]);
  const [amount, setAmount] = useState("100");
  const [from, setFrom] = useState(rates.find((r) => r.key === "bolsa")?.key ?? rates[0]?.key ?? "ars");
  const [to, setTo] = useState("ars");
  const [usd, setUsd] = useState("100");
  const [pesos, setPesos] = useState("1.000.000");
  const ids = { a: useId(), f: useId(), t: useId(), u: useId(), p: useId() };

  const a = parseAmount(amount);
  const rf = all.find((r) => r.key === from) ?? ARS;
  const rt = all.find((r) => r.key === to) ?? ARS;
  // Vendés lo que tenés (te pagan la compra) y comprás lo que querés (pagás la venta).
  const fromArs = rf.key === "ars" ? 1 : (rf.buy ?? rf.sell);
  const toArs = rt.key === "ars" ? 1 : rt.sell;
  const result = a === null ? null : (a * fromArs) / toArs;
  const dollars = rates.filter((r) => r.group === "dolar");
  const u = parseAmount(usd);
  const p = parseAmount(pesos);
  const minDollar = dollars.filter((d) => d.key !== "tarjeta" && d.key !== "mayorista").reduce((m, d) => Math.min(m, d.sell), Number.POSITIVE_INFINITY);

  const options = (
    <>
      <option value="ars">Pesos argentinos</option>
      <optgroup label="Dólares">
        {dollars.map((r) => (
          <option key={r.key} value={r.key}>
            {r.label}
          </option>
        ))}
      </optgroup>
      <optgroup label="Otras monedas">
        {rates
          .filter((r) => r.group === "moneda")
          .map((r) => (
            <option key={r.key} value={r.key}>
              {r.label}
            </option>
          ))}
      </optgroup>
    </>
  );

  return (
    <div className="flex flex-col gap-5">
      <Card className="flex flex-col gap-4 p-4 md:p-5">
        <h2 className="text-[15px] font-semibold">Convertir</h2>
        <div className="grid gap-3 md:grid-cols-[1fr_1fr_auto_1fr] md:items-end">
          <Field label="Monto" name={ids.a}>
            <Input id={ids.a} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="h-11 md:h-10" autoComplete="off" />
          </Field>
          <Field label="De" name={ids.f}>
            <Select id={ids.f} value={from} onChange={(e) => setFrom(e.target.value)} className="h-11 md:h-10">
              {options}
            </Select>
          </Field>
          <button
            type="button"
            onClick={() => {
              setFrom(to);
              setTo(from);
            }}
            className="inline-flex size-11 items-center justify-center self-center rounded-full border border-border text-text-muted hover:border-border-strong hover:text-text md:mb-0 md:size-10"
            aria-label="Invertir monedas"
          >
            <ArrowDownUp className="size-4" aria-hidden />
          </button>
          <Field label="A" name={ids.t}>
            <Select id={ids.t} value={to} onChange={(e) => setTo(e.target.value)} className="h-11 md:h-10">
              {options}
            </Select>
          </Field>
        </div>
        <output htmlFor={`${ids.a} ${ids.f} ${ids.t}`} className="flex flex-col gap-1" aria-live="polite">
          <span className="text-[28px] font-semibold tabular-nums md:text-[32px]">{result === null ? "—" : money(result, rt.code)}</span>
          <span className="text-[13px] text-text-muted">
            {a === null
              ? "Escribí un monto (podés usar puntos de miles y coma decimal)."
              : `${money(a, rf.code)}${rf.key === "ars" ? "" : ` (${rf.label})`} → ${rt.label}. ${
                  rf.key !== "ars" && rt.key !== "ars"
                    ? "Se vende a la compra y se compra a la venta, pasando por pesos."
                    : rf.key === "ars"
                      ? "Al precio de venta (lo que pagás al comprar)."
                      : "Al precio de compra (lo que te pagan al vender)."
                }`}
          </span>
        </output>
      </Card>

      <div className="grid gap-5 md:grid-cols-2">
        <Card className="flex flex-col gap-3 p-4 md:p-5">
          <h2 className="text-[15px] font-semibold">Un monto en dólares, en cada dólar</h2>
          <Field label="Dólares" name={ids.u}>
            <Input id={ids.u} inputMode="decimal" value={usd} onChange={(e) => setUsd(e.target.value)} className="h-11 md:h-10" autoComplete="off" />
          </Field>
          <ul className="flex flex-col divide-y divide-border" aria-live="polite">
            {dollars.map((d) => (
              <li key={d.key} className="flex items-center justify-between gap-3 py-2 text-[14px]">
                <span>{d.label}</span>
                <span className="font-mono tabular-nums">{u === null ? "—" : ars(u * d.sell, { round: u * d.sell >= 1000 })}</span>
              </li>
            ))}
          </ul>
          {u !== null && Number.isFinite(minDollar) ? (
            <p className="text-[13px] text-text-muted">
              Si es un gasto con tarjeta, pagarlo con dólares propios en vez de pesos te ahorra{" "}
              {ars(u * ((dollars.find((d) => d.key === "tarjeta")?.sell ?? minDollar) - minDollar), { round: true })}.
            </p>
          ) : null}
        </Card>

        <Card className="flex flex-col gap-3 p-4 md:p-5">
          <h2 className="text-[15px] font-semibold">Con tus pesos, cuántos dólares</h2>
          <Field label="Pesos" name={ids.p}>
            <Input id={ids.p} inputMode="decimal" value={pesos} onChange={(e) => setPesos(e.target.value)} className="h-11 md:h-10" autoComplete="off" />
          </Field>
          <ul className="flex flex-col divide-y divide-border" aria-live="polite">
            {dollars
              .filter((d) => d.key !== "tarjeta" && d.key !== "mayorista")
              .map((d) => (
                <li key={d.key} className="flex items-center justify-between gap-3 py-2 text-[14px]">
                  <span>{d.label}</span>
                  <span className="font-mono tabular-nums">{p === null ? "—" : money(p / d.sell, "USD")}</span>
                </li>
              ))}
          </ul>
          <p className="text-[13px] text-text-muted">El tarjeta y el mayorista no se compran: no están en esta lista.</p>
        </Card>
      </div>
    </div>
  );
}
