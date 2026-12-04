import "server-only";
import type { ReportDoc } from "@agencyos/core";
import { renderReportPdf } from "@agencyos/pdf/report";
import type { NextRequest } from "next/server";

/** Respuesta PDF: se abre en el navegador (o se descarga con `?descargar=1`); si Chromium falla, error claro. */
export async function pdfResponse(req: NextRequest, make: () => Promise<Buffer>, name: string) {
  try {
    const pdf = await make();
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${req.nextUrl.searchParams.get("descargar") === "1" ? "attachment" : "inline"}; filename="${name}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    console.error("[pdf] no se pudo generar", e);
    return new Response("No se pudo generar el PDF. Probá de nuevo en unos segundos.", { status: 500 });
  }
}

/** Informe genérico (motor de @agencyos/pdf/report): descarga por defecto; `?ver=1` lo abre en el navegador. */
export async function reportPdfResponse(req: NextRequest, doc: ReportDoc, fileName: string) {
  const inline = req.nextUrl.searchParams.get("ver") === "1";
  const res = await pdfResponse(req, () => renderReportPdf(doc), fileName);
  if (res.ok && !inline) res.headers.set("Content-Disposition", `attachment; filename="${fileName}"`);
  return res;
}
