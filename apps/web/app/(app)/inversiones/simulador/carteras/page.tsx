import { normalizeArNumber } from "@agencyos/core";
import { PORTFOLIO_PRESETS, REBALANCE_OPTIONS, type Rebalance } from "@agencyos/core/portfolio-backtest";
import { currentMix, MAX_PORTFOLIO_ASSETS, type PortfolioTest, testPortfolio } from "@agencyos/modules/invest/portfolio-test";
import { BlockCard, Button, Card, EmptyState, Field, HBars, Input, PriceLine, Select } from "@agencyos/ui";
import { CalendarRange, FlaskConical, Layers, Scale, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { usd } from "@/components/invest/format";
import { InvestHeader } from "@/components/invest/invest-header";
import { investCtx, Stat } from "@/components/invest/server";
import { SimulatorSwitch } from "@/components/invest/simulator-switch";

export const metadata = { title: "Probar carteras · Inversiones" };

type SP = Record<string, string | undefined>;

const pct = (v: number | null | undefined, d = 1) =>
  v === null || v === undefined ? "—" : `${(v * 100).toLocaleString("es-AR", { maximumFractionDigits: d })} %`;
const spct = (v: number | null | undefined, d = 0) => (v === null || v === undefined ? "—" : `${v > 0 ? "+" : ""}${pct(v, d)}`);
const num = (v: string | undefined, def: number, min: number, max: number) => {
  if (v === undefined || v.trim() === "") return def;
  const n = Number(normalizeArNumber(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};
const show = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 2 });
const YEARS = [
  { key: "", label: "Toda la historia" },
  { key: "3", label: "Últimos 3 años" },
  { key: "5", label: "Últimos 5 años" },
  { key: "10", label: "Últimos 10 años" },
];

export default async function CarterasPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const ctx = await investCtx();
  const mine = await currentMix(ctx);
  const preset =
    sp.modelo === "mia" ? { weights: mine.rows.map((r) => ({ symbol: r.symbol, pct: r.pct })) } : PORTFOLIO_PRESETS.find((p) => p.key === sp.modelo);
  let rows: { symbol: string; pct: number }[] = [];
  for (let i = 1; i <= MAX_PORTFOLIO_ASSETS; i++) {
    const s = sp[`a${i}`]?.trim();
    if (s) rows.push({ symbol: s.toUpperCase(), pct: num(sp[`p${i}`], 0, 0, 100) });
  }
  if (!rows.length && preset) rows = preset.weights.map((w) => ({ ...w }));
  const run = rows.length > 0 && (sp.probar === "1" || Boolean(preset));
  const rebalance = (REBALANCE_OPTIONS.find((o) => o.key === sp.reb)?.key ?? "anual") as Rebalance;
  const initial = num(sp.ini, 10_000, 0, 1e9);
  const monthly = num(sp.men, 0, 0, 1e7);
  const years = sp.anios && /^\d+$/.test(sp.anios) ? Number(sp.anios) : null;
  const bench = (sp.ref ?? "SPY").trim().toUpperCase() || "SPY";
  const res = run ? await testPortfolio(ctx, { rows, rebalance, initial, monthly, bench, years }) : null;
  const formRows = [
    ...rows,
    ...Array.from({ length: Math.max(0, Math.min(MAX_PORTFOLIO_ASSETS, rows.length + 2) - rows.length) }, () => ({ symbol: "", pct: 0 })),
  ];
  const total = rows.reduce((a, r) => a + r.pct, 0);
  const presetHref = (key: string) =>
    `/inversiones/simulador/carteras?${new URLSearchParams({ modelo: key, reb: rebalance, ini: String(initial), men: String(monthly) })}`;

  return (
    <div className="mx-auto max-w-6xl">
      <InvestHeader
        active="simulador"
        title="Probar carteras"
        description="Repartí la plata entre varios activos y mirá cómo te habría ido con la historia real: cuánto rendía, cuánto llegó a caer y cuánto tardó en recuperarse. En dólares."
      />
      <SimulatorSwitch active="pasado" />

      <Card className="mb-4 p-4 md:p-5">
        <p className="mb-2 font-mono text-[11px] uppercase tracking-[0.04em] text-text-muted">Empezá con una conocida</p>
        <ul className="mb-4 flex flex-wrap gap-2">
          {mine.rows.length ? (
            <li>
              <Link
                href={presetHref("mia")}
                className="inline-flex min-h-11 items-center rounded-full border border-accent px-4 text-[14px] font-medium hover:bg-surface-2"
              >
                Mi cartera de hoy
              </Link>
            </li>
          ) : null}
          {PORTFOLIO_PRESETS.map((p) => (
            <li key={p.key}>
              <Link
                href={presetHref(p.key)}
                title={p.text}
                aria-current={sp.modelo === p.key ? "true" : undefined}
                className="inline-flex min-h-11 items-center rounded-full border border-border px-4 text-[14px] hover:bg-surface-2"
              >
                {p.label}
              </Link>
            </li>
          ))}
        </ul>

        <form method="get" aria-label="Cartera para probar" className="flex flex-col gap-4">
          <input type="hidden" name="probar" value="1" />
          <fieldset className="grid grid-cols-2 gap-x-3 gap-y-2 md:grid-cols-4">
            <legend className="mb-2 text-[13px] font-medium">
              Activos y porcentaje{" "}
              <span className="font-normal text-text-muted">
                (ticker de EE. UU. como SPY, TLT, GLD, AAPL; argentinas como AR:GGAL; BTC o ETH) · suma {show(total)} %
              </span>
            </legend>
            {formRows.map((r, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: son casilleros fijos (activo 1, 2, 3…), no una lista que se reordena
              <div key={`row-${i + 1}`} className="contents">
                <Field label={`Activo ${i + 1}`} name={`a${i + 1}`}>
                  <Input
                    id={`a${i + 1}`}
                    name={`a${i + 1}`}
                    defaultValue={r.symbol}
                    autoComplete="off"
                    autoCapitalize="characters"
                    className="text-base md:text-sm"
                  />
                </Field>
                <Field label={`% del activo ${i + 1}`} name={`p${i + 1}`}>
                  <Input id={`p${i + 1}`} name={`p${i + 1}`} inputMode="decimal" defaultValue={r.pct ? show(r.pct) : ""} className="text-base md:text-sm" />
                </Field>
              </div>
            ))}
          </fieldset>
          <div className="grid gap-3 md:grid-cols-5">
            <Field label="Rebalancear" name="reb" hint="Volver al reparto elegido">
              <Select id="reb" name="reb" defaultValue={rebalance} className="text-base md:text-sm">
                {REBALANCE_OPTIONS.map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Arrancás con (US$)" name="ini">
              <Input id="ini" name="ini" inputMode="decimal" defaultValue={show(initial)} className="text-base md:text-sm" />
            </Field>
            <Field label="Aportás por mes (US$)" name="men">
              <Input id="men" name="men" inputMode="decimal" defaultValue={monthly ? show(monthly) : ""} placeholder="0" className="text-base md:text-sm" />
            </Field>
            <Field label="Comparar con" name="ref">
              <Input id="ref" name="ref" defaultValue={bench} autoComplete="off" className="text-base md:text-sm" />
            </Field>
            <Field label="Período" name="anios">
              <Select id="anios" name="anios" defaultValue={years ? String(years) : ""} className="text-base md:text-sm">
                {YEARS.map((y) => (
                  <option key={y.key} value={y.key}>
                    {y.label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="flex justify-end">
            <Button type="submit" variant="primary">
              <FlaskConical className="size-4" aria-hidden /> Probar
            </Button>
          </div>
        </form>
      </Card>

      {!res ? (
        <Card>
          <EmptyState
            icon={<FlaskConical aria-hidden />}
            title="Elegí una cartera para probar"
            description="Tocá una de las conocidas o escribí tus activos con su porcentaje. La primera vez que pedís un activo bajamos su historia (hasta 10 años), puede tardar unos segundos."
          />
        </Card>
      ) : !res.ok ? (
        <Card>
          <EmptyState
            icon={<FlaskConical aria-hidden />}
            title={
              res.reason === "sin_datos"
                ? "No conseguimos la historia de algunos activos"
                : res.reason === "poca_historia"
                  ? "Hay muy poca historia en común"
                  : "Completá al menos un activo"
            }
            description={
              res.reason === "sin_datos"
                ? `Sin precios para: ${res.missing.join(", ")}. Revisá el ticker o probá más tarde (las fuentes de precios pueden estar caídas).`
                : res.reason === "poca_historia"
                  ? "Los activos elegidos tienen menos de 6 meses de precios en común. Probá con un período más largo o con otros activos."
                  : "Escribí un ticker y su porcentaje."
            }
          />
        </Card>
      ) : (
        <Result r={res} />
      )}

      <p className="mt-6 text-[12px] leading-relaxed text-text-faint">
        Lo que pasó no garantiza lo que viene. Simulación con precios de cierre (ajustados por dividendos cuando la fuente los ajusta), 0,1 % de costo por
        rebalanceo y sin impuestos. Los repartos de mínima volatilidad y paridad de riesgo se calculan con los mismos datos que se prueban: sirven para
        comparar, no como promesa. Inspirado en Portfolio Visualizer.
      </p>
    </div>
  );
}

function Result({ r }: { r: PortfolioTest }) {
  const s = r.stats;
  const b = r.bench.stats;
  const months = Math.round(s.longestUnderwaterDays / 21);
  const rows: [string, string, string][] = [
    ["Rendimiento por año", pct(s.cagr), pct(b?.cagr)],
    ["Cuánto se mueve (volatilidad)", pct(s.vol, 0), pct(b?.vol, 0)],
    ["Peor caída desde un máximo", pct(s.maxDrawdown, 0), pct(b?.maxDrawdown, 0)],
    ["Peor año", s.worstYear ? `${spct(s.worstYear.pct)} (${s.worstYear.year})` : "—", b?.worstYear ? `${spct(b.worstYear.pct)} (${b.worstYear.year})` : "—"],
    ["Mejor año", s.bestYear ? `${spct(s.bestYear.pct)} (${s.bestYear.year})` : "—", b?.bestYear ? `${spct(b.bestYear.pct)} (${b.bestYear.year})` : "—"],
    ["Peores 12 meses seguidos", spct(s.worst12m), spct(b?.worst12m)],
    [
      "Rendimiento por riesgo (Sharpe)",
      s.sharpe === null ? "—" : s.sharpe.toFixed(2).replace(".", ","),
      b?.sharpe == null ? "—" : b.sharpe.toFixed(2).replace(".", ","),
    ],
    [
      "Rendimiento por riesgo de caída (Sortino)",
      s.sortino === null ? "—" : s.sortino.toFixed(2).replace(".", ","),
      b?.sortino == null ? "—" : b.sortino.toFixed(2).replace(".", ","),
    ],
  ];
  const fmtDay = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
  return (
    <>
      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
        <Stat title="Terminarías con" hint={`Pusiste ${usd(r.contributed)}`}>
          {usd(r.finalValue)}
        </Stat>
        <Stat title="Rendimiento por año" hint={b?.cagr != null ? `${r.bench.label}: ${pct(b.cagr)}` : undefined}>
          {pct(s.cagr)}
        </Stat>
        <Stat title="Peor caída" hint={b ? `${r.bench.label}: ${pct(b.maxDrawdown, 0)}` : undefined}>
          {pct(s.maxDrawdown, 0)}
        </Stat>
        <Stat title="Lo más que tardó en recuperarse" hint={`${r.rebalances} rebalanceos`}>
          {months >= 1 ? `${months} ${months === 1 ? "mes" : "meses"}` : "Menos de 1 mes"}
        </Stat>
      </div>

      <BlockCard icon={<CalendarRange />} title={`Del ${fmtDay(r.from)} al ${fmtDay(r.to)}`} className="mt-5">
        <PriceLine
          points={r.chart.map((c) => ({ day: c.day, value: c.value }))}
          lines={[
            ...(r.chart.some((c) => c.bench !== null) ? [{ label: r.bench.label, color: "var(--text-muted)", values: r.chart.map((c) => c.bench) }] : []),
            ...(r.monthly ? [{ label: "Plata puesta", color: "var(--warning)", dashed: true, values: r.chart.map((c) => c.contributed) }] : []),
          ]}
          format={(v) => usd(v)}
          mainLabel="Tu cartera"
          label={`Tu cartera terminó en ${usd(r.finalValue)}; ${r.bench.label} en ${usd(r.bench.finalValue)}.`}
        />
      </BlockCard>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <BlockCard icon={<Scale />} title={`Tu cartera contra ${r.bench.label}`}>
          <ul className="flex flex-col divide-y divide-border text-[14px]">
            <li className="grid grid-cols-[1fr_auto_auto] gap-3 py-2 font-mono text-[11px] uppercase tracking-[0.04em] text-text-muted" aria-hidden>
              <span />
              <span className="w-24 text-right">Tuya</span>
              <span className="w-24 text-right">{r.bench.label}</span>
            </li>
            {rows.map(([k, a, c]) => (
              <li key={k} className="grid grid-cols-[1fr_auto_auto] items-baseline gap-3 py-2">
                <span>{k}</span>
                <span className="w-24 text-right tabular-nums font-medium">
                  <span className="sr-only">Tuya: </span>
                  {a}
                </span>
                <span className="w-24 text-right tabular-nums text-text-muted">
                  <span className="sr-only">{r.bench.label}: </span>
                  {c}
                </span>
              </li>
            ))}
          </ul>
        </BlockCard>
        <BlockCard icon={<Layers />} title="Quién pone el riesgo">
          <p className="mb-3 text-[13px] text-text-muted">
            Al lado de cada activo, cuánto pesa en la plata; la barra, cuánto pesa en el riesgo. No es lo mismo: uno volátil con poco peso puede mover toda la
            cartera.
          </p>
          <HBars
            data={r.labels.map((l, i) => ({
              label: `${l} · ${pct(r.weights[i], 0)}`,
              value: (r.riskShare[i] ?? 0) * 100,
              display: `${pct(r.riskShare[i], 0)} del riesgo`,
            }))}
          />
        </BlockCard>
      </div>

      {r.variants.length ? (
        <BlockCard icon={<ShieldCheck />} title="Otros repartos con los mismos activos" className="mt-5">
          <ul className="flex flex-col divide-y divide-border text-[14px]">
            {r.variants.map((v) => (
              <li key={v.key} className="flex flex-col gap-1 py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium">{v.label}</span>
                  <span className="text-[13px] tabular-nums text-text-muted">
                    {pct(v.stats.cagr)} por año · caída máx. {pct(v.stats.maxDrawdown, 0)} · volatilidad {pct(v.vol, 0)}
                  </span>
                </div>
                <p className="text-[13px] text-text-muted">{r.labels.map((l, i) => `${l} ${pct(v.weights[i], 0)}`).join(" · ")}</p>
                <Link
                  className="self-start text-[13px] font-medium text-accent hover:underline"
                  href={`/inversiones/simulador/carteras?${new URLSearchParams({
                    probar: "1",
                    reb: r.rebalance,
                    ini: String(r.initial),
                    men: String(r.monthly),
                    ref: r.bench.label,
                    ...Object.fromEntries(
                      r.labels.flatMap((l, i) => [
                        [`a${i + 1}`, r.keys[i]?.startsWith("us:") ? l : (r.keys[i] ?? l).toUpperCase()],
                        [`p${i + 1}`, String(Math.round((v.weights[i] ?? 0) * 1000) / 10)],
                      ]),
                    ),
                  })}`}
                >
                  Probar este reparto
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[12px] text-text-muted">
            Mínima volatilidad: el reparto que menos se movió. Paridad de riesgo: cada activo aporta el mismo riesgo (los más volátiles pesan menos).
          </p>
        </BlockCard>
      ) : null}

      <BlockCard icon={<CalendarRange />} title="Año por año" className="mt-5">
        <HBars data={r.stats.byYear.map((y) => ({ label: y.year, value: Math.abs(y.pct) * 100, display: spct(y.pct, 1) }))} color="var(--accent)" />
        <p className="mt-2 text-[12px] text-text-muted">
          El largo de la barra es el tamaño del movimiento; el signo dice si subió o bajó. El primer y el último año pueden estar incompletos.
        </p>
      </BlockCard>
    </>
  );
}
