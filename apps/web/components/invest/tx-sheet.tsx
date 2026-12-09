"use client";

import type { InvestTxKind } from "@agencyos/core";
import { Sheet, Skeleton } from "@agencyos/ui";
import dynamic from "next/dynamic";
import { type ReactNode, useState } from "react";

/** El formulario se descarga al abrir la hoja (fuera del JS inicial de la página: tope de 170 KB por ruta). */
const TxForm = dynamic(() => import("./tx-form").then((m) => m.TxForm), {
  ssr: false,
  loading: () => <Skeleton className="h-96 w-full" />,
});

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
  setup?: string | null;
  plannedStop?: string | null;
  plannedTarget?: string | null;
  emotion?: string | null;
  mistakes?: string[];
  discipline?: number | null;
  lesson?: string | null;
};

/** Para medir el riesgo de una compra contra tu cartera (valor en dólares, dólar MEP y % que aceptás arriesgar). */
export type TxCapital = { usd: number; fxRate: number | null; riskPct: number; maxPositionPct: number; setups: string[] };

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
  capital,
}: {
  assets: TxAsset[];
  tx?: TxValues;
  defaultAssetId?: string;
  defaultKind?: InvestTxKind;
  budget?: string;
  capital?: TxCapital;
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
      <TxForm
        assets={assets}
        tx={tx}
        defaultAssetId={defaultAssetId}
        defaultKind={defaultKind}
        budget={budget}
        capital={capital}
        onDone={() => setOpen(false)}
      />
    </Sheet>
  );
}
