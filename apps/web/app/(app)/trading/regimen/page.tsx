import { TF_LABEL, type TfKey } from "@agencyos/core/trading/candles";
import { RANGE_LABEL, TREND_LABEL, type TrendRegime, VOL_LABEL } from "@agencyos/core/trading/regime";
import { instrumentsFor, regimeView, strategyRegimeMatrix } from "@agencyos/modules/trading/queries";
import { Badge, BlockCard, Button, EmptyState, Field, Select } from "@agencyos/ui";
import { Compass, History, Layers, Swords } from "lucide-react";
import Link from "next/link";
import { terminalHref } from "@/components/trading/bits";
import { fmtAt, fmtDayUtc, fmtNum } from "@/components/trading/fmt";
import { TradingHeader } from "@/components/trading/header";
import { tradingCtx } from "@/components/trading/server";

export const metadata = { title: "Régimen de mercado" };

const TREND_TONE: Record<TrendRegime, "success" | "danger" | "neutral" | "warning" | "info"> = {
  alcista: "success",
  bajista: "danger",
  lateral: "neutral",
  transicion: "warning",
  sin_datos: "neutral",
};
const TREND_COLOR: Record<TrendRegime, string> = {
  alcista: "var(--success)",
  bajista: "var(--danger)",
  lateral: "var(--surface-3)",
  transicion: "var(--warning)",
  sin_datos: "var(--surface-2)",
};

export default async function RegimePage({ searchParams }: { searchParams: Promise<{ k?: string; tf?: string }> }) {
  const ctx = await tradingCtx();
  const sp = await searchParams;
  const metas = await instrumentsFor(ctx);
  const meta = metas.find((m) => m.key === sp.k) ?? metas.find((m) => m.key === "fred:SP500") ?? metas[0];
  if (!meta) return null;
  const tf: TfKey = sp.tf && meta.tfs.includes(sp.tf as TfKey) ? (sp.tf as TfKey) : meta.tfs.includes("1D") ? "1D" : (meta.tfs.at(-1) as TfKey);
  let d: Awaited<ReturnType<typeof regimeView>> | null = null;
  let error: string | null = null;
  try {
    d = await regimeView(ctx, meta.key, tf);
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  const matrix = await strategyRegimeMatrix(ctx);
  const groups = [...new Set(metas.map((m) => m.group))];
  const cur = d?.current ?? null;
  const span = d?.segments.length ? (d.segments.at(-1)?.to ?? 0) - (d.segments[0]?.from ?? 0) : 0;

  return (
    <div className="mx-auto max-w-[1400px]">
      <TradingHeader
        active="regimen"
        title="Régimen de mercado"
        description="En qué contexto está un activo: tendencia, volatilidad y rango, con la evidencia de cada indicador. No es una recomendación de compra o venta."
      />
      <form method="get" className="mb-4 flex flex-wrap items-end gap-3">
        <Field label="Activo" name="rg-k" className="min-w-0 flex-1 sm:max-w-xs">
          <Select id="rg-k" name="k" defaultValue={meta.key}>
            {groups.map((g) => (
              <optgroup key={g} label={g}>
                {metas
                  .filter((m) => m.group === g)
                  .map((m) => (
                    <option key={m.key} value={m.key}>
                      {m.label}
                    </option>
                  ))}
              </optgroup>
            ))}
          </Select>
        </Field>
        <Field label="Temporalidad" name="rg-tf">
          <Select id="rg-tf" name="tf" defaultValue={tf}>
            {(["5m", "15m", "1h", "4h", "1D", "1W"] as TfKey[]).map((t) => (
              <option key={t} value={t}>
                {TF_LABEL[t]}
              </option>
            ))}
          </Select>
        </Field>
        <Button type="submit" variant="secondary">
          Analizar
        </Button>
      </form>

      {error || !d ? (
        <BlockCard icon={<Compass />} title={meta.label}>
          <EmptyState compact icon={<Compass />} title="Sin datos para analizar" description={error ?? "No hay velas de este activo en esa temporalidad."} />
        </BlockCard>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <BlockCard
            icon={<Compass />}
            title={`${d.meta.label} · ${TF_LABEL[tf]}`}
            action={
              <Link href={terminalHref(d.meta.key, tf)} className="text-[13px] text-accent underline">
                Abrir gráfico
              </Link>
            }
          >
            {cur && cur.trend !== "sin_datos" ? (
              <>
                <div className="flex flex-wrap gap-2">
                  <Badge tone={TREND_TONE[cur.trend]}>{TREND_LABEL[cur.trend]}</Badge>
                  <Badge tone={cur.vol === "alta" ? "warning" : "neutral"}>{VOL_LABEL[cur.vol]}</Badge>
                  <Badge tone="neutral">{RANGE_LABEL[cur.range]}</Badge>
                </div>
                <p className="mt-2 text-sm text-text">
                  {cur.agree} de {cur.total} indicadores coinciden con la tendencia. Vela del {fmtAt(cur.t)}; {d.bars} velas cerradas analizadas.
                </p>
                <ul className="mt-3 flex flex-col divide-y divide-border text-[13px]">
                  {cur.evidence.map((e) => (
                    <li key={e.label} className="flex flex-wrap justify-between gap-2 py-1.5">
                      <span className="text-text">{e.label}</span>
                      <span className="text-text-muted">
                        {e.value} →{" "}
                        {(TREND_LABEL as Record<string, string>)[e.favors] ??
                          (VOL_LABEL as Record<string, string>)[e.favors] ??
                          (RANGE_LABEL as Record<string, string>)[e.favors] ??
                          e.favors}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-[12px] text-text-muted">
                  Método: medias EMA 20 y 50 y su pendiente, ADX 14 (tendencia si ≥ 25, lateral si ≤ 18), máximos y mínimos, ATR en percentil de 200 velas (alta
                  ≥ 80, baja ≤ 20) y ancho de Bollinger. «Coinciden» no es una probabilidad.
                </p>
              </>
            ) : (
              <p className="text-sm text-text-muted">Evidencia insuficiente: hacen falta al menos unas 60 velas cerradas.</p>
            )}
          </BlockCard>

          <BlockCard icon={<Layers />} title="Varias temporalidades">
            <ul className="flex flex-col divide-y divide-border">
              {d.mtf.map((r) => (
                <li key={r.tf} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                  <span className="w-20 font-medium text-text">{TF_LABEL[r.tf as TfKey] ?? r.tf}</span>
                  <Badge tone={TREND_TONE[r.trend]}>{TREND_LABEL[r.trend]}</Badge>
                  {r.vol !== "sin_datos" ? <span className="text-[12px] text-text-muted">{VOL_LABEL[r.vol]}</span> : null}
                  <span className="ml-auto text-[12px] text-text-muted">{r.error ? `sin datos: ${r.error}` : `${r.bars} velas`}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-sm text-text">{d.summary.text}</p>
            {d.summary.conflicts.map((c) => (
              <p key={c} className="text-[13px] text-warning">
                {c}
              </p>
            ))}
            <p className="mt-2 text-[12px] text-text-muted">Solo se muestran las temporalidades que existen para este activo (sin inventar velas).</p>
          </BlockCard>

          <BlockCard icon={<History />} title="Historia de regímenes" className="lg:col-span-2">
            {d.segments.length ? (
              <>
                <div className="flex h-6 w-full overflow-hidden rounded-[var(--radius-control)]" aria-hidden="true">
                  {d.segments.map((s) => (
                    <span
                      key={s.from}
                      title={`${TREND_LABEL[s.trend]} · ${fmtDayUtc(s.from)} a ${fmtDayUtc(s.to)}`}
                      style={{ width: `${span ? (100 * Math.max(1, s.to - s.from)) / span : 100 / d.segments.length}%`, background: TREND_COLOR[s.trend] }}
                    />
                  ))}
                </div>
                <ul className="mt-3 flex flex-col divide-y divide-border text-[13px]">
                  {[...d.segments]
                    .reverse()
                    .slice(0, 12)
                    .map((s) => (
                      <li key={s.from} className="flex flex-wrap items-center gap-2 py-1.5">
                        <Badge tone={TREND_TONE[s.trend]}>{TREND_LABEL[s.trend]}</Badge>
                        <span className="text-text-muted">{VOL_LABEL[s.vol]}</span>
                        <span className="ml-auto text-text-muted">
                          {fmtAt(s.from)} → {fmtAt(s.to)} · {s.bars} velas · {s.changePct > 0 ? "+" : ""}
                          {fmtNum(s.changePct)} %
                        </span>
                      </li>
                    ))}
                </ul>
              </>
            ) : (
              <p className="text-sm text-text-muted">Sin historia suficiente.</p>
            )}
            {d.forward.length ? (
              <div className="mt-4">
                <p className="text-[13px] font-medium text-text">Qué pasó después, según el régimen (10 velas siguientes)</p>
                <ul className="mt-1 text-[13px] text-text-muted">
                  {d.forward.map((f) => (
                    <li key={f.trend}>
                      {TREND_LABEL[f.trend]}: {f.n} velas · retorno medio {f.avgFwd > 0 ? "+" : ""}
                      {fmtNum(f.avgFwd)} % · subió {fmtNum(f.upShare, 0)} % de las veces
                    </li>
                  ))}
                </ul>
                <p className="mt-1 text-[12px] text-text-muted">
                  Validación histórica de este activo: describe el pasado, no garantiza el futuro. Las velas se superponen.
                </p>
              </div>
            ) : null}
          </BlockCard>
        </div>
      )}

      <BlockCard icon={<Swords />} title="Estrategias según el régimen" className="mt-4">
        {matrix.length ? (
          <ul className="flex flex-col gap-4">
            {matrix.map((s) => (
              <li key={s.id}>
                <Link href={`/trading/estrategias/${s.id}`} className="font-medium text-text hover:underline">
                  {s.name}
                </Link>
                <ul className="mt-1 grid gap-x-6 text-[13px] sm:grid-cols-2 lg:grid-cols-3">
                  {s.rows.map((r) => (
                    <li key={r.regime} className="flex justify-between gap-2 border-b border-border py-1">
                      <span className="text-text">{(TREND_LABEL as Record<string, string>)[r.regime] ?? r.regime}</span>
                      <span className={r.trades < 10 ? "text-text-faint" : r.net >= 0 ? "text-success" : "text-danger"}>
                        {r.trades} op. · {r.net >= 0 ? "+" : ""}
                        {fmtNum(r.net)} · PF {fmtNum(r.pf)}
                        {r.trades < 10 ? " · muestra chica" : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-text-muted">
            Aparece cuando una estrategia tiene una prueba con validación (los resultados se separan por el régimen en que entró cada operación).{" "}
            <Link href="/trading/estrategias" className="underline">
              Ir a Estrategias
            </Link>
          </p>
        )}
      </BlockCard>
    </div>
  );
}
