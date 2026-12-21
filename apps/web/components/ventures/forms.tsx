"use client";

import { VIABILITY_FIELDS } from "@agencyos/core/ventures";
import { Button, Sheet } from "@agencyos/ui";
import { Pencil, Plug, RefreshCw, Trash2, Unplug } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import {
  addContactAction,
  addPriceAction,
  connectWooAction,
  createVentureAction,
  deleteContactAction,
  deletePriceAction,
  deleteVentureAction,
  disconnectWooAction,
  restoreContactAction,
  restorePriceAction,
  restoreVentureAction,
  saveMonthAction,
  saveViabilityAction,
  syncWooAction,
  updateVentureAction,
} from "@/app/(app)/negocios/actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { SelectField, TextAreaField, TextField } from "@/components/fields";
import { Trigger } from "@/components/life/form-bits";
import { useAction } from "@/components/use-action";
import { toast } from "@/lib/toast";

type Opt = { value: string; label: string };

export type VentureValues = {
  id: string;
  name: string;
  kind: string;
  status: string;
  description: string | null;
  website: string | null;
  currency: string;
  shopId: string | null;
};

const money = (v: string | null | undefined) => (v === null || v === undefined || v === "" ? "" : String(Number(v)).replace(".", ","));

export function VentureSheet({
  venture,
  kinds,
  statuses,
  shops,
  trigger,
}: {
  venture?: VentureValues;
  kinds: Opt[];
  statuses: Opt[];
  shops: Opt[];
  trigger?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const v = venture;
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      wide
      title={v ? "Editar negocio" : "Nuevo negocio"}
      description="Un negocio tuyo o una idea que querés estudiar."
      trigger={trigger ?? <Trigger>Nuevo negocio</Trigger>}
    >
      <ActionForm
        action={v ? updateVentureAction.bind(null, v.id) : createVentureAction}
        successMessage={v ? "Negocio guardado" : "Negocio agregado"}
        onSuccess={() => setOpen(false)}
        redirectTo={v ? undefined : (d) => `/negocios/${d.id}`}
      >
        <TextField label="Nombre" name="name" required maxLength={120} defaultValue={v?.name ?? ""} placeholder="Ej.: Tu tienda online" />
        <div className="grid gap-3 md:grid-cols-3">
          <SelectField label="Rubro" name="kind" defaultValue={v?.kind ?? "libreria"} options={kinds} />
          <SelectField label="Estado" name="status" defaultValue={v?.status ?? "activo"} options={statuses} />
          <SelectField
            label="Moneda"
            name="currency"
            defaultValue={v?.currency ?? "ARS"}
            options={[
              { value: "ARS", label: "Pesos" },
              { value: "USD", label: "Dólares" },
            ]}
          />
        </div>
        <TextAreaField label="Descripción (opcional)" name="description" rows={2} maxLength={2000} defaultValue={v?.description ?? ""} />
        <div className="grid gap-3 md:grid-cols-2">
          <TextField label="Sitio web (opcional)" name="website" type="url" inputMode="url" maxLength={300} defaultValue={v?.website ?? ""} />
          {shops.length ? (
            <SelectField label="Comercio (punto de venta)" name="shopId" defaultValue={v?.shopId ?? ""} options={shops} placeholder="Ninguno" />
          ) : null}
        </div>
        <SubmitButton>{v ? "Guardar" : "Agregar"}</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

export function VentureMenu({ venture, kinds, statuses, shops }: { venture: VentureValues; kinds: Opt[]; statuses: Opt[]; shops: Opt[] }) {
  const { exec } = useAction();
  return (
    <div className="flex flex-wrap gap-2">
      <VentureSheet
        venture={venture}
        kinds={kinds}
        statuses={statuses}
        shops={shops}
        trigger={
          <Button variant="ghost" size="sm">
            <Pencil className="size-4" aria-hidden />
            Editar
          </Button>
        }
      />
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Mandar «${venture.name}» a la papelera`}
        onClick={() =>
          confirm(`¿Mandar «${venture.name}» a la papelera? Sus meses, contactos y precios quedan guardados por si lo restaurás.`) &&
          exec(() => deleteVentureAction(venture.id), {
            success: "Negocio en la papelera",
            undo: () => restoreVentureAction(venture.id),
            redirectTo: "/negocios",
          })
        }
      >
        <Trash2 className="size-4" aria-hidden />
        Papelera
      </Button>
    </div>
  );
}

export type MonthValues = {
  month: string;
  sales: string;
  cogs: string;
  expenses: string;
  orders: number | null;
  newCustomers: number | null;
  notes: string | null;
};

export function MonthSheet({ ventureId, month, defaultMonth, trigger }: { ventureId: string; month?: MonthValues; defaultMonth: string; trigger?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title={month ? "Corregir el mes" : "Cargar un mes"}
      description="Ventas, costo de lo vendido y gastos. Si el mes ya existía, se reemplaza (y deja de actualizarse desde WooCommerce)."
      trigger={trigger ?? <Trigger>Cargar mes</Trigger>}
    >
      <ActionForm action={saveMonthAction.bind(null, ventureId)} successMessage="Mes guardado" onSuccess={() => setOpen(false)}>
        <TextField label="Mes" name="month" type="month" required max={defaultMonth} defaultValue={month?.month ?? defaultMonth} />
        <TextField label="Ventas" name="sales" required inputMode="decimal" defaultValue={money(month?.sales)} placeholder="0" />
        <div className="grid gap-3 md:grid-cols-2">
          <TextField label="Costo de lo vendido" name="cogs" inputMode="decimal" defaultValue={money(month?.cogs)} hint="Lo que te costó la mercadería." />
          <TextField
            label="Gastos"
            name="expenses"
            inputMode="decimal"
            defaultValue={money(month?.expenses)}
            hint="Alquiler, sueldos, publicidad, comisiones…"
          />
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <TextField label="Pedidos (opcional)" name="orders" type="number" inputMode="numeric" min={0} defaultValue={month?.orders ?? ""} />
          <TextField
            label="Clientes nuevos (opcional)"
            name="newCustomers"
            type="number"
            inputMode="numeric"
            min={0}
            defaultValue={month?.newCustomers ?? ""}
          />
        </div>
        <TextField label="Nota (opcional)" name="notes" maxLength={500} defaultValue={month?.notes ?? ""} />
        <SubmitButton>Guardar</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

export function ContactSheet({ ventureId, kind }: { ventureId: string; kind: "competitor" | "supplier" }) {
  const [open, setOpen] = useState(false);
  const comp = kind === "competitor";
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title={comp ? "Nuevo competidor" : "Nuevo proveedor"}
      description={comp ? "A quién mirás para comparar precios." : "A quién le comprás o podrías comprarle."}
      trigger={<Trigger variant="secondary">{comp ? "Agregar competidor" : "Agregar proveedor"}</Trigger>}
    >
      <ActionForm
        action={addContactAction.bind(null, ventureId)}
        successMessage={comp ? "Competidor agregado" : "Proveedor agregado"}
        onSuccess={() => setOpen(false)}
      >
        <input type="hidden" name="kind" value={kind} />
        <TextField label="Nombre" name="name" required maxLength={120} />
        <TextField label="Sitio o perfil (opcional)" name="url" type="url" inputMode="url" maxLength={300} />
        {comp ? null : (
          <div className="grid gap-3 md:grid-cols-3">
            <SelectField
              label="Calificación"
              name="rating"
              defaultValue=""
              placeholder="Sin calificar"
              options={[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: `${n} de 5` }))}
            />
            <TextField label="Demora (días)" name="leadDays" type="number" inputMode="numeric" min={0} max={365} />
            <TextField label="Compra mínima" name="minOrder" maxLength={120} />
          </div>
        )}
        <TextAreaField label="Notas (opcional)" name="notes" rows={2} maxLength={1000} />
        <SubmitButton>Agregar</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

export function PriceSheet({ ventureId, contacts }: { ventureId: string; contacts: (Opt & { kind: string })[] }) {
  const [open, setOpen] = useState(false);
  const [contactId, setContactId] = useState(contacts[0]?.value ?? "");
  const isComp = contacts.find((c) => c.value === contactId)?.kind === "competitor";
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title="Relevar un precio"
      description="Lo que cobra un competidor (contra tu precio) o lo que cuesta en un proveedor."
      trigger={<Trigger>Relevar precio</Trigger>}
    >
      <ActionForm action={addPriceAction.bind(null, ventureId)} successMessage="Precio guardado" onSuccess={() => setOpen(false)} resetOnSuccess>
        <SelectField
          label="¿Dónde?"
          name="contactId"
          value={contactId}
          onChange={(e) => setContactId(e.target.value)}
          options={contacts.map((c) => ({ value: c.value, label: `${c.label} (${c.kind === "competitor" ? "competidor" : "proveedor"})` }))}
        />
        <TextField
          label="Producto"
          name="product"
          required
          maxLength={160}
          placeholder="Ej.: Resma A4 75 g"
          hint="Usá siempre el mismo nombre para poder comparar."
        />
        <div className="grid gap-3 md:grid-cols-2">
          <TextField label={isComp ? "Precio del competidor" : "Precio del proveedor"} name="price" required inputMode="decimal" />
          {isComp ? <TextField label="Tu precio (opcional)" name="ourPrice" inputMode="decimal" /> : null}
        </div>
        <TextField label="Fecha del relevamiento" name="checkedOn" type="date" />
        <TextField label="Nota (opcional)" name="notes" maxLength={500} />
        <SubmitButton>Guardar</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

export function TrashRowButton({ kind, id, label }: { kind: "contact" | "price"; id: string; label: string }) {
  const { exec } = useAction();
  const del = kind === "contact" ? deleteContactAction : deletePriceAction;
  const undo = kind === "contact" ? restoreContactAction : restorePriceAction;
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={`Mandar «${label}» a la papelera`}
      onClick={() => confirm(`¿Mandar «${label}» a la papelera?`) && exec(() => del(id), { success: "En la papelera", undo: () => undo(id) })}
    >
      <Trash2 className="size-4" aria-hidden />
    </Button>
  );
}

export function ViabilityForm({ ventureId, values }: { ventureId: string; values: Record<string, string> }) {
  return (
    <ActionForm action={saveViabilityAction.bind(null, ventureId)} successMessage="Estudio guardado">
      <div className="grid gap-4 md:grid-cols-2">
        {VIABILITY_FIELDS.map((f) => (
          <div key={f.key} className="flex flex-col gap-2 rounded-md border border-border p-3">
            <SelectField
              label={f.label}
              name={f.key}
              defaultValue={values[f.key] ?? ""}
              placeholder="Sin responder"
              hint={f.hint}
              options={[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: `${n}` }))}
            />
            <TextField label="Por qué (opcional)" name={`${f.key}_nota`} maxLength={600} defaultValue={values[`${f.key}_nota`] ?? ""} />
          </div>
        ))}
      </div>
      <div>
        <SubmitButton variant="secondary">Guardar estudio</SubmitButton>
      </div>
    </ActionForm>
  );
}

export function WooConnectSheet({ ventureId, reconnect }: { ventureId: string; reconnect?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      wide
      title="Conectar WooCommerce"
      description="Con una clave de solo lectura AGENCYOS trae pedidos, más vendidos y stock bajo todos los días. No modifica nada en tu tienda."
      trigger={
        <Trigger variant={reconnect ? "ghost" : "primary"} icon={<Plug className="size-4" aria-hidden />}>
          {reconnect ? "Cambiar clave" : "Conectar WooCommerce"}
        </Trigger>
      }
    >
      <ol className="mb-4 list-decimal space-y-1 pl-5 text-[13px] text-text-muted">
        <li>En WordPress: WooCommerce → Ajustes → Avanzado → API REST → Agregar clave.</li>
        <li>Permisos: «Lectura». Copiá la clave (ck_…) y el secreto (cs_…).</li>
        <li>La clave se guarda cifrada y nunca vuelve al navegador.</li>
      </ol>
      <ActionForm
        action={connectWooAction.bind(null, ventureId)}
        successMessage={(d) => {
          const r = d as { months: number; lowStock: number };
          return `Conectado: ${r.months} meses de ventas${r.lowStock ? `, ${r.lowStock} productos con stock bajo` : ""}`;
        }}
        onSuccess={() => setOpen(false)}
      >
        <TextField label="Dirección de la tienda" name="url" required inputMode="url" maxLength={300} placeholder="https://mitienda.com.ar" />
        <TextField label="Clave de consumidor" name="key" required autoComplete="off" spellCheck={false} placeholder="ck_…" />
        <TextField label="Secreto de consumidor" name="secret" type="password" required autoComplete="new-password" placeholder="cs_…" />
        <SubmitButton>Probar y conectar</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

export function WooActions({ ventureId }: { ventureId: string }) {
  const router = useRouter();
  const { exec, pending } = useAction();
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        variant="secondary"
        size="sm"
        loading={pending}
        onClick={() =>
          exec(() => syncWooAction(ventureId), {
            onDone: (r) => {
              toast.success(`Actualizado: ${r.months} meses, ${r.top} más vendidos`);
              router.refresh();
            },
          })
        }
      >
        <RefreshCw className="size-4" aria-hidden />
        Actualizar ahora
      </Button>
      <WooConnectSheet ventureId={ventureId} reconnect />
      <Button
        variant="ghost"
        size="sm"
        onClick={() =>
          confirm("¿Desconectar WooCommerce? Se borra la clave guardada; los meses ya traídos quedan.") &&
          exec(() => disconnectWooAction(ventureId), { success: "WooCommerce desconectado", onDone: () => router.refresh() })
        }
      >
        <Unplug className="size-4" aria-hidden />
        Desconectar
      </Button>
    </div>
  );
}
