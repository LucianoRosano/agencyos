import { buyChannels, formatDate } from "@agencyos/core";
import { fxExposure, fxOverview } from "@agencyos/modules/fx/queries";
import { Badge, BlockCard, Card, EmptyState } from "@agencyos/ui";
import { ArrowRight, BellRing, ChartNoAxesCombined, Coins, Compass, DollarSign, Gauge, Lightbulb, Printer, Scale, Sparkles, Wallet } from "lucide-react";
import Link from "next/link";
import { ars, money, pct } from "@/components/fx/format";
import { Chip, DollarCard, FxFootnote, FxHeader, fxCtx, InsightList, Move, Stat } from "@/components/fx/server";

export const metadata = { title: "Divisas" };

const ORDER = ["oficial", "bolsa", "blue", "contadoconliqui", "cripto", "tarjeta", "mayorista"] as const;
const SIMS = [-20, -10, 10, 20];

export default async function DivisasPage({ searchParams }: { searchParams: Promise<{ sim?: string }> }) {
  const ctx = await fxCtx();
  const sp = await searchParams;
  const [ov, ex] = await Promise.all([fxOverview(ctx), fxExposure(ctx)]);
  const sim = SIMS.includes(Number(sp.sim)) ? Number(sp.sim) : 10;

  const header = (
    <FxHeader
      active="resumen"
      title="Dólar y monedas"
      description={
        ov.empty
          ? "Todos los dólares, qué está pasando y qué te conviene."
          : `Todos los dólares, qué está pasando y qué te conviene. Actualizado el ${formatDate(ov.updatedAt ?? ov.cards[0]?.day ?? null)}${
              ov.updatedAt
                ? ` a las ${ov.updatedAt.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Argentina/Buenos_Aires" })}`
                : ""
            }.`
      }
      actions={
        ov.empty ? null : (
          <>
            <Link
              href="/divisas/alertas"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-[var(--radius-control)] border border-border bg-surface px-3 text-[13px] hover:border-border-strong md:min-h-9"
            >
              <BellRing className="size-4" aria-hidden />
              Alertas
            </Link>
            <a
              href="/informes/divisas/pdf"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-[var(--radius-control)] border border-border bg-surface px-3 text-[13px] hover:border-border-strong md:min-h-9"
            >
              <Printer className="size-4" aria-hidden />
              Informe (PDF)
            </a>
          </>
        )
      }
    />
  );

  if (ov.empty)
    return (
      <div className="mx-auto max-w-5xl">
        {header}
        <Card>
          <EmptyState
            icon={<DollarSign />}
            title="Todavía no hay cotizaciones"
            description="Se traen solas varias veces por día desde fuentes públicas (DolarAPI y argentinadatos). Mientras tanto, podés ver qué cosas se ven afectadas si el dólar sube o baja."
            action={
              <Link href="/divisas/impacto" className="inline-flex min-h-11 items-center gap-1.5 text-[14px] font-medium text-accent hover:underline">
                Ver si sube o baja
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            }
          />
        </Card>
      </div>
    );

  const cards = ORDER.map((k) => ov.cards.find((c) => c.key === k)).filter((c) => c?.sell !== null && c !== undefined);
  const channels = buyChannels(ov.quotes, 1000);
  const s = ex.scenarios.find((x) => x.pct === sim);
  const i = ov.indicators;

  return (
    <div className="mx-auto max-w-5xl">
      {header}
      <section aria-label="Cotizaciones" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {cards.map((c) => (c ? <DollarCard key={c.key} c={c} /> : null))}
      </section>

      <div className="mt-5 grid gap-5 md:grid-cols-[1.35fr_1fr]">
        <BlockCard icon={<Sparkles />} title="Qué está pasando">
          <InsightList items={ov.insights} />
        </BlockCard>
        <div className="flex flex-col gap-5">
          <BlockCard icon={<Gauge />} title="Indicadores">
            <dl className="grid grid-cols-2 gap-3">
              <Indicator
                label="Inflación del mes"
                value={i.lastInflation ? pct(i.lastInflation.value) : "—"}
                hint={i.lastInflation ? formatDate(i.lastInflation.day).slice(3) : undefined}
              />
              <Indicator label="Inflación 12 meses" value={pct(i.inflation12)} />
              <Indicator
                label="Riesgo país"
                value={i.risk ? `${Math.round(i.risk.value)} pb` : "—"}
                hint={i.risk && i.risk30 ? `${i.risk.value - i.risk30 > 0 ? "+" : ""}${Math.round(i.risk.value - i.risk30)} en 30 días` : undefined}
              />
              <Indicator
                label="Plazo fijo (TNA)"
                value={i.tna ? pct(i.tna.value) : "—"}
                hint={i.tna ? `≈ ${pct((i.tna.value * 30) / 365, { decimals: 2 })} por mes` : undefined}
              />
              <Indicator
                label="Dólar vs. precios"
                value={ov.vsInflation ? pct(ov.vsInflation.realPct, { sign: true }) : "—"}
                hint={ov.vsInflation ? "oficial contra inflación, 12 meses" : undefined}
              />
              <Indicator
                label="Nivel real del oficial"
                value={ov.real ? (ov.real.percentile <= 30 ? "Barato" : ov.real.percentile >= 70 ? "Caro" : "Medio") : "—"}
                hint={ov.real ? `más barato que hoy en el ${ov.real.percentile} % de los meses desde ${ov.real.since.slice(0, 4)}` : undefined}
              />
            </dl>
          </BlockCard>
          {ov.others.length ? (
            <BlockCard
              icon={<Coins />}
              title="Otras monedas (bancos)"
              action={
                <Link href="/divisas/monedas" className="inline-flex min-h-11 items-center text-[13px] text-accent hover:underline md:min-h-0">
                  Ver todas
                </Link>
              }
            >
              <ul className="flex flex-col divide-y divide-border">
                {ov.others.map((o) => (
                  <li key={o.code} className="flex items-center justify-between gap-3 py-2 text-[14px]">
                    <span className="min-w-0 truncate">
                      {o.name} <span className="font-mono text-[11px] text-text-faint">{o.code}</span>
                    </span>
                    <span className="flex items-center gap-3">
                      <span className="font-mono tabular-nums">{ars(o.sell)}</span>
                      <span className="hidden text-[12px] md:inline">
                        <Move v={o.d30} label="en 30 días" />
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </BlockCard>
          ) : null}
        </div>
      </div>

      <BlockCard icon={<Lightbulb />} title="Qué conviene hoy" className="mt-5">
        <p className="mb-4 text-[13px] text-text-muted">
          Ideas con los números de hoy según tu situación. No es una recomendación: es para que decidas con datos.
        </p>
        <div className="grid gap-3 md:grid-cols-2">
          {ov.advice.map((a) => (
            <Card key={a.key} className="flex flex-col gap-2 bg-surface-2/40 p-4 shadow-none">
              <p className="text-[15px] font-semibold">{a.title}</p>
              <p className="text-[13px] text-text-muted">{a.body}</p>
              <ul className="flex flex-col gap-1.5">
                {a.points.map((p) => (
                  <li key={p} className="flex gap-2 text-[14px] leading-relaxed">
                    <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />
                    <span>{p}</span>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      </BlockCard>

      <div className="mt-5 grid gap-5 md:grid-cols-2">
        <BlockCard icon={<Scale />} title="Dónde comprar USD 1.000 hoy">
          <ul className="flex flex-col divide-y divide-border">
            {channels.channels.map((c) => (
              <li key={c.key} className="flex items-start justify-between gap-3 py-2.5">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="flex flex-wrap items-center gap-2 text-[14px] font-medium">
                    {c.name}
                    {channels.best?.key === c.key ? <Badge tone="success">Más barato legal</Badge> : null}
                    {!c.legal ? <Badge tone="warning">Informal</Badge> : null}
                  </span>
                  <span className="text-[12px] text-text-muted">{c.note}</span>
                </div>
                <div className="flex shrink-0 flex-col items-end">
                  <span className="font-mono text-[14px] tabular-nums">{ars(c.pesos, { round: true })}</span>
                  <span className="text-[12px] text-text-muted">
                    {c.extra > 0 ? `+${ars(c.extra, { round: true })}` : c.extra < 0 ? `${ars(c.extra, { round: true })}` : "—"}
                  </span>
                </div>
              </li>
            ))}
          </ul>
          <Link href="/divisas/dolares" className="mt-3 inline-flex min-h-11 items-center gap-1 text-[13px] text-accent hover:underline md:min-h-0">
            Cómo se compra cada uno
            <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        </BlockCard>

        <BlockCard icon={<Wallet />} title="Cómo te afecta a vos">
          {ex.has && s ? (
            <div className="flex flex-col gap-3">
              <p className="text-[14px] text-text-muted">
                Tenés {money(s.netUsd, "USD")} netos en dólares
                {ex.exposure.monthlyCostsUsd > 0 ? `, gastás ${money(ex.exposure.monthlyCostsUsd, "USD")} por mes en dólares` : ""}
                {ex.exposure.monthlyIncomeUsd > 0 ? ` y cobrás ${money(ex.exposure.monthlyIncomeUsd, "USD")} por mes en dólares` : ""}.
              </p>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Simular un cambio del dólar">
                {SIMS.map((p) => (
                  <Chip key={p} href={`/divisas?sim=${p}`} active={p === sim}>
                    Si {p > 0 ? "sube" : "baja"} {Math.abs(p)} %
                  </Chip>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Stat title="Tus ahorros en pesos">
                  <span className={s.wealthArs >= 0 ? "text-success" : "text-danger"}>
                    {s.wealthArs >= 0 ? "+" : ""}
                    {ars(s.wealthArs, { round: true })}
                  </span>
                </Stat>
                <Stat
                  title="Por mes, en pesos"
                  hint={
                    ex.exposure.monthlyCostsUsd > 0 || ex.exposure.monthlyIncomeUsd > 0 ? "ingresos − gastos en dólares" : "sin gastos ni ingresos en dólares"
                  }
                >
                  <span className={s.monthlyArs >= 0 ? "text-success" : "text-danger"}>
                    {s.monthlyArs >= 0 ? "+" : ""}
                    {ars(s.monthlyArs, { round: true })}
                  </span>
                </Stat>
              </div>
              <p className="text-[13px] text-text-muted">
                {s.verdict === "gana"
                  ? `Con esta suba quedás mejor parado: tus dólares te cubren.`
                  : s.verdict === "pierde"
                    ? s.pct > 0
                      ? "Con esta suba perdés: tus gastos o deudas en dólares pesan más que lo que tenés en dólares."
                      : "Con esta baja tus dólares valen menos pesos; si los vas a gastar acá, alcanzan para menos."
                    : "Este movimiento casi no te cambia nada."}{" "}
                Calculado al dólar {ex.exposure.rateLabel} con {ex.sources.join(" e ")}.
              </p>
              <Link href="/divisas/impacto" className="inline-flex min-h-11 items-center gap-1 text-[13px] text-accent hover:underline md:min-h-0">
                Qué más se ve afectado
                <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            </div>
          ) : (
            <div className="flex flex-col gap-3 text-[14px] text-text-muted">
              <p>
                Para calcular cuánto ganás o perdés si el dólar se mueve, cargá en Finanzas tus cuentas, suscripciones o cobros en dólares
                {ex.sources.includes("inversiones") ? " o tus inversiones" : ""}.
              </p>
              <div className="flex flex-wrap gap-3">
                <Link href="/finanzas/cuentas" className="inline-flex min-h-11 items-center gap-1 text-accent hover:underline md:min-h-0">
                  Ir a cuentas
                  <ArrowRight className="size-3.5" aria-hidden />
                </Link>
                <Link href="/divisas/impacto" className="inline-flex min-h-11 items-center gap-1 text-accent hover:underline md:min-h-0">
                  Qué se ve afectado
                  <ArrowRight className="size-3.5" aria-hidden />
                </Link>
              </div>
            </div>
          )}
        </BlockCard>
      </div>

      {ov.carry ? (
        <BlockCard icon={<Compass />} title="Pesos o dólares este mes" className="mt-5">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat title="Plazo fijo 30 días">{pct(ov.carry.monthlyPct, { decimals: 2 })}</Stat>
            <Stat title="El dólar tiene que pasar" hint="en 30 días para ganarle">
              {ars(ov.carry.breakeven)}
            </Stat>
            <Stat title="Últimos 30 días" hint={ov.carry.last30 ? `dólar ${pct(ov.carry.last30.dollarPct, { sign: true })}` : undefined}>
              {ov.carry.last30 ? (ov.carry.last30.winner === "pesos" ? "Ganaron los pesos" : "Ganó el dólar") : "—"}
            </Stat>
            <Stat title="Tasa vs. inflación" hint="por mes">
              {ov.carry.realMonthlyPct === null ? "—" : pct(ov.carry.realMonthlyPct, { sign: true, decimals: 2 })}
            </Stat>
          </div>
        </BlockCard>
      ) : null}

      <nav aria-label="Más de divisas" className="mt-5 grid gap-3 md:grid-cols-3">
        <MoreLink href="/divisas/impacto" icon={<ChartNoAxesCombined />} title="Si sube o baja" text="Qué productos, servicios y sectores se ven afectados." />
        <MoreLink href="/divisas/calculadora" icon={<Scale />} title="Calculadora" text="Pasá entre pesos, cada dólar y cualquier moneda." />
        <MoreLink href="/divisas/alertas" icon={<BellRing />} title="Alertas" text="Te avisamos si un dólar pasa un precio o se mueve fuerte." />
      </nav>
      <FxFootnote updatedAt={ov.updatedAt} day={ov.cards[0]?.day} />
    </div>
  );
}

function Indicator({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 rounded-[var(--radius-control)] bg-surface-2 px-3 py-2">
      <dt className="text-[11px] text-text-muted">{label}</dt>
      <dd className="font-mono text-[15px] font-medium tabular-nums">{value}</dd>
      {hint ? <dd className="text-[11px] leading-snug text-text-faint">{hint}</dd> : null}
    </div>
  );
}

function MoreLink({ href, icon, title, text }: { href: string; icon: React.ReactNode; title: string; text: string }) {
  return (
    <Link
      href={href}
      className="flex min-h-11 items-start gap-3 rounded-[var(--radius-card)] border border-border bg-surface p-4 hover:border-border-strong focus-visible:outline-2 focus-visible:outline-accent"
    >
      <span className="mt-0.5 text-accent [&>svg]:size-5">{icon}</span>
      <span className="flex flex-col gap-0.5">
        <span className="text-[14px] font-semibold">{title}</span>
        <span className="text-[13px] text-text-muted">{text}</span>
      </span>
    </Link>
  );
}
