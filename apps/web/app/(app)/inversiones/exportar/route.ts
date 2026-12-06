import { can } from "@agencyos/core";
import { investExport } from "@agencyos/modules/invest/export";
import { buildXlsx } from "@agencyos/modules/shared/xlsx";
import { requireCtx } from "@/lib/session";

export const dynamic = "force-dynamic";

/** Excel de inversiones (.xlsx): cartera, operaciones con el diario, cerradas, fotos diarias, cobros y reglas. Solo el dueño. */
export async function GET() {
  const ctx = await requireCtx();
  if (!can(ctx, "read", "investment")) return new Response("No tenés permiso para exportar inversiones.", { status: 403 });
  const { baseName, sheets } = await investExport(ctx);
  const buf = await buildXlsx(sheets);
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${baseName}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
