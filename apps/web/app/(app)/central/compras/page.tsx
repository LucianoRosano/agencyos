import { formatDate, formatMoney, todayAR } from "@agencyos/core";
import { QUOTE_CRITERIA_LABEL } from "@agencyos/core/procurement";
import {
  compareQuotes,
  listPurchaseOrders,
  procurementOverview,
  QUOTE_CURRENCIES,
  QUOTE_ORIGIN_LABEL,
  QUOTE_ORIGINS,
  supplierOptions,
} from "@agencyos/modules/procurement/service";
import { listVentures } from "@agencyos/modules/ventures/queries";
import { Badge, BlockCard, Card, EmptyState } from "@agencyos/ui";
import { Calculator, ClipboardList, Scale } from "lucide-react";
import Link from "next/link";
import { OrderSheet, type ProcurementOptions, QuoteActions, QuoteSheet } from "@/components/central/procurement-forms";
import { CentralHeader, centralCtx, Stat } from "@/components/central/server";
import { PurchaseOrderBadge } from "@/components/central/status";

export const metadata = { title: "Compras" };

const CURRENCY_LABEL: Record<string, string> = { ARS: "Pesos", USD: "Dólares", CNY: "Yuanes", EUR: "Euros" };

export default async function ComprasPage() {
  const ctx = await centralCtx();
  const today = todayAR();
  const [groups, orders, ov, ventures, suppliers] = await Promise.all([
    compareQuotes(ctx, { today }),
    listPurchaseOrders(ctx),
    procurementOverview(ctx),
    listVentures(ctx),
    supplierOptions(ctx),
  ]);
  const options: ProcurementOptions = {
    currencies: QUOTE_CURRENCIES.map((c) => ({ value: c, label: `${c} · ${CURRENCY_LABEL[c]}` })),
    origins: QUOTE_ORIGINS.map((o) => ({ value: o, label: QUOTE_ORIGIN_LABEL[o] })),
    ventures: ventures.map(({ venture: v }) => ({ value: v.id, label: v.name })),
    suppliers: suppliers.map((s) => ({ value: s.id, label: s.ventureName ? `${s.name} (${s.ventureName})` : s.name, name: s.name })),
  };
  const newQuote = <QuoteSheet options={options} />;
  return (
    <div className="mx-auto max-w-5xl">
      <CentralHeader
        active="compras"
        title="Compras"
        description="Compará cotizaciones de proveedores (directos, Alibaba, 1688), armá órdenes de compra y estimá el costo de importar. AGENCYOS no contacta proveedores, no paga ni envía nada: vos decidís y lo hacés."
        actions={
          <div className="flex flex-wrap gap-2">
            {newQuote}
            <OrderSheet options={options} />
          </div>
        }
      />
      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 [&>*]:min-w-0">
          <Stat title="Cotizaciones">{ov.quotes}</Stat>
          <Stat title="Órdenes abiertas">{ov.openOrders}</Stat>
          <Stat title="Para aprobar">{ov.toApprove}</Stat>
          <Stat title="Esperando recepción">{ov.awaiting}</Stat>
        </div>

        <Card className="p-0">
          <Link href="/central/compras/importacion" className="flex min-h-14 items-center gap-3 rounded-[inherit] p-4 hover:bg-surface-2 md:p-5">
            <Calculator className="size-5 shrink-0 text-accent" aria-hidden />
            <span className="min-w-0">
              <span className="block font-medium">Calculadora de importación</span>
              <span className="block text-[12px] text-text-muted">FOB → costo puesto en tu depósito: derechos, tasa, IVA, percepciones y gastos locales.</span>
            </span>
          </Link>
        </Card>

        <BlockCard icon={<Scale />} title="Cotizaciones comparadas">
          {groups.length ? (
            <div className="flex flex-col gap-5">
              <p className="text-[12px] text-text-muted">
                Puntaje de 0 a 100 dentro de cada moneda:{" "}
                {Object.entries(QUOTE_CRITERIA_LABEL)
                  .map(([, l]) => l.toLowerCase())
                  .join(", ")}
                . Si falta un dato, su peso se reparte entre los demás y se avisa. No se comparan monedas distintas entre sí.
              </p>
              {groups.map((g) => (
                <section key={g.product} className="flex flex-col gap-2" aria-label={`Cotizaciones de ${g.product}`}>
                  <h3 className="font-medium">
                    {g.product}
                    <span className="ml-2 text-[12px] font-normal text-text-muted">
                      {g.quotes.length} {g.quotes.length === 1 ? "cotización" : "cotizaciones"}
                    </span>
                  </h3>
                  <ul className="flex flex-col gap-2">
                    {g.quotes.map((q) => (
                      <li key={q.id} className="flex flex-col gap-2 rounded-md border border-border p-3">
                        <div className="flex flex-col gap-1 md:flex-row md:items-start md:justify-between md:gap-3">
                          <span className="min-w-0">
                            <span className="flex flex-wrap items-center gap-2">
                              <span className="font-medium">{q.supplierName}</span>
                              {q.score?.rank === 1 && (q.score?.of ?? 0) > 1 ? <Badge tone="success">Mejor en {q.currency}</Badge> : null}
                              {q.expired ? <Badge tone="warning">Vencida</Badge> : null}
                            </span>
                            <span className="block text-[12px] text-text-muted">
                              {QUOTE_ORIGIN_LABEL[q.origin as keyof typeof QUOTE_ORIGIN_LABEL] ?? q.origin}
                              {q.minQty ? ` · mínimo ${q.minQty.toLocaleString("es-AR")}` : ""}
                              {q.leadTimeDays !== null ? ` · entrega ${q.leadTimeDays} días` : ""}
                              {q.paymentTermsDays !== null ? ` · ${q.paymentTermsDays ? `pago a ${q.paymentTermsDays} días` : "contado"}` : ""}
                              {q.rating ? ` · calificación ${q.rating}/5` : ""}
                              {q.validUntil ? ` · válida hasta ${formatDate(q.validUntil)}` : ""}
                            </span>
                          </span>
                          <span className="shrink-0 text-right tabular-nums">
                            <span className="block font-semibold">{formatMoney(q.unitPrice, q.currency)}</span>
                            {q.score ? <span className="block text-[12px] text-text-muted">puntaje {Math.round(q.score.score)}</span> : null}
                          </span>
                        </div>
                        {q.score?.notes.length ? <p className="text-[12px] text-text-faint">{q.score.notes.join(" · ")}.</p> : null}
                        {q.url ? (
                          <a
                            href={q.url}
                            target="_blank"
                            rel="noopener noreferrer nofollow"
                            className="self-start text-[13px] text-accent underline underline-offset-2"
                          >
                            Ver la publicación
                          </a>
                        ) : null}
                        <QuoteActions
                          options={options}
                          quote={{
                            id: q.id,
                            ventureId: q.ventureId,
                            supplierId: q.supplierId,
                            supplierName: q.supplierName,
                            product: q.product,
                            currency: q.currency,
                            unitPrice: q.unitPrice,
                            minQty: q.minQty,
                            leadTimeDays: q.leadTimeDays,
                            paymentTermsDays: q.paymentTermsDays,
                            validUntil: q.validUntil,
                            origin: q.origin,
                            url: q.url,
                            notes: q.notes,
                          }}
                        />
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          ) : (
            <EmptyState
              compact
              icon={<Scale />}
              title="Sin cotizaciones"
              description="Cargá lo que te cotizó cada proveedor por el mismo producto y te digo cuál conviene y por qué."
              action={newQuote}
            />
          )}
        </BlockCard>

        <BlockCard icon={<ClipboardList />} title="Órdenes de compra">
          {orders.length ? (
            <ul className="flex flex-col divide-y divide-border">
              {orders.map(({ order: o, ventureName }) => (
                <li key={o.id}>
                  <Link
                    href={`/central/compras/ordenes/${o.id}`}
                    className="flex min-h-14 flex-col gap-1 rounded-md px-2 py-2.5 hover:bg-surface-2 md:flex-row md:items-center md:justify-between md:gap-3"
                  >
                    <span className="min-w-0">
                      <span className="block font-medium">
                        N.º {o.number} · {o.supplierName}
                      </span>
                      <span className="block text-[12px] text-text-muted">
                        {formatDate(o.createdAt.toISOString().slice(0, 10))}
                        {ventureName ? ` · ${ventureName}` : ""}
                        {o.expectedOn ? ` · llega ${formatDate(o.expectedOn)}` : ""}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      <span className="tabular-nums">{formatMoney(o.total, o.currency)}</span>
                      <PurchaseOrderBadge status={o.status} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              compact
              icon={<ClipboardList />}
              title="Sin órdenes"
              description="Armá una desde una cotización («Armar orden») o con «Nueva orden»."
              action={<OrderSheet options={options} />}
            />
          )}
        </BlockCard>
      </div>
    </div>
  );
}
