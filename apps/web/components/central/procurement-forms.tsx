"use client";

import { Button, Sheet } from "@agencyos/ui";
import { ClipboardList, Pencil, Plus, Save, ShoppingCart, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import {
  createOrderAction,
  createQuoteAction,
  deleteImportAction,
  deleteOrderAction,
  deleteQuoteAction,
  orderFromQuoteAction,
  orderStatusAction,
  receiveItemAction,
  restoreImportAction,
  restoreOrderAction,
  restoreQuoteAction,
  saveImportAction,
  updateQuoteAction,
} from "@/app/(app)/central/compras/actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { SelectField, TextAreaField, TextField } from "@/components/fields";
import { Trigger } from "@/components/life/form-bits";
import { useAction } from "@/components/use-action";

type Opt = { value: string; label: string };
export type SupplierOpt = { value: string; label: string; name: string };

export type QuoteValues = {
  id: string;
  ventureId: string | null;
  supplierId: string | null;
  supplierName: string;
  product: string;
  currency: string;
  unitPrice: string;
  minQty: number | null;
  leadTimeDays: number | null;
  paymentTermsDays: number | null;
  validUntil: string | null;
  origin: string;
  url: string | null;
  notes: string | null;
};

export type ProcurementOptions = { currencies: Opt[]; origins: Opt[]; ventures: Opt[]; suppliers: SupplierOpt[] };

const typedMoney = (v: string | null | undefined) => (v ? String(Number(v)).replace(".", ",") : "");

function SupplierFields({ suppliers, supplierId, supplierName }: { suppliers: SupplierOpt[]; supplierId?: string | null; supplierName?: string }) {
  const [id, setId] = useState(supplierId ?? "");
  const [name, setName] = useState(supplierName ?? "");
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {suppliers.length ? (
        <SelectField
          label="Proveedor de tus negocios"
          name="supplierId"
          options={suppliers}
          placeholder="Otro (escribo el nombre)"
          value={id}
          onChange={(e) => {
            setId(e.target.value);
            const s = suppliers.find((x) => x.value === e.target.value);
            if (s) setName(s.name);
          }}
          hint="Si está cargado, su calificación suma al puntaje."
        />
      ) : null}
      <TextField label="Nombre del proveedor" name="supplierName" required maxLength={160} value={name} onChange={(e) => setName(e.target.value)} />
    </div>
  );
}

// ——— Cotizaciones ———

export function QuoteSheet({ quote, options, trigger }: { quote?: QuoteValues; options: ProcurementOptions; trigger?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      wide
      title={quote ? "Editar cotización" : "Cargar cotización"}
      description="Lo que te cotizó un proveedor (directo, Alibaba, 1688…). AGENCYOS no contacta a nadie ni compra: compara."
      trigger={trigger ?? <Trigger>Cargar cotización</Trigger>}
    >
      <ActionForm
        action={quote ? updateQuoteAction.bind(null, quote.id) : createQuoteAction}
        successMessage={quote ? "Cotización guardada" : "Cotización cargada"}
        onSuccess={() => setOpen(false)}
        resetOnSuccess={!quote}
      >
        <SupplierFields suppliers={options.suppliers} supplierId={quote?.supplierId} supplierName={quote?.supplierName} />
        <TextField
          label="Producto"
          name="product"
          required
          maxLength={200}
          defaultValue={quote?.product ?? ""}
          hint="Usá el mismo nombre en todas las cotizaciones del mismo producto para que se comparen."
        />
        <div className="grid gap-3 md:grid-cols-3">
          <SelectField label="Moneda" name="currency" options={options.currencies} defaultValue={quote?.currency ?? "USD"} />
          <TextField label="Precio por unidad" name="unitPrice" required inputMode="decimal" defaultValue={typedMoney(quote?.unitPrice)} />
          <TextField label="Mínimo de compra" name="minQty" inputMode="numeric" defaultValue={quote?.minQty ?? ""} />
          <TextField label="Demora de entrega (días)" name="leadTimeDays" inputMode="numeric" defaultValue={quote?.leadTimeDays ?? ""} />
          <TextField
            label="Plazo de pago (días)"
            name="paymentTermsDays"
            inputMode="numeric"
            defaultValue={quote?.paymentTermsDays ?? ""}
            hint="0 = contado."
          />
          <TextField label="Válida hasta" name="validUntil" type="date" defaultValue={quote?.validUntil ?? ""} />
          <SelectField label="Origen" name="origin" options={options.origins} defaultValue={quote?.origin ?? "manual"} />
          <SelectField label="Negocio (opcional)" name="ventureId" options={options.ventures} defaultValue={quote?.ventureId ?? ""} placeholder="Ninguno" />
          <TextField label="Enlace (opcional)" name="url" type="url" inputMode="url" maxLength={2000} defaultValue={quote?.url ?? ""} />
        </div>
        <TextAreaField label="Notas" name="notes" rows={2} maxLength={2000} defaultValue={quote?.notes ?? ""} />
        <SubmitButton>{quote ? "Guardar" : "Cargar"}</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

export function QuoteActions({ quote, options }: { quote: QuoteValues; options: ProcurementOptions }) {
  const router = useRouter();
  const { exec, pending } = useAction();
  const name = `${quote.supplierName} · ${quote.product}`;
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        size="sm"
        variant="secondary"
        loading={pending}
        aria-label={`Armar una orden con «${name}»`}
        onClick={() =>
          exec(() => orderFromQuoteAction(quote.id), {
            success: "Orden en borrador: revisala y aprobala",
            onDone: (d) => router.push(`/central/compras/ordenes/${d.id}`),
          })
        }
      >
        <ShoppingCart className="size-4" aria-hidden />
        Armar orden
      </Button>
      <QuoteSheet
        quote={quote}
        options={options}
        trigger={
          <Trigger variant="ghost" icon={<Pencil className="size-4" aria-hidden />} aria-label={`Editar «${name}»`}>
            Editar
          </Trigger>
        }
      />
      <Button
        size="sm"
        variant="ghost"
        aria-label={`Mandar «${name}» a la papelera`}
        onClick={() =>
          confirm(`¿Mandar la cotización «${name}» a la papelera?`) &&
          exec(() => deleteQuoteAction(quote.id), {
            success: "Cotización en la papelera",
            undo: () => restoreQuoteAction(quote.id),
            onDone: () => router.refresh(),
          })
        }
      >
        <Trash2 className="size-4" aria-hidden />
        Papelera
      </Button>
    </div>
  );
}

// ——— Órdenes ———

type Item = { key: number; description: string; qty: string; unitPrice: string };

export function OrderSheet({ options }: { options: ProcurementOptions }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Item[]>([{ key: 0, description: "", qty: "1", unitPrice: "" }]);
  const set = (key: number, patch: Partial<Item>) => setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const json = JSON.stringify(items.map(({ description, qty, unitPrice }) => ({ description, qty, unitPrice })));
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      wide
      title="Nueva orden de compra"
      description="Queda en borrador. Aprobarla es tu decisión; mandarla al proveedor lo hacés vos por tu cuenta."
      trigger={
        <Trigger variant="secondary" icon={<ClipboardList className="size-4" aria-hidden />}>
          Nueva orden
        </Trigger>
      }
    >
      <ActionForm
        action={createOrderAction}
        successMessage="Orden en borrador"
        redirectTo={(d) => `/central/compras/ordenes/${(d as { id: string }).id}`}
        onSuccess={() => setItems([{ key: 0, description: "", qty: "1", unitPrice: "" }])}
      >
        <SupplierFields suppliers={options.suppliers} />
        <div className="grid gap-3 md:grid-cols-3">
          <SelectField label="Moneda" name="currency" options={options.currencies} defaultValue="ARS" />
          <TextField label="Llega aprox." name="expectedOn" type="date" />
          <SelectField label="Negocio (opcional)" name="ventureId" options={options.ventures} placeholder="Ninguno" />
        </div>
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-1 font-mono text-[11px] uppercase tracking-[0.04em] text-text-muted">Ítems</legend>
          <input type="hidden" name="items" value={json} />
          {items.map((it, i) => (
            <div
              key={it.key}
              className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 rounded-md border border-border p-2 md:grid-cols-[minmax(0,3fr)_minmax(0,1fr)_minmax(0,1fr)_auto] md:items-end"
            >
              <TextField
                label={`Ítem ${i + 1}`}
                name={`item-${it.key}-description`}
                value={it.description}
                onChange={(e) => set(it.key, { description: e.target.value })}
                maxLength={300}
                className="col-span-2 md:col-span-1"
              />
              <TextField
                label="Cantidad"
                name={`item-${it.key}-qty`}
                inputMode="numeric"
                value={it.qty}
                onChange={(e) => set(it.key, { qty: e.target.value })}
              />
              <TextField
                label="Precio unitario"
                name={`item-${it.key}-price`}
                inputMode="decimal"
                value={it.unitPrice}
                onChange={(e) => set(it.key, { unitPrice: e.target.value })}
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="col-span-2 justify-self-start md:col-span-1"
                aria-label={`Quitar el ítem ${i + 1}`}
                disabled={items.length === 1}
                onClick={() => setItems((xs) => xs.filter((x) => x.key !== it.key))}
              >
                <X className="size-4" aria-hidden />
              </Button>
            </div>
          ))}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="self-start"
            onClick={() => setItems((xs) => [...xs, { key: Math.max(...xs.map((x) => x.key)) + 1, description: "", qty: "1", unitPrice: "" }])}
          >
            <Plus className="size-4" aria-hidden />
            Agregar ítem
          </Button>
        </fieldset>
        <TextAreaField label="Notas" name="notes" rows={2} maxLength={2000} />
        <SubmitButton>Guardar en borrador</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

const STATUS_BUTTON: Record<string, string> = {
  aprobada: "Aprobar",
  enviada: "Marcar enviada",
  recibida_parcial: "Recibida en parte",
  recibida: "Recibida completa",
  cancelada: "Cancelar",
};

export function OrderActions({ id, number, next }: { id: string; number: number; next: string[] }) {
  const router = useRouter();
  const { exec, pending } = useAction();
  const shown = next.filter((s) => s !== "recibida_parcial");
  return (
    <div className="flex flex-wrap gap-2">
      {shown.map((s) => (
        <Button
          key={s}
          size="sm"
          variant={s === "cancelada" ? "ghost" : s === shown[0] ? "primary" : "secondary"}
          loading={pending}
          onClick={() =>
            (s !== "cancelada" || confirm(`¿Cancelar la orden N.º ${number}?`)) &&
            (s !== "aprobada" || confirm(`¿Aprobar la orden N.º ${number}? Queda registrado como tu decisión. AGENCYOS no paga ni envía nada.`)) &&
            exec(() => orderStatusAction(id, s), { success: `Orden N.º ${number}: ${STATUS_BUTTON[s]?.toLowerCase()}`, onDone: () => router.refresh() })
          }
        >
          {STATUS_BUTTON[s] ?? s}
        </Button>
      ))}
      <Button
        size="sm"
        variant="ghost"
        aria-label={`Mandar la orden N.º ${number} a la papelera`}
        onClick={() =>
          confirm(`¿Mandar la orden N.º ${number} a la papelera?`) &&
          exec(() => deleteOrderAction(id), { success: "Orden en la papelera", undo: () => restoreOrderAction(id), redirectTo: "/central/compras" })
        }
      >
        <Trash2 className="size-4" aria-hidden />
        Papelera
      </Button>
    </div>
  );
}

export function ReceiveItemForm({ orderId, itemId, qty, received, label }: { orderId: string; itemId: string; qty: number; received: number; label: string }) {
  return (
    <ActionForm action={receiveItemAction.bind(null, orderId)} successMessage="Recepción registrada" className="flex-row flex-wrap items-end gap-2">
      <input type="hidden" name="itemId" value={itemId} />
      <TextField
        label={`Recibido de «${label}»`}
        name="receivedQty"
        inputMode="numeric"
        defaultValue={String(received)}
        hint={`De ${qty}`}
        className="min-w-0 flex-1"
      />
      <SubmitButton variant="secondary">Guardar</SubmitButton>
    </ActionForm>
  );
}

// ——— Importación ———

export function SaveImportForm({ values }: { values: Record<string, string> }) {
  return (
    <ActionForm action={saveImportAction} successMessage="Estimación guardada" resetOnSuccess>
      {Object.entries(values).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <TextField label="Nombre" name="name" required maxLength={120} placeholder="Ej.: Cuadernos desde Yiwu, 2.000 unidades" />
      <SubmitButton variant="secondary">
        <Save className="size-4" aria-hidden />
        Guardar la estimación
      </SubmitButton>
    </ActionForm>
  );
}

export function ImportTrash({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  const { exec } = useAction();
  return (
    <Button
      size="sm"
      variant="ghost"
      aria-label={`Mandar «${name}» a la papelera`}
      onClick={() =>
        confirm(`¿Mandar la estimación «${name}» a la papelera?`) &&
        exec(() => deleteImportAction(id), { success: "Estimación en la papelera", undo: () => restoreImportAction(id), onDone: () => router.refresh() })
      }
    >
      <Trash2 className="size-4" aria-hidden />
    </Button>
  );
}
