import { can } from "@agencyos/core";
import { agencyReportDoc, agencyReportFileName, getReport } from "@agencyos/modules/agency/reports";
import type { NextRequest } from "next/server";
import { reportPdfResponse } from "@/lib/pdf-response";
import { requireCtx } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** PDF de un informe de la Central (diario, semanal o mensual). */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireCtx();
  if (!can(ctx, "read", "agency")) return new Response("No tenés permiso para ver la Central.", { status: 403 });
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("No encontrado.", { status: 404 });
  const r = await getReport(ctx, id).catch(() => null);
  if (!r) return new Response("No encontrado.", { status: 404 });
  return reportPdfResponse(req, await agencyReportDoc(ctx, id), agencyReportFileName(r.kind, r.period));
}
