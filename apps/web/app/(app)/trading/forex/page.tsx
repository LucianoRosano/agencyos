import { SESSION_LABEL } from "@agencyos/core/trading/sessions";
import { forexView } from "@agencyos/modules/trading/queries";
import { Badge, BlockCard, cn, EmptyState } from "@agencyos/ui";
import { Clock, Gauge, Grid3x3, Shuffle, Waves } from "lucide-react";
import Link from "next/link";
import { SignedBars, terminalHref } from "@/components/trading/bits";
import { fmtAt, fmtDayUtc, fmtNum } from "@/components/trading/fmt";
import { TradingHeader } from "@/components/trading/header";
import { tradingCtx } from "@/components/trading/server";

export const metadata = { title: "Forex" };

const LOOKBACKS = [5, 20, 60, 120] as const;
const hm = new Intl.DateTimeFormat("es-AR", { timeZone: "America/Argentina/Buenos_Aires", hour: "2-digit", minute: "2-digit", hour12: false });
const at = (t: number | null) => (t == null ? "—" : hm.format(t));
const corrTint = (r: number | null) =>
  r == null ? "var(--surface-2)" : `color-mix(in oklab, var(${r >= 0 ? "--accent" : "--danger"}) ${Math.round(Math.abs(r) * 55)}%, var(--surface))`;
const pairLabel = (s: string) => `${s.slice(0, 3)}/${s.slice(3)}`;

export default async function ForexPage({ searchParams }: { searchParams: Promise<{ l?: string }> }) {
  const ctx = await tradingCtx();
  const sp = await searchParams;
  const lookback = LOOKBACKS.find((x) => String(x) === sp.l) ?? 20;
  const d = await forexView(ctx, { lookback });
  const s = d.strength;
  const pairsByCorr = d.corr.keys
    .flatMap((a, i) => d.corr.keys.slice(i + 1).map((b, j) => ({ a, b, r: d.corr.m[i]?.[i + 1 + j] ?? null })))
    .filter((x) => x.r != null)
    .sort((x, y) => Math.abs(y.r as number) - Math.abs(x.r as number));
  const strongest = s.scores[0];
  const weakest = s.scores.at(-1);
  const hist = d.strengthHistory.slice(-12);
  const pill = (active: boolean) =>
    cn(
      "inline-flex min-h-11 items-center rounded-full border px-3 text-[13px]",
      active ? "border-accent bg-accent-soft text-text" : "border-border text-text-muted hover:text-text",
    );

  return (
    <div className="mx-auto max-w-[1400px]">
      <TradingHeader
        active="forex"
        title="Forex"
        description="Sesiones, fortaleza relativa de monedas y correlaciones. Fuente diaria: tipos de referencia del Banco Central Europeo (un valor por día hábil, sin compra/venta)."
      />
      <nav aria-label="Ventana de cálculo" className="mb-4 flex flex-wrap items-center gap-2">
        <span className="text-[13px] text-text-muted">Ventana:</span>
        {LOOKBACKS.map((l) => (
          <Link
            key={l}
            href={l === 20 ? "/trading/forex" : `/trading/forex?l=${l}`}
            className={pill(l === lookback)}
            aria-current={l === lookback ? "page" : undefined}
          >
            {l} días
          </Link>
        ))}
      </nav>

      <div className="grid gap-4 lg:grid-cols-2">
        <BlockCard icon={<Clock />} title="Sesiones (hora de Argentina)">
          {!d.weekOpen ? <p className="mb-2 text-sm text-warning">Fin de semana: el mercado de Forex está cerrado.</p> : null}
          <ul className="flex flex-col divide-y divide-border">
            {d.sessions.map((x) => (
              <li key={x.key} className="flex flex-wrap items-center gap-2 py-2">
                <span className="flex-1 font-medium text-text">{x.label}</span>
                {x.open ? <Badge tone="success">Abierta</Badge> : <Badge tone="neutral">Cerrada</Badge>}
                <span className="w-full text-[12px] text-text-muted">{x.open ? `Cierra ${at(x.closesAt)}` : x.opensAt ? `Abre ${fmtAt(x.opensAt)}` : ""}</span>
              </li>
            ))}
          </ul>
          {d.overlaps.length ? (
            <div className="mt-3">
              <p className="text-[13px] font-medium text-text">Solapamientos de hoy</p>
              <ul className="text-[13px] text-text-muted">
                {d.overlaps.map((o) => (
                  <li key={`${o.a}-${o.b}-${o.from}`}>
                    {o.a} + {o.b}: {at(o.from)} a {at(o.to)}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <p className="mt-3 text-[12px] text-text-muted">
            Horarios de referencia en la hora local de cada plaza (Sídney 7–16, Tokio 9–18, Londres 8–17, Nueva York 8–17), convertidos con los cambios de
            horario de verano de cada país. Argentina no cambia de hora.
          </p>
        </BlockCard>

        <BlockCard icon={<Gauge />} title={`Fortaleza de monedas (${lookback} días)`}>
          {s.scores.length ? (
            <>
              <SignedBars data={s.scores.map((x) => ({ label: x.ccy, value: x.score, display: `${x.score > 0 ? "+" : ""}${fmtNum(x.score)} %` }))} />
              {strongest && weakest ? (
                <p className="mt-3 text-sm text-text">
                  Mayor diferencia: {strongest.ccy} (más fuerte) contra {weakest.ccy} (más débil): {fmtNum(strongest.score - weakest.score)} puntos.
                </p>
              ) : null}
              <p className="mt-2 text-[12px] text-text-muted">
                Método: cada moneda valuada en dólares con los tipos del BCE; su variación logarítmica en la ventana menos el promedio de las otras siete. No es
                lo mismo que la variación de un solo par. Limitaciones: datos diarios (un fijado por día a las 16 h de Fráncfort) y sin las operaciones reales
                del mercado. Último dato: {fmtDayUtc(s.t)}.
              </p>
            </>
          ) : (
            <EmptyState
              compact
              icon={<Gauge />}
              title="Sin datos suficientes"
              description="Hacen falta al menos la ventana elegida más un día de tipos del BCE."
            />
          )}
        </BlockCard>

        {hist.length ? (
          <BlockCard icon={<Grid3x3 />} title="Evolución de la fortaleza (semanal)" className="lg:col-span-2">
            <div
              className="grid gap-px text-center text-[10px] sm:text-[12px]"
              style={{ gridTemplateColumns: `minmax(3.5rem,auto) repeat(${d.currencies.length}, minmax(0,1fr))` }}
            >
              <span className="p-1 text-left text-text-muted">Semana</span>
              {d.currencies.map((c) => (
                <span key={c} className="p-1 font-medium text-text">
                  {c}
                </span>
              ))}
              {hist.map((h) => (
                <div key={h.t} className="contents">
                  <span className="p-1 text-left text-text-muted">{fmtDayUtc(h.t).slice(0, 5)}</span>
                  {d.currencies.map((c) => {
                    const v = h.scores[c];
                    return (
                      <span
                        key={c}
                        className="p-1 font-mono tabular-nums text-text"
                        style={{
                          background:
                            v == null
                              ? "var(--surface-2)"
                              : `color-mix(in oklab, var(${v >= 0 ? "--success" : "--danger"}) ${Math.round(Math.min(1, Math.abs(v) / 3) * 50)}%, var(--surface))`,
                        }}
                      >
                        {v == null ? "—" : fmtNum(v, 1)}
                      </span>
                    );
                  })}
                </div>
              ))}
            </div>
          </BlockCard>
        ) : null}

        <BlockCard icon={<Shuffle />} title={`Correlaciones (${d.corr.n} retornos diarios)`} className="lg:col-span-2">
          {d.corr.keys.length > 1 ? (
            <>
              <div
                className="hidden gap-px text-center text-[11px] md:grid"
                style={{ gridTemplateColumns: `minmax(4.5rem,auto) repeat(${d.corr.keys.length}, minmax(0,1fr))` }}
              >
                <span />
                {d.corr.keys.map((k) => (
                  <span key={k} className="p-1 font-medium text-text">
                    {pairLabel(k)}
                  </span>
                ))}
                {d.corr.keys.map((a, i) => (
                  <div key={a} className="contents">
                    <span className="p-1 text-left font-medium text-text">{pairLabel(a)}</span>
                    {d.corr.keys.map((b, j) => {
                      const r = d.corr.m[i]?.[j] ?? null;
                      return (
                        <span key={b} className="p-1 font-mono tabular-nums text-text" style={{ background: corrTint(i === j ? null : r) }}>
                          {i === j ? "—" : r == null ? "·" : fmtNum(r)}
                        </span>
                      );
                    })}
                  </div>
                ))}
              </div>
              <ul className="flex flex-col divide-y divide-border md:hidden">
                {pairsByCorr.slice(0, 15).map((x) => (
                  <li key={`${x.a}-${x.b}`} className="flex items-center justify-between py-2 text-sm">
                    <span className="text-text">
                      {pairLabel(x.a)} · {pairLabel(x.b)}
                    </span>
                    <span className={cn("font-mono tabular-nums", (x.r as number) >= 0 ? "text-text" : "text-danger")}>{fmtNum(x.r)}</span>
                  </li>
                ))}
              </ul>
              {d.shifts.length ? (
                <div className="mt-4">
                  <p className="text-[13px] font-medium text-text">Cambios de correlación (20 contra 120 días)</p>
                  <ul className="text-[13px] text-text-muted">
                    {d.shifts.slice(0, 8).map((x) => (
                      <li key={`${x.a}-${x.b}`}>
                        {pairLabel(x.a)} y {pairLabel(x.b)}: {fmtNum(x.before)} → {fmtNum(x.recent)}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <p className="mt-3 text-[12px] text-text-muted">
                Correlación de Pearson de retornos logarítmicos diarios en las últimas {d.corr.n} observaciones comunes. Que dos pares se muevan juntos no dice
                que uno cause al otro, y la relación cambia con el tiempo.{" "}
                {d.corr.from && d.corr.to ? `Período: ${fmtDayUtc(d.corr.from)} a ${fmtDayUtc(d.corr.to)}.` : ""}
              </p>
            </>
          ) : (
            <p className="text-sm text-text-muted">Sin datos suficientes de pares para calcular correlaciones.</p>
          )}
        </BlockCard>

        <BlockCard icon={<Waves />} title="Volatilidad por sesión y spreads" className="lg:col-span-2">
          {d.sessionVol.length ? (
            <div className="grid gap-4 md:grid-cols-2">
              {d.sessionVol.map((v) => (
                <div key={v.key}>
                  <Link href={terminalHref(v.key, v.tf)} className="text-sm font-medium text-text hover:underline">
                    {v.label} ({v.tf})
                  </Link>
                  <ul className="mt-1 text-[13px] text-text-muted">
                    {v.rows.map((r) => (
                      <li key={r.key}>
                        {r.key === "fuera" ? "Fuera de las sesiones" : SESSION_LABEL[r.key]}: rango promedio {fmtNum(r.avgRange, 5)} ({r.bars} velas)
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-text-muted">
              Para medir la volatilidad por sesión hacen falta velas intradía. Los tipos del BCE son diarios. Importá una serie intradía de un par en{" "}
              <Link href="/trading/datos" className="underline">
                Datos
              </Link>{" "}
              y aparece acá.
            </p>
          )}
          <p className="mt-3 text-[12px] text-text-muted">
            Spread: ninguna fuente gratuita conectada da precios de compra y venta de Forex, así que no se muestra ni se inventa. Se habilita al conectar un
            bróker o proveedor con bid/ask (ver Datos).
          </p>
        </BlockCard>
      </div>
    </div>
  );
}
