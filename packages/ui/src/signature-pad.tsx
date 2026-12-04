"use client";

import { SIGNATURE_H, SIGNATURE_MAX_POINTS, SIGNATURE_MAX_STROKES, SIGNATURE_W, type SignatureStrokes } from "@agencyos/core";
import { Eraser } from "lucide-react";
import { type PointerEvent as ReactPointerEvent, useCallback, useEffect, useId, useRef, useState } from "react";
import { cn } from "./lib/cn";

type Pt = [number, number];
const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/** Pincel: color del texto (claro/oscuro) y el mismo grosor relativo que el SVG (6 sobre 1000). */
function style(g: CanvasRenderingContext2D, c: HTMLCanvasElement, rect: DOMRect) {
  g.lineCap = "round";
  g.lineJoin = "round";
  g.strokeStyle = getComputedStyle(c).color;
  g.lineWidth = Math.max(1.6, (rect.width / SIGNATURE_W) * 6) * (c.width / rect.width);
}

/**
 * Lienzo para firmar con el dedo, el lápiz o el mouse. Guarda trazos normalizados (1000 × 400) en un campo oculto
 * `name` (JSON) para mandarlo con el formulario. Se adapta al ancho, a la densidad de la pantalla y al tema.
 * Firmar depende del recorrido del trazo (excepción de WCAG 2.1.1): por eso quien la usa ofrece una alternativa.
 */
export function SignaturePad({
  name,
  label = "Firma",
  hint,
  error,
  disabled,
  onChange,
  className,
}: {
  name: string;
  label?: string;
  hint?: string;
  error?: string;
  disabled?: boolean;
  onChange?: (strokes: SignatureStrokes) => void;
  className?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<SignatureStrokes>([]);
  const points = useRef(0);
  const active = useRef<number | null>(null);
  const [value, setValue] = useState("");
  const id = useId();

  const geometry = () => {
    const c = canvas.current;
    if (!c) return null;
    const rect = c.getBoundingClientRect();
    const g = c.getContext("2d");
    if (!g || !rect.width) return null;
    return { c, g, rect, sx: c.width / SIGNATURE_W, sy: c.height / SIGNATURE_H };
  };

  const redraw = useCallback(() => {
    const c = canvas.current;
    if (!c) return;
    const rect = c.getBoundingClientRect();
    if (!rect.width) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const w = Math.round(rect.width * dpr);
    const h = Math.round(rect.height * dpr);
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    const g = c.getContext("2d");
    if (!g) return;
    g.clearRect(0, 0, w, h);
    style(g, c, rect);
    const sx = w / SIGNATURE_W;
    const sy = h / SIGNATURE_H;
    for (const s of strokes.current) {
      const first = s[0];
      if (!first) continue;
      g.beginPath();
      g.moveTo(first[0] * sx, first[1] * sy);
      if (s.length === 1) g.lineTo(first[0] * sx + 0.1, first[1] * sy);
      for (let i = 1; i < s.length - 1; i++) {
        const p = s[i] as Pt;
        const m = mid(p, s[i + 1] as Pt);
        g.quadraticCurveTo(p[0] * sx, p[1] * sy, m[0] * sx, m[1] * sy);
      }
      const last = s[s.length - 1] as Pt;
      if (s.length > 1) g.lineTo(last[0] * sx, last[1] * sy);
      g.stroke();
    }
  }, []);

  // Redibuja al cambiar el tamaño o el tema (claro/oscuro)
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    redraw();
    const ro = new ResizeObserver(() => redraw());
    ro.observe(c);
    const mo = new MutationObserver(() => redraw());
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme", "style"] });
    return () => {
      ro.disconnect();
      mo.disconnect();
    };
  }, [redraw]);

  const toPoint = (e: { clientX: number; clientY: number }, rect: DOMRect): Pt => [
    Math.round(Math.min(SIGNATURE_W, Math.max(0, ((e.clientX - rect.left) / rect.width) * SIGNATURE_W))),
    Math.round(Math.min(SIGNATURE_H, Math.max(0, ((e.clientY - rect.top) / rect.height) * SIGNATURE_H))),
  ];

  /** Dibuja solo el tramo nuevo (suavizado por puntos medios), sin redibujar todo. */
  const drawTail = (s: Pt[], final = false) => {
    const geo = geometry();
    if (!geo) return;
    const { g, c, rect, sx, sy } = geo;
    style(g, c, rect);
    const n = s.length;
    g.beginPath();
    if (final) {
      if (n === 1) {
        const p = s[0] as Pt;
        g.moveTo(p[0] * sx, p[1] * sy);
        g.lineTo(p[0] * sx + 0.1, p[1] * sy);
      } else {
        const a = mid(s[n - 2] as Pt, s[n - 1] as Pt);
        const b = s[n - 1] as Pt;
        g.moveTo(a[0] * sx, a[1] * sy);
        g.lineTo(b[0] * sx, b[1] * sy);
      }
    } else if (n === 2) {
      const a = s[0] as Pt;
      const m = mid(a, s[1] as Pt);
      g.moveTo(a[0] * sx, a[1] * sy);
      g.lineTo(m[0] * sx, m[1] * sy);
    } else if (n >= 3) {
      const a = mid(s[n - 3] as Pt, s[n - 2] as Pt);
      const b = s[n - 2] as Pt;
      const m = mid(b, s[n - 1] as Pt);
      g.moveTo(a[0] * sx, a[1] * sy);
      g.quadraticCurveTo(b[0] * sx, b[1] * sy, m[0] * sx, m[1] * sy);
    } else return;
    g.stroke();
  };

  const add = (s: Pt[], p: Pt) => {
    const last = s[s.length - 1];
    // Puntos muy pegados no suman (menos datos, mismo trazo)
    if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < 2) return;
    if (points.current >= SIGNATURE_MAX_POINTS) return;
    points.current++;
    s.push(p);
    drawTail(s);
  };

  const onDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (disabled || active.current !== null) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (strokes.current.length >= SIGNATURE_MAX_STROKES || points.current >= SIGNATURE_MAX_POINTS) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    active.current = e.pointerId;
    const rect = e.currentTarget.getBoundingClientRect();
    const s: Pt[] = [toPoint(e, rect)];
    points.current++;
    strokes.current.push(s);
  };

  const onMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (active.current !== e.pointerId) return;
    const s = strokes.current[strokes.current.length - 1];
    if (!s) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const events = e.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const ev of events.length ? events : [e.nativeEvent]) add(s, toPoint(ev, rect));
  };

  const onUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (active.current !== e.pointerId) return;
    active.current = null;
    const s = strokes.current[strokes.current.length - 1];
    if (s) drawTail(s, true);
    const next = strokes.current.map((x) => x.map((p) => [p[0], p[1]] as Pt));
    setValue(JSON.stringify(next));
    onChange?.(next);
  };

  const clear = () => {
    strokes.current = [];
    points.current = 0;
    active.current = null;
    setValue("");
    onChange?.([]);
    redraw();
  };

  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex items-center justify-between gap-3">
        <span id={`${id}-label`} className="text-[13px] font-medium text-text-muted">
          {label}
        </span>
        <button
          type="button"
          onClick={clear}
          disabled={disabled || !value}
          className="-mr-2 inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-[13px] text-text-muted hover:text-text disabled:opacity-40 md:min-h-8"
        >
          <Eraser className="size-4" aria-hidden /> Borrar
        </button>
      </div>
      <div className={cn("relative overflow-hidden rounded-[10px] border bg-bg-elevated", error ? "border-danger" : "border-border", disabled && "opacity-60")}>
        <canvas
          ref={canvas}
          role="img"
          aria-labelledby={`${id}-label`}
          aria-describedby={[hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined}
          data-testid="signature-pad"
          data-signed={value ? "true" : "false"}
          className="block aspect-[5/2] w-full cursor-crosshair touch-none text-text"
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
        />
        {/* Renglón para firmar */}
        <div aria-hidden className="pointer-events-none absolute inset-x-[6%] bottom-[22%] flex items-end gap-2 text-text-faint">
          <span className="font-mono text-[13px] leading-none">×</span>
          <span className="mb-[2px] h-px flex-1 border-b border-dashed border-border-strong" />
        </div>
        {!value ? (
          <span aria-hidden className="pointer-events-none absolute inset-0 grid place-items-center text-[14px] text-text-faint">
            Firmá acá
          </span>
        ) : null}
      </div>
      {hint ? (
        <p id={hintId} className="text-[12px] text-text-faint">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="text-[13px] text-danger" role="alert">
          {error}
        </p>
      ) : null}
      <input type="hidden" name={name} value={value} />
    </div>
  );
}
