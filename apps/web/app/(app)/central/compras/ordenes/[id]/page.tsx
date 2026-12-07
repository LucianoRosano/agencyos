import { formatDate, formatMoney, mulMoney } from "@agencyos/core";
import { getPurchaseOrder } from "@agencyos/modules/procurement/service";
import { BlockCard, Card, SectionLabel } from "@agencyos/ui";
import { ArrowLeft, ClipboardList } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { OrderActions, ReceiveItemForm } from "@/components/central/procurement-forms";
import { CENTRAL_ACCENT, centralCtx, dateTime } from "@/components/central/server";
import { PurchaseOrderBadge } from "@/components/central/status";

export const metadata = { title: "Orden de compra" };

export default async function OrdenPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const ctx = await centralCtx();
  const d = await getPurchaseOrder(ctx, id);
  if (!d) notFound();
  const { order: o, items } = d;
  const receiving = o.status === "enviada" || o.status === "recibida_parcial";
  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/central/compras" className="mb-3 inline-flex min-h-11 items-center gap-1.5 text-[13px] text-text-muted hover:text-text">
        <ArrowLeft className="size-4" aria-hidden />
        Compras
      </Link>
      <header className="mb-5 flex flex-col gap-3 border-l-[3px] pl-4" style={{ borderColor: CENTRAL_ACCENT }}>
        <SectionLabel>Orden de compra · {formatDate(o.createdAt.toISOString().slice(0, 10))}</SectionLabel>
        <h1 className="text-[24px] font-semibold leading-tight md:text-[28px]">
          N.º {o.number} · {o.supplierName}
        </h1>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] text-text-muted">
          <PurchaseOrderBadge status={o.status} />
          <span className="font-semibold text-text tabular-nums">{formatMoney(o.total, o.currency)}</span>
          {d.ventureName ? <span>{d.ventureName}</span> : null}
          {o.expectedOn ? <span>Llega aprox. el {formatDate(o.expectedOn)}</span> : null}
          {o.approvedAt ? <span>Aprobada el {dateTime(o.approvedAt)}</span> : null}
        </div>
        {d.next.length ? <OrderActions id={o.id} number={o.number} next={d.next} /> : null}
      </header>
      <div className="flex flex-col gap-5">
        {o.status === "borrador" ? (
          <Card className="border-info/40 p-4 text-[14px] md:p-5">
            Revisala y aprobala si te cierra. Aprobar queda registrado como tu decisión: AGENCYOS no paga ni manda nada al proveedor.
          </Card>
        ) : o.status === "aprobada" ? (
          <Card className="border-info/40 p-4 text-[14px] md:p-5">Mandásela al proveedor por tu cuenta y después marcala como enviada.</Card>
        ) : null}
        <BlockCard icon={<ClipboardList />} title="Ítems">
          <ul className="flex flex-col divide-y divide-border">
            {items.map((it) => (
              <li key={it.id} className="flex flex-col gap-2 py-3">
                <div className="flex flex-col gap-1 md:flex-row md:items-center md:justify-between md:gap-3">
                  <span className="min-w-0">
                    <span className="font-medium">{it.description}</span>
                    <span className="block text-[12px] text-text-muted">
                      {it.qty.toLocaleString("es-AR")} × {formatMoney(it.unitPrice, o.currency)}
                      {it.receivedQty ? ` · recibido ${it.receivedQty.toLocaleString("es-AR")}` : ""}
                    </span>
                  </span>
                  <span className="shrink-0 tabular-nums">{formatMoney(mulMoney(it.unitPrice, it.qty), o.currency)}</span>
                </div>
                {receiving ? <ReceiveItemForm orderId={o.id} itemId={it.id} qty={it.qty} received={it.receivedQty} label={it.description} /> : null}
              </li>
            ))}
          </ul>
          <p className="mt-3 flex justify-between border-t border-border pt-3 font-semibold">
            <span>Total</span>
            <span className="tabular-nums">{formatMoney(o.total, o.currency)}</span>
          </p>
        </BlockCard>
        {o.notes ? (
          <Card className="p-4 text-[14px] md:p-5">
            <SectionLabel>Notas</SectionLabel>
            <p className="mt-1 whitespace-pre-wrap">{o.notes}</p>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
