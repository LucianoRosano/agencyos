"use client";

import { CURRENCIES, FUTURES, FX_PAIRS } from "@agencyos/core/trading/instruments";
import { type SizingResult, sizeCrypto, sizeForex, sizeFuture } from "@agencyos/core/trading/sizing";
import { Field, Input, Select } from "@agencyos/ui";
import { useId, useMemo, useState } from "react";
import { fmtNum } from "./fmt";

type Market = "forex" | "future" | "crypto";
const num = (s: string) => {
  const v = Number(s.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(v) ? v : Number.NaN;
};
/** Precios: el punto puede ser decimal (1.0850) — solo se cambia la coma por punto. */
const price = (s: string) => {
  const v = Number(s.trim().replace(",", "."));
  return Number.isFinite(v) && s.trim() !== "" ? v : Number.NaN;
};

/**
 * Calculadora de tamaño de posición. Forex con lotes, pips y conversión a la moneda de la cuenta; futuros con el
 * tick y el multiplicador reales de cada contrato; cripto por unidades. Redondea siempre hacia abajo.
 */
export function SizingCalculator({ defaultRiskPct, maxContracts }: { defaultRiskPct: number | null; maxContracts: number | null }) {
  const uid = useId();
  const [market, setMarket] = useState<Market>("forex");
  const [balance, setBalance] = useState("10000");
  const [riskPct, setRiskPct] = useState(String(defaultRiskPct ?? 1).replace(".", ","));
  const [entry, setEntry] = useState("");
  const [stop, setStop] = useState("");
  const [target, setTarget] = useState("");
  const [pair, setPair] = useState("EURUSD");
  const [account, setAccount] = useState("USD");
  const [conv, setConv] = useState("");
  const [commission, setCommission] = useState("");
  const [root, setRoot] = useState("MES");
  const [slipTicks, setSlipTicks] = useState("1");
  const [feePct, setFeePct] = useState("0,1");

  const r: SizingResult | null = useMemo(() => {
    const base = { balance: num(balance), riskPct: num(riskPct), entry: price(entry), stop: price(stop), target: target ? price(target) : null };
    if (!entry || !stop) return null;
    if (market === "forex")
      return sizeForex({ ...base, pair, account, quoteToAccount: conv ? price(conv) : null, commissionPerLot: commission ? num(commission) : 0 });
    if (market === "future")
      return sizeFuture({
        ...base,
        root,
        commissionPerContract: commission ? num(commission) : 0,
        slippageTicks: slipTicks ? num(slipTicks) : 0,
        maxContracts,
      });
    return sizeCrypto({ ...base, feePct: feePct ? num(feePct) : 0 });
  }, [market, balance, riskPct, entry, stop, target, pair, account, conv, commission, root, slipTicks, feePct, maxContracts]);

  const fp = FX_PAIRS.find((p) => p.symbol === pair);
  const needsConv = market === "forex" && fp && account !== fp.quote && account !== fp.base;
  const spec = FUTURES.find((f) => f.root === root);
  const id = (k: string) => `${uid}-${k}`;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Mercado" name={id("m")}>
          <Select id={id("m")} value={market} onChange={(e) => setMarket(e.target.value as Market)}>
            <option value="forex">Forex</option>
            <option value="future">Futuros</option>
            <option value="crypto">Cripto (contado)</option>
          </Select>
        </Field>
        {market === "forex" ? (
          <Field label="Par" name={id("p")}>
            <Select id={id("p")} value={pair} onChange={(e) => setPair(e.target.value)}>
              {FX_PAIRS.map((p) => (
                <option key={p.symbol} value={p.symbol}>
                  {p.base}/{p.quote}
                </option>
              ))}
            </Select>
          </Field>
        ) : market === "future" ? (
          <Field label="Contrato" name={id("r")}>
            <Select id={id("r")} value={root} onChange={(e) => setRoot(e.target.value)}>
              {FUTURES.map((f) => (
                <option key={f.root} value={f.root}>
                  {f.root} · {f.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : (
          <div />
        )}
        <Field label="Capital de la cuenta" name={id("b")}>
          <Input id={id("b")} inputMode="decimal" value={balance} onChange={(e) => setBalance(e.target.value)} />
        </Field>
        <Field label="Riesgo por operación (%)" name={id("rp")}>
          <Input id={id("rp")} inputMode="decimal" value={riskPct} onChange={(e) => setRiskPct(e.target.value)} />
        </Field>
        <Field label="Precio de entrada" name={id("e")}>
          <Input id={id("e")} inputMode="decimal" value={entry} onChange={(e) => setEntry(e.target.value)} />
        </Field>
        <Field label="Stop" name={id("s")}>
          <Input id={id("s")} inputMode="decimal" value={stop} onChange={(e) => setStop(e.target.value)} />
        </Field>
        <Field label="Objetivo (opcional)" name={id("t")}>
          <Input id={id("t")} inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} />
        </Field>
        {market === "forex" ? (
          <>
            <Field label="Moneda de la cuenta" name={id("a")}>
              <Select id={id("a")} value={account} onChange={(e) => setAccount(e.target.value)}>
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </Field>
            {needsConv ? (
              <Field label={`1 ${fp?.quote} en ${account}`} name={id("c")} hint="Tipo de cambio para pasar el valor del pip a tu moneda.">
                <Input id={id("c")} inputMode="decimal" value={conv} onChange={(e) => setConv(e.target.value)} />
              </Field>
            ) : null}
            <Field label="Comisión por lote, ida y vuelta" name={id("co")}>
              <Input id={id("co")} inputMode="decimal" value={commission} onChange={(e) => setCommission(e.target.value)} />
            </Field>
          </>
        ) : market === "future" ? (
          <>
            <Field label="Comisión por contrato, ida y vuelta (USD)" name={id("co")}>
              <Input id={id("co")} inputMode="decimal" value={commission} onChange={(e) => setCommission(e.target.value)} />
            </Field>
            <Field label="Deslizamiento estimado (ticks)" name={id("sl")}>
              <Input id={id("sl")} inputMode="decimal" value={slipTicks} onChange={(e) => setSlipTicks(e.target.value)} />
            </Field>
          </>
        ) : (
          <Field label="Comisión por lado (%)" name={id("f")}>
            <Input id={id("f")} inputMode="decimal" value={feePct} onChange={(e) => setFeePct(e.target.value)} />
          </Field>
        )}
      </div>

      <div className="rounded-[var(--radius-card)] border border-border bg-surface-2 p-4" aria-live="polite">
        {market === "future" && spec ? (
          <p className="mb-3 text-[12px] text-text-muted">
            {spec.root}: {spec.size}. Tick {spec.tick} = USD {fmtNum(spec.tickValue, 2)} · punto = USD {fmtNum(spec.pointValue, 2)} · {spec.exchange}
          </p>
        ) : null}
        {!r ? (
          <p className="text-sm text-text-muted">Cargá entrada y stop para calcular.</p>
        ) : !r.ok ? (
          <p className="text-sm text-danger">{r.problem}</p>
        ) : (
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            <div className="col-span-2">
              <dt className="text-text-muted">Tamaño</dt>
              <dd className="font-mono text-2xl tabular-nums text-text">
                {fmtNum(r.qty, r.unit === "contratos" ? 0 : r.unit === "lotes" ? 2 : 6)} {r.unit}
              </dd>
            </div>
            <div>
              <dt className="text-text-muted">Riesgo permitido</dt>
              <dd className="font-mono tabular-nums">{fmtNum(r.riskBudget)}</dd>
            </div>
            <div>
              <dt className="text-text-muted">Riesgo real (con costos)</dt>
              <dd className="font-mono tabular-nums">
                {fmtNum(r.risk)} ({fmtNum(r.riskPct, 2)} %)
              </dd>
            </div>
            <div>
              <dt className="text-text-muted">Distancia al stop</dt>
              <dd className="font-mono tabular-nums">
                {fmtNum(r.stopSteps, r.stepLabel === "precio" ? 4 : 1)} {r.stepLabel}
              </dd>
            </div>
            <div>
              <dt className="text-text-muted">Valor por {r.stepLabel === "ticks" ? "tick" : r.stepLabel === "pips" ? "pip" : "unidad"}</dt>
              <dd className="font-mono tabular-nums">{fmtNum(r.stepValue)}</dd>
            </div>
            <div>
              <dt className="text-text-muted">Ganancia potencial</dt>
              <dd className="font-mono tabular-nums">{fmtNum(r.reward)}</dd>
            </div>
            <div>
              <dt className="text-text-muted">Riesgo/beneficio</dt>
              <dd className="font-mono tabular-nums">{r.rr == null ? "—" : `1 : ${fmtNum(r.rr, 2)}`}</dd>
            </div>
            {r.notes.length ? (
              <ul className="col-span-2 list-disc pl-4 text-[12px] text-text-muted">
                {r.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            ) : null}
          </dl>
        )}
      </div>
    </div>
  );
}
