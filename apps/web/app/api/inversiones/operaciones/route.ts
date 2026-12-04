import { can, LP, label } from "@agencyos/core";
import { listInvestTxs } from "@agencyos/modules/invest/queries";
import { apiCtx } from "@/lib/session";

export const dynamic = "force-dynamic";

/** Texto entre comillas y sin fórmulas (=, +, -, @) ni saltos de línea (CSV injection). */
const esc = (v: unknown) => {
  let t = String(v ?? "").replace(/[\r\n]+/g, " ");
  if (/^[=+\-@\t]/.test(t)) t = `'${t}`;
  return `"${t.replace(/"/g, '""')}"`;
};
/** Números tal cual (con punto decimal) para que la planilla los tome como números. */
const n = (v: string | null) => (v === null ? "" : String(Number(v)));

/** Operaciones de inversión en CSV (con los mismos filtros de la pantalla). */
export async function GET(req: Request) {
  const ctx = await apiCtx();
  if (!ctx || !can(ctx, "read", "investment")) return new Response("No autorizado", { status: 403 });
  const url = new URL(req.url);
  const year = url.searchParams.get("anio");
  const activo = url.searchParams.get("activo");
  const rows = await listInvestTxs(ctx, {
    year: year && /^\d{4}$/.test(year) ? year : undefined,
    assetId: activo && /^[0-9a-f-]{36}$/i.test(activo) ? activo : undefined,
  });
  const csv = [
    "fecha,activo,tipo_activo,broker,operacion,cantidad,precio,comision,monto,moneda,nota",
    ...rows.map((r) =>
      [
        esc(r.tx.date),
        esc(r.symbol),
        esc(label(LP.investKind, r.kindAsset)),
        esc(r.broker),
        esc(label(LP.investTxKind, r.tx.kind)),
        n(r.tx.quantity),
        n(r.tx.price),
        n(r.tx.fee),
        n(r.tx.amount),
        esc(r.currency),
        esc(r.tx.note),
      ].join(","),
    ),
  ].join("\n");
  const name = `inversiones-operaciones${year ? `-${year}` : ""}.csv`;
  return new Response(`﻿${csv}`, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store" },
  });
}
