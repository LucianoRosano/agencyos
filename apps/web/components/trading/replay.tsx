"use client";

import { TF_LABEL, type TfKey } from "@agencyos/core/trading/candles";
import { Button, Field, Input, Select, Textarea } from "@agencyos/ui";
import { FastForward, Flag, Pause, Play, SkipBack, StepForward, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { closeReplayPositionAction, finishReplayAction, placeReplayOrderAction, startReplayAction, stepReplayAction } from "@/app/(app)/trading/actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { CheckField, TextField } from "@/components/fields";
import { useAction } from "@/components/use-action";
import { toast } from "@/lib/toast";
import { fmtAt, fmtNum } from "./fmt";
import { type ChartCandle, type ChartMarker, type ChartPriceLine, PriceChart } from "./price-chart";

export type ReplayInstrument = { key: string; label: string; group: string; tfs: TfKey[] };
export type ReplayChallenge = { key: string; name: string; level: string; tfs: string[] };

/** Formulario para empezar un repaso. */
export function StartReplayForm({
  instruments,
  challenges,
  defaultChallenge,
}: {
  instruments: ReplayInstrument[];
  challenges: ReplayChallenge[];
  defaultChallenge?: string;
}) {
  const [key, setKey] = useState(instruments[0]?.key ?? "");
  const inst = instruments.find((i) => i.key === key);
  const groups = [...new Set(instruments.map((i) => i.group))];
  return (
    <ActionForm
      action={startReplayAction}
      successMessage="Repaso listo"
      redirectTo={(d) => `/trading/repaso/${(d as { id: string }).id}`}
      className="grid gap-3 sm:grid-cols-2"
    >
      <Field label="Activo" name="replay-instrument">
        <Select id="replay-instrument" name="instrument" value={key} onChange={(e) => setKey(e.target.value)} required>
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
      <Field label="Temporalidad" name="replay-tf">
        <Select id="replay-tf" name="tf" key={key} defaultValue={inst?.tfs.includes("1h") ? "1h" : inst?.tfs[0]} required>
          {(inst?.tfs ?? []).map((t) => (
            <option key={t} value={t}>
              {TF_LABEL[t]}
            </option>
          ))}
        </Select>
      </Field>
      <TextField
        id="replay-start"
        label="Desde (hora de Argentina)"
        name="start"
        type="datetime-local"
        required
        hint="Ves hasta ese momento; lo que pasó después queda oculto."
      />
      <TextField id="replay-capital" label="Capital ficticio (USD)" name="capital" inputMode="decimal" defaultValue="10000" />
      <Field label="Desafío (opcional)" name="replay-challenge" className="sm:col-span-2">
        <Select id="replay-challenge" name="challenge" defaultValue={defaultChallenge ?? ""}>
          <option value="">Práctica libre</option>
          {challenges.map((c) => (
            <option key={c.key} value={c.key}>
              {c.name} · {c.level}
            </option>
          ))}
        </Select>
      </Field>
      <div className="sm:col-span-2">
        <input type="hidden" name="allowBack" value="false" />
        <CheckField label="Permitir volver atrás (solo hasta antes de tu última operación)" name="allowBack" />
      </div>
      <div className="sm:col-span-2">
        <SubmitButton>Empezar repaso</SubmitButton>
      </div>
    </ActionForm>
  );
}

export type ReplayTrade = {
  id: string;
  side: "long" | "short";
  openedAt: number;
  closedAt: number | null;
  entry: number;
  exit: number | null;
  stop: number | null;
  target: number | null;
  qty: number;
  pnl: number | null;
  r: number | null;
  status: string;
};

type OrderOut = { status: string; reasons: string[]; warnings: string[] };

const SPEEDS = [
  { ms: 2000, label: "Lenta (2 s por vela)" },
  { ms: 1000, label: "Normal (1 s)" },
  { ms: 400, label: "Rápida (0,4 s)" },
];

/** Reproductor: el gráfico solo recibe velas hasta el cursor (el servidor no manda nada posterior). */
export function ReplayPlayer({
  id,
  label,
  tf,
  candles,
  decimals,
  hasVolume,
  hasRange,
  trades,
  pendingOrders,
  allowBack,
  left,
  done,
}: {
  id: string;
  label: string;
  tf: TfKey;
  candles: ChartCandle[];
  decimals: number;
  hasVolume: boolean;
  hasRange: boolean;
  trades: ReplayTrade[];
  pendingOrders: { id: string; side: string; type: string; qty: number; price: number | null }[];
  allowBack: boolean;
  left: number;
  done: boolean;
}) {
  const router = useRouter();
  const { exec, pending } = useAction();
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1000);
  const busy = useRef(false);
  const [clientOrderId, setClientOrderId] = useState(() => crypto.randomUUID());
  const [type, setType] = useState("market");
  const [last, setLast] = useState<OrderOut | null>(null);

  useEffect(() => {
    if (!playing || done) return;
    const h = setInterval(async () => {
      if (busy.current) return;
      busy.current = true;
      const r = await stepReplayAction(id, 1);
      busy.current = false;
      if (!r.ok) {
        setPlaying(false);
        toast.error(r.error.message);
        return;
      }
      router.refresh();
    }, speed);
    return () => clearInterval(h);
  }, [playing, speed, id, done, router]);

  useEffect(() => {
    if (left <= 0) setPlaying(false);
  }, [left]);

  const step = (n: number) => exec(() => stepReplayAction(id, n));
  const open = trades.filter((t) => t.status === "abierta");
  const markers = useMemo<ChartMarker[]>(() => {
    const m: ChartMarker[] = [];
    for (const t of trades) {
      m.push({
        t: t.openedAt,
        position: t.side === "long" ? "belowBar" : "aboveBar",
        color: t.side === "long" ? "#2e9d6a" : "#c2453d",
        shape: t.side === "long" ? "arrowUp" : "arrowDown",
        text: t.side === "long" ? "Compra" : "Venta",
      });
      if (t.closedAt != null)
        m.push({
          t: t.closedAt,
          position: "inBar",
          color: "#8a8f98",
          shape: "circle",
          text: t.pnl == null ? "Cierre" : `${t.pnl > 0 ? "+" : ""}${fmtNum(t.pnl)}`,
        });
    }
    return m.sort((a, b) => a.t - b.t);
  }, [trades]);
  const priceLines = useMemo<ChartPriceLine[]>(() => {
    const l: ChartPriceLine[] = [];
    for (const t of open) {
      l.push({ price: t.entry, color: "#3B6E8F", title: "Entrada" });
      if (t.stop != null) l.push({ price: t.stop, color: "#c2453d", title: "Stop", dashed: true });
      if (t.target != null) l.push({ price: t.target, color: "#2e9d6a", title: "Objetivo", dashed: true });
    }
    return l;
  }, [open]);
  const lastCandle = candles[candles.length - 1];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2 text-[13px] text-text-muted">
        <span className="font-medium text-text">
          {label} · {TF_LABEL[tf]}
        </span>
        <span>Momento simulado: {lastCandle ? fmtAt(lastCandle.t) : "—"}</span>
        <span>Último cierre visto: {lastCandle ? fmtNum(lastCandle.c, decimals) : "—"}</span>
        <span>Quedan {fmtNum(left, 0)} velas ocultas</span>
      </div>
      <div className="h-[340px] overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface md:h-[460px]">
        <PriceChart
          candles={candles}
          tf={tf}
          decimals={decimals}
          hasVolume={hasVolume}
          style={hasRange ? "velas" : "linea"}
          markers={markers}
          priceLines={priceLines}
          ariaLabel={`Repaso de ${label}: velas hasta el momento simulado`}
          className="h-full w-full"
        />
      </div>
      {!done ? (
        <div className="flex flex-wrap items-center gap-2">
          {allowBack ? (
            <Button variant="secondary" onClick={() => step(-1)} disabled={pending || playing} aria-label="Volver una vela">
              <SkipBack aria-hidden /> Atrás
            </Button>
          ) : null}
          <Button variant="secondary" onClick={() => step(1)} disabled={pending || playing || left <= 0}>
            <StepForward aria-hidden /> +1 vela
          </Button>
          <Button variant="secondary" onClick={() => step(5)} disabled={pending || playing || left <= 0}>
            +5
          </Button>
          <Button variant="secondary" onClick={() => step(20)} disabled={pending || playing || left <= 0}>
            <FastForward aria-hidden /> +20
          </Button>
          <Button variant="primary" onClick={() => setPlaying((p) => !p)} disabled={left <= 0} aria-pressed={playing}>
            {playing ? <Pause aria-hidden /> : <Play aria-hidden />} {playing ? "Pausar" : "Reproducir"}
          </Button>
          <label htmlFor="replay-speed" className="sr-only">
            Velocidad
          </label>
          <Select id="replay-speed" value={String(speed)} onChange={(e) => setSpeed(Number(e.target.value))} className="w-auto">
            {SPEEDS.map((s) => (
              <option key={s.ms} value={s.ms}>
                {s.label}
              </option>
            ))}
          </Select>
          <Button
            variant="ghost"
            className="ml-auto"
            disabled={pending}
            onClick={() => {
              if (!confirm("¿Terminar el repaso? Lo abierto se cierra al último precio visto y se evalúa el desafío.")) return;
              setPlaying(false);
              exec(() => finishReplayAction(id), { success: "Repaso terminado" });
            }}
          >
            <Flag aria-hidden /> Terminar y evaluar
          </Button>
        </div>
      ) : null}

      {!done ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <section aria-labelledby="replay-ticket" className="rounded-[var(--radius-card)] border border-border bg-surface p-4">
            <h2 id="replay-ticket" className="mb-3 text-sm font-semibold text-text">
              Orden simulada
            </h2>
            <ActionForm
              action={async (prev, fd) => {
                const r = await placeReplayOrderAction(id, prev, fd);
                if (r.ok) {
                  const o = r.data as OrderOut;
                  setLast(o);
                  setClientOrderId(crypto.randomUUID());
                  if (o.status === "rechazada") toast.error(`Orden rechazada: ${o.reasons.join(" ")}`);
                }
                return r;
              }}
              successMessage={(d) => {
                const s = (d as OrderOut).status;
                if (s === "ejecutada") return "Orden ejecutada";
                if (s === "pendiente") return type === "market" ? "Entra a la apertura de la vela siguiente: avanzá para verla" : "Orden pendiente";
                return s === "duplicada" ? "Esa orden ya se había enviado" : "";
              }}
              className="grid gap-3 sm:grid-cols-2"
            >
              <input type="hidden" name="clientOrderId" value={clientOrderId} />
              <Field label="Dirección" name="rp-side">
                <Select id="rp-side" name="side" defaultValue="long">
                  <option value="long">Compra (largo)</option>
                  <option value="short">Venta (corto)</option>
                </Select>
              </Field>
              <Field label="Tipo" name="rp-type">
                <Select id="rp-type" name="type" value={type} onChange={(e) => setType(e.target.value)}>
                  <option value="market">A mercado</option>
                  <option value="limit">Límite</option>
                  <option value="stop">Stop (entrada)</option>
                </Select>
              </Field>
              <TextField id="rp-qty" label="Cantidad" name="qty" inputMode="decimal" required hint="Lotes, contratos o unidades según el activo." />
              {type !== "market" ? (
                <TextField id="rp-price" label="Precio de la orden" name="price" inputMode="decimal" required />
              ) : (
                <div className="hidden sm:block" />
              )}
              <TextField id="rp-stop" label="Stop loss" name="stop" inputMode="decimal" />
              <TextField id="rp-target" label="Take profit" name="target" inputMode="decimal" />
              <Field label="¿Qué estoy viendo y qué invalidaría la idea?" name="rp-reason" className="sm:col-span-2">
                <Textarea id="rp-reason" name="entryReason" rows={2} maxLength={1000} />
              </Field>
              <Field label="Confianza (1 a 5, opcional)" name="rp-confidence">
                <Input id="rp-confidence" name="confidence" type="number" min={1} max={5} inputMode="numeric" />
              </Field>
              <div className="self-end">
                <input type="hidden" name="planFollowed" value="" />
                <CheckField label="Sigo mi plan" name="planFollowed" />
              </div>
              <div className="sm:col-span-2">
                <SubmitButton>Enviar orden</SubmitButton>
              </div>
              {last && (last.reasons.length || last.warnings.length) ? (
                <div className="rounded-[var(--radius-control)] border border-border bg-surface-2 p-3 text-[13px] sm:col-span-2" aria-live="polite">
                  {last.reasons.map((r) => (
                    <p key={r} className="text-danger">
                      {r}
                    </p>
                  ))}
                  {last.warnings.map((w) => (
                    <p key={w} className="text-warning">
                      {w}
                    </p>
                  ))}
                </div>
              ) : null}
            </ActionForm>
          </section>
          <section aria-labelledby="replay-open" className="rounded-[var(--radius-card)] border border-border bg-surface p-4">
            <h2 id="replay-open" className="mb-3 text-sm font-semibold text-text">
              Posiciones y órdenes
            </h2>
            {open.length || pendingOrders.length ? (
              <ul className="flex flex-col gap-2">
                {open.map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center gap-2 rounded-[var(--radius-control)] border border-border p-2 text-[13px]">
                    <span className="font-medium text-text">{t.side === "long" ? "Compra" : "Venta"}</span>
                    <span className="font-mono tabular-nums">
                      {fmtNum(t.qty, 2)} @ {fmtNum(t.entry, decimals)}
                    </span>
                    <span className="text-text-muted">
                      Stop {t.stop == null ? "—" : fmtNum(t.stop, decimals)} · Objetivo {t.target == null ? "—" : fmtNum(t.target, decimals)}
                    </span>
                    <Button
                      variant="ghost"
                      className="ml-auto"
                      disabled={pending}
                      onClick={() => exec(() => closeReplayPositionAction(id, t.id), { success: "Cerrada a la apertura de la vela siguiente" })}
                    >
                      <X aria-hidden /> Cerrar
                    </Button>
                  </li>
                ))}
                {pendingOrders.map((o) => (
                  <li
                    key={o.id}
                    className="flex flex-wrap items-center gap-2 rounded-[var(--radius-control)] border border-dashed border-border p-2 text-[13px] text-text-muted"
                  >
                    Pendiente: {o.side === "long" ? "compra" : "venta"} {o.type === "limit" ? "límite" : "stop"} {fmtNum(o.qty, 2)} a{" "}
                    {o.price == null ? "—" : fmtNum(o.price, decimals)}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-text-muted">Sin posiciones abiertas ni órdenes pendientes.</p>
            )}
            <p className="mt-3 text-[12px] text-text-muted">
              Las órdenes a mercado entran a la apertura de la vela siguiente, con los costos de la cuenta. Los stops y objetivos se revisan vela por vela
              mientras avanzás.
            </p>
          </section>
        </div>
      ) : null}
    </div>
  );
}
