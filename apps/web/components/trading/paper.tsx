"use client";

import { TRADE_EMOTIONS } from "@agencyos/core/trading/journal";
import { Button, Field, Input, Select, Textarea } from "@agencyos/ui";
import { RefreshCw, X } from "lucide-react";
import { useState } from "react";
import {
  cancelOrderAction,
  closePositionAction,
  createAccountAction,
  placeOrderAction,
  processAccountAction,
  updateBracketsAction,
} from "@/app/(app)/trading/actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { TextField } from "@/components/fields";
import { useAction } from "@/components/use-action";
import { toast } from "@/lib/toast";

export type TicketInstrument = { key: string; label: string; group: string; tradable: boolean };

export function CreateAccountForm() {
  return (
    <ActionForm action={createAccountAction} successMessage="Cuenta de papel creada" resetOnSuccess className="grid gap-3 sm:grid-cols-2">
      <TextField label="Nombre" name="name" required placeholder="Práctica Forex" />
      <TextField label="Capital inicial (USD, ficticio)" name="initialCapital" inputMode="decimal" required defaultValue="10000" />
      <TextField label="Spread extra (en precio)" name="spread" inputMode="decimal" hint="Se suma al spread real si el proveedor no lo da." />
      <TextField label="Deslizamiento (en precio)" name="slippage" inputMode="decimal" />
      <TextField label="Comisión por unidad (lote o contrato, ida y vuelta)" name="commissionPerUnit" inputMode="decimal" />
      <TextField label="Comisión (% del nocional por lado)" name="commissionPct" inputMode="decimal" />
      <div className="sm:col-span-2">
        <SubmitButton>Crear cuenta de papel</SubmitButton>
      </div>
    </ActionForm>
  );
}

type OrderOut = { status: string; reasons: string[]; warnings: string[]; priceSource?: string };

/** Ticket de órdenes simuladas. Cada envío lleva un identificador propio: si se manda dos veces, la segunda no hace nada. */
export function OrderTicket({ accounts, instruments }: { accounts: { id: string; name: string }[]; instruments: TicketInstrument[] }) {
  const [clientOrderId, setClientOrderId] = useState(() => crypto.randomUUID());
  const [type, setType] = useState("market");
  const [last, setLast] = useState<OrderOut | null>(null);
  const groups = [...new Set(instruments.filter((i) => i.tradable).map((i) => i.group))];
  return (
    <ActionForm
      action={async (prev, fd) => {
        const r = await placeOrderAction(prev, fd);
        if (r.ok) {
          const o = r.data as OrderOut;
          setLast(o);
          setClientOrderId(crypto.randomUUID());
          if (o.status === "rechazada") toast.error(`Orden rechazada: ${o.reasons.join(" ")}`);
        }
        return r;
      }}
      successMessage={(d) => {
        const o = d as OrderOut;
        return o.status === "ejecutada"
          ? "Orden simulada ejecutada"
          : o.status === "pendiente"
            ? "Orden simulada pendiente"
            : o.status === "duplicada"
              ? "Esa orden ya se había enviado"
              : "";
      }}
      className="grid gap-3 sm:grid-cols-2"
    >
      <input type="hidden" name="clientOrderId" value={clientOrderId} />
      <Field label="Cuenta" name="accountId">
        <Select id="accountId" name="accountId" required>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Activo" name="instrument">
        <Select id="instrument" name="instrument" required>
          {groups.map((g) => (
            <optgroup key={g} label={g}>
              {instruments
                .filter((i) => i.tradable && i.group === g)
                .map((i) => (
                  <option key={i.key} value={i.key}>
                    {i.label}
                  </option>
                ))}
            </optgroup>
          ))}
        </Select>
      </Field>
      <Field label="Dirección" name="side">
        <Select id="side" name="side" defaultValue="long">
          <option value="long">Compra (largo)</option>
          <option value="short">Venta (corto)</option>
        </Select>
      </Field>
      <Field label="Tipo" name="type">
        <Select id="type" name="type" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="market">A mercado</option>
          <option value="limit">Límite</option>
          <option value="stop">Stop (entrada)</option>
        </Select>
      </Field>
      <TextField label="Cantidad" name="qty" inputMode="decimal" required hint="Lotes en Forex, contratos en futuros, unidades en cripto." />
      {type !== "market" ? <TextField label="Precio de la orden" name="price" inputMode="decimal" required /> : <div className="hidden sm:block" />}
      <TextField label="Stop loss" name="stop" inputMode="decimal" hint="Sin stop, el riesgo no está acotado y las reglas pueden rechazarla." />
      <TextField label="Take profit" name="target" inputMode="decimal" />
      <Field label="Motivo de entrada (opcional)" name="entryReason" className="sm:col-span-2">
        <Textarea id="entryReason" name="entryReason" rows={2} maxLength={1000} />
      </Field>
      <Field label="Cómo estoy (opcional)" name="emotion">
        <Select id="emotion" name="emotion" defaultValue="">
          <option value="">—</option>
          {TRADE_EMOTIONS.map((e) => (
            <option key={e} value={e}>
              {e}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Confianza (1 a 5, opcional)" name="confidence">
        <Input id="confidence" name="confidence" type="number" min={1} max={5} inputMode="numeric" />
      </Field>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <SubmitButton>Enviar orden simulada</SubmitButton>
        <span className="text-[12px] text-text-muted">Pasa siempre por tus límites de riesgo. Dinero ficticio, precios reales.</span>
      </div>
      {last && (last.reasons.length || last.warnings.length || last.priceSource) ? (
        <div className="rounded-[var(--radius-control)] border border-border bg-surface-2 p-3 text-[13px] sm:col-span-2" aria-live="polite">
          <p className="font-medium text-text">Última orden: {last.status}</p>
          {last.priceSource ? <p className="text-text-muted">Precio usado: {last.priceSource}</p> : null}
          {last.reasons.map((r) => (
            <p key={r} className="text-danger">
              {r}
            </p>
          ))}
          {last.warnings.map((w) => (
            <p key={w} className="text-warning">
              {w}
            </p>
          ))}
        </div>
      ) : null}
    </ActionForm>
  );
}

export function ProcessAccountButton({ id }: { id: string }) {
  const { exec, pending } = useAction();
  return (
    <Button
      size="sm"
      variant="secondary"
      loading={pending}
      onClick={() => exec(() => processAccountAction(id), { success: "Cuenta revisada con los últimos precios" })}
    >
      <RefreshCw /> Revisar órdenes y stops
    </Button>
  );
}

export function ClosePositionButton({ id }: { id: string }) {
  const { exec, pending } = useAction();
  return (
    <Button
      size="sm"
      variant="secondary"
      loading={pending}
      onClick={() => confirm("¿Cerrar la posición simulada a precio de mercado?") && exec(() => closePositionAction(id), { success: "Posición cerrada" })}
    >
      Cerrar
    </Button>
  );
}

export function CancelOrderButton({ id }: { id: string }) {
  const { exec, pending } = useAction();
  return (
    <Button
      size="sm"
      variant="ghost"
      loading={pending}
      aria-label="Cancelar orden"
      onClick={() => exec(() => cancelOrderAction(id), { success: "Orden cancelada" })}
    >
      <X /> Cancelar
    </Button>
  );
}

export function BracketsForm({ id, stop, target }: { id: string; stop: number | null; target: number | null }) {
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
        Stop y objetivo
      </Button>
    );
  return (
    <ActionForm
      action={updateBracketsAction.bind(null, id)}
      successMessage="Stop y objetivo actualizados"
      onSuccess={() => setOpen(false)}
      className="flex flex-wrap items-end gap-2"
    >
      <TextField id={`stop-${id}`} label="Stop" name="stop" inputMode="decimal" defaultValue={stop == null ? "" : String(stop)} className="w-32" />
      <TextField id={`target-${id}`} label="Objetivo" name="target" inputMode="decimal" defaultValue={target == null ? "" : String(target)} className="w-32" />
      <SubmitButton size="sm">Guardar</SubmitButton>
    </ActionForm>
  );
}
