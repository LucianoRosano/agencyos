"use client";

import { type ReactNode, type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react";
import { type DPoint, type Drawing, type DrawingKind, extendLine, FIB_EXTENSION, FIB_RETRACEMENT, positionStats } from "./drawing-geometry";

type XY = { x: number; y: number };
const DEFAULT_COLOR = "#3b82f6";
const pct = (x: number) => `${x.toLocaleString("es-AR", { maximumFractionDigits: 2 })} %`;

/**
 * Capa SVG sobre el panel de precio: dibuja, crea y mueve dibujos. Con una herramienta activa captura los toques;
 * sin herramienta deja pasar el mouse al gráfico salvo sobre los dibujos (para seleccionarlos y arrastrar sus puntos).
 */
export function DrawingLayer({
  width,
  height,
  tick,
  drawings,
  tool,
  toolPoints,
  selectedId,
  onSelect,
  onCreate,
  onMove,
  onCancel,
  toXY,
  fromXY,
  decimals,
  barsBetween,
}: {
  width: number;
  height: number;
  tick: number;
  drawings: Drawing[];
  tool: DrawingKind | null;
  toolPoints: number;
  selectedId: string | null;
  onSelect?: (id: string | null) => void;
  onCreate?: (kind: DrawingKind, points: DPoint[]) => void;
  onMove?: (id: string, points: DPoint[]) => void;
  onCancel?: () => void;
  toXY: (p: DPoint) => XY | null;
  fromXY: (x: number, y: number) => DPoint | null;
  decimals: number;
  barsBetween: (a: number, b: number) => number;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [draft, setDraft] = useState<DPoint[]>([]);
  const [hover, setHover] = useState<DPoint | null>(null);
  const [drag, setDrag] = useState<{ id: string; idx: number; pts: DPoint[] } | null>(null);
  void tick;

  // Al cambiar de herramienta se descarta el dibujo a medio hacer.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `tool` es el disparador
  useEffect(() => {
    setDraft([]);
    setHover(null);
  }, [tool]);
  useEffect(() => {
    if (!tool) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setDraft([]);
        onCancel?.();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tool, onCancel]);

  const local = (e: ReactPointerEvent) => {
    const r = svgRef.current?.getBoundingClientRect();
    return r ? { x: e.clientX - r.left, y: e.clientY - r.top } : null;
  };
  const fmt = (p: number) => p.toLocaleString("es-AR", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

  function onDown(e: ReactPointerEvent) {
    if (!tool) return;
    e.preventDefault();
    e.stopPropagation();
    const xy = local(e);
    const pt = xy && fromXY(xy.x, xy.y);
    if (!pt) return;
    const next = [...draft, pt];
    if (next.length >= toolPoints) {
      setDraft([]);
      setHover(null);
      onCreate?.(tool, next);
    } else setDraft(next);
  }
  function onHover(e: ReactPointerEvent) {
    if (drag) {
      const xy = local(e);
      const pt = xy && fromXY(xy.x, xy.y);
      if (pt) setDrag({ ...drag, pts: drag.pts.map((p, i) => (i === drag.idx ? pt : p)) });
      return;
    }
    if (!tool) return;
    const xy = local(e);
    setHover(xy ? fromXY(xy.x, xy.y) : null);
  }
  function onUp() {
    if (drag) {
      onMove?.(drag.id, drag.pts);
      setDrag(null);
    }
  }

  if (width <= 0 || height <= 0) return null;
  const visible = drawings.filter((d) => !d.hidden);
  const preview: Drawing | null =
    tool && draft.length && hover
      ? {
          id: "__draft",
          kind: tool,
          points: completeDraft(tool, [...draft, hover], toolPoints),
          style: {},
          groupName: "",
          label: null,
          hidden: false,
          tf: null,
        }
      : null;
  const capture = Boolean(tool) || Boolean(drag);

  return (
    <svg
      ref={svgRef}
      width={width}
      height={height}
      className="absolute top-0 left-0 z-[3] overflow-hidden"
      style={{ pointerEvents: capture ? "auto" : "none", cursor: tool ? "crosshair" : undefined }}
      onPointerDown={onDown}
      onPointerMove={onHover}
      onPointerUp={onUp}
      onPointerLeave={() => !drag && setHover(null)}
      aria-hidden={!tool}
    >
      <title>{tool ? "Dibujo en curso: tocá los puntos sobre el gráfico (Escape cancela)" : "Dibujos del gráfico"}</title>
      {visible.map((d) => {
        const pts = drag?.id === d.id ? drag.pts : d.points;
        const shape = renderShape(d.kind, pts, d, { toXY, width, height, fmt, barsBetween });
        if (!shape) return null;
        const selected = selectedId === d.id;
        return (
          <g
            key={d.id}
            style={{ pointerEvents: tool ? "none" : "visiblePainted", cursor: "pointer" }}
            onPointerDown={(e) => {
              if (tool) return;
              e.stopPropagation();
              onSelect?.(selected ? null : d.id);
            }}
            opacity={selected ? 1 : 0.92}
          >
            {shape}
            {selected
              ? pts.map((p, i) => {
                  const xy = toXY(p);
                  if (!xy) return null;
                  return (
                    <circle
                      // biome-ignore lint/suspicious/noArrayIndexKey: los puntos de un dibujo tienen orden fijo
                      key={i}
                      cx={xy.x}
                      cy={xy.y}
                      r={7}
                      fill="var(--surface)"
                      stroke={d.style.color ?? DEFAULT_COLOR}
                      strokeWidth={2}
                      style={{ pointerEvents: "all", cursor: "grab" }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        (e.target as Element).setPointerCapture?.(e.pointerId);
                        setDrag({ id: d.id, idx: i, pts: [...pts] });
                      }}
                      onPointerMove={onHover}
                      onPointerUp={onUp}
                    />
                  );
                })
              : null}
          </g>
        );
      })}
      {preview ? <g opacity={0.7}>{renderShape(preview.kind, preview.points, preview, { toXY, width, height, fmt, barsBetween })}</g> : null}
      {tool
        ? draft.map((p, i) => {
            const xy = toXY(p);
            // biome-ignore lint/suspicious/noArrayIndexKey: puntos en orden
            return xy ? <circle key={i} cx={xy.x} cy={xy.y} r={4} fill={DEFAULT_COLOR} /> : null;
          })
        : null}
    </svg>
  );
}

/** Mientras se dibuja, completa los puntos que faltan para poder mostrar una vista previa. */
function completeDraft(kind: DrawingKind, pts: DPoint[], need: number): DPoint[] {
  const out = [...pts];
  while (out.length < need) out.push(out[out.length - 1] as DPoint);
  if ((kind === "posicion_larga" || kind === "posicion_corta") && pts.length === 2) {
    const [e, s] = pts as [DPoint, DPoint];
    out[2] = { t: s.t, p: e.p + 2 * (e.p - s.p) };
  }
  return out.slice(0, need);
}

function renderShape(
  kind: DrawingKind,
  pts: DPoint[],
  d: Drawing,
  ctx: { toXY: (p: DPoint) => XY | null; width: number; height: number; fmt: (p: number) => string; barsBetween: (a: number, b: number) => number },
): ReactNode {
  const xy = pts.map(ctx.toXY);
  if (xy.some((p) => p === null)) return null;
  const P = xy as XY[];
  const color = d.style.color ?? DEFAULT_COLOR;
  const sw = d.style.width ?? 1.5;
  const dash = d.style.dash ? "6 4" : undefined;
  const line = (a: XY, b: XY, extra?: { dash?: string; w?: number; c?: string }) => (
    <>
      <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth={14} />
      <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={extra?.c ?? color} strokeWidth={extra?.w ?? sw} strokeDasharray={extra?.dash ?? dash} />
    </>
  );
  const label = (x: number, y: number, text: string, anchor: "start" | "end" = "start", c = color) => (
    <text
      x={x}
      y={y}
      fill={c}
      fontSize={11}
      fontFamily="var(--font-mono), monospace"
      textAnchor={anchor}
      paintOrder="stroke"
      stroke="var(--surface)"
      strokeWidth={3}
    >
      {text}
    </text>
  );
  const [a, b, c] = P as [XY, XY, XY];
  const [pa, pb, pc] = pts as [DPoint, DPoint, DPoint];
  switch (kind) {
    case "tendencia":
      return line(a, b);
    case "rayo":
    case "extendida": {
      const e = extendLine(a, b, 0, ctx.width, kind === "extendida");
      return line({ x: e.x1, y: e.y1 }, { x: e.x2, y: e.y2 });
    }
    case "horizontal":
      return (
        <>
          {line({ x: 0, y: a.y }, { x: ctx.width, y: a.y })}
          {label(4, a.y - 4, d.label ? `${d.label} · ${ctx.fmt(pa.p)}` : ctx.fmt(pa.p))}
        </>
      );
    case "vertical":
      return line({ x: a.x, y: 0 }, { x: a.x, y: ctx.height });
    case "canal": {
      const dy = c.y - (a.y + ((b.y - a.y) * (c.x - a.x)) / (b.x - a.x || 1));
      const a2 = { x: a.x, y: a.y + dy };
      const b2 = { x: b.x, y: b.y + dy };
      return (
        <>
          <polygon points={`${a.x},${a.y} ${b.x},${b.y} ${b2.x},${b2.y} ${a2.x},${a2.y}`} fill={d.style.fill ?? color} fillOpacity={0.08} />
          {line(a, b)}
          {line(a2, b2)}
          {line({ x: a.x, y: (a.y + a2.y) / 2 }, { x: b.x, y: (b.y + b2.y) / 2 }, { dash: "3 4", w: 1 })}
        </>
      );
    }
    case "rectangulo":
      return (
        <rect
          x={Math.min(a.x, b.x)}
          y={Math.min(a.y, b.y)}
          width={Math.abs(b.x - a.x)}
          height={Math.abs(b.y - a.y)}
          fill={d.style.fill ?? color}
          fillOpacity={0.12}
          stroke={color}
          strokeWidth={sw}
          strokeDasharray={dash}
        />
      );
    case "zona": {
      const top = Math.min(a.y, b.y);
      const h = Math.abs(b.y - a.y);
      return (
        <>
          <rect
            x={Math.min(a.x, b.x)}
            y={top}
            width={ctx.width - Math.min(a.x, b.x)}
            height={Math.max(h, 2)}
            fill={d.style.fill ?? color}
            fillOpacity={0.14}
            stroke={color}
            strokeWidth={1}
          />
          {label(Math.min(a.x, b.x) + 4, top - 4, `${d.label ?? "Zona"} · ${ctx.fmt(Math.min(pa.p, pb.p))}–${ctx.fmt(Math.max(pa.p, pb.p))}`)}
        </>
      );
    }
    case "fibo_retroceso": {
      const x0 = Math.min(a.x, b.x);
      return (
        <>
          {line(a, b, { dash: "3 4", w: 1 })}
          {FIB_RETRACEMENT.map((lv) => {
            const p = pb.p - (pb.p - pa.p) * lv;
            const y = ctx.toXY({ t: pb.t, p })?.y;
            if (y == null) return null;
            return (
              <g key={lv}>
                <line x1={x0} y1={y} x2={ctx.width} y2={y} stroke={color} strokeWidth={1} strokeOpacity={lv === 0 || lv === 1 ? 1 : 0.7} />
                {label(x0 + 4, y - 3, `${pct(lv * 100)} · ${ctx.fmt(p)}`)}
              </g>
            );
          })}
        </>
      );
    }
    case "fibo_extension": {
      const move = pb.p - pa.p;
      const x0 = Math.min(b.x, c.x);
      return (
        <>
          {line(a, b, { dash: "3 4", w: 1 })}
          {line(b, c, { dash: "3 4", w: 1 })}
          {FIB_EXTENSION.map((lv) => {
            const p = pc.p + move * lv;
            const y = ctx.toXY({ t: pc.t, p })?.y;
            if (y == null) return null;
            return (
              <g key={lv}>
                <line x1={x0} y1={y} x2={ctx.width} y2={y} stroke={color} strokeWidth={1} strokeOpacity={0.75} />
                {label(x0 + 4, y - 3, `${pct(lv * 100)} · ${ctx.fmt(p)}`)}
              </g>
            );
          })}
        </>
      );
    }
    case "pitchfork": {
      const mid = { x: (b.x + c.x) / 2, y: (b.y + c.y) / 2 };
      const m = extendLine(a, mid, 0, ctx.width, false);
      const slope = (mid.y - a.y) / (mid.x - a.x || 1);
      const par = (o: XY) => ({ x1: o.x, y1: o.y, x2: ctx.width, y2: o.y + slope * (ctx.width - o.x) });
      const pb2 = par(b);
      const pc2 = par(c);
      return (
        <>
          {line({ x: m.x1, y: m.y1 }, { x: m.x2, y: m.y2 })}
          {line({ x: pb2.x1, y: pb2.y1 }, { x: pb2.x2, y: pb2.y2 })}
          {line({ x: pc2.x1, y: pc2.y1 }, { x: pc2.x2, y: pc2.y2 })}
          {line(b, c, { dash: "3 4", w: 1 })}
        </>
      );
    }
    case "flecha": {
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      const h1 = { x: b.x - 10 * Math.cos(ang - 0.45), y: b.y - 10 * Math.sin(ang - 0.45) };
      const h2 = { x: b.x - 10 * Math.cos(ang + 0.45), y: b.y - 10 * Math.sin(ang + 0.45) };
      return (
        <>
          {line(a, b)}
          <polygon points={`${b.x},${b.y} ${h1.x},${h1.y} ${h2.x},${h2.y}`} fill={color} />
        </>
      );
    }
    case "texto":
      return (
        <>
          <circle cx={a.x} cy={a.y} r={10} fill="transparent" />
          {label(a.x, a.y, d.style.text || d.label || "Texto")}
        </>
      );
    case "medida": {
      const dp = pb.p - pa.p;
      const dpct = pa.p ? (100 * dp) / pa.p : 0;
      const bars = ctx.barsBetween(pa.t, pb.t);
      const up = dp >= 0;
      const col = up ? "var(--success)" : "var(--danger)";
      return (
        <>
          <rect
            x={Math.min(a.x, b.x)}
            y={Math.min(a.y, b.y)}
            width={Math.abs(b.x - a.x)}
            height={Math.abs(b.y - a.y)}
            fill={col}
            fillOpacity={0.12}
            stroke={col}
            strokeWidth={1}
          />
          {label((a.x + b.x) / 2, Math.min(a.y, b.y) - 6, `${up ? "+" : ""}${ctx.fmt(dp)} (${up ? "+" : ""}${pct(dpct)}) · ${bars} velas`, "start", col)}
        </>
      );
    }
    case "posicion_larga":
    case "posicion_corta": {
      const st = positionStats(kind, pts);
      const x0 = Math.min(a.x, c.x);
      const w = Math.max(Math.abs(c.x - a.x), 40);
      const box = (y1: number, y2: number, col: string) => (
        <rect x={x0} y={Math.min(y1, y2)} width={w} height={Math.abs(y2 - y1)} fill={col} fillOpacity={0.16} stroke={col} strokeWidth={1} />
      );
      return (
        <>
          {box(a.y, b.y, "var(--danger)")}
          {box(a.y, c.y, "var(--success)")}
          <line x1={x0} y1={a.y} x2={x0 + w} y2={a.y} stroke={color} strokeWidth={1.5} />
          {label(
            x0 + 4,
            a.y - 4,
            st.valid && st.rr !== null
              ? `${kind === "posicion_larga" ? "Larga" : "Corta"} · R:B ${st.rr.toFixed(2)} · riesgo ${pct(st.riskPct ?? 0)} · objetivo ${pct(st.rewardPct ?? 0)}`
              : "Stop u objetivo del lado equivocado",
          )}
        </>
      );
    }
    default:
      return null;
  }
}
