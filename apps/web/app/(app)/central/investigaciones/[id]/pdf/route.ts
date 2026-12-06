import { can, todayAR } from "@agencyos/core";
import { getResearch, researchFileName, researchReportDoc } from "@agencyos/modules/research/service";
import type { NextRequest } from "next/server";
import { reportPdfResponse } from "@/lib/pdf-response";
import { requireCtx } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** PDF de una investigación de la Central. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireCtx();
  if (!can(ctx, "read", "agency")) return new Response("No tenés permiso para ver la Central.", { status: 403 });
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("No encontrada.", { status: 404 });
  const d = await getResearch(ctx, id).catch(() => null);
  if (!d) return new Response("No encontrada.", { status: 404 });
  const doc = await researchReportDoc(ctx, id);
  return reportPdfResponse(req, doc, researchFileName(d.research.topic, todayAR()));
}
