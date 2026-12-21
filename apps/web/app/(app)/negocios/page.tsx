import { type Currency, formatMoney } from "@agencyos/core";
import { monthName, VENTURE_KIND_LABEL, VENTURE_STATUS_LABEL } from "@agencyos/core/ventures";
import { listVentures, shopOptions } from "@agencyos/modules/ventures/queries";
import { VENTURE_KINDS, VENTURE_STATUSES } from "@agencyos/modules/ventures/service";
import { Badge, Card, EmptyState, PageHeader, Sparkline } from "@agencyos/ui";
import { Store } from "lucide-react";
import Link from "next/link";
import { centralCtx } from "@/components/central/server";
import { VentureSheet } from "@/components/ventures/forms";

export const metadata = { title: "Mis negocios" };

const NEGOCIOS_ACCENT = "#0E9F6E";

const pct = (n: number | null) => (n === null ? null : `${n > 0 ? "+" : ""}${Math.round(n)} %`);

export default async function NegociosPage() {
  const ctx = await centralCtx();
  const [list, shops] = await Promise.all([listVentures(ctx), shopOptions(ctx)]);
  const kinds = VENTURE_KINDS.map((k) => ({ value: k, label: VENTURE_KIND_LABEL[k] ?? k }));
  const statuses = VENTURE_STATUSES.map((s) => ({ value: s, label: VENTURE_STATUS_LABEL[s] ?? s }));
  const shopOpts = shops.map((s) => ({ value: s.id, label: s.name }));
  const sheet = <VentureSheet kinds={kinds} statuses={statuses} shops={shopOpts} />;

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow="Negocios propios"
        title="Mis negocios"
        description="Tus negocios propios y las ideas que estudiás: resultados por mes, competencia, proveedores, viabilidad y WooCommerce."
        accent={NEGOCIOS_ACCENT}
        actions={sheet}
      />
      {list.length ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {list.map(({ venture: v, summary: s, viability, priceAlerts, lowStock }) => {
            const cur = v.currency as Currency;
            return (
              <Link key={v.id} href={`/negocios/${v.id}`} className="group">
                <Card className="flex h-full flex-col gap-3 p-4 transition-colors group-hover:border-accent/50 md:p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="truncate text-[17px] font-semibold">{v.name}</h2>
                      <p className="text-[12px] text-text-muted">{VENTURE_KIND_LABEL[v.kind] ?? v.kind}</p>
                    </div>
                    <Badge tone={v.status === "activo" ? "success" : v.status === "idea" ? "info" : "neutral"}>
                      {VENTURE_STATUS_LABEL[v.status] ?? v.status}
                    </Badge>
                  </div>
                  {s.last ? (
                    <div className="flex flex-col gap-1">
                      <p className="text-[12px] text-text-muted">Ventas de {monthName(s.last.month)}</p>
                      <p className="text-[22px] font-semibold tabular-nums">{formatMoney(s.last.sales, cur, { decimals: false })}</p>
                      <p className="flex flex-wrap gap-x-3 text-[12px] text-text-muted">
                        {pct(s.vsPrev) ? (
                          <span className={s.vsPrev !== null && s.vsPrev < 0 ? "text-danger" : "text-success"}>{pct(s.vsPrev)} vs mes anterior</span>
                        ) : null}
                        {s.netMargin12 !== null ? <span>Margen neto 12 m: {Math.round(s.netMargin12)} %</span> : null}
                      </p>
                      {s.series.length > 2 ? <Sparkline values={s.series.map((m) => m.sales)} className="mt-1 h-10 w-full" /> : null}
                    </div>
                  ) : v.status === "idea" ? (
                    <p className="text-[13px] text-text-muted">
                      {viability.score !== null
                        ? `Viabilidad: ${viability.score}/100 (${viability.level})`
                        : "Completá el estudio de viabilidad para ver si conviene."}
                    </p>
                  ) : (
                    <p className="text-[13px] text-text-muted">Sin meses cargados. Cargá el primero o conectá WooCommerce.</p>
                  )}
                  <div className="mt-auto flex flex-wrap gap-1.5">
                    {s.problems.length ? <Badge tone="warning">{s.problems.length} para mirar</Badge> : null}
                    {priceAlerts ? <Badge tone="info">{priceAlerts} precios fuera de línea</Badge> : null}
                    {lowStock ? <Badge tone="danger">{lowStock} con stock bajo</Badge> : null}
                    {v.wooIntegrationId ? <Badge tone="neutral">WooCommerce</Badge> : null}
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      ) : (
        <Card>
          <EmptyState
            icon={<Store />}
            title="Cargá tu primer negocio"
            description="Ej.: Librería Uno, Sofía Casa Editorial o Bellezatecnia. Cargás los resultados del mes (o los trae WooCommerce), los precios de la competencia y los proveedores, y la Central te avisa cuando algo se mueve."
            action={sheet}
          />
        </Card>
      )}
    </div>
  );
}
