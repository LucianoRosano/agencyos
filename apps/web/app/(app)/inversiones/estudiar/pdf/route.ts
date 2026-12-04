import { studyFileName, studyReportDoc } from "@agencyos/modules/invest/study";
import type { NextRequest } from "next/server";
import { reportPdfResponse } from "@/lib/pdf-response";
import { requireCtx } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** PDF del estudio de un activo (mismos parámetros que la pantalla). */
export async function GET(req: NextRequest) {
  const ctx = await requireCtx();
  const sp = req.nextUrl.searchParams;
  const raw = {
    activo: sp.get("activo") ?? undefined,
    tipo: sp.get("tipo") ?? undefined,
    simbolo: sp.get("simbolo") ?? undefined,
    moneda: sp.get("moneda") ?? undefined,
  };
  try {
    const doc = await studyReportDoc(ctx, raw);
    return reportPdfResponse(req, doc, studyFileName(doc.title.split(" ")[0] ?? "activo", doc.generatedOn));
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === "FORBIDDEN") return new Response("No tenés permiso para ver inversiones.", { status: 403 });
    if (code === "NOT_FOUND") return new Response("Ese activo no existe.", { status: 404 });
    if (code === "VALIDATION") return new Response((e as Error).message, { status: 400 });
    throw e;
  }
}
