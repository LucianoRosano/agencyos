"use client";

import type { Result } from "@agencyos/core";
import { TF_KEYS, TF_LABEL, type TfKey } from "@agencyos/core/trading/candles";
import { Badge, Button, cn, Select, Sheet } from "@agencyos/ui";
import { Bell, Columns2, Grid2x2, LayoutPanelLeft, Link2, PencilRuler, Save, Square, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  createAlertDirectAction,
  createDrawingAction,
  listDrawingsAction,
  restoreDrawingAction,
  saveLayoutAction,
  setDefaultLayoutAction,
  setGroupHiddenAction,
  trashDrawingAction,
  updateDrawingAction,
} from "@/app/(app)/trading/actions";
import { useAction } from "@/components/use-action";
import { type DPoint, DRAWING_TOOLS, type Drawing, type DrawingKind, TOOL_BY_KIND } from "./drawing-geometry";
import { DrawingsPanel } from "./drawings-panel";
import { fmtAt, fmtNum, fmtPctF, priceTypeLabel, providerLabel, toneF } from "./fmt";
import { IndicatorSheet } from "./indicator-sheet";
import {
  type ChartCfg,
  COMPARE_COLORS,
  DEFAULT_CHART,
  type IndicatorTemplate,
  type InstrumentOption,
  KIND_GROUP,
  type LayoutCfg,
  type SavedLayout,
  STYLE_LABEL,
} from "./layout-types";
import { type ChartStyle, type CrosshairInfo, PriceChart } from "./price-chart";
import { useCandles } from "./use-candles";

export type { ChartCfg, IndicatorTemplate, InstrumentOption, LayoutCfg, SavedLayout };

import { type WatchList, WatchPanel } from "./watch-panel";

function InstrumentSelect({
  value,
  options,
  onChange,
  id,
  label,
}: {
  value: string;
  options: InstrumentOption[];
  onChange: (k: string) => void;
  id: string;
  label: string;
}) {
  const groups = useMemo(() => {
    const m = new Map<string, InstrumentOption[]>();
    for (const o of options) {
      const g = `${KIND_GROUP[o.kind] ?? o.kind} · ${o.provider === "csv" ? "importados" : o.group}`;
      m.set(g, [...(m.get(g) ?? []), o]);
    }
    return [...m.entries()];
  }, [options]);
  return (
    <label htmlFor={id} className="flex min-w-0 items-center">
      <span className="sr-only">{label}</span>
      <Select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="h-9 min-w-0 max-w-[15rem] font-medium">
        {groups.map(([g, items]) => (
          <optgroup key={g} label={g}>
            {items.map((o) => (
              <option key={o.key} value={o.key}>
                {o.label}
              </option>
            ))}
          </optgroup>
        ))}
      </Select>
    </label>
  );
}

/** Un gráfico del espacio: datos, estado de la fuente y leyenda de la vela bajo el cursor. */
function ChartCell({
  idx,
  cfg,
  active,
  compact,
  options,
  onActivate,
  onChange,
  sync,
  shared,
  tool,
  onToolDone,
  drawings,
  onDrawingsChange,
  selectedDrawing,
  onSelectDrawing,
}: {
  idx: number;
  cfg: ChartCfg;
  active: boolean;
  compact: boolean;
  options: InstrumentOption[];
  onActivate: () => void;
  onChange: (c: Partial<ChartCfg>) => void;
  sync: LayoutCfg["sync"];
  shared: {
    crosshair: number | null;
    setCrosshair: (t: number | null, from: number) => void;
    range: { from: number; to: number; src: number } | null;
    setRange: (r: { from: number; to: number } | null, from: number) => void;
    crossSrc: number;
  };
  tool: DrawingKind | null;
  onToolDone: () => void;
  drawings: Drawing[];
  onDrawingsChange: (d: Drawing[]) => void;
  selectedDrawing: string | null;
  onSelectDrawing: (id: string | null) => void;
}) {
  const { data, error, loading } = useCandles(cfg.instrument, cfg.tf);
  const cmp0 = useCandles(cfg.compare[0] ?? null, cfg.tf);
  const cmp1 = useCandles(cfg.compare[1] ?? null, cfg.tf);
  const cmp2 = useCandles(cfg.compare[2] ?? null, cfg.tf);
  // Solo los datos (estables entre renders); el objeto que devuelve el hook es nuevo cada vez.
  const c0 = cmp0.data;
  const c1 = cmp1.data;
  const c2 = cmp2.data;
  const [info, setInfo] = useState<CrosshairInfo>(null);
  const { exec } = useAction();
  const meta = data?.meta;
  const compare = useMemo(
    () =>
      [c0, c1, c2]
        .map((d, i) =>
          cfg.compare[i] && d ? { key: cfg.compare[i] as string, label: d.meta.label, color: COMPARE_COLORS[i] as string, candles: d.candles } : null,
        )
        .filter((x): x is NonNullable<typeof x> => x !== null),
    [c0, c1, c2, cfg.compare],
  );
  const visibleDrawings = useMemo(() => drawings.filter((d) => !d.tf || sync.drawings || d.tf === cfg.tf), [drawings, sync.drawings, cfg.tf]);
  const last = data?.candles.at(-1);
  const prev = data?.candles.at(-2);
  const shown = info?.candle ?? last ?? null;
  const ch = last && prev ? last.c / prev.c - 1 : null;

  const create = useCallback(
    (kind: DrawingKind, points: DPoint[]) => {
      onToolDone();
      const text = kind === "texto" ? (window.prompt("Texto del dibujo:")?.trim() ?? "") : "";
      if (kind === "texto" && !text) return;
      exec(
        () =>
          createDrawingAction({
            instrument: cfg.instrument,
            tf: sync.drawings ? null : cfg.tf,
            kind,
            points,
            style: text ? { text } : {},
            groupName: "General",
          }) as Promise<Result<Drawing>>,
        {
          onDone: (row) => onDrawingsChange([...drawings, row]),
        },
      );
    },
    [cfg.instrument, cfg.tf, sync.drawings, drawings, onDrawingsChange, exec, onToolDone],
  );
  const move = useCallback(
    (id: string, points: DPoint[]) => {
      onDrawingsChange(drawings.map((d) => (d.id === id ? { ...d, points } : d)));
      exec(() => updateDrawingAction(id, { points }));
    },
    [drawings, onDrawingsChange, exec],
  );

  return (
    <section
      className={cn("flex min-w-0 flex-col rounded-[var(--radius-card)] border bg-surface", active ? "border-accent/60" : "border-border")}
      onPointerDown={onActivate}
      aria-label={`Gráfico ${idx + 1}${meta ? `: ${meta.label}` : ""}`}
    >
      <div className="flex flex-wrap items-center gap-1.5 border-b border-border px-2 py-1.5">
        <InstrumentSelect
          id={`ins-${idx}`}
          label={`Activo del gráfico ${idx + 1}`}
          value={cfg.instrument}
          options={options}
          onChange={(k) => onChange({ instrument: k })}
        />
        <label htmlFor={`tf-${idx}`} className="flex items-center">
          <span className="sr-only">Temporalidad del gráfico {idx + 1}</span>
          <Select id={`tf-${idx}`} value={cfg.tf} onChange={(e) => onChange({ tf: e.target.value as TfKey })} className="h-9 w-[6.5rem]">
            {TF_KEYS.map((t) => {
              const ok = !meta || meta.tfs.includes(t);
              return (
                <option key={t} value={t} disabled={!ok}>
                  {TF_LABEL[t]}
                  {ok ? "" : " (sin datos)"}
                </option>
              );
            })}
          </Select>
        </label>
        {!compact ? (
          <label htmlFor={`st-${idx}`} className="flex items-center">
            <span className="sr-only">Tipo de gráfico</span>
            <Select id={`st-${idx}`} value={cfg.style} onChange={(e) => onChange({ style: e.target.value as ChartStyle })} className="h-9 w-[8.5rem]">
              {Object.entries(STYLE_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </label>
        ) : null}
        <button
          type="button"
          aria-pressed={cfg.log}
          onClick={() => onChange({ log: !cfg.log })}
          className={cn(
            "h-9 rounded-[var(--radius-control)] border px-2.5 text-[12px] font-medium",
            cfg.log ? "border-accent bg-accent/10 text-text" : "border-border text-text-muted",
          )}
          title="Escala logarítmica"
        >
          Log
        </button>
        {meta ? (
          <span className="ml-auto flex min-w-0 items-center gap-2 text-[12px]">
            <span className="font-mono tabular-nums">{fmtNum(last?.c, meta.decimals)}</span>
            <span className={cn("font-mono tabular-nums", toneF(ch))}>{fmtPctF(ch)}</span>
          </span>
        ) : null}
      </div>
      {cfg.compare.length ? (
        <div className="flex flex-wrap items-center gap-1.5 px-2 pt-1.5 text-[12px] text-text-muted">
          Comparando en %:
          {cfg.compare.map((k, i) => (
            <span key={k} className="inline-flex items-center gap-1 rounded-md border border-border px-1.5 py-0.5">
              <span className="size-2 rounded-full" style={{ background: COMPARE_COLORS[i] }} aria-hidden />
              {options.find((o) => o.key === k)?.label ?? k}
              <button
                type="button"
                className="grid size-6 place-items-center"
                onClick={() => onChange({ compare: cfg.compare.filter((x) => x !== k) })}
                aria-label="Quitar comparación"
              >
                <X className="size-3" aria-hidden />
              </button>
            </span>
          ))}
        </div>
      ) : null}
      <div className="flex min-h-5 flex-wrap items-center gap-x-3 gap-y-0.5 px-2 pt-1 font-mono text-[11px] tabular-nums text-text-muted" aria-live="off">
        {shown && meta ? (
          <>
            <span>{fmtAt(shown.t)}</span>
            {meta.hasRange ? (
              <>
                <span>A {fmtNum(shown.o, meta.decimals)}</span>
                <span>M {fmtNum(shown.h, meta.decimals)}</span>
                <span>m {fmtNum(shown.l, meta.decimals)}</span>
              </>
            ) : null}
            <span>C {fmtNum(shown.c, meta.decimals)}</span>
            {meta.hasVolume && shown.v != null ? <span>V {fmtNum(shown.v, 0)}</span> : null}
            {info?.values
              .filter((v) => v.label !== "Cierre" && v.label !== "Volumen" && v.value != null)
              .slice(0, 6)
              .map((v) => (
                <span key={`${v.label}-${v.color}`} className="inline-flex items-center gap-1">
                  <span aria-hidden className="inline-block size-2 rounded-full" style={{ background: v.color }} />
                  {v.label} {fmtNum(v.value, meta.decimals)}
                </span>
              ))}
          </>
        ) : null}
      </div>
      <div className="relative min-h-0 flex-1 px-1 pb-1">
        {error ? (
          <div className="grid h-full min-h-[260px] place-items-center p-6 text-center text-sm text-text-muted" role="status">
            {error}
          </div>
        ) : !data && loading ? (
          <div className="grid h-full min-h-[260px] place-items-center text-sm text-text-muted" role="status">
            Cargando velas…
          </div>
        ) : data && data.candles.length === 0 ? (
          <div className="grid h-full min-h-[260px] place-items-center p-6 text-center text-sm text-text-muted" role="status">
            Todavía no hay datos guardados para este activo. Si el proveedor no responde, no se muestran velas inventadas.
          </div>
        ) : data ? (
          <PriceChart
            candles={data.candles}
            tf={cfg.tf}
            decimals={data.meta.decimals}
            hasVolume={data.meta.hasVolume}
            style={data.meta.hasRange ? cfg.style : cfg.style === "area" ? "area" : "linea"}
            log={cfg.log}
            indicators={cfg.indicators}
            compare={compare}
            drawings={visibleDrawings}
            tool={active ? tool : null}
            selectedId={selectedDrawing}
            onSelect={onSelectDrawing}
            onCreateDrawing={create}
            onMoveDrawing={move}
            onCancelTool={onToolDone}
            onCrosshair={sync.crosshair ? (t) => shared.setCrosshair(t, idx) : undefined}
            crosshairT={sync.crosshair && shared.crossSrc !== idx ? shared.crosshair : null}
            onRange={sync.range ? (r) => shared.setRange(r ? { from: r.from, to: r.to } : null, idx) : undefined}
            range={sync.range && shared.range && shared.range.src !== idx ? (shared.range as never) : null}
            formingFrom={data.formingFrom}
            onInfo={setInfo}
            className={compact ? "h-[300px] md:h-[340px]" : "h-[380px] md:h-[min(62vh,640px)]"}
            ariaLabel={`Gráfico de ${data.meta.label} en ${TF_LABEL[cfg.tf]}: ${data.candles.length} velas de ${providerLabel(data.meta.provider)}`}
          />
        ) : null}
      </div>
      {data ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border px-2 py-1.5 text-[11px] text-text-muted">
          <span>{providerLabel(data.meta.provider)}</span>
          <span>· {priceTypeLabel(data.meta.priceType)}</span>
          <span>· {data.meta.delay}</span>
          {data.sourceTf !== data.tf ? <span>· armado desde velas de {TF_LABEL[data.sourceTf]}</span> : null}
          <span>· datos hasta {fmtAt(data.lastTs)}</span>
          {data.stale ? <Badge tone="warning">Sin datos nuevos</Badge> : null}
          {data.error ? <Badge tone="danger">Último pedido falló</Badge> : null}
          {data.formingFrom ? <Badge tone="neutral">Última vela en formación</Badge> : null}
          {data.meta.provider === "binance" ? <span>· se actualiza cada 20 s (consulta periódica, no streaming)</span> : null}
        </div>
      ) : null}
    </section>
  );
}

export function Terminal({
  options,
  initialLayout,
  layouts,
  watchlists,
  templates,
  initialDrawings,
}: {
  options: InstrumentOption[];
  initialLayout: { id: string | null; name: string; config: LayoutCfg };
  layouts: SavedLayout[];
  watchlists: WatchList[];
  templates: IndicatorTemplate[];
  initialDrawings: Drawing[];
}) {
  const [layoutId, setLayoutId] = useState(initialLayout.id);
  const [layoutName, setLayoutName] = useState(initialLayout.name);
  const [cfg, setCfg] = useState<LayoutCfg>(initialLayout.config);
  const [saved, setSaved] = useState(layouts);
  const [activeIdx, setActiveIdx] = useState(0);
  const [tool, setTool] = useState<DrawingKind | null>(null);
  const [drawingsBy, setDrawingsBy] = useState<Record<string, Drawing[]>>(() => ({ [initialLayout.config.charts[0]?.instrument ?? ""]: initialDrawings }));
  const [selectedDrawing, setSelectedDrawing] = useState<string | null>(null);
  const [cross, setCross] = useState<{ t: number | null; src: number }>({ t: null, src: -1 });
  const [range, setRange] = useState<{ from: number; to: number; src: number } | null>(null);
  const [side, setSide] = useState<"lista" | "info" | "dibujos">("lista");
  const { exec, pending } = useAction();
  const active = cfg.charts[activeIdx] ?? cfg.charts[0];
  const count = Number(cfg.grid);

  // Dibujos del activo de cada gráfico (se piden una vez por activo).
  useEffect(() => {
    for (const c of cfg.charts.slice(0, count)) {
      if (drawingsBy[c.instrument]) continue;
      setDrawingsBy((m) => ({ ...m, [c.instrument]: [] }));
      void listDrawingsAction(c.instrument).then((r) => {
        if (r.ok) setDrawingsBy((m) => ({ ...m, [c.instrument]: r.data as Drawing[] }));
      });
    }
  }, [cfg.charts, count, drawingsBy]);

  const setChart = (i: number, patch: Partial<ChartCfg>) =>
    setCfg((cur) => {
      const charts = cur.charts.map((c, j) => {
        if (j === i) return { ...c, ...patch };
        // Sincronización de símbolo y temporalidad entre gráficos.
        const p: Partial<ChartCfg> = {};
        if (cur.sync.symbol && patch.instrument) p.instrument = patch.instrument;
        if (cur.sync.tf && patch.tf) p.tf = patch.tf;
        return { ...c, ...p };
      });
      return { ...cur, charts };
    });
  const setGrid = (g: LayoutCfg["grid"]) =>
    setCfg((cur) => {
      const n = Number(g);
      const charts = [...cur.charts];
      const pool = ["frankfurter:EURUSD", "fred:SP500", "binance:ETHUSDT", "fred:DCOILWTICO"];
      while (charts.length < n) charts.push(DEFAULT_CHART(pool.find((k) => !charts.some((c) => c.instrument === k)) ?? (charts[0] as ChartCfg).instrument));
      if (activeIdx >= n) setActiveIdx(0);
      return { ...cur, grid: g, charts: charts.slice(0, Math.max(n, cur.charts.length)).slice(0, 4) };
    });

  const save = (asNew: boolean) => {
    const name = asNew ? window.prompt("Nombre del espacio (por ejemplo «Forex», «Futuros», «Scalping»):", layoutName)?.trim() : layoutName;
    if (!name) return;
    const config = { ...cfg, charts: cfg.charts.slice(0, Math.max(1, Number(cfg.grid))) };
    exec(
      () =>
        saveLayoutAction({ id: asNew ? undefined : (layoutId ?? undefined), name, config }) as Promise<
          Result<{ id: string; name: string; isDefault: boolean }>
        >,
      {
        success: `Guardaste el espacio «${name}»`,
        onDone: (row) => {
          setLayoutId(row.id);
          setLayoutName(row.name);
          setSaved((s) =>
            [...s.filter((x) => x.id !== row.id), { id: row.id, name: row.name, isDefault: row.isDefault, config }].sort((a, b) =>
              a.name.localeCompare(b.name),
            ),
          );
        },
      },
    );
  };
  const load = (l: SavedLayout) => {
    setLayoutId(l.id);
    setLayoutName(l.name);
    setCfg(l.config);
    setActiveIdx(0);
    setTool(null);
  };

  const activeDrawings = drawingsBy[active?.instrument ?? ""] ?? [];
  const setActiveDrawings = (d: Drawing[]) => active && setDrawingsBy((m) => ({ ...m, [active.instrument]: d }));
  const removeDrawing = (id: string) => {
    const before = activeDrawings;
    setActiveDrawings(before.filter((d) => d.id !== id));
    setSelectedDrawing(null);
    exec(() => trashDrawingAction(id), {
      success: "Dibujo a la papelera",
      undo: async () => {
        const r = await restoreDrawingAction(id);
        if (r.ok) setActiveDrawings(before);
        return r;
      },
    });
  };
  useEffect(() => {
    if (!selectedDrawing) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "Delete" || e.key === "Backspace") && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement))
        removeDrawing(selectedDrawing);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const quickAlert = (kind: "precio_arriba" | "precio_abajo") => {
    if (!active) return;
    const raw = window.prompt(kind === "precio_arriba" ? "Avisarme cuando el cierre supere:" : "Avisarme cuando el cierre baje de:");
    const price = raw ? Number(raw.replace(/\./g, "").replace(",", ".")) : Number.NaN;
    if (!Number.isFinite(price)) return;
    exec(() => createAlertDirectAction({ instrument: active.instrument, tf: active.tf, kind, params: JSON.stringify({ price }), cooldownMin: "240" }), {
      success: "Alerta creada. Se revisa con cada vela cerrada.",
    });
  };

  const gridCls = count === 1 ? "grid-cols-1" : count === 2 ? "grid-cols-1 xl:grid-cols-2" : "grid-cols-1 lg:grid-cols-2";

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 rounded-[var(--radius-card)] border border-border bg-surface p-2">
        <div className="flex items-center gap-1" role="group" aria-label="Cantidad de gráficos">
          {(
            [
              ["1", <Square key="1" />, "Un gráfico"],
              ["2", <Columns2 key="2" />, "Dos gráficos"],
              ["4", <Grid2x2 key="4" />, "Cuatro gráficos"],
            ] as const
          ).map(([g, icon, label]) => (
            <button
              key={g}
              type="button"
              aria-pressed={cfg.grid === g}
              aria-label={label}
              title={label}
              onClick={() => setGrid(g)}
              className={cn(
                "grid size-10 place-items-center rounded-[var(--radius-control)] border [&>svg]:size-4",
                cfg.grid === g ? "border-accent bg-accent/10" : "border-border text-text-muted",
              )}
            >
              {icon}
            </button>
          ))}
        </div>
        <IndicatorSheet
          indicators={active?.indicators ?? []}
          templates={templates}
          meta={options.find((o) => o.key === active?.instrument)}
          onChange={(indicators) => setChart(activeIdx, { indicators })}
        />
        <label htmlFor="tool" className="flex items-center gap-1.5">
          <PencilRuler className="size-4 text-text-muted" aria-hidden />
          <span className="sr-only">Herramienta de dibujo</span>
          <Select id="tool" value={tool ?? ""} onChange={(e) => setTool((e.target.value || null) as DrawingKind | null)} className="h-10 w-[13rem]">
            <option value="">Dibujar…</option>
            {DRAWING_TOOLS.map((t) => (
              <option key={t.kind} value={t.kind}>
                {t.label}
              </option>
            ))}
          </Select>
        </label>
        <label htmlFor="cmp" className="flex items-center">
          <span className="sr-only">Comparar con otro activo</span>
          <Select
            id="cmp"
            value=""
            disabled={!active || active.compare.length >= 3}
            onChange={(e) => active && e.target.value && setChart(activeIdx, { compare: [...active.compare, e.target.value].slice(0, 3) })}
            className="h-10 w-[11rem]"
          >
            <option value="">Comparar con…</option>
            {options
              .filter((o) => o.key !== active?.instrument && !active?.compare.includes(o.key))
              .map((o) => (
                <option key={o.key} value={o.key}>
                  {o.label}
                </option>
              ))}
          </Select>
        </label>
        <Sheet
          title="Sincronizar gráficos"
          description="Qué comparten los gráficos de este espacio."
          trigger={
            <Button variant="outline" size="md" className="gap-1.5">
              <Link2 className="size-4" aria-hidden /> Sincronizar
            </Button>
          }
        >
          <div className="flex flex-col gap-1">
            {(
              [
                ["symbol", "Mismo activo"],
                ["tf", "Misma temporalidad"],
                ["crosshair", "Cursor (cruz)"],
                ["range", "Rango de tiempo visible"],
                ["drawings", "Dibujos en todas las temporalidades"],
              ] as const
            ).map(([k, label]) => (
              <label key={k} className="flex min-h-11 items-center gap-3 text-sm">
                <input
                  type="checkbox"
                  className="size-4"
                  checked={cfg.sync[k]}
                  onChange={(e) => setCfg((c) => ({ ...c, sync: { ...c.sync, [k]: e.target.checked } }))}
                />
                {label}
              </label>
            ))}
          </div>
        </Sheet>
        <Button variant="outline" onClick={() => quickAlert("precio_arriba")} className="gap-1.5" title="Alerta de precio para el gráfico activo">
          <Bell className="size-4" aria-hidden /> Alerta
        </Button>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Sheet
            title="Espacios de trabajo"
            description="Guardá combinaciones de gráficos, indicadores y paneles (por ejemplo Forex, Futuros o Swing)."
            trigger={
              <Button variant="outline" className="gap-1.5">
                <LayoutPanelLeft className="size-4" aria-hidden /> {layoutName}
              </Button>
            }
          >
            {saved.length ? (
              <ul className="flex flex-col divide-y divide-border">
                {saved.map((l) => (
                  <li key={l.id} className="flex items-center justify-between gap-2 py-2">
                    <button type="button" className="min-h-11 text-left text-sm font-medium hover:underline" onClick={() => load(l)}>
                      {l.name}
                      {l.isDefault ? <span className="ml-2 text-[12px] text-text-muted">(se abre al entrar)</span> : null}
                    </button>
                    {!l.isDefault ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          exec(() => setDefaultLayoutAction(l.id), {
                            success: `«${l.name}» se abre al entrar`,
                            onDone: () => setSaved((s) => s.map((x) => ({ ...x, isDefault: x.id === l.id }))),
                          })
                        }
                      >
                        Abrir al entrar
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-text-muted">Todavía no guardaste espacios.</p>
            )}
            <div className="mt-4 flex gap-2">
              <Button variant="primary" onClick={() => save(true)} loading={pending}>
                Guardar como nuevo
              </Button>
            </div>
          </Sheet>
          <Button variant="primary" onClick={() => save(!layoutId)} loading={pending} className="gap-1.5">
            <Save className="size-4" aria-hidden /> Guardar
          </Button>
        </div>
      </div>
      {tool ? (
        <p className="flex flex-wrap items-center gap-2 rounded-md border border-accent/40 bg-accent/5 px-3 py-2 text-[13px]" role="status">
          <strong>{TOOL_BY_KIND.get(tool)?.label}:</strong> {TOOL_BY_KIND.get(tool)?.hint} Se dibuja en el gráfico activo.
          <Button size="sm" variant="ghost" onClick={() => setTool(null)}>
            Cancelar
          </Button>
        </p>
      ) : null}
      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className={cn("grid min-w-0 gap-3", gridCls)}>
          {cfg.charts.slice(0, count).map((c, i) => (
            <ChartCell
              // biome-ignore lint/suspicious/noArrayIndexKey: la posición en la cuadrícula es la identidad del gráfico
              key={i}
              idx={i}
              cfg={c}
              active={i === activeIdx}
              compact={count > 1}
              options={options}
              onActivate={() => setActiveIdx(i)}
              onChange={(p) => setChart(i, p)}
              sync={cfg.sync}
              shared={{
                crosshair: cross.t,
                crossSrc: cross.src,
                setCrosshair: (t, src) => setCross({ t, src }),
                range,
                setRange: (r, src) => setRange(r ? { ...r, src } : null),
              }}
              tool={tool}
              onToolDone={() => setTool(null)}
              drawings={drawingsBy[c.instrument] ?? []}
              onDrawingsChange={(d) => setDrawingsBy((m) => ({ ...m, [c.instrument]: d }))}
              selectedDrawing={selectedDrawing}
              onSelectDrawing={setSelectedDrawing}
            />
          ))}
        </div>
        <aside className="flex min-w-0 flex-col gap-2" aria-label="Paneles del terminal">
          <div className="flex gap-1 rounded-[var(--radius-control)] border border-border bg-surface p-1" role="tablist" aria-label="Panel lateral">
            {(
              [
                ["lista", "Listas"],
                ["info", "Activo"],
                ["dibujos", "Dibujos"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={side === k}
                onClick={() => setSide(k)}
                className={cn("h-9 flex-1 rounded-md text-[13px] font-medium", side === k ? "bg-surface-2 text-text" : "text-text-muted")}
              >
                {label}
              </button>
            ))}
          </div>
          <div role="tabpanel" className="min-w-0">
            {side === "lista" ? (
              <WatchPanel lists={watchlists} activeKey={active?.instrument ?? null} onPick={(k) => setChart(activeIdx, { instrument: k })} options={options} />
            ) : side === "info" ? (
              <InfoPanel instrument={active?.instrument ?? null} tf={active?.tf ?? "1D"} options={options} />
            ) : (
              <DrawingsPanel
                drawings={activeDrawings}
                selectedId={selectedDrawing}
                onSelect={setSelectedDrawing}
                onRemove={removeDrawing}
                onChange={(id, patch) => {
                  setActiveDrawings(activeDrawings.map((d) => (d.id === id ? { ...d, ...patch } : d)));
                  exec(() => updateDrawingAction(id, patch));
                }}
                onToggleGroup={(group, hidden) => {
                  setActiveDrawings(activeDrawings.map((d) => (d.groupName === group ? { ...d, hidden } : d)));
                  if (active) exec(() => setGroupHiddenAction(active.instrument, group, hidden));
                }}
                instrument={active?.instrument ?? ""}
              />
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

function InfoPanel({ instrument, tf, options }: { instrument: string | null; tf: TfKey; options: InstrumentOption[] }) {
  const { data } = useCandles(instrument, tf, 300);
  const opt = options.find((o) => o.key === instrument);
  if (!instrument || !opt) return <p className="text-sm text-text-muted">Elegí un activo.</p>;
  const m = data?.meta;
  const q = data?.quality?.counts ?? {};
  const issues = Object.entries(q).filter(([, n]) => n > 0);
  return (
    <div className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-border bg-surface p-3 text-[13px]">
      <div>
        <p className="font-semibold">{opt.label}</p>
        <p className="text-text-muted">{instrument}</p>
      </div>
      {m ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
          <dt className="text-text-muted">Proveedor</dt>
          <dd>{providerLabel(m.provider)}</dd>
          <dt className="text-text-muted">Precio</dt>
          <dd>{priceTypeLabel(m.priceType)}</dd>
          <dt className="text-text-muted">Demora</dt>
          <dd>{m.delay}</dd>
          <dt className="text-text-muted">Moneda</dt>
          <dd>{m.quote}</dd>
          <dt className="text-text-muted">Temporalidades</dt>
          <dd>{m.tfs.map((t) => TF_LABEL[t]).join(", ")}</dd>
          <dt className="text-text-muted">Volumen</dt>
          <dd>{m.hasVolume ? "Sí (de la fuente)" : "No disponible"}</dd>
          <dt className="text-text-muted">Máx./mín.</dt>
          <dd>{m.hasRange ? "Sí" : "No: la fuente da un solo valor por día"}</dd>
          <dt className="text-text-muted">Última vela</dt>
          <dd>{fmtAt(data?.lastTs)}</dd>
          <dt className="text-text-muted">Consulta</dt>
          <dd>{fmtAt(data?.fetchedAt ?? null)}</dd>
          <dt className="text-text-muted">Calidad</dt>
          <dd>{issues.length ? issues.map(([k, n]) => `${k}: ${n}`).join(" · ") : data?.quality ? "Sin problemas detectados" : "Sin revisar todavía"}</dd>
        </dl>
      ) : (
        <p className="text-text-muted">Cargando…</p>
      )}
      {m ? <p className="text-[12px] leading-relaxed text-text-faint">{m.license}</p> : null}
      {m?.kind === "forex" && m.provider === "frankfurter" ? (
        <p className="text-[12px] leading-relaxed text-text-muted">
          Es la referencia diaria del BCE: no es un precio operable ni tiene bid/ask. Para spreads e intradía, importá velas de tu broker en Datos.
        </p>
      ) : null}
    </div>
  );
}
