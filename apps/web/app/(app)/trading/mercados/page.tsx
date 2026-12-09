import { KIND_LABEL } from "@agencyos/core/trading/catalog";
import { ANOMALY_LABEL } from "@agencyos/core/trading/stats";
import { HEATMAP_PERIODS, type HeatCell, type HeatPeriod, heatmap } from "@agencyos/modules/trading/queries";
import { Badge, BlockCard, cn, EmptyState } from "@agencyos/ui";
import { Activity, LayoutGrid, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { terminalHref } from "@/components/trading/bits";
import { fmtAt, fmtCompact, fmtDayUtc, fmtNum, fmtPctF, providerLabel, toneF } from "@/components/trading/fmt";
import { TradingHeader } from "@/components/trading/header";
import { tradingCtx } from "@/components/trading/server";
import { squarify } from "@/components/trading/treemap";

export const metadata = { title: "Mapa de mercados" };

const SIZES = { igual: "Igual", volatilidad: "Volatilidad", actividad: "Actividad (volumen)" } as const;
type Size = keyof typeof SIZES;
/** Variación que satura el color, según el período (para que 1 hora y 1 año se lean igual de bien). */
const SCALE: Record<HeatPeriod, number> = { "1h": 0.005, "4h": 0.01, "1D": 0.02, "1W": 0.04, "1M": 0.08, "3M": 0.12, YTD: 0.2, "1Y": 0.25 };

function tint(chg: number | null, scale: number) {
  if (chg == null) return "var(--surface-2)";
  const k = Math.min(1, Math.abs(chg) / scale);
  const pct = Math.round(10 + 45 * k);
  return `color-mix(in oklab, var(${chg >= 0 ? "--success" : "--danger"}) ${pct}%, var(--surface))`;
}

const when = (c: HeatCell) => (c.at == null ? "—" : c.provider === "frankfurter" || c.provider === "fred" ? fmtDayUtc(c.at) : fmtAt(c.at));

export default async function MarketsPage({ searchParams }: { searchParams: Promise<{ p?: string; t?: string; c?: string }> }) {
  const ctx = await tradingCtx();
  const sp = await searchParams;
  const period: HeatPeriod = sp.p && sp.p in HEATMAP_PERIODS ? (sp.p as HeatPeriod) : "1D";
  const size: Size = sp.t && sp.t in SIZES ? (sp.t as Size) : "igual";
  const d = await heatmap(ctx, period);
  const classes = [...new Set(d.cells.map((c) => c.kind))];
  const cls = sp.c && classes.includes(sp.c) ? sp.c : null;
  const cells = d.cells.filter((c) => (cls ? c.kind === cls : c.kind !== "macro"));
  const href = (o: { p?: string; t?: string; c?: string | null }) => {
    const q = new URLSearchParams();
    const pp = o.p ?? period;
    const tt = o.t ?? size;
    const cc = o.c === undefined ? cls : o.c;
    if (pp !== "1D") q.set("p", pp);
    if (tt !== "igual") q.set("t", tt);
    if (cc) q.set("c", cc);
    const s = q.toString();
    return `/trading/mercados${s ? `?${s}` : ""}`;
  };
  const withChange = cells.filter((c) => c.changePct != null);
  const weightOf = (c: HeatCell) => (size === "volatilidad" ? (c.vol20 ?? 0) : size === "actividad" ? (c.activity ?? 0) : 1);
  const mapCells = withChange.filter((c) => weightOf(c) > 0);
  const missingSize = withChange.length - mapCells.length;
  const W = 100;
  const H = 56;
  const rects = squarify(
    mapCells.map((c) => (size === "actividad" ? Math.sqrt(weightOf(c)) : weightOf(c))),
    W,
    H,
  );
  const ranked = [...cells].sort((a, b) => (b.changePct ?? Number.NEGATIVE_INFINITY) - (a.changePct ?? Number.NEGATIVE_INFINITY));
  const anomalies = cells.flatMap((c) => c.anomalies.map((a) => ({ c, a })));
  const scale = SCALE[period];
  const pill = (active: boolean) =>
    cn(
      "inline-flex min-h-11 items-center rounded-full border px-3 text-[13px]",
      active ? "border-accent bg-accent-soft text-text" : "border-border text-text-muted hover:text-text",
    );

  return (
    <div className="mx-auto max-w-[1400px]">
      <TradingHeader
        active="mercados"
        title="Mapa de mercados"
        description="Qué sube, qué baja y dónde está la volatilidad, con los activos que tienen datos. El color es la variación del período; el tamaño, lo que elijas."
      />
      <div className="mb-4 flex flex-col gap-2">
        <nav aria-label="Período" className="flex flex-wrap gap-2">
          {(Object.keys(HEATMAP_PERIODS) as HeatPeriod[]).map((p) => (
            <Link key={p} href={href({ p })} className={pill(p === period)} aria-current={p === period ? "page" : undefined}>
              {HEATMAP_PERIODS[p].label}
            </Link>
          ))}
        </nav>
        <nav aria-label="Clase de activo" className="flex flex-wrap gap-2">
          <Link href={href({ c: null })} className={pill(!cls)} aria-current={!cls ? "page" : undefined}>
            Todos
          </Link>
          {classes.map((k) => (
            <Link key={k} href={href({ c: k })} className={pill(cls === k)} aria-current={cls === k ? "page" : undefined}>
              {KIND_LABEL[k as keyof typeof KIND_LABEL] ?? k}
            </Link>
          ))}
        </nav>
        <nav aria-label="Tamaño de cada rectángulo" className="flex flex-wrap items-center gap-2">
          <span className="text-[13px] text-text-muted">Tamaño:</span>
          {(Object.keys(SIZES) as Size[]).map((t) => (
            <Link key={t} href={href({ t })} className={pill(t === size)} aria-current={t === size ? "page" : undefined}>
              {SIZES[t]}
            </Link>
          ))}
        </nav>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <BlockCard icon={<LayoutGrid />} title={`Mapa · ${HEATMAP_PERIODS[period].label}`} className="lg:col-span-2">
          {mapCells.length ? (
            <>
              <div className="relative w-full overflow-hidden rounded-[var(--radius-control)]" style={{ aspectRatio: `${W} / ${H}` }} aria-hidden="true">
                {mapCells.map((c, i) => {
                  const r = rects[i];
                  if (!r || r.w <= 0) return null;
                  const big = r.w * r.h > 70;
                  return (
                    <Link
                      key={c.key}
                      href={terminalHref(c.key)}
                      tabIndex={-1}
                      title={`${c.label}: ${fmtPctF(c.changePct)}`}
                      className="absolute flex flex-col items-center justify-center overflow-hidden border border-surface p-0.5 text-center text-text hover:brightness-110"
                      style={{
                        left: `${(r.x / W) * 100}%`,
                        top: `${(r.y / H) * 100}%`,
                        width: `${(r.w / W) * 100}%`,
                        height: `${(r.h / H) * 100}%`,
                        background: tint(c.changePct, scale),
                      }}
                    >
                      {big ? (
                        <>
                          <span className="max-w-full truncate text-[12px] font-medium leading-tight">{c.label}</span>
                          <span className="font-mono text-[11px] tabular-nums leading-tight">{fmtPctF(c.changePct, 1)}</span>
                        </>
                      ) : null}
                    </Link>
                  );
                })}
              </div>
              <p className="mt-2 text-[12px] text-text-muted">
                El color se satura en ±{fmtNum(scale * 100, 1)} %. Tocá un activo de la lista para abrirlo en el terminal.
                {size === "actividad" ? " Tamaño: raíz del volumen en moneda de cotización (solo donde la fuente da volumen)." : ""}
                {size === "volatilidad" ? " Tamaño: volatilidad anualizada de 20 días." : ""}
                {missingSize ? ` ${missingSize} activos quedan afuera porque su fuente no da ese dato.` : ""}
              </p>
            </>
          ) : (
            <EmptyState
              compact
              icon={<LayoutGrid />}
              title="Sin variaciones para este período"
              description={
                HEATMAP_PERIODS[period].intraday
                  ? "Para 1 y 4 horas hacen falta datos intradía: solo cripto (Binance) o series que importes."
                  : "Todavía no hay datos guardados. Se descargan al abrir cada activo o con los procesos diarios."
              }
            />
          )}
        </BlockCard>

        <BlockCard icon={<TriangleAlert />} title={`Movimientos inusuales (${anomalies.length})`}>
          {anomalies.length ? (
            <ul className="flex flex-col gap-3">
              {anomalies.map(({ c, a }) => (
                <li key={`${c.key}-${a.kind}`} className="text-[13px]">
                  <Link href={terminalHref(c.key, "1D")} className="font-medium text-text hover:underline">
                    {c.label}
                  </Link>
                  <span className="text-text"> · {ANOMALY_LABEL[a.kind]}</span>
                  <p className="text-[12px] text-text-muted">
                    {fmtNum(a.score, 1)} {a.kind === "retorno" ? "desvíos" : "veces"} · {a.reference} · {a.method} · vela del {fmtDayUtc(a.t)}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-text-muted">
              Nada fuera de lo habitual en las últimas velas diarias. Se busca: retorno a 3 o más desvíos, volumen o rango 3 veces el promedio y ATR en
              percentil 95. Es evidencia estadística, no una señal.
            </p>
          )}
        </BlockCard>

        <BlockCard icon={<Activity />} title="Rendimiento" className="lg:col-span-3">
          <ul className="grid gap-x-6 md:grid-cols-2 xl:grid-cols-3">
            {ranked.map((c) => (
              <li key={c.key} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 border-b border-border py-2">
                <Link href={terminalHref(c.key)} className="min-w-0 flex-1 truncate text-sm font-medium text-text hover:underline">
                  {c.label}
                </Link>
                <span className="font-mono text-sm tabular-nums text-text">{fmtNum(c.last, c.last != null && c.last < 10 ? 4 : 2)}</span>
                <span className={cn("w-20 text-right font-mono text-[13px] tabular-nums", toneF(c.changePct))}>{fmtPctF(c.changePct)}</span>
                <span className="w-full text-[11px] text-text-muted">
                  {KIND_LABEL[c.kind as keyof typeof KIND_LABEL] ?? c.kind} · {providerLabel(c.provider)} · {when(c)}
                  {c.vol20 != null ? ` · vol. anual ${fmtNum(c.vol20 * 100, 0)} %` : ""}
                  {c.trend ? ` · ${c.trend} vs. media de 50` : ""}
                  {c.rsi14 != null ? ` · RSI ${fmtNum(c.rsi14, 0)}` : ""}
                  {c.activity != null ? ` · actividad ${fmtCompact(c.activity)}` : ""}
                  {c.anomalies.length ? " · " : ""}
                  {c.anomalies.length ? <Badge tone="warning">inusual</Badge> : null}
                  {c.note ? <span className="text-warning"> · {c.note}</span> : null}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[12px] text-text-muted">
            Sin capitalización ni sectores de acciones: ninguna fuente conectada los da con licencia para mostrar. «Tendencia» es solo el precio contra su media
            de 50 días (±1 %).
          </p>
        </BlockCard>
      </div>
    </div>
  );
}
