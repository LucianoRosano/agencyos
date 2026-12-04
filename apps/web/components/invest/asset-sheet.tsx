"use client";

import { INVEST_KINDS, type InvestKind, LP } from "@agencyos/core";
import { Sheet } from "@agencyos/ui";
import { type ReactNode, useState } from "react";
import { createAssetAction, updateAssetAction } from "@/app/(app)/inversiones/actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { CheckField, SelectField, TextAreaField, TextField } from "@/components/fields";
import { typed } from "./format";

export type AssetFormValues = {
  id: string;
  kind: string;
  symbol: string;
  name: string | null;
  currency: string;
  broker: string | null;
  priceSource: string;
  priceKey: string | null;
  watch: boolean;
  strategy: string | null;
  thesisMd: string | null;
  targetPrice: string | null;
  stopPrice: string | null;
  buyBelow: string | null;
  reviewDate: string | null;
  targetWeight: string | null;
};

/** Moneda habitual de cada tipo (se puede cambiar: AL30 en pesos o AL30D en dólares). */
const DEFAULT_CURRENCY: Record<InvestKind, "ARS" | "USD"> = {
  crypto: "USD",
  cedear: "ARS",
  stock_ar: "ARS",
  stock_us: "USD",
  etf: "USD",
  bond: "USD",
  fci: "ARS",
  fixed_term: "ARS",
  cash: "USD",
  other: "ARS",
};

const AUTO_KINDS: InvestKind[] = ["crypto", "cedear", "stock_ar", "bond", "stock_us", "etf"];

function sourceHint(kind: InvestKind, currency: string) {
  if (kind === "crypto") return "De CoinGecko, cada 30 minutos.";
  if ((kind === "stock_us" || kind === "etf") && currency === "USD") return "Del mercado de EE. UU. (data912, con demora), cada 30 minutos.";
  if (kind === "bond") return "Del mercado argentino (data912, con demora). Para el precio en dólares usá el símbolo con D (AL30D).";
  return "Del mercado argentino (data912, con demora), cada 30 minutos.";
}

const SYMBOL_HINT: Record<InvestKind, string> = {
  crypto: "BTC, ETH, USDT, SOL…",
  cedear: "SPY, AAPL, MELI, KO…",
  stock_ar: "GGAL, YPFD, PAMP…",
  stock_us: "AAPL, MSFT, NVDA…",
  etf: "SPY, QQQ, VOO…",
  bond: "AL30D, GD30D, TZX26…",
  fci: "Un nombre corto: FCI-AHORRO",
  fixed_term: "Un nombre corto: PF-BANCO",
  cash: "USD, USDT…",
  other: "Un nombre corto",
};

/**
 * Alta o edición de un activo con su plan: tipo, símbolo, moneda, broker, precio automático y, opcional, por qué lo
 * tenés, precio objetivo, precio de revisión, fecha para revisar y peso objetivo.
 */
export function AssetSheet({
  asset,
  brokers,
  autoAvailable,
  trigger,
  watch: watchDefault = false,
  open: openProp,
  onOpenChange,
}: {
  asset?: AssetFormValues;
  brokers: string[];
  autoAvailable: boolean;
  trigger?: ReactNode;
  watch?: boolean;
  open?: boolean;
  onOpenChange?: (v: boolean) => void;
}) {
  const [ownOpen, setOwnOpen] = useState(false);
  const open = openProp ?? ownOpen;
  const setOpen = onOpenChange ?? setOwnOpen;
  const [kind, setKind] = useState<InvestKind>((asset?.kind as InvestKind) ?? "crypto");
  const [currency, setCurrency] = useState<string>(asset?.currency ?? DEFAULT_CURRENCY[kind]);
  const watch = asset?.watch ?? watchDefault;
  const auto = asset ? asset.priceSource !== "manual" : true;
  const action = asset ? updateAssetAction.bind(null, asset.id) : createAssetAction;
  const canAuto = autoAvailable && AUTO_KINDS.includes(kind);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      wide
      title={asset ? `Editar ${asset.symbol}` : watch ? "Seguir un activo" : "Nuevo activo"}
      description={
        asset ? "Datos y plan del activo." : watch ? "Lo seguís sin tenerlo: te avisamos si baja al precio que esperás." : "Después cargás la primera compra."
      }
      trigger={trigger}
    >
      <ActionForm
        action={action}
        successMessage={asset ? "Activo guardado" : watch ? "Agregado a la lista de seguimiento" : "Activo agregado"}
        onSuccess={() => setOpen(false)}
        redirectTo={asset ? undefined : (row) => `/inversiones/activos/${(row as { id: string }).id}`}
      >
        <div className="grid gap-3 md:grid-cols-2">
          <SelectField
            label="Tipo"
            name="kind"
            value={kind}
            onChange={(e) => {
              const k = e.target.value as InvestKind;
              setKind(k);
              if (!asset) setCurrency(DEFAULT_CURRENCY[k]);
            }}
            options={INVEST_KINDS.map((k) => ({ value: k, label: LP.investKind[k] }))}
          />
          <TextField
            label="Símbolo"
            name="symbol"
            required
            maxLength={24}
            autoCapitalize="characters"
            autoComplete="off"
            defaultValue={asset?.symbol ?? ""}
            placeholder={SYMBOL_HINT[kind]}
            className="[&_input]:uppercase"
          />
          <TextField label="Nombre (opcional)" name="name" maxLength={120} defaultValue={asset?.name ?? ""} placeholder="Ej.: Bitcoin, S&P 500" />
          <SelectField
            label="Moneda en la que cotiza"
            name="currency"
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
            options={[
              { value: "USD", label: "Dólares (US$)" },
              { value: "ARS", label: "Pesos ($)" },
            ]}
          />
          <TextField
            label="Broker, exchange o billetera"
            name="broker"
            maxLength={60}
            list="invest-brokers"
            defaultValue={asset?.broker ?? ""}
            placeholder="Ej.: IOL, Binance, Ledger"
          />
          <datalist id="invest-brokers">
            {brokers.map((b) => (
              <option key={b} value={b} />
            ))}
          </datalist>
          {canAuto ? (
            <div className="md:pt-6">
              <CheckField label="Precio automático" name="autoPrice" defaultChecked={auto} hint={sourceHint(kind, currency)} key={`auto-${kind}-${currency}`} />
            </div>
          ) : (
            <p className="text-[12px] text-text-muted md:pt-7">El precio lo cargás vos (te recordamos actualizarlo si pasa un mes).</p>
          )}
        </div>
        {canAuto ? (
          <details className="rounded-[10px] border border-border px-3 py-2 text-[13px]">
            <summary className="flex min-h-9 cursor-pointer items-center text-text-muted">Avanzado: identificador en la fuente</summary>
            <TextField
              label={kind === "crypto" ? "Id de CoinGecko" : "Símbolo en el mercado"}
              name="priceKey"
              maxLength={80}
              defaultValue={asset?.priceSource !== "manual" ? (asset?.priceKey ?? "") : ""}
              placeholder={kind === "crypto" ? "bitcoin (se completa solo)" : "Igual al símbolo"}
              hint="Solo si el precio no aparece: el id está en la dirección de la página de la cripto en coingecko.com."
              className="mt-2"
            />
          </details>
        ) : null}

        <fieldset className="flex flex-col gap-3 border-t border-border pt-4">
          <legend className="text-[13px] font-semibold text-text">Tu plan</legend>
          <CheckField
            label="Solo lo sigo (todavía no lo tengo)"
            name="watch"
            defaultChecked={watch}
            hint="Lista de seguimiento: aparece aparte y no suma a tu cartera."
            key={`watch-${watch}`}
          />
          <div className="grid gap-3 md:grid-cols-2">
            <SelectField
              label="Estrategia"
              name="strategy"
              defaultValue={asset?.strategy ?? ""}
              placeholder="Sin definir"
              options={Object.entries(LP.investStrategy).map(([value, label]) => ({ value, label }))}
            />
            <TextField
              label="Revisar el plan el"
              name="reviewDate"
              type="date"
              defaultValue={asset?.reviewDate ?? ""}
              hint="Ese día te llega un aviso."
              className="[&_input]:text-base md:[&_input]:text-sm"
            />
          </div>
          <TextAreaField
            label="¿Por qué lo tenés?"
            name="thesisMd"
            rows={3}
            maxLength={5000}
            defaultValue={asset?.thesisMd ?? ""}
            placeholder="Qué esperás que pase, en cuánto tiempo y qué te haría vender."
          />
          <div className="grid gap-3 md:grid-cols-3">
            <TextField
              label="Precio objetivo"
              name="targetPrice"
              inputMode="decimal"
              defaultValue={typed(asset?.targetPrice)}
              placeholder="Vender o tomar ganancia"
              hint="Te avisamos al llegar."
            />
            <TextField
              label="Precio de revisión"
              name="stopPrice"
              inputMode="decimal"
              defaultValue={typed(asset?.stopPrice)}
              placeholder="Si baja a…"
              hint="Para revisar si la idea sigue en pie."
            />
            <TextField
              label="Comprar si baja a"
              name="buyBelow"
              inputMode="decimal"
              defaultValue={typed(asset?.buyBelow)}
              placeholder="Para la lista de seguimiento"
            />
          </div>
          <TextField
            label="Peso objetivo en la cartera (%)"
            name="targetWeight"
            inputMode="decimal"
            defaultValue={asset?.targetWeight ? String(Number(asset.targetWeight)).replace(".", ",") : ""}
            placeholder="Ej.: 10"
            className="md:max-w-60"
          />
        </fieldset>
        <div className="flex justify-end">
          <SubmitButton>{asset ? "Guardar" : watch ? "Seguir" : "Agregar"}</SubmitButton>
        </div>
      </ActionForm>
    </Sheet>
  );
}
