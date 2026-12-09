import { can, toResultError } from "@agencyos/core";
import { hitRateLimit } from "@agencyos/modules/shared/rate-limit";
import { importCsv } from "@agencyos/modules/trading/service";
import { apiCtx } from "@/lib/session";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const MAX = 40 * 1024 * 1024;

/**
 * Importa velas desde un CSV propio (de tu broker o proveedor). Va por acá y no por una Server Action porque los
 * archivos de 1 minuto pesan decenas de MB. Los datos quedan solo en tu espacio y se marcan como «CSV importado».
 */
export async function POST(req: Request) {
  const ctx = await apiCtx();
  if (!ctx || !can(ctx, "create", "trading")) return Response.json({ ok: false, error: { message: "No autorizado" } }, { status: 403 });
  const { ok } = await hitRateLimit(`trading-csv:${ctx.workspaceId}`, { name: "trading-csv", max: 10, windowSec: 600 });
  if (!ok) return Response.json({ ok: false, error: { message: "Importaste muchos archivos seguidos. Esperá unos minutos." } }, { status: 429 });
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX + 64 * 1024) return Response.json({ ok: false, error: { message: "El archivo es demasiado grande (máx. 40 MB)." } }, { status: 413 });
  try {
    const fd = await req.formData();
    const file = fd.get("file");
    if (!(file instanceof File) || file.size === 0)
      return Response.json({ ok: false, error: { message: "Elegí un archivo CSV.", fields: { file: "Elegí un archivo" } } }, { status: 400 });
    if (file.size > MAX) return Response.json({ ok: false, error: { message: "El archivo es demasiado grande (máx. 40 MB)." } }, { status: 413 });
    const raw = Object.fromEntries([...fd.entries()].filter(([k]) => k !== "file"));
    const data = await importCsv(ctx, { ...raw, text: await file.text() });
    return Response.json({ ok: true, data });
  } catch (e) {
    return Response.json(toResultError(e), { status: 400 });
  }
}
