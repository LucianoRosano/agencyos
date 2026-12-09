import { can, DomainError } from "@agencyos/core";
import { isTf, TF_KEYS } from "@agencyos/core/trading/candles";
import { instrumentKeyRe } from "@agencyos/core/trading/catalog";
import { hitRateLimit } from "@agencyos/modules/shared/rate-limit";
import { loadCandles } from "@agencyos/modules/trading/data";
import { apiCtx } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * Velas de un activo para el terminal. Siempre devuelve la procedencia (proveedor, tipo de precio, demora, última
 * actualización y calidad) junto con los datos; si la resolución pedida no existe, responde 400 en vez de inventarla.
 */
export async function GET(req: Request) {
  const ctx = await apiCtx();
  if (!ctx || !can(ctx, "read", "trading")) return Response.json({ error: "No autorizado" }, { status: 403 });
  const { ok } = await hitRateLimit(`trading-velas:${ctx.workspaceId}`, { name: "trading-velas", max: 240, windowSec: 60 });
  if (!ok) return Response.json({ error: "Demasiados pedidos seguidos. Esperá unos segundos." }, { status: 429 });
  const url = new URL(req.url);
  const key = url.searchParams.get("k") ?? "";
  const tf = url.searchParams.get("tf") ?? "";
  if (!instrumentKeyRe.test(key)) return Response.json({ error: "Activo inválido" }, { status: 400 });
  if (!isTf(tf)) return Response.json({ error: `Temporalidad inválida (${TF_KEYS.join(", ")})` }, { status: 400 });
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit")) || 1000, 50), 5000);
  const untilRaw = Number(url.searchParams.get("until"));
  const until = Number.isFinite(untilRaw) && untilRaw > 0 ? untilRaw : undefined;
  try {
    const r = await loadCandles(key, tf, { workspaceId: ctx.workspaceId, limit, until, refresh: url.searchParams.get("refresh") !== "0" });
    return Response.json(r, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof DomainError) return Response.json({ error: e.message }, { status: 400 });
    return Response.json({ error: "No se pudieron leer los datos." }, { status: 500 });
  }
}
