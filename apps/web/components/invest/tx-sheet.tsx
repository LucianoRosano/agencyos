"use client";

import { divDec, formatPrice, formatQty, fromDec, INVEST_TX_KINDS, type InvestTxKind, LP, mulDec, parseDecimalInput, toDec, todayAR } from "@agencyos/core";
import { Button, Sheet } from "@agencyos/ui";
import { type ReactNode, useState } from "react";
import { addTxAction, updateTxAction } from "@/app/(app)/inversiones/actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { SelectField, TextAreaField, TextField } from "@/components/fields";
import { typed } from "./format";

export type TxAsset = { id: string; symbol: string; currency: string; pricePer: number; quantity: string; lastPrice: string | null };
export type TxValues = {
  id: string;
  assetId: string;
  kind: string;
  date: string;
  quantity: string | null;
  price: string | null;
  fee: string | null;
  amount: string | null;
  note: string | null;
};

const WITH_QTY: InvestTxKind[] = ["buy", "sell", "reward", "split"];
const S = 10n ** 10n;

/** Vista previa de lo que se va a registrar (mismas cuentas que el servidor). */
function preview(kind: InvestTxKind, asset: TxAsset | undefined, qRaw: string, pRaw: string, feeRaw: string, amountRaw: string) {
  if (!asset) return null;
  const q = parseDecimalInput(qRaw);
  const p = parseDecimalInput(pRaw);
  const fee = parseDecimalInput(feeRaw) ?? "0";
  const per = BigInt(asset.pricePer) * S;
  const cur = asset.currency;
  if ((kind === "buy" || kind === "sell") && q && p) {
    const gross = divDec(mulDec(toDec(q), toDec(p)), per);
    const total = kind === "buy" ? gross + toDec(fee) : gross - toDec(fee);
    const left = kind === "sell" ? toDec(asset.quantity) - toDec(q) : toDec(asset.quantity) + toDec(q);
    return {
      text: `${kind === "buy" ? "Pagás" : "Recibís"} ${formatPrice(fromDec(total, 2), cur)} por ${formatQty(q)} ${asset.symbol}${asset.pricePer === 100 ? " (precio cada 100 nominales)" : ""}.`,
      after: left < 0n ? `No te alcanza: tenés ${formatQty(asset.quantity)}.` : `Después vas a tener ${formatQty(fromDec(left))}.`,
      bad: left < 0n,
    };
  }
  if (kind === "reward" && q) return { text: `Suma ${formatQty(q)} ${asset.symbol} a costo cero.`, after: null, bad: false };
  if (kind === "split" && q)
    return { text: `Tus ${formatQty(asset.quantity)} pasan a ser ${formatQty(fromDec(mulDec(toDec(asset.quantity), toDec(q))))}.`, after: null, bad: false };
  if ((kind === "dividend" || kind === "interest") && parseDecimalInput(amountRaw))
    return { text: `Cobrás ${formatPrice(fromDec(toDec(parseDecimalInput(amountRaw)) - toDec(fee), 2), cur)} netos.`, after: null, bad: false };
  return null;
}

/**
 * Registrar o editar una operación. `budget` (desde un aporte periódico) propone la cantidad que se compra con ese monto
 * al precio que escribas.
 */
export function TxSheet({
  assets,
  tx,
  defaultAssetId,
  defaultKind = "buy",
  budget,
  trigger,
  open: openProp,
  onOpenChange,
}: {
  assets: TxAsset[];
  tx?: TxValues;
  defaultAssetId?: string;
  defaultKind?: InvestTxKind;
  budget?: string;
  trigger?: ReactNode;
  open?: boolean;
  onOpenChange?: (v: boolean) => void;
}) {
  const [ownOpen, setOwnOpen] = useState(false);
  const open = openProp ?? ownOpen;
  const setOpen = onOpenChange ?? setOwnOpen;
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title={tx ? "Editar operación" : "Registrar operación"}
      description="Usá coma para los decimales (0,0025). Queda en tu registro con la fecha que pongas."
      trigger={trigger}
    >
      {/* El formulario se monta cada vez que se abre: arranca limpio y con el último precio. */}
      <TxForm assets={assets} tx={tx} defaultAssetId={defaultAssetId} defaultKind={defaultKind} budget={budget} onDone={() => setOpen(false)} />
    </Sheet>
  );
}

function TxForm({
  assets,
  tx,
  defaultAssetId,
  defaultKind,
  budget,
  onDone,
}: {
  assets: TxAsset[];
  tx?: TxValues;
  defaultAssetId?: string;
  defaultKind: InvestTxKind;
  budget?: string;
  onDone: () => void;
}) {
  const [assetId, setAssetId] = useState(tx?.assetId ?? defaultAssetId ?? assets[0]?.id ?? "");
  const [kind, setKind] = useState<InvestTxKind>((tx?.kind as InvestTxKind) ?? defaultKind);
  const asset = assets.find((a) => a.id === assetId);
  const [q, setQ] = useState(typed(tx?.quantity));
  const [p, setP] = useState(typed(tx?.price) || (tx ? "" : typed(asset?.lastPrice)));
  const [fee, setFee] = useState(typed(tx?.fee));
  const [amount, setAmount] = useState(typed(tx?.amount));
  const pv = preview(kind, asset, q, p, fee, amount);
  const action = tx ? updateTxAction.bind(null, tx.id) : addTxAction;
  const withQty = WITH_QTY.includes(kind);
  const budgetQty = (() => {
    const b = budget ? parseDecimalInput(budget) : null;
    const price = parseDecimalInput(p);
    if (!b || !price || !asset || Number(price) <= 0) return null;
    return fromDec(divDec(mulDec(toDec(b), BigInt(asset.pricePer) * S), toDec(price)), 8);
  })();
  return (
    <ActionForm action={action} successMessage={tx ? "Operación guardada" : "Operación registrada"} onSuccess={onDone}>
      {tx ? (
        <input type="hidden" name="assetId" value={assetId} />
      ) : (
        <SelectField
          label="Activo"
          name="assetId"
          value={assetId}
          onChange={(e) => {
            setAssetId(e.target.value);
            const a = assets.find((x) => x.id === e.target.value);
            if (a?.lastPrice && !p) setP(typed(a.lastPrice));
          }}
          options={assets.map((a) => ({ value: a.id, label: `${a.symbol} · ${a.currency === "USD" ? "US$" : "$"}` }))}
        />
      )}
      <fieldset>
        <legend className="mb-1.5 text-[13px] font-medium text-text-muted">Tipo de operación</legend>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Tipo de operación">
          {INVEST_TX_KINDS.map((k) => (
            <label
              key={k}
              className={`flex min-h-11 cursor-pointer items-center rounded-[10px] border px-3 text-[14px] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent md:min-h-9 md:text-[13px] ${kind === k ? "border-accent bg-accent-soft text-text" : "border-border text-text-muted"}`}
            >
              <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="sr-only" />
              {LP.investTxKind[k].replace(" (staking, airdrop)", "")}
            </label>
          ))}
        </div>
      </fieldset>
      <TextField
        label="Fecha"
        name="date"
        type="date"
        required
        max={todayAR()}
        defaultValue={tx?.date ?? todayAR()}
        className="[&_input]:text-base md:[&_input]:text-sm"
      />
      {withQty ? (
        <div className="grid grid-cols-2 gap-3">
          <TextField
            label={kind === "split" ? "Proporción" : "Cantidad"}
            name="quantity"
            inputMode="decimal"
            autoComplete="off"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={kind === "split" ? "2 (cada una pasa a 2)" : "Ej.: 0,015 o 10"}
          />
          {kind === "buy" || kind === "sell" ? (
            <TextField
              label={asset?.pricePer === 100 ? `Precio cada 100 (${asset.currency})` : `Precio (${asset?.currency ?? ""})`}
              name="price"
              inputMode="decimal"
              autoComplete="off"
              value={p}
              onChange={(e) => setP(e.target.value)}
              placeholder="Precio por unidad"
            />
          ) : null}
        </div>
      ) : (
        <TextField
          label={`Monto (${asset?.currency ?? ""})`}
          name="amount"
          inputMode="decimal"
          autoComplete="off"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="Ej.: 12,50"
        />
      )}
      {budgetQty && kind === "buy" ? (
        <p className="flex flex-wrap items-center gap-2 text-[13px] text-text-muted">
          Con tu aporte de {formatPrice(budget ?? "", asset?.currency ?? "USD")} a ese precio: {formatQty(budgetQty)} {asset?.symbol}.
          <Button type="button" variant="ghost" size="sm" onClick={() => setQ(budgetQty.replace(".", ","))}>
            Usar
          </Button>
        </p>
      ) : null}
      {kind !== "split" && kind !== "reward" ? (
        <TextField
          label="Comisión y gastos (opcional)"
          name="fee"
          inputMode="decimal"
          autoComplete="off"
          value={fee}
          onChange={(e) => setFee(e.target.value)}
          placeholder="Ej.: 1,50"
          className="md:max-w-60"
        />
      ) : null}
      <TextAreaField label="Nota (opcional)" name="note" rows={2} maxLength={500} defaultValue={tx?.note ?? ""} placeholder="Por qué lo hiciste" />
      {pv ? (
        <p
          className={`rounded-[10px] border px-3 py-2 text-[13px] ${pv.bad ? "border-danger/40 text-danger" : "border-border text-text-muted"}`}
          aria-live="polite"
        >
          {pv.text} {pv.after}
        </p>
      ) : null}
      <div className="flex justify-end">
        <SubmitButton>{tx ? "Guardar" : "Registrar"}</SubmitButton>
      </div>
    </ActionForm>
  );
}
