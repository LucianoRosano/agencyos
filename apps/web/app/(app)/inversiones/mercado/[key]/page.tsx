import { formatPct, SIGNAL_LABEL, type SignalLevel } from "@agencyos/core";
import { marketSymbolDetail } from "@agencyos/modules/market/queries";
import { BlockCard, Card, PageHeader, PriceLine, Progress, Sparkline } from "@agencyos/ui";
import { ArrowLeft, BookOpen, Briefcase, LineChart, ListChecks, Scale, Users } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { investCtx, Stat } from "@/components/invest/server";
import { detailHref, MarketFootnote, Pct, pctF, priceOf, SignalBadge, studyHref } from "@/components/market/ui";

export const metadata = { title: "Indicador · Mercado" };

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

export default async function MarketSymbolPage({ params }: { params: Promise<{ key: string }> }) {
  const ctx = await investCtx();
  const { key } = await params;
  const d = await marketSymbolDetail(ctx, decode(key));
  if (!d) notFound();
  const s = d.signal;
  const study = studyHref(d.key, d.mine.find((m) => m.mine === "tengo")?.assetId ?? d.mine[0]?.assetId ?? d.asset?.id);
  const fmt = (v: number) => priceOf(v, d.unit);
  const unitNote =
    d.unit === "USD CCL"
      ? `Medida en dólares (precio en pesos ÷ contado con liqui). En pesos hoy: ${priceOf(d.priceArs, "ARS")}.`
      : d.unit === "ARS"
        ? "Medida en pesos."
        : "Medida en dólares.";

  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/inversiones/mercado" className="mb-3 inline-flex min-h-11 items-center gap-1.5 text-[13px] text-text-muted hover:text-text md:min-h-0">
        <ArrowLeft className="size-4" aria-hidden /> Mercado
      </Link>
      <PageHeader
        eyebrow={`Indicador · ${d.sectorLabel}`}
        title={`${d.ticker} · ${d.name}`}
        description={unitNote}
        accent="#4F7A52"
        actions={
          study ? (
            <Link
              href={study}
              className="inline-flex h-9 items-center gap-2 rounded-[var(--radius-control)] border border-border bg-surface px-3 text-[13px] font-medium text-text hover:border-border-strong"
            >
              <BookOpen className="size-4" aria-hidden /> Estudiar a fondo
            </Link>
          ) : null
        }
      />

      <Card className="mb-4 flex flex-col gap-3 p-4 md:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-1">
            <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-text-muted">Indicador técnico</p>
            <p className="text-[32px] font-semibold leading-none tabular-nums md:text-[40px]">
              {s.score === null ? "—" : Math.round(s.score)}
              <span className="text-[16px] font-normal text-text-muted"> / 100</span>
            </p>
          </div>
          <SignalBadge level={s.level as SignalLevel} score={null} />
        </div>
        <p className="text-[15px] leading-relaxed">{s.summary}</p>
        {s.cross ? (
          <p className="text-[14px] text-text-muted">
            {s.cross === "dorado"
              ? "Hace poco la media de 50 días cruzó hacia arriba la de 200 («cruce dorado»): suele marcar el comienzo de una tendencia alcista, aunque no siempre se sostiene."
              : "Hace poco la media de 50 días cruzó hacia abajo la de 200 («cruce de la muerte»): suele marcar que la tendencia se debilitó."}
          </p>
        ) : null}
        {d.mine.length ? (
          <p className="flex flex-wrap items-center gap-2 text-[13px] text-text-muted">
            <Briefcase className="size-4" aria-hidden />
            {d.mine.map((m) => (
              <Link key={m.assetId} href={`/inversiones/activos/${m.assetId}`} className="text-accent hover:underline">
                {m.mine === "tengo" ? `Lo tenés (${m.symbol})` : `Lo seguís (${m.symbol})`}
              </Link>
            ))}
          </p>
        ) : null}
      </Card>

      <div className="mb-4 grid grid-cols-2 gap-2.5 md:grid-cols-4">
        <Stat title="Precio" hint={d.perf ? <Pct f={d.perf.d1} label="en el día" /> : undefined}>
          {priceOf(s.price, d.unit)}
        </Stat>
        <Stat title="1 mes · 3 meses">
          <span className="flex flex-wrap gap-x-2 text-[16px] md:text-[18px]">
            <Pct f={s.m1} /> <Pct f={s.m3} />
          </span>
        </Stat>
        <Stat title="En el año · 1 año">
          <span className="flex flex-wrap gap-x-2 text-[16px] md:text-[18px]">
            <Pct f={s.ytd} /> <Pct f={s.y1} />
          </span>
        </Stat>
        <Stat title="Desde el máximo" hint={s.fromLow !== null ? `${pctF(s.fromLow)} sobre el mínimo del año` : undefined}>
          <Pct f={s.fromHigh} />
        </Stat>
        <Stat
          title="RSI (14 días)"
          hint={
            s.rsi === null ? undefined : s.rsi >= 70 ? "Sobrecomprada: subió mucho y rápido" : s.rsi <= 30 ? "Sobrevendida: bajó mucho y rápido" : "Zona normal"
          }
        >
          {s.rsi === null ? "—" : Math.round(s.rsi)}
        </Stat>
        <Stat title="Volatilidad anual" hint="Cuánto se mueve en un año típico">
          {s.vol === null ? "—" : formatPct(s.vol * 100, { decimals: 0 })}
        </Stat>
        <Stat title="Contra su mercado (3 meses)" hint={d.benchLabel ?? undefined}>
          <Pct f={s.relative3m} />
        </Stat>
        <Stat title="Medias de 50 y 200 días">
          <span className="text-[14px] md:text-[16px]">
            {priceOf(s.sma50, d.unit)} · {priceOf(s.sma200, d.unit)}
          </span>
        </Stat>
      </div>

      <BlockCard icon={<ListChecks />} title="Por qué tiene este puntaje" className="mb-4">
        <ul className="flex flex-col gap-4">
          {s.parts.map((p) => (
            <li key={p.key} className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-3 text-[14px]">
                <span className="font-medium">{p.label}</span>
                <span className="font-mono tabular-nums text-text-muted">
                  {Math.round(p.points)} de {p.max}
                </span>
              </div>
              <Progress value={p.max ? (p.points / p.max) * 100 : 0} label={`${p.label}: ${Math.round(p.points)} de ${p.max}`} />
              <p className="text-[13px] leading-relaxed text-text-muted">{p.text}</p>
            </li>
          ))}
        </ul>
        {!s.parts.length ? <p className="text-[14px] text-text-muted">Hace falta al menos tres meses de precios para calcularlo.</p> : null}
      </BlockCard>

      {d.chart.length > 1 ? (
        <BlockCard icon={<LineChart />} title="Precio del último año con sus medias" className="mb-4">
          <PriceLine
            points={d.chart.map((c) => ({ day: c.day, value: c.value }))}
            lines={[
              { label: "Media de 50 días", values: d.chart.map((c) => c.sma50), color: "var(--accent-2)" },
              { label: "Media de 200 días", values: d.chart.map((c) => c.sma200), color: "var(--warning)", dashed: true },
            ]}
            format={fmt}
            label={`Precio de ${d.ticker} en el último año con las medias de 50 y 200 días`}
          />
          <p className="mt-2 text-[13px] leading-relaxed text-text-muted">
            Arriba de la media de 200 días, la tendencia de fondo es alcista; abajo, bajista. La de 50 muestra la tendencia de los últimos meses.
          </p>
        </BlockCard>
      ) : null}

      {d.relative.length > 1 && d.benchLabel ? (
        <BlockCard icon={<Scale />} title={`Contra ${d.benchLabel} (base 100)`} className="mb-4">
          <PriceLine
            points={d.relative.map((r) => ({ day: r.day, value: r.own }))}
            lines={[{ label: d.benchLabel, values: d.relative.map((r) => r.bench), color: "var(--text-muted)", dashed: true }]}
            format={(v) => v.toLocaleString("es-AR", { maximumFractionDigits: 0 })}
            label={`${d.ticker} contra ${d.benchLabel} en el último año, base 100`}
            mainLabel={d.ticker}
          />
        </BlockCard>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2">
        {d.signalHistory.length >= 3 ? (
          <BlockCard icon={<LineChart />} title="El puntaje en los últimos meses">
            <Sparkline values={d.signalHistory.map((h) => h.score)} className="h-12 w-full" />
            <p className="mt-2 text-[13px] text-text-muted">
              Arrancó en {Math.round(d.signalHistory[0]?.score ?? 0)} ({SIGNAL_LABEL[(d.signalHistory[0]?.level ?? "sin_datos") as SignalLevel].toLowerCase()})
              y hoy está en {Math.round(d.signalHistory.at(-1)?.score ?? 0)}.
            </p>
          </BlockCard>
        ) : null}
        {d.peers.length ? (
          <BlockCard icon={<Users />} title="Otras del mismo sector">
            <ul className="flex flex-col divide-y divide-border">
              {d.peers.map((p) => (
                <li key={p.key}>
                  <Link href={detailHref(p.key)} className="flex min-h-11 items-center justify-between gap-3 py-2 hover:text-accent">
                    <span className="min-w-0">
                      <span className="font-semibold">{p.ticker}</span> <span className="text-[12px] text-text-muted">{p.name}</span>
                    </span>
                    <SignalBadge level={p.signal.level as SignalLevel} score={p.signal.score} compact />
                  </Link>
                </li>
              ))}
            </ul>
          </BlockCard>
        ) : null}
      </div>
      <MarketFootnote day={s.day} />
    </div>
  );
}
