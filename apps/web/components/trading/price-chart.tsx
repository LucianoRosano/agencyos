"use client";

import type { Candle, TfKey } from "@agencyos/core/trading/candles";
import { heikinAshi, TF_MS, tfApproxMs } from "@agencyos/core/trading/candles";
import { computeIndicator, INDICATOR_BY_KEY, resolveParams } from "@agencyos/core/trading/indicators";
import {
  AreaSeries,
  BarSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  createChart,
  createSeriesMarkers,
  HistogramSeries,
  type IChartApi,
  type ISeriesApi,
  LineSeries,
  LineStyle,
  type LogicalRange,
  PriceScaleMode,
  type SeriesType,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import { type PointerEvent as ReactPointerEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type DPoint, type Drawing, type DrawingKind, TOOL_BY_KIND } from "./drawing-geometry";
import { DrawingLayer } from "./drawing-layer";

export type ChartCandle = Candle;

import type { ChartStyle, IndicatorCfg } from "./price-chart-types";

export type { ChartStyle, IndicatorCfg };
export type ChartMarker = {
  t: number;
  position: "aboveBar" | "belowBar" | "inBar";
  color: string;
  text: string;
  shape: "arrowUp" | "arrowDown" | "circle" | "square";
};
export type ChartPriceLine = { price: number; color: string; title: string; dashed?: boolean };

const AR = "America/Argentina/Buenos_Aires";
const fmtIntraday = new Intl.DateTimeFormat("es-AR", { timeZone: AR, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
const fmtSeconds = new Intl.DateTimeFormat("es-AR", { timeZone: AR, hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
const fmtDay = new Intl.DateTimeFormat("es-AR", { timeZone: "UTC", day: "2-digit", month: "2-digit", year: "numeric" });
const fmtTickDay = new Intl.DateTimeFormat("es-AR", { timeZone: "UTC", day: "2-digit", month: "short" });
const fmtTickTime = new Intl.DateTimeFormat("es-AR", { timeZone: AR, hour: "2-digit", minute: "2-digit", hour12: false });
const fmtTickMonth = new Intl.DateTimeFormat("es-AR", { timeZone: "UTC", month: "short", year: "2-digit" });

const isDailyPlus = (tf: TfKey) => tf === "1D" || tf === "1W" || tf === "1M";
const toSec = (t: number) => Math.floor(t / 1000) as UTCTimestamp;

function themeColors() {
  const cs = getComputedStyle(document.documentElement);
  const v = (n: string, d: string) => cs.getPropertyValue(n).trim() || d;
  return {
    text: v("--text-muted", "#888"),
    border: v("--border", "rgba(128,128,128,.2)"),
    grid: v("--border", "rgba(128,128,128,.12)"),
    up: v("--success", "#3f6b45"),
    down: v("--danger", "#a8321f"),
    accent: v("--accent", "#3b82f6"),
    surface: v("--surface", "#fff"),
  };
}

/** Índice fraccionario (lógico) de un instante dentro de las velas; extrapola fuera de los datos con el tamaño de la vela. */
export function logicalOf(times: number[], t: number, tfMs: number): number {
  const n = times.length;
  if (n === 0) return 0;
  const first = times[0] as number;
  const last = times[n - 1] as number;
  if (t <= first) return (t - first) / tfMs;
  if (t >= last) return n - 1 + (t - last) / tfMs;
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((times[mid] as number) <= t) lo = mid;
    else hi = mid;
  }
  const a = times[lo] as number;
  const b = times[hi] as number;
  return lo + (b > a ? (t - a) / (b - a) : 0);
}
export function timeOfLogical(times: number[], l: number, tfMs: number): number {
  const n = times.length;
  if (n === 0) return 0;
  if (l <= 0) return (times[0] as number) + l * tfMs;
  if (l >= n - 1) return (times[n - 1] as number) + (l - (n - 1)) * tfMs;
  const i = Math.floor(l);
  const a = times[i] as number;
  const b = times[i + 1] as number;
  return Math.round(a + (b - a) * (l - i));
}

export type CrosshairInfo = { t: number; candle: ChartCandle | null; values: { label: string; color: string; value: number | null }[] } | null;

// Valor por defecto estable: un `[]` nuevo en cada render rearmaría las series en bucle.
const NONE: never[] = [];

export function PriceChart({
  candles,
  tf,
  decimals,
  hasVolume,
  style = "velas",
  log = false,
  indicators = NONE as never,
  compare = NONE as never,
  drawings = NONE as never,
  tool = null,
  selectedId = null,
  onSelect,
  onCreateDrawing,
  onMoveDrawing,
  onCancelTool,
  onCrosshair,
  crosshairT = null,
  onRange,
  range = null,
  formingFrom = null,
  markers = NONE as never,
  priceLines = NONE as never,
  onInfo,
  className = "h-[420px]",
  ariaLabel,
}: {
  candles: ChartCandle[];
  tf: TfKey;
  decimals: number;
  hasVolume: boolean;
  style?: ChartStyle;
  log?: boolean;
  indicators?: IndicatorCfg[];
  compare?: { key: string; label: string; color: string; candles: ChartCandle[] }[];
  drawings?: Drawing[];
  tool?: DrawingKind | null;
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  onCreateDrawing?: (kind: DrawingKind, points: DPoint[]) => void;
  onMoveDrawing?: (id: string, points: DPoint[]) => void;
  onCancelTool?: () => void;
  onCrosshair?: (t: number | null) => void;
  crosshairT?: number | null;
  onRange?: (r: LogicalRange | null) => void;
  range?: LogicalRange | null;
  formingFrom?: number | null;
  markers?: ChartMarker[];
  priceLines?: ChartPriceLine[];
  onInfo?: (i: CrosshairInfo) => void;
  className?: string;
  ariaLabel: string;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const mainRef = useRef<ISeriesApi<SeriesType> | null>(null);
  const seriesRef = useRef<ISeriesApi<SeriesType>[]>([]);
  const viewKeyRef = useRef("");
  const legendRef = useRef<{ s: ISeriesApi<SeriesType>; label: string; color: string }[]>([]);
  const [tick, setTick] = useState(0);
  const [theme, setTheme] = useState(0);
  const tfMs = TF_MS[tf] ?? tfApproxMs(tf);
  const times = useMemo(() => candles.map((c) => c.t), [candles]);
  const byTime = useMemo(() => new Map(candles.map((c) => [toSec(c.t) as number, c])), [candles]);
  const cbRef = useRef({ onCrosshair, onRange, onInfo });
  cbRef.current = { onCrosshair, onRange, onInfo };
  const syncingRef = useRef(false);
  const rafRef = useRef(0);
  const bump = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => setTick((x) => x + 1));
  }, []);

  // Crear el gráfico una vez.
  // biome-ignore lint/correctness/useExhaustiveDependencies: el gráfico se crea una sola vez (tf y bump se leen al crearlo)
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const col = themeColors();
    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: col.text,
        fontFamily: "var(--font-mono), ui-monospace, monospace",
        fontSize: 11,
      },
      grid: { vertLines: { color: col.grid }, horzLines: { color: col.grid } },
      rightPriceScale: { borderColor: col.border },
      timeScale: { borderColor: col.border, rightOffset: 6, secondsVisible: tf.endsWith("s") },
      crosshair: { mode: CrosshairMode.Normal },
      localization: { locale: "es-AR" },
    });
    chartRef.current = chart;
    const onMove = (p: Parameters<Parameters<IChartApi["subscribeCrosshairMove"]>[0]>[0]) => {
      if (syncingRef.current) return;
      const t = typeof p.time === "number" ? p.time * 1000 : null;
      cbRef.current.onCrosshair?.(t);
      if (cbRef.current.onInfo) {
        if (t === null) cbRef.current.onInfo(null);
        else {
          const c = byTimeRef.current.get(t / 1000) ?? null;
          cbRef.current.onInfo({
            t,
            candle: c,
            values: legendRef.current.map((x) => {
              const d = p.seriesData.get(x.s) as { value?: number } | undefined;
              return { label: x.label, color: x.color, value: d?.value ?? null };
            }),
          });
        }
      }
    };
    const onLr = (r: LogicalRange | null) => {
      bump();
      if (!syncingRef.current) cbRef.current.onRange?.(r);
    };
    chart.subscribeCrosshairMove(onMove);
    chart.timeScale().subscribeVisibleLogicalRangeChange(onLr);
    chart.timeScale().subscribeSizeChange(bump);
    const mo = new MutationObserver(() => setTheme((x) => x + 1));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => {
      mo.disconnect();
      chart.unsubscribeCrosshairMove(onMove);
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(onLr);
      chart.remove();
      chartRef.current = null;
      // Las series pertenecían a este gráfico: si se vuelve a crear (modo estricto, remontaje), no hay que quitarlas del nuevo.
      seriesRef.current = [];
      legendRef.current = [];
      mainRef.current = null;
    };
  }, []);
  const byTimeRef = useRef(byTime);
  byTimeRef.current = byTime;

  // Colores al cambiar el tema y formato de fechas según la temporalidad (hora de Argentina; diarias en UTC).
  // biome-ignore lint/correctness/useExhaustiveDependencies: `theme` fuerza a releer los colores de las variables CSS
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const col = themeColors();
    const daily = isDailyPlus(tf);
    chart.applyOptions({
      layout: { textColor: col.text },
      grid: { vertLines: { color: col.grid }, horzLines: { color: col.grid } },
      rightPriceScale: { borderColor: col.border, mode: compare.length ? PriceScaleMode.Percentage : log ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal },
      timeScale: {
        borderColor: col.border,
        secondsVisible: tf.endsWith("s"),
        timeVisible: !daily,
        tickMarkFormatter: (time: Time, type: number) => {
          const ms = (time as number) * 1000;
          if (daily) return type <= 1 ? fmtTickMonth.format(ms) : fmtTickDay.format(ms);
          return type <= 2 ? fmtTickDay.format(ms) : fmtTickTime.format(ms);
        },
      },
      localization: {
        locale: "es-AR",
        timeFormatter: (time: Time) => {
          const ms = (time as number) * 1000;
          return daily ? fmtDay.format(ms) : tf.endsWith("s") ? fmtSeconds.format(ms) : fmtIntraday.format(ms);
        },
        priceFormatter: (p: number) =>
          compare.length ? `${p.toFixed(2)} %` : p.toLocaleString("es-AR", { minimumFractionDigits: decimals, maximumFractionDigits: decimals }),
      },
    });
  }, [theme, tf, log, compare.length, decimals]);

  // Series: se rearman cuando cambian los datos o la configuración (conservando el zoom).
  // biome-ignore lint/correctness/useExhaustiveDependencies: `theme` fuerza a releer los colores de las variables CSS
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const col = themeColors();
    const keep = chart.timeScale().getVisibleLogicalRange();
    // El zoom se conserva solo si es la misma serie (mismo inicio y temporalidad); al cambiar de activo o temporalidad se arranca de nuevo.
    const viewKey = `${tfMs}|${candles[0]?.t ?? ""}`;
    const hadData = seriesRef.current.length > 0 && viewKeyRef.current === viewKey;
    viewKeyRef.current = viewKey;
    for (const s of seriesRef.current) chart.removeSeries(s);
    seriesRef.current = [];
    legendRef.current = [];
    while (chart.panes().length > 1) chart.removePane(chart.panes().length - 1);
    mainRef.current = null;
    if (!candles.length) return;
    const price = { type: "price" as const, precision: decimals, minMove: 1 / 10 ** decimals };
    const shown = style === "heikin" ? heikinAshi(candles) : candles;
    const ohlc = shown.map((c) => ({ time: toSec(c.t), open: c.o, high: c.h, low: c.l, close: c.c }));
    let main: ISeriesApi<SeriesType>;
    if (style === "linea") {
      main = chart.addSeries(LineSeries, { color: col.accent, lineWidth: 2, priceFormat: price });
      main.setData(candles.map((c) => ({ time: toSec(c.t), value: c.c })));
    } else if (style === "area") {
      main = chart.addSeries(AreaSeries, {
        lineColor: col.accent,
        topColor: `${col.accent}55`.startsWith("#") ? `${col.accent}55` : "rgba(59,130,246,.3)",
        bottomColor: "rgba(0,0,0,0)",
        priceFormat: price,
      });
      main.setData(candles.map((c) => ({ time: toSec(c.t), value: c.c })));
    } else if (style === "barras") {
      main = chart.addSeries(BarSeries, { upColor: col.up, downColor: col.down, priceFormat: price });
      main.setData(ohlc);
    } else {
      main = chart.addSeries(CandlestickSeries, {
        upColor: style === "huecas" ? "rgba(0,0,0,0)" : col.up,
        downColor: col.down,
        borderUpColor: col.up,
        borderDownColor: col.down,
        wickUpColor: col.up,
        wickDownColor: col.down,
        priceFormat: price,
      });
      main.setData(ohlc);
    }
    mainRef.current = main;
    seriesRef.current.push(main);
    legendRef.current.push({ s: main, label: "Cierre", color: col.accent });
    if (formingFrom != null) {
      const ms = createSeriesMarkers(main, []);
      ms.setMarkers([{ time: toSec(formingFrom), position: "aboveBar", color: col.text, shape: "circle", text: "en formación", size: 0.5 }]);
    }
    if (markers.length) {
      const ms = createSeriesMarkers(main, []);
      ms.setMarkers(
        markers
          .filter((m) => byTime.has(toSec(m.t)))
          .sort((a, b) => a.t - b.t)
          .map((m) => ({ time: toSec(m.t), position: m.position, color: m.color, shape: m.shape, text: m.text })),
      );
    }
    for (const pl of priceLines)
      main.createPriceLine({
        price: pl.price,
        color: pl.color,
        title: pl.title,
        lineWidth: 1,
        lineStyle: pl.dashed ? LineStyle.Dashed : LineStyle.Solid,
        axisLabelVisible: true,
      });

    // Volumen (solo si la fuente lo trae: nunca se inventa).
    if (hasVolume && candles.some((c) => c.v != null)) {
      const vs = chart.addSeries(HistogramSeries, { priceScaleId: "vol", priceFormat: { type: "volume" }, lastValueVisible: false, priceLineVisible: false });
      vs.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
      vs.setData(
        candles.filter((c) => c.v != null).map((c) => ({ time: toSec(c.t), value: c.v as number, color: c.c >= c.o ? `${col.up}66` : `${col.down}66` })),
      );
      seriesRef.current.push(vs);
      legendRef.current.push({ s: vs, label: "Volumen", color: col.text });
    }

    // Comparación: variación % de otros activos (solo en los instantes que coinciden con el principal).
    for (const cmp of compare) {
      const s = chart.addSeries(LineSeries, { color: cmp.color, lineWidth: 2, priceFormat: price, lastValueVisible: true, title: cmp.label });
      s.setData(cmp.candles.filter((c) => byTime.has(toSec(c.t))).map((c) => ({ time: toSec(c.t), value: c.c })));
      seriesRef.current.push(s);
      legendRef.current.push({ s, label: cmp.label, color: cmp.color });
    }

    // Indicadores: siempre sobre los precios reales (no sobre Heikin Ashi).
    let pane = 1;
    for (const ind of indicators) {
      if (ind.hidden) continue;
      const def = INDICATOR_BY_KEY.get(ind.key);
      if (!def) continue;
      const p = resolveParams(def, ind.params);
      let out: Record<string, (number | null)[]>;
      try {
        out = computeIndicator(ind.key, candles, p);
      } catch {
        continue;
      }
      const target = def.pane === "overlay" ? 0 : pane++;
      const shift = def.shift?.(p) ?? {};
      let first: ISeriesApi<SeriesType> | null = null;
      for (const o of def.outputs) {
        if (def.hidden?.includes(o.key)) continue;
        const vals = out[o.key];
        if (!vals) continue;
        const color = ind.colors[o.key] ?? o.color;
        const k = shift[o.key] ?? 0;
        const pts: { time: UTCTimestamp; value: number; color?: string }[] = [];
        for (let i = 0; i < vals.length; i++) {
          const v = vals[i];
          if (v == null || !Number.isFinite(v)) continue;
          const j = i + k;
          const t =
            j < candles.length
              ? j >= 0
                ? (candles[j] as ChartCandle).t
                : null
              : (candles[candles.length - 1] as ChartCandle).t + (j - candles.length + 1) * tfMs;
          if (t == null) continue;
          pts.push(o.style === "histogram" ? { time: toSec(t), value: v, color: v >= 0 ? `${col.up}aa` : `${col.down}aa` } : { time: toSec(t), value: v });
        }
        const common = { priceLineVisible: false, lastValueVisible: true, title: def.outputs.length > 1 ? o.label : def.label };
        const s =
          o.style === "histogram"
            ? chart.addSeries(HistogramSeries, { ...common, color }, target)
            : chart.addSeries(
                LineSeries,
                o.style === "dots"
                  ? { ...common, color, lineVisible: false, pointMarkersVisible: true, pointMarkersRadius: 1.5 }
                  : { ...common, color, lineWidth: Math.round(ind.width) as 1 | 2 | 3 | 4 },
                target,
              );
        s.setData(pts);
        seriesRef.current.push(s);
        // Con parámetros en la etiqueta («EMA 20», «EMA 50») para distinguir dos instancias del mismo indicador.
        const pv = Object.values(p)
          .filter((x) => typeof x === "number")
          .join(",");
        const base = pv ? `${def.label} ${pv}` : def.label;
        legendRef.current.push({ s, label: def.outputs.length > 1 ? `${base} ${o.label}` : base, color });
        first ??= s;
      }
      if (first && def.levels)
        for (const lv of def.levels)
          first.createPriceLine({ price: lv, color: col.text, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: "" });
    }
    for (const [i, p] of chart.panes().entries()) if (i > 0) p.setStretchFactor(0.35);
    if (hadData && keep) chart.timeScale().setVisibleLogicalRange(keep);
    else chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, candles.length - 160), to: candles.length + 5 });
    bump();
  }, [candles, style, decimals, hasVolume, indicators, compare, formingFrom, markers, priceLines, tfMs, byTime, bump, theme]);

  // Sincronización externa (otros gráficos del espacio).
  useEffect(() => {
    const chart = chartRef.current;
    const main = mainRef.current;
    if (!chart || !main) return;
    syncingRef.current = true;
    if (crosshairT == null) chart.clearCrosshairPosition();
    else {
      const c = byTime.get(toSec(crosshairT));
      if (c) chart.setCrosshairPosition(c.c, toSec(crosshairT), main);
    }
    syncingRef.current = false;
  }, [crosshairT, byTime]);
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !range) return;
    syncingRef.current = true;
    chart.timeScale().setVisibleLogicalRange(range);
    syncingRef.current = false;
  }, [range]);

  // Conversión tiempo/precio ↔ píxeles para la capa de dibujos.
  const toXY = useCallback(
    (pt: DPoint) => {
      const chart = chartRef.current;
      const main = mainRef.current;
      if (!chart || !main) return null;
      const x = chart.timeScale().logicalToCoordinate(logicalOf(times, pt.t, tfMs) as never);
      const y = main.priceToCoordinate(pt.p);
      return x == null || y == null ? null : { x, y };
    },
    [times, tfMs],
  );
  const fromXY = useCallback(
    (x: number, y: number): DPoint | null => {
      const chart = chartRef.current;
      const main = mainRef.current;
      if (!chart || !main) return null;
      const l = chart.timeScale().coordinateToLogical(x);
      const p = main.coordinateToPrice(y);
      if (l == null || p == null) return null;
      // Se ancla al comienzo de la vela más cercana (los dibujos no dependen del zoom).
      return { t: timeOfLogical(times, Math.round(l), tfMs), p: Number(p.toFixed(decimals + 2)) };
    },
    [times, tfMs, decimals],
  );
  const chart = chartRef.current;
  const paneH = chart?.paneSize(0).height ?? 0;
  const paneW = chart?.timeScale().width() ?? 0;

  return (
    <div
      className={`relative w-full touch-none select-none ${className}`}
      onWheel={bump}
      onPointerMove={(e: ReactPointerEvent) => {
        if (e.buttons) bump();
      }}
      onPointerUp={bump}
      role="group"
      aria-label={ariaLabel}
    >
      <div ref={boxRef} className="absolute inset-0" />
      {onCreateDrawing || drawings.length ? (
        <DrawingLayer
          key="layer"
          width={paneW}
          height={paneH}
          tick={tick}
          drawings={drawings}
          tool={tool}
          toolPoints={tool ? (TOOL_BY_KIND.get(tool)?.points ?? 2) : 0}
          selectedId={selectedId}
          onSelect={onSelect}
          onCreate={onCreateDrawing}
          onMove={onMoveDrawing}
          onCancel={onCancelTool}
          toXY={toXY}
          fromXY={fromXY}
          decimals={decimals}
          barsBetween={(a, b) => Math.round(Math.abs(logicalOf(times, b, tfMs) - logicalOf(times, a, tfMs)))}
        />
      ) : null}
    </div>
  );
}
