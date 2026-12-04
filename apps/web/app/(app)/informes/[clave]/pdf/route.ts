import { type ReportKey, reportDef, resolvePeriod, resolveWeek } from "@agencyos/modules/reports/catalog";
import { buildReport } from "@agencyos/modules/reports/service";
import { reportFileName } from "@agencyos/pdf/report";
import type { NextRequest } from "next/server";
import { reportPdfResponse } from "@/lib/pdf-response";
import { requireCtx } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** PDF de cualquier informe del catálogo, con el período de la URL. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ clave: string }> }) {
  const { clave } = await params;
  const def = reportDef(clave);
  if (!def) return new Response("Ese informe no existe.", { status: 404 });
  const ctx = await requireCtx();
  if (!def.allowed(ctx)) return new Response("No tenés permiso para este informe.", { status: 403 });
  const sp = req.nextUrl.searchParams;
  const period =
    def.period === "week" ? resolveWeek(sp.get("semana")) : resolvePeriod({ periodo: sp.get("periodo"), desde: sp.get("desde"), hasta: sp.get("hasta") });
  const doc = await buildReport(ctx, def.key as ReportKey, period);
  const suffix = def.period === "none" ? doc.generatedOn : def.period === "week" ? period.from : `${period.from}-al-${period.to}`;
  return reportPdfResponse(req, doc, reportFileName("informe", def.key, suffix));
}
