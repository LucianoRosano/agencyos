import { can } from "@agencyos/core";
import { instrumentKeyRe } from "@agencyos/core/trading/catalog";
import { hitRateLimit } from "@agencyos/modules/shared/rate-limit";
import { quotes } from "@agencyos/modules/trading/queries";
import { apiCtx } from "@/lib/session";

export const dynamic = "force-dynamic";

/** Cotizaciones de una lista de activos (con proveedor, tipo de precio y hora de cada dato). */
export async function GET(req: Request) {
  const ctx = await apiCtx();
  if (!ctx || !can(ctx, "read", "trading")) return Response.json({ error: "No autorizado" }, { status: 403 });
  const { ok } = await hitRateLimit(`trading-cot:${ctx.workspaceId}`, { name: "trading-cot", max: 60, windowSec: 60 });
  if (!ok) return Response.json({ error: "Demasiados pedidos seguidos." }, { status: 429 });
  const keys = (new URL(req.url).searchParams.get("k") ?? "")
    .split(",")
    .filter((k) => instrumentKeyRe.test(k))
    .slice(0, 60);
  return Response.json(await quotes(ctx, keys), { headers: { "Cache-Control": "no-store" } });
}
