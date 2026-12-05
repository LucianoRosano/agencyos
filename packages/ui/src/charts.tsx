/** Gráficos SVG propios, sin dependencias (docs/03). Siempre con alternativa textual. */
import { useId } from "react";
import { cn } from "./lib/cn";

/**
 * Barras pareadas por período (p. ej. ingresos vs. gastos). HTML/CSS en vez de un SVG escalado: las etiquetas quedan
 * siempre en cifras tabulares de 11 px y las barras con ancho máximo fijo, sin importar el ancho del bloque.
 */
export function BarPairs({
  data,
  className,
  labels = ["Ingresos", "Gastos"],
}: {
  data: { label: string; a: number; b: number }[];
  className?: string;
  labels?: [string, string];
}) {
  const max = Math.max(1, ...data.flatMap((d) => [d.a, d.b]));
  const pct = (v: number) => (v > 0 ? `max(2px, ${(v / max) * 100}%)` : "0");
  return (
    <figure className={cn("w-full", className)}>
      <div
        role="img"
        aria-label={`${labels[0]} y ${labels[1]} por período`}
        className="grid gap-x-1.5"
        style={{ gridTemplateColumns: `repeat(${Math.max(1, data.length)}, minmax(0, 1fr))` }}
      >
        {data.map((d) => (
          <div key={d.label} className="flex min-w-0 flex-col items-center gap-2">
            <div className="flex h-24 w-full items-end justify-center gap-[3px] border-b border-border md:h-28">
              <span className="bar-up block w-full max-w-4 rounded-t-[3px] bg-success/85" style={{ height: pct(d.a) }} />
              <span className="bar-up block w-full max-w-4 rounded-t-[3px] bg-accent/75" style={{ height: pct(d.b) }} />
            </div>
            <span className="truncate font-mono text-[11px] uppercase tracking-[0.08em] text-text-faint">{d.label}</span>
          </div>
        ))}
      </div>
      <figcaption className="sr-only">{data.map((d) => `${d.label}: ${labels[0]} ${d.a}, ${labels[1]} ${d.b}`).join(". ")}</figcaption>
    </figure>
  );
}

export function Sparkline({ values, className, color = "var(--accent)" }: { values: number[]; className?: string; color?: string }) {
  if (values.length < 2) return null;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const w = 100;
  const h = 28;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - ((v - min) / (max - min || 1)) * h}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={cn("h-7 w-full", className)} preserveAspectRatio="none" aria-hidden>
      <polyline points={pts} fill="none" stroke={color} strokeWidth={1.75} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

export function HBars({
  data,
  className,
  color = "var(--accent)",
}: {
  data: { label: string; value: number; display: string }[];
  className?: string;
  color?: string;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <ul className={cn("flex flex-col gap-2.5", className)}>
      {data.map((d) => (
        <li key={d.label} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 text-[13px]">
          <span className="truncate text-text-muted">{d.label}</span>
          <span className="h-2 overflow-hidden rounded-full bg-surface-3">
            <span className="bar-in block h-full rounded-full" style={{ width: `${(d.value / max) * 100}%`, background: color }} />
          </span>
          <span className="font-mono tabular-nums text-text">{d.display}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Línea de precios por día con líneas de referencia (p. ej. precio promedio, objetivo y revisión).
 * SVG escalable con etiquetas HTML (no se deforman). `format` arma el texto de cada valor.
 */
export function PriceLine({
  points,
  refs = [],
  lines = [],
  format,
  label,
  mainLabel = "Precio",
  className,
}: {
  points: { day: string; value: number }[];
  refs?: { label: string; value: number; tone: "muted" | "success" | "danger" }[];
  /** Líneas extra alineadas con `points` (por ejemplo medias móviles); null = sin dato ese día. */
  lines?: { label: string; values: (number | null)[]; color: string; dashed?: boolean }[];
  format: (v: number) => string;
  label: string;
  /** Nombre de la línea principal en la leyenda (por defecto «Precio»). */
  mainLabel?: string;
  className?: string;
}) {
  const gid = `pl-fill-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  if (points.length < 2) return null;
  const extra = lines.flatMap((l) => l.values.filter((v): v is number => v !== null && Number.isFinite(v)));
  const vals = [...points.map((p) => p.value), ...refs.map((r) => r.value), ...extra];
  const max = Math.max(...vals);
  const min = Math.min(...vals);
  const pad = (max - min || Math.abs(max) || 1) * 0.08;
  const top = max + pad;
  const bottom = min - pad;
  const W = 600;
  const H = 180;
  const y = (v: number) => ((top - v) / (top - bottom)) * H;
  const x = (i: number) => (i / (points.length - 1)) * W;
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join("");
  const area = `${path}L${W} ${H}L0 ${H}Z`;
  const first = points[0];
  const last = points[points.length - 1];
  const up = (last?.value ?? 0) >= (first?.value ?? 0);
  const stroke = up ? "var(--success)" : "var(--danger)";
  const toneColor = { muted: "var(--text-muted)", success: "var(--success)", danger: "var(--danger)" };
  const linePath = (values: (number | null)[]) => {
    let d = "";
    let pen = false;
    values.forEach((v, i) => {
      if (v === null || !Number.isFinite(v) || i >= points.length) {
        pen = false;
        return;
      }
      d += `${pen ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
      pen = true;
    });
    return d;
  };
  return (
    <figure className={cn("w-full", className)}>
      <div className="relative h-44 w-full md:h-52">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" role="img" aria-label={label}>
          <defs>
            <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor={stroke} stopOpacity="0.16" />
              <stop offset="1" stopColor={stroke} stopOpacity="0" />
            </linearGradient>
          </defs>
          {refs.map((r) => (
            <line
              key={r.label}
              x1="0"
              x2={W}
              y1={y(r.value)}
              y2={y(r.value)}
              stroke={toneColor[r.tone]}
              strokeDasharray="4 4"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
          ))}
          <path d={area} fill={`url(#${gid})`} />
          {lines.map((l) => (
            <path
              key={l.label}
              d={linePath(l.values)}
              fill="none"
              stroke={l.color}
              strokeWidth={1.5}
              strokeDasharray={l.dashed ? "6 4" : undefined}
              vectorEffect="non-scaling-stroke"
              strokeLinejoin="round"
            />
          ))}
          <path d={path} fill="none" stroke={stroke} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
        </svg>
        {refs.map((r) => (
          <span
            key={r.label}
            className="pointer-events-none absolute right-0 -translate-y-full rounded bg-surface/85 px-1 font-mono text-[11px] tabular-nums"
            style={{ top: `${(y(r.value) / H) * 100}%`, color: toneColor[r.tone] }}
          >
            {r.label} {format(r.value)}
          </span>
        ))}
      </div>
      <div className="mt-1.5 flex justify-between font-mono text-[11px] text-text-faint">
        <span>{first?.day.split("-").reverse().join("/")}</span>
        <span>{last?.day.split("-").reverse().join("/")}</span>
      </div>
      {lines.length ? (
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-text-muted">
          <li className="flex items-center gap-1.5">
            <span aria-hidden className="inline-block h-0.5 w-4 rounded" style={{ background: stroke }} />
            {mainLabel}
          </li>
          {lines.map((l) => (
            <li key={l.label} className="flex items-center gap-1.5">
              <span aria-hidden className="inline-block h-0 w-4 border-t-2" style={{ borderColor: l.color, borderTopStyle: l.dashed ? "dashed" : "solid" }} />
              {l.label}
            </li>
          ))}
        </ul>
      ) : null}
      <figcaption className="sr-only">
        {label}: de {format(first?.value ?? 0)} a {format(last?.value ?? 0)}. Máximo {format(Math.max(...points.map((p) => p.value)))}, mínimo{" "}
        {format(Math.min(...points.map((p) => p.value)))}.
      </figcaption>
    </figure>
  );
}

/** Distribución actual por grupo con una marca en el objetivo (si lo hay). */
export function AllocationBars({
  data,
  className,
}: {
  data: { key: string; label: string; pct: number; target: number | null; color: string; display: string }[];
  className?: string;
}) {
  return (
    <ul className={cn("flex flex-col gap-3", className)}>
      {data.map((d) => (
        <li key={d.key} className="flex flex-col gap-1.5 text-[13px]">
          <div className="flex items-baseline justify-between gap-3">
            <span className="flex min-w-0 items-center gap-2 text-text">
              <span aria-hidden className="inline-block size-2 shrink-0 rounded-full" style={{ background: d.color }} />
              <span className="truncate">{d.label}</span>
            </span>
            <span className="shrink-0 font-mono tabular-nums text-text-muted">{d.display}</span>
          </div>
          <span className="relative h-2 rounded-full bg-surface-3">
            <span className="bar-in absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.min(100, d.pct)}%`, background: d.color }} />
            {d.target !== null ? (
              <span aria-hidden className="absolute -top-1 h-4 w-0.5 rounded-full bg-text" style={{ left: `calc(${Math.min(100, d.target)}% - 1px)` }} />
            ) : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Medidor de media luna de 0 a 100 (por ejemplo, miedo y codicia): cinco tramos de color, una marca en el valor y
 * el número grande al centro. El texto (`caption`) siempre acompaña al color.
 */
export function Gauge({ value, caption, label, className }: { value: number | null; caption: string; label: string; className?: string }) {
  const R = 80;
  const cx = 100;
  const cy = 92;
  const pt = (v: number) => {
    const a = Math.PI * (1 - v / 100);
    return [cx + R * Math.cos(a), cy - R * Math.sin(a)] as const;
  };
  const arc = (from: number, to: number) => {
    const [x1, y1] = pt(from);
    const [x2, y2] = pt(to);
    return `M${x1.toFixed(2)} ${y1.toFixed(2)}A${R} ${R} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
  };
  const segments: [number, number, string][] = [
    [0, 24, "var(--danger)"],
    [25, 44, "var(--warning)"],
    [45, 55, "var(--text-faint)"],
    [56, 75, "color-mix(in oklab, var(--success) 65%, transparent)"],
    [76, 100, "var(--success)"],
  ];
  const marker = value === null ? null : pt(Math.max(0, Math.min(100, value)));
  return (
    <figure className={cn("flex flex-col items-center", className)}>
      <svg
        viewBox="0 0 200 108"
        className="w-full max-w-[220px]"
        role="img"
        aria-label={`${label}: ${value === null ? "sin datos" : `${Math.round(value)} de 100`}, ${caption}`}
      >
        {segments.map(([a, b, c]) => (
          <path key={a} d={arc(a, b)} fill="none" stroke={c} strokeWidth={12} strokeLinecap="butt" opacity={0.9} />
        ))}
        {marker ? <circle cx={marker[0]} cy={marker[1]} r={9} fill="var(--surface)" stroke="var(--text)" strokeWidth={3} /> : null}
        <text x={cx} y={cy - 8} textAnchor="middle" className="fill-[var(--text)] font-semibold" style={{ fontSize: 34, fontVariantNumeric: "tabular-nums" }}>
          {value === null ? "—" : Math.round(value)}
        </text>
      </svg>
      <figcaption className="-mt-1 text-center text-[14px] font-medium text-text">{caption}</figcaption>
    </figure>
  );
}
