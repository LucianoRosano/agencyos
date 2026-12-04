import { SIGNATURE_H, SIGNATURE_W, type SignatureStrokes, signaturePath } from "@agencyos/core";
import { cn } from "./lib/cn";

/** Muestra una firma guardada (trazos normalizados) con el color del texto: se ve bien en claro y en oscuro. */
export function SignatureView({ strokes, name, className }: { strokes: SignatureStrokes; name: string; className?: string }) {
  return (
    <svg
      viewBox={`0 0 ${SIGNATURE_W} ${SIGNATURE_H}`}
      role="img"
      aria-label={`Firma de ${name}`}
      data-testid="signature-view"
      className={cn("block h-auto w-full max-w-[280px] text-text", className)}
    >
      <path d={signaturePath(strokes)} fill="none" stroke="currentColor" strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
