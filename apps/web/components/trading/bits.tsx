import { MARKET_STATE_LABEL } from "@agencyos/core/trading/sessions";
import type { Quote } from "@agencyos/modules/trading/queries";
import { Badge, cn } from "@agencyos/ui";
import Link from "next/link";
import type { ReactNode } from "react";
import { fmtAt, fmtCompact, fmtDayUtc, fmtNum, fmtPctF, providerLabel, toneF } from "./fmt";

/** Enlace para abrir un activo en el terminal. */
export const terminalHref = (key: string, tf?: string) => `/trading/terminal?k=${encodeURIComponent(key)}${tf ? `&tf=${tf}` : ""}`;

/** Momento de un dato: las series diarias se muestran con su día (UTC); el resto con hora de Argentina. */
export function quoteWhen(q: Pick<Quote, "at" | "provider">) {
  if (q.at == null) return "—";
  return q.provider === "frankfurter" || q.provider === "fred" ? fmtDayUtc(q.at) : fmtAt(q.at);
}

/**
 * Tabla de cotizaciones: cada fila con su proveedor, tipo de precio y fecha. En el celular se apila en tarjetas.
 * Nunca se muestra un precio sin decir de dónde sale.
 */
export function QuoteTable({ quotes, empty, showSpread = false }: { quotes: Quote[]; empty: ReactNode; showSpread?: boolean }) {
  if (!quotes.length) return <>{empty}</>;
  return (
    <ul className="flex flex-col divide-y divide-border">
      {quotes.map((q) => (
        <li key={q.key} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-2">
          <Link href={terminalHref(q.key)} className="min-w-0 flex-1 truncate text-sm font-medium text-text hover:underline">
            {q.label}
          </Link>
          <span className="font-mono text-sm tabular-nums text-text">{fmtNum(q.last, q.decimals)}</span>
          <span className={cn("w-20 text-right font-mono text-[13px] tabular-nums", toneF(q.changePct))} title={`Variación contra ${q.changeBasis}`}>
            {fmtPctF(q.changePct)}
          </span>
          <span className="w-full text-[11px] text-text-muted">
            {providerLabel(q.provider)} · {q.delay} · {quoteWhen(q)}
            {q.state ? ` · ${MARKET_STATE_LABEL[q.state]}` : ""}
            {showSpread && q.spread != null ? ` · spread ${fmtNum(q.spread, q.decimals)}` : ""}
            {q.volume != null ? ` · vol. ${fmtCompact(q.volume)}` : ""}
            {q.error ? " · " : ""}
            {q.error ? <span className="text-danger">sin datos: {q.error}</span> : null}
            {q.stale && !q.error ? " · sin datos nuevos" : ""}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Número con signo y color (para resultados en dinero). */
export function Money({ v, decimals = 2, className }: { v: number | null | undefined; decimals?: number; className?: string }) {
  return <span className={cn("font-mono tabular-nums", toneF(v ?? null), className)}>{v == null ? "—" : `${v > 0 ? "+" : ""}${fmtNum(v, decimals)}`}</span>;
}

/** Etiqueta de qué es simulado y qué es real: nunca se mezclan. */
export function SourceBadge({ source }: { source: string }) {
  if (source === "manual") return <Badge tone="warning">Real (cargada a mano)</Badge>;
  if (source === "replay") return <Badge tone="info">Repaso histórico</Badge>;
  return <Badge tone="neutral">Papel (simulada)</Badge>;
}

/** Fila «dato: valor» compacta. */
export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="text-[12px] text-text-muted">{label}</span>
      <span className="font-mono text-[15px] tabular-nums text-text">{value}</span>
      {hint ? <span className="text-[11px] text-text-faint">{hint}</span> : null}
    </div>
  );
}

export const SIDE_LABEL_SHORT: Record<string, string> = { long: "Compra", short: "Venta" };

/** Barras con signo (ganancia en verde, pérdida en rojo), escaladas por el valor absoluto. */
export function SignedBars({ data }: { data: { label: string; value: number; display: string }[] }) {
  const max = Math.max(1e-9, ...data.map((d) => Math.abs(d.value)));
  return (
    <ul className="flex flex-col gap-2.5">
      {data.map((d) => (
        <li key={d.label} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 text-[13px]">
          <span className="truncate text-text-muted">{d.label}</span>
          <span className="h-2 overflow-hidden rounded-full bg-surface-3">
            <span
              className={`block h-full rounded-full ${d.value >= 0 ? "bg-success" : "bg-danger"}`}
              style={{ width: `${(Math.abs(d.value) / max) * 100}%` }}
            />
          </span>
          <span className="font-mono tabular-nums text-text">{d.display}</span>
        </li>
      ))}
    </ul>
  );
}

export const STRATEGY_STATUS_LABEL: Record<string, string> = { borrador: "Borrador", en_prueba: "En prueba", validada: "Validada", descartada: "Descartada" };
export const STRATEGY_STATUS_TONE: Record<string, "neutral" | "info" | "success" | "danger"> = {
  borrador: "neutral",
  en_prueba: "info",
  validada: "success",
  descartada: "danger",
};
