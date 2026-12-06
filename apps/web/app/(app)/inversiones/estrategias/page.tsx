import { formatDateTime } from "@agencyos/core";
import { STYLE_LABEL, TEMPLATES } from "@agencyos/core/strategy";
import { RISK_LABEL, type RiskLevel } from "@agencyos/core/strategy-lab";
import { strategyHome } from "@agencyos/modules/strategy/queries";
import { BlockCard, Button, Card, EmptyState } from "@agencyos/ui";
import { BookOpen, Eye, FlaskConical, History, Puzzle, Sparkles, Wand2 } from "lucide-react";
import Link from "next/link";
import { InvestHeader } from "@/components/invest/invest-header";
import { investCtx } from "@/components/invest/server";
import { pctF, toneOf } from "@/components/market/ui";
import { ActionBadge, LabFootnote, VerdictBadge } from "@/components/strategy/report";
import { labHref } from "@/components/strategy/server";

export const metadata = { title: "Estrategias · Inversiones" };

const WAYS = [
  {
    href: labHref.search,
    icon: <Sparkles />,
    title: "Que la busque por vos",
    text: "Elegí un activo y cuánto riesgo querés. Prueba miles de reglas y te muestra solo las que pasan las pruebas de confianza.",
    cta: "Buscar",
  },
  {
    href: "#clasicas",
    icon: <BookOpen />,
    title: "Empezar de una clásica",
    text: "Ocho estrategias famosas, con su autor. Probalas en cualquier activo en un toque.",
    cta: "Ver las clásicas",
  },
  {
    href: labHref.build,
    icon: <Puzzle />,
    title: "Armar la tuya",
    text: "Elegí cuándo comprar y cuándo vender con frases simples. Sin código.",
    cta: "Armar",
  },
];

export default async function EstrategiasPage() {
  const ctx = await investCtx();
  const h = await strategyHome(ctx);
  return (
    <div className="mx-auto max-w-6xl">
      <InvestHeader
        active="estrategias"
        title="Estrategias"
        description="Encontrá reglas de compra y venta que funcionaron en el pasado y averiguá si son de confianza o pura suerte. Después, seguilas: te avisamos cuando digan comprar o vender."
      />

      <div className="mb-4 grid gap-3 md:grid-cols-3">
        {WAYS.map((w) => (
          <Card key={w.title} className="flex flex-col gap-3 p-4 md:p-5">
            <div className="grid size-10 place-items-center rounded-xl border border-border bg-surface-2 text-accent [&>svg]:size-5">{w.icon}</div>
            <div className="flex-1">
              <h2 className="text-[15px] font-semibold">{w.title}</h2>
              <p className="mt-1 text-[13px] leading-relaxed text-text-muted">{w.text}</p>
            </div>
            <Button asChild variant={w.href === labHref.search ? "primary" : "secondary"} className="w-full md:w-auto md:self-start">
              <Link href={w.href}>{w.cta}</Link>
            </Button>
          </Card>
        ))}
      </div>

      <BlockCard icon={<FlaskConical />} title="Tus estrategias" className="mb-4">
        {h.strategies.length ? (
          <ul className="flex flex-col divide-y divide-border">
            {h.strategies.map((s) => (
              <li key={s.id}>
                <Link
                  href={`/inversiones/estrategias/${s.id}`}
                  className="flex flex-col gap-2 py-3 focus-visible:outline-2 focus-visible:outline-accent md:flex-row md:items-center md:justify-between"
                >
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{s.name}</span>
                      {s.following ? (
                        <span className="inline-flex items-center gap-1 text-[12px] text-accent">
                          <Eye className="size-3.5" aria-hidden /> La seguís
                        </span>
                      ) : null}
                    </span>
                    <span className="block text-[13px] text-text-muted">
                      {s.symbolLabel}
                      {s.snapshot ? (
                        <>
                          {" · "}
                          <span className={toneOf(s.snapshot.cagr)}>{pctF(s.snapshot.cagr)} por año</span> (comprar y quedarse {pctF(s.snapshot.buyHold.cagr)})
                        </>
                      ) : null}
                    </span>
                  </span>
                  <span className="flex flex-wrap items-center gap-2">
                    <VerdictBadge verdict={s.snapshot?.verdict} score={s.snapshot?.score} />
                    {s.signal ? (
                      <>
                        <span className="text-[12px] text-text-faint">Hoy:</span>
                        <ActionBadge action={s.signal.action} />
                      </>
                    ) : null}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={<Wand2 />}
            title="Todavía no guardaste estrategias"
            description="Buscá una para el activo que te interesa o probá una clásica. Las que guardes aparecen acá con lo que dicen cada día."
            action={
              <Button asChild variant="primary">
                <Link href={labHref.search}>
                  <Sparkles className="size-4" aria-hidden /> Buscar una estrategia
                </Link>
              </Button>
            }
          />
        )}
      </BlockCard>

      <section id="clasicas" className="mb-4 scroll-mt-24">
        <h2 className="mb-3 flex items-center gap-2 text-[13px] font-semibold">
          <BookOpen className="size-4 text-text-muted" aria-hidden /> Clásicas para probar
        </h2>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          {TEMPLATES.map((t) => (
            <Card key={t.key} className="flex flex-col gap-2 p-4">
              <p className="font-mono text-[11px] uppercase tracking-[0.04em] text-text-faint">{STYLE_LABEL[t.style]}</p>
              <h3 className="text-[14px] font-semibold">{t.name}</h3>
              <p className="flex-1 text-[13px] leading-relaxed text-text-muted">{t.text}</p>
              <p className="text-[11px] leading-relaxed text-text-faint">{t.source}</p>
              <Button asChild variant="secondary" className="mt-1 w-full">
                <Link href={labHref.test({ s: "us:SPY", plantilla: t.key })}>Probar</Link>
              </Button>
            </Card>
          ))}
        </div>
      </section>

      {h.searches.length ? (
        <BlockCard icon={<History />} title="Búsquedas recientes" className="mb-4">
          <ul className="flex flex-col divide-y divide-border">
            {h.searches.map((s) => (
              <li key={s.id}>
                <Link
                  href={`/inversiones/estrategias/buscar/${s.id}`}
                  className="flex flex-col gap-1 py-2.5 focus-visible:outline-2 focus-visible:outline-accent md:flex-row md:items-center md:justify-between"
                >
                  <span>
                    <span className="font-medium">{s.symbolLabel}</span>
                    <span className="block text-[12px] text-text-muted">
                      {STYLE_LABEL[s.options.style as keyof typeof STYLE_LABEL] ?? s.options.style} ·{" "}
                      {RISK_LABEL[s.options.risk as RiskLevel] ?? s.options.risk} · {formatDateTime(s.createdAt)}
                    </span>
                  </span>
                  <span className="flex items-center gap-2 text-[13px] text-text-muted">
                    {s.best ? (
                      <>
                        Mejor: {s.best.name} <VerdictBadge verdict={s.best.verdict} score={s.best.score} />
                      </>
                    ) : (
                      "Sin candidatas"
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </BlockCard>
      ) : null}

      <details className="rounded-[var(--radius-card)] border border-border bg-surface p-4 md:p-5">
        <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-[13px] font-semibold">¿Cómo sabe si una estrategia es de confianza?</summary>
        <div className="mt-2 flex flex-col gap-2 text-[14px] leading-relaxed text-text-muted">
          <p>
            Cualquier regla puede verse genial en el pasado si se la ajusta lo suficiente: eso es suerte, no una estrategia. Por eso la búsqueda usa solo el 70
            % más viejo de la historia, y el 30 % más nuevo queda guardado para las pruebas. Cada estrategia pasa por siete y recibe una nota de 0 a 100. Y
            «ganar plata» no alcanza: en un mercado que sube a la larga, casi cualquier regla que compra gana; tiene que ganarle a no hacer nada inteligente.
          </p>
          <ol className="list-decimal space-y-1 pl-5">
            <li>
              <strong className="text-text">Datos que no vio.</strong> ¿Le ganó a comprar y quedarse en el 30 % más nuevo, en rendimiento o por cada punto de
              caída?
            </li>
            <li>
              <strong className="text-text">Avanzando en el tiempo.</strong> En cada tramo nuevo se re-elige la mejor variante mirando solo el pasado y se opera
              el tramo siguiente sin mirar (walk-forward).
            </li>
            <li>
              <strong className="text-text">Parámetros vecinos.</strong> Si cambiando un poco los números (la media de 40 o de 60 en vez de 50) se derrumba, es
              frágil.
            </li>
            <li>
              <strong className="text-text">Orden de las operaciones.</strong> Se mezclan al azar cientos de veces (Monte Carlo) para ver el peor caso realista.
            </li>
            <li>
              <strong className="text-text">Contra el azar.</strong> Se compara con cientos de estrategias que compran en días al azar, con el mismo tiempo
              comprado. Si la búsqueda muestra varias, se exige más (entre muchas, alguna sale bien de casualidad).
            </li>
            <li>
              <strong className="text-text">Costos dobles.</strong> ¿Sigue ganando si la comisión es el doble?
            </li>
            <li>
              <strong className="text-text">Otros activos.</strong> Las mismas reglas en activos parecidos.
            </li>
          </ol>
          <p>
            Además, la búsqueda prefiere reglas simples: con menos condiciones hay menos lugar para la casualidad. Por eso es normal que muchas búsquedas
            terminen en «Frágil»: es mejor saberlo antes que poner plata.
          </p>
        </div>
      </details>
      <LabFootnote />
    </div>
  );
}
