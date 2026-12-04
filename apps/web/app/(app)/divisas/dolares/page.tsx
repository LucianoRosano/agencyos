import { DOLLAR_INFO } from "@agencyos/core";
import { fxOverview } from "@agencyos/modules/fx/queries";
import { Badge, Card } from "@agencyos/ui";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { ars, pct } from "@/components/fx/format";
import { FxFootnote, FxHeader, fxCtx, Move } from "@/components/fx/server";

export const metadata = { title: "Tipos de dólar" };

const ORDER = ["oficial", "bolsa", "blue", "contadoconliqui", "cripto", "tarjeta", "mayorista"] as const;

export default async function DolaresPage() {
  const ctx = await fxCtx();
  const ov = await fxOverview(ctx);
  return (
    <div className="mx-auto max-w-5xl">
      <FxHeader active="dolares" title="Cada dólar, explicado" description="Qué es cada uno, cómo se compra, cuánto cuesta entrar y salir, y para qué sirve." />
      <div className="flex flex-col gap-3">
        {ORDER.map((k) => {
          const d = DOLLAR_INFO[k];
          const c = ov.cards.find((x) => x.key === k);
          return (
            <Card key={k} className="flex flex-col gap-3 p-4 md:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 flex-col gap-1">
                  <h2 className="flex flex-wrap items-center gap-2 text-[17px] font-semibold">
                    Dólar {d.name}
                    {d.legal ? null : <Badge tone="warning">Informal</Badge>}
                    {d.buyable ? null : <Badge>Referencia</Badge>}
                  </h2>
                  <p className="text-[14px] text-text-muted">{d.short}</p>
                </div>
                {c?.sell ? (
                  <div className="flex flex-col items-start md:items-end">
                    <span className="text-[22px] font-semibold tabular-nums">{ars(c.sell)}</span>
                    <span className="flex flex-wrap gap-x-3 text-[12px] text-text-muted">
                      <span>Compra {ars(c.buy)}</span>
                      <Move v={c.changes.d30} label="en 30 días" />
                      {c.spread !== null ? <span>Diferencia {pct(c.spread)}</span> : null}
                    </span>
                  </div>
                ) : null}
              </div>
              <dl className="grid gap-3 text-[14px] md:grid-cols-3">
                <div>
                  <dt className="font-mono text-[11px] uppercase tracking-[0.04em] text-text-muted">Cómo se consigue</dt>
                  <dd className="mt-1 leading-relaxed">{d.how}</dd>
                </div>
                <div>
                  <dt className="font-mono text-[11px] uppercase tracking-[0.04em] text-text-muted">Qué cuesta</dt>
                  <dd className="mt-1 leading-relaxed">{d.costs}</dd>
                </div>
                <div>
                  <dt className="font-mono text-[11px] uppercase tracking-[0.04em] text-text-muted">Sirve para</dt>
                  <dd className="mt-1 leading-relaxed">{d.useFor}</dd>
                </div>
              </dl>
              <Link
                href={`/divisas/dolar/${d.slug}`}
                className="inline-flex min-h-11 items-center gap-1 self-start text-[13px] text-accent hover:underline md:min-h-0"
              >
                Historia, a favor y en contra
                <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            </Card>
          );
        })}
      </div>
      <FxFootnote updatedAt={ov.updatedAt} />
    </div>
  );
}
