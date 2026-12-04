import { can } from "@agencyos/core";
import { evalReportDoc } from "@agencyos/modules/decide/service";
import { reportFileName } from "@agencyos/pdf/report";
import type { NextRequest } from "next/server";
import { reportPdfResponse } from "@/lib/pdf-response";
import { requireCtx } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** PDF de una evaluación de «¿Conviene?». */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireCtx();
  if (!can(ctx, "read", "evaluation")) return new Response("No tenés permiso para ver evaluaciones.", { status: 403 });
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("No encontrada.", { status: 404 });
  const doc = await evalReportDoc(ctx, id).catch(() => null);
  if (!doc) return new Response("No encontrada.", { status: 404 });
  return reportPdfResponse(req, doc, reportFileName("conviene", doc.title));
}
