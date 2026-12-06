import { can } from "@agencyos/core";
import { committeeFileName, committeeReportDoc, getCommittee } from "@agencyos/modules/invest/committee";
import type { NextRequest } from "next/server";
import { reportPdfResponse } from "@/lib/pdf-response";
import { requireCtx } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** PDF de una reunión del comité de inversión. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireCtx();
  if (!can(ctx, "read", "investment")) return new Response("No tenés permiso para ver inversiones.", { status: 403 });
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("No encontrada.", { status: 404 });
  const c = await getCommittee(ctx, id).catch(() => null);
  if (!c) return new Response("No encontrada.", { status: 404 });
  return reportPdfResponse(req, await committeeReportDoc(ctx, id), committeeFileName(c.report.symbol, c.createdAt.toISOString().slice(0, 10)));
}
