"use client";

import { INVEST_KINDS, type InvestKind, LP, parseDecimalInput, todayAR } from "@agencyos/core";
import { Button, Menu, MenuItem, MenuSeparator, Sheet } from "@agencyos/ui";
import { CalendarClock, Pencil, RefreshCw, Tag, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import {
  deleteAssetAction,
  deleteTxAction,
  refreshPricesAction,
  restoreAssetAction,
  restoreTxAction,
  savePlanAction,
  setPriceAction,
  setTargetsAction,
} from "@/app/(app)/inversiones/actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { CheckField, SelectField, TextField } from "@/components/fields";
import { useAction } from "@/components/use-action";
import { toast } from "@/lib/toast";
import { type AssetFormValues, AssetSheet } from "./asset-sheet";
import { typed } from "./format";
import { type TxAsset, type TxCapital, TxSheet, type TxValues } from "./tx-sheet";

/** Cargar el precio de hoy (o de otro día) a mano. */
export function PriceSheet({
  assetId,
  symbol,
  currency,
  pricePer,
  lastPrice,
  open,
  onOpenChange,
}: {
  assetId: string;
  symbol: string;
  currency: string;
  pricePer: number;
  lastPrice: string | null;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={`Precio de ${symbol}`} description="Queda guardado como el precio de ese día.">
      <ActionForm action={setPriceAction.bind(null, assetId)} successMessage="Precio guardado" onSuccess={() => onOpenChange(false)}>
        <div className="grid grid-cols-2 gap-3">
          <TextField
            label={pricePer === 100 ? `Precio cada 100 (${currency})` : `Precio (${currency})`}
            name="price"
            inputMode="decimal"
            autoComplete="off"
            required
            defaultValue={typed(lastPrice)}
          />
          <TextField label="Día" name="day" type="date" max={todayAR()} defaultValue={todayAR()} className="[&_input]:text-base md:[&_input]:text-sm" />
        </div>
        <div className="flex justify-end">
          <SubmitButton>Guardar precio</SubmitButton>
        </div>
      </ActionForm>
    </Sheet>
  );
}

export type PlanValues = { amount: string; frequency: string; nextDate: string; active: boolean } | null;

/** Aporte periódico (DCA): ese día te llega un aviso con el monto para registrar la compra. */
export function PlanSheet({
  assetId,
  symbol,
  currency,
  plan,
  open,
  onOpenChange,
}: {
  assetId: string;
  symbol: string;
  currency: string;
  plan: PlanValues;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={`Aporte periódico en ${symbol}`}
      description="No compra nada: ese día te avisamos con el monto para que lo hagas vos y lo registres en un toque."
    >
      <ActionForm action={savePlanAction.bind(null, assetId)} successMessage="Aporte guardado" onSuccess={() => onOpenChange(false)}>
        <div className="grid gap-3 md:grid-cols-3">
          <TextField
            label={`Monto (${currency})`}
            name="amount"
            inputMode="decimal"
            autoComplete="off"
            required
            defaultValue={typed(plan?.amount)}
            placeholder="Ej.: 50"
          />
          <SelectField
            label="Cada cuánto"
            name="frequency"
            defaultValue={plan?.frequency ?? "monthly"}
            options={Object.entries(LP.planFrequency).map(([value, label]) => ({ value, label }))}
          />
          <TextField
            label="Próximo aporte"
            name="nextDate"
            type="date"
            required
            min={todayAR()}
            defaultValue={plan?.nextDate ?? todayAR()}
            className="[&_input]:text-base md:[&_input]:text-sm"
          />
        </div>
        <CheckField label="Activo" name="active" defaultChecked={plan?.active ?? true} hint="Destildalo para pausarlo sin perder la configuración." />
        <div className="flex justify-end">
          <SubmitButton>Guardar aporte</SubmitButton>
        </div>
      </ActionForm>
    </Sheet>
  );
}

/** Cómo querés repartir la cartera por tipo de activo (suma ≤ 100 %). */
export function TargetsSheet({ targets, trigger }: { targets: Partial<Record<InvestKind, number>>; trigger: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(INVEST_KINDS.map((k) => [k, targets[k] ? String(targets[k]).replace(".", ",") : ""])),
  );
  const sum = Object.values(values).reduce((a, v) => a + Number(parseDecimalInput(v) ?? 0), 0);
  const over = sum > 100.0001;
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      trigger={trigger}
      title="Cómo querés repartir tu cartera"
      description="El porcentaje objetivo de cada tipo. Te mostramos cuánto te desviás y qué mover para volver al plan."
    >
      <ActionForm action={setTargetsAction} successMessage="Objetivos guardados" onSuccess={() => setOpen(false)}>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          {INVEST_KINDS.map((k) => (
            <TextField
              key={k}
              label={`${LP.investKind[k]} (%)`}
              name={`t_${k}`}
              inputMode="decimal"
              autoComplete="off"
              value={values[k]}
              onChange={(e) => setValues((v) => ({ ...v, [k]: e.target.value }))}
              placeholder="0"
            />
          ))}
        </div>
        <p className={`text-[13px] ${over ? "text-danger" : "text-text-muted"}`} aria-live="polite">
          Suma: {sum.toLocaleString("es-AR", { maximumFractionDigits: 2 })} %
          {over ? " — tiene que ser 100 % o menos." : sum < 100 && sum > 0 ? " — el resto queda libre." : ""}
        </p>
        <div className="flex justify-end">
          <SubmitButton disabled={over}>Guardar objetivos</SubmitButton>
        </div>
      </ActionForm>
    </Sheet>
  );
}

/** «Actualizar precios ahora» (solo si el servidor trae precios automáticos). */
export function RefreshPricesButton() {
  const { pending, exec } = useAction();
  const router = useRouter();
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={pending}
      onClick={() =>
        exec(refreshPricesAction, {
          onDone: (r) => {
            const missing = r.missing.length ? ` Sin precio: ${r.missing.join(", ")}.` : "";
            if (r.errors.length) toast.error(`Algunas fuentes no respondieron.${missing}`);
            else toast.success(`Precios actualizados (${r.updated}).${missing}`);
            router.refresh();
          },
        })
      }
    >
      <RefreshCw className={`size-4 ${pending ? "animate-spin" : ""}`} aria-hidden />
      {pending ? "Actualizando…" : "Actualizar precios"}
    </Button>
  );
}

/** Menú del activo: editar, precio, aporte periódico y borrar (con «Deshacer»). */
export function AssetMenu({
  asset,
  brokers,
  autoAvailable,
  pricePer,
  lastPrice,
  plan,
}: {
  asset: AssetFormValues;
  brokers: string[];
  autoAvailable: boolean;
  pricePer: number;
  lastPrice: string | null;
  plan: PlanValues;
}) {
  const [sheet, setSheet] = useState<"edit" | "price" | "plan" | null>(null);
  const { exec } = useAction();
  const close = (v: boolean) => !v && setSheet(null);
  return (
    <>
      <Menu
        trigger={
          <Button variant="secondary" size="sm" aria-label={`Más acciones de ${asset.symbol}`}>
            Más
          </Button>
        }
      >
        <MenuItem icon={<Pencil />} onSelect={() => setSheet("edit")}>
          Editar datos y plan
        </MenuItem>
        <MenuItem icon={<Tag />} onSelect={() => setSheet("price")}>
          Cargar precio
        </MenuItem>
        {asset.watch ? null : (
          <MenuItem icon={<CalendarClock />} onSelect={() => setSheet("plan")}>
            {plan ? "Aporte periódico" : "Programar aporte periódico"}
          </MenuItem>
        )}
        <MenuSeparator />
        <MenuItem
          danger
          icon={<Trash2 />}
          onSelect={() =>
            confirm(`¿Mandar ${asset.symbol} a la papelera? Se van con él sus operaciones y precios (lo podés recuperar).`) &&
            exec(() => deleteAssetAction(asset.id), {
              success: `${asset.symbol} en la papelera`,
              undo: () => restoreAssetAction(asset.id),
              redirectTo: "/inversiones",
            })
          }
        >
          Mandar a la papelera
        </MenuItem>
      </Menu>
      <AssetSheet asset={asset} brokers={brokers} autoAvailable={autoAvailable} open={sheet === "edit"} onOpenChange={close} />
      <PriceSheet
        assetId={asset.id}
        symbol={asset.symbol}
        currency={asset.currency}
        pricePer={pricePer}
        lastPrice={lastPrice}
        open={sheet === "price"}
        onOpenChange={close}
      />
      <PlanSheet assetId={asset.id} symbol={asset.symbol} currency={asset.currency} plan={plan} open={sheet === "plan"} onOpenChange={close} />
    </>
  );
}

/** Editar o borrar una operación del registro. */
export function TxRowActions({ tx, assets, capital }: { tx: TxValues; assets: TxAsset[]; capital?: TxCapital }) {
  const [open, setOpen] = useState(false);
  const { exec, pending } = useAction();
  return (
    <div className="flex items-center gap-1">
      <TxSheet
        assets={assets}
        tx={tx}
        capital={capital}
        open={open}
        onOpenChange={setOpen}
        trigger={
          <Button variant="ghost" size="sm" aria-label="Editar operación" className="size-11 p-0 md:size-8">
            <Pencil className="size-4" aria-hidden />
          </Button>
        }
      />
      <Button
        variant="ghost"
        size="sm"
        aria-label="Borrar operación"
        disabled={pending}
        className="size-11 p-0 text-text-muted hover:text-danger md:size-8"
        onClick={() =>
          confirm("¿Borrar esta operación? Cambian la cantidad y el costo promedio.") &&
          exec(() => deleteTxAction(tx.id), { success: "Operación borrada", undo: () => restoreTxAction(tx.id) })
        }
      >
        <Trash2 className="size-4" aria-hidden />
      </Button>
    </div>
  );
}

/** Botón «Registrar operación» que puede abrirse solo (aviso de aporte: `?operar=buy&monto=`). */
export function NewTxButton({
  assets,
  defaultAssetId,
  budget,
  autoOpen = false,
  label = "Registrar operación",
  variant = "primary",
  capital,
}: {
  assets: TxAsset[];
  defaultAssetId?: string;
  budget?: string;
  capital?: TxCapital;
  autoOpen?: boolean;
  label?: string;
  variant?: "primary" | "secondary";
}) {
  const [open, setOpen] = useState(autoOpen);
  return (
    <TxSheet
      assets={assets}
      defaultAssetId={defaultAssetId}
      budget={budget}
      capital={capital}
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button variant={variant} size="sm">
          {label}
        </Button>
      }
    />
  );
}

/** Botones «Agregar activo» y «Seguir un activo». */
export function NewAssetButton({
  brokers,
  autoAvailable,
  watch = false,
  label,
  variant = "secondary",
  icon,
}: {
  brokers: string[];
  autoAvailable: boolean;
  watch?: boolean;
  label: string;
  variant?: "primary" | "secondary" | "ghost";
  icon?: ReactNode;
}) {
  return (
    <AssetSheet
      brokers={brokers}
      autoAvailable={autoAvailable}
      watch={watch}
      trigger={
        <Button variant={variant} size="sm">
          {icon}
          {label}
        </Button>
      }
    />
  );
}
