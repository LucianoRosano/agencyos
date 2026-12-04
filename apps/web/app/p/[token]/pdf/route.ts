import { publicQuoteDocument } from "@agencyos/modules/quotes/public";
import { clientIp, RATE_RULES, rateLimitResponse } from "@agencyos/modules/shared/rate-limit";
import { renderQuotePdf } from "@agencyos/pdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const limited = await rateLimitResponse(RATE_RULES.publicOpen, clientIp(req.headers));
  if (limited) return limited;
  const { token } = await params;
  const data = await publicQuoteDocument(token);
  if (!data) return new Response("El enlace venció o no es válido", { status: 404 });
  const { doc, acceptance } = data;
  const pdf = await renderQuotePdf(doc, { acceptance });
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${doc.number}${acceptance ? "-aceptado" : ""}.pdf"`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
