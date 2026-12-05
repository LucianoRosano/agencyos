import "server-only";
import { formatPct, SIGNAL_LABEL, type SignalLevel, THERMO_LABEL, type Thermometer } from "@agencyos/core";
import { Badge, Card, Gauge, Sparkline } from "@agencyos/ui";
import Link from "next/link";
import type { ReactNode } from "react";

/** Fracción (0,123) → «+12,3 %». */
export const pctF = (f: number | null | undefined, decimals = 1) =>
  f === null || f === undefined || !Number.isFinite(f) ? "—" : formatPct(f * 100, { sign: true, decimals });

const nf = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2, minimumFractionDigits: 2 });
const nf0 = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });

/** Precio con su unidad: «US$ 231,50», «$ 4.795», «18,40 pts», «4,21 %». */
export function priceOf(v: number | null | undefined, unit: string) {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  const n = Math.abs(v) >= 10_000 ? nf0.format(v) : nf.format(v);
  if (unit === "USD" || unit === "USD CCL") return `US$ ${n}`;
  if (unit === "ARS") return `$ ${n}`;
  if (unit === "%") return `${nf.format(v)} %`;
  return `${n} pts`;
}

export const toneOf = (f: number | null | undefined) =>
  f === null || f === undefined || Math.abs(f) < 0.0005 ? "text-text-muted" : f > 0 ? "text-success" : "text-danger";

/** Variación con signo (el color acompaña al signo, no lo reemplaza). */
export function Pct({ f, label }: { f: number | null | undefined; label?: string }) {
  return (
    <span className={`whitespace-nowrap font-mono tabular-nums ${toneOf(f)}`}>
      {pctF(f)}
      {label ? <span className="sr-only"> {label}</span> : null}
    </span>
  );
}

const LEVEL_TONE: Record<SignalLevel, "success" | "warning" | "danger" | "neutral"> = {
  muy_alcista: "success",
  alcista: "success",
  neutral: "neutral",
  bajista: "warning",
  muy_bajista: "danger",
  sin_datos: "neutral",
};
const LEVEL_COLOR: Record<SignalLevel, string> = {
  muy_alcista: "var(--success)",
  alcista: "color-mix(in oklab, var(--success) 70%, var(--text-faint))",
  neutral: "var(--text-faint)",
  bajista: "var(--warning)",
  muy_bajista: "var(--danger)",
  sin_datos: "var(--border)",
};

/** Señal del indicador: nivel en palabras + puntaje de 0 a 100 con una barrita. */
export function SignalBadge({ level, score, compact }: { level: SignalLevel; score: number | null; compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      <Badge tone={LEVEL_TONE[level]}>{SIGNAL_LABEL[level]}</Badge>
      {score !== null ? (
        <span className="inline-flex items-center gap-1.5">
          {compact ? null : (
            <span aria-hidden className="relative h-1.5 w-12 overflow-hidden rounded-full bg-surface-3">
              <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${score}%`, background: LEVEL_COLOR[level] }} />
            </span>
          )}
          <span className="font-mono text-[12px] tabular-nums text-text-muted">
            {Math.round(score)}
            <span className="sr-only"> de 100</span>
          </span>
        </span>
      ) : null}
    </span>
  );
}

const THERMO_TONE: Record<string, string> = {
  miedo_extremo: "text-danger",
  miedo: "text-warning",
  neutral: "text-text-muted",
  codicia: "text-success",
  codicia_extrema: "text-success",
  sin_datos: "text-text-faint",
};

/** Tarjeta de un termómetro (Argentina, EE. UU.): medidor, lectura y de qué está hecho. */
export function ThermoCard({ title, t, foot }: { title: string; t: Thermometer; foot?: ReactNode }) {
  return (
    <Card className="flex min-w-0 flex-col gap-3 p-4 md:p-5">
      <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-text-muted">{title}</p>
      <Gauge value={t.score} caption={THERMO_LABEL[t.level]} label={`Termómetro de ${title}`} />
      <p className="text-[14px] leading-relaxed text-text-muted">{t.reading}</p>
      {t.parts.length ? (
        <details className="text-[13px]">
          <summary className="inline-flex min-h-11 cursor-pointer items-center text-accent hover:underline md:min-h-0">De qué está hecho</summary>
          <ul className="mt-2 flex flex-col gap-2.5">
            {t.parts.map((p) => (
              <li key={p.key} className="flex flex-col gap-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-medium text-text">{p.label}</span>
                  <span
                    className={`font-mono tabular-nums ${THERMO_TONE[p.value < 25 ? "miedo_extremo" : p.value < 45 ? "miedo" : p.value <= 55 ? "neutral" : "codicia"]}`}
                  >
                    {p.value}
                  </span>
                </div>
                <span className="text-text-muted">{p.text}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {foot}
    </Card>
  );
}

/** Tarjeta de una referencia del mercado (índice, cripto, oro…). */
export function RefCard({
  r,
  href,
}: {
  r: { key: string; label: string; unit: string; price: number; d1: number | null; m1: number | null; ytd: number | null; y1: number | null; spark: number[] };
  href?: string;
}) {
  const body = (
    <>
      <p className="truncate font-mono text-[11px] uppercase tracking-[0.04em] text-text-muted">{r.label}</p>
      <p className="text-[18px] font-semibold leading-tight tabular-nums md:text-[20px]">{priceOf(r.price, r.unit)}</p>
      <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] text-text-muted">
        <span>
          Hoy <Pct f={r.d1} />
        </span>
        <span>
          1 año <Pct f={r.y1} />
        </span>
      </p>
      {r.spark.length > 5 ? (
        <Sparkline
          values={r.spark.map((v) => v - Math.min(...r.spark))}
          className="h-7 w-full"
          color={(r.spark.at(-1) ?? 0) >= (r.spark[0] ?? 0) ? "var(--success)" : "var(--danger)"}
        />
      ) : null}
    </>
  );
  const cls = "flex min-w-0 flex-col gap-1.5 rounded-[var(--radius-card)] border border-border bg-surface p-3 md:p-4";
  return href ? (
    <Link href={href} className={`${cls} transition-colors hover:border-border-strong focus-visible:outline-2 focus-visible:outline-accent`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/** Fondo de una celda del mapa de calor según la variación (verde sube, rojo baja; el número siempre se muestra). */
export function heatBg(f: number | null | undefined, scale = 0.1) {
  if (f === null || f === undefined || !Number.isFinite(f)) return "var(--surface-2)";
  const k = Math.min(1, Math.abs(f) / scale);
  const pct = Math.round(6 + k * 22);
  return `color-mix(in oklab, ${f >= 0 ? "var(--success)" : "var(--danger)"} ${pct}%, var(--surface))`;
}

/** Celda del mapa de calor (con enlace a la ficha). */
export function HeatTile({ href, title, sub, f, extra }: { href?: string; title: string; sub?: string; f: number | null; extra?: ReactNode }) {
  const body = (
    <>
      <span className="truncate text-[13px] font-semibold text-text">{title}</span>
      {sub ? <span className="truncate text-[11px] text-text">{sub}</span> : null}
      <span className="font-mono text-[13px] font-medium tabular-nums text-text">{pctF(f)}</span>
      {extra}
    </>
  );
  const cls = "flex min-h-[4.5rem] min-w-0 flex-col justify-between gap-0.5 rounded-[10px] border border-border/60 p-2.5";
  return href ? (
    <Link href={href} className={`${cls} hover:border-border-strong focus-visible:outline-2 focus-visible:outline-accent`} style={{ background: heatBg(f) }}>
      {body}
    </Link>
  ) : (
    <div className={cls} style={{ background: heatBg(f) }}>
      {body}
    </div>
  );
}

export function MarketChip({ href, active, children }: { href: string; active?: boolean; children: ReactNode }) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={active ? "page" : undefined}
      className={`inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-full border px-3 text-[13px] md:min-h-8 ${
        active ? "border-accent bg-accent-soft text-accent" : "border-border bg-surface text-text hover:border-border-strong"
      }`}
    >
      {children}
    </Link>
  );
}

/** Pie con fuentes y advertencia (siempre visible donde hay señales o números del mercado). */
export function MarketFootnote({ day }: { day?: string | null }) {
  return (
    <p className="mt-6 text-[12px] leading-relaxed text-text-faint">
      {day ? `Datos al ${day.split("-").reverse().join("/")}. ` : ""}
      Fuentes públicas y gratuitas: data912 (acciones argentinas y de EE. UU.), Yahoo Finance (VIX, tasa a 10 años, ETFs y dividendos), CoinGecko (cripto) y
      alternative.me (miedo y codicia cripto). El indicador y el termómetro son análisis técnico explicado: miran el precio pasado, no saben el futuro y no son
      una recomendación de compra o venta. Las acciones argentinas se miden en dólares (al contado con liqui) para que la inflación no las haga parecer
      alcistas.
    </p>
  );
}

export const studyHref = (key: string, assetId?: string | null) => {
  if (assetId) return `/inversiones/estudiar?activo=${assetId}`;
  const t = key.replace(/^(ar|us|cg):/, "");
  if (key.startsWith("ar:")) return `/inversiones/estudiar?tipo=stock_ar&simbolo=${t}`;
  if (key.startsWith("us:")) return `/inversiones/estudiar?tipo=stock_us&simbolo=${t}`;
  if (key.startsWith("cg:")) return `/inversiones/estudiar?tipo=crypto&simbolo=${t}`;
  return null;
};

export const detailHref = (key: string) => `/inversiones/mercado/${encodeURIComponent(key)}`;
