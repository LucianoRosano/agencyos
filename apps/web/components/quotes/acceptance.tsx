import { formatDateTime, shortHash } from "@agencyos/core";
import type { QuoteAcceptance } from "@agencyos/modules/quotes/acceptance";
import { SignatureView } from "@agencyos/ui";
import { ShieldAlert, ShieldCheck } from "lucide-react";

/** Navegador legible a partir del user-agent (solo para la constancia interna). */
function browserOf(ua: string | null): string | null {
  if (!ua) return null;
  const b = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : null;
  const os = /Android/.test(ua)
    ? "Android"
    : /iPhone|iPad/.test(ua)
      ? "iOS"
      : /Windows/.test(ua)
        ? "Windows"
        : /Mac OS X/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : null;
  return [b, os].filter(Boolean).join(" en ") || null;
}

/**
 * Constancia de aceptación: quién, cuándo, por dónde, la firma y si el documento sigue igual a lo aceptado.
 * `internal` agrega IP y navegador (datos que el cliente no necesita ver).
 */
export function AcceptanceSummary({ a, internal = false }: { a: QuoteAcceptance; internal?: boolean }) {
  const via = a.via === "portal" ? "el portal de clientes" : a.via === "public" ? "el enlace del presupuesto" : null;
  const browser = internal ? browserOf(a.userAgent) : null;
  return (
    <div data-testid="quote-acceptance" className="flex flex-col gap-3">
      <p className="text-[15px]">
        ✓ Aceptado y firmado por <strong>{a.signerName}</strong> el <span className="font-mono text-[14px]">{formatDateTime(a.at)}</span>
        {via ? ` desde ${via}` : ""}.
      </p>
      <div className="rounded-[10px] border border-border bg-bg-elevated px-4 py-3">
        {a.signature ? <SignatureView strokes={a.signature} name={a.signerName} /> : <p className="py-2 font-serif text-[26px] italic">{a.signerName}</p>}
        <p className="mt-1 border-t border-border pt-1.5 text-[12px] text-text-muted">
          {a.signerName} · {a.signature ? "firma dibujada" : "firmó escribiendo su nombre"} · versión <span className="font-mono">v{a.version}</span>
        </p>
      </div>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-[13px]">
        {a.docHash ? (
          <>
            <dt className="text-text-muted">Huella</dt>
            <dd className="truncate font-mono" title={a.docHash}>
              {shortHash(a.docHash)}…
            </dd>
          </>
        ) : null}
        {internal && a.ip ? (
          <>
            <dt className="text-text-muted">IP</dt>
            <dd className="font-mono">{a.ip}</dd>
          </>
        ) : null}
        {browser ? (
          <>
            <dt className="text-text-muted">Navegador</dt>
            <dd>{browser}</dd>
          </>
        ) : null}
      </dl>
      {a.intact === null ? null : (
        <p
          data-testid="acceptance-intact"
          className={`flex items-center gap-2 text-[13px] ${a.intact ? "text-success" : "text-danger"}`}
          role={a.intact ? undefined : "alert"}
        >
          {a.intact ? <ShieldCheck className="size-4 shrink-0" aria-hidden /> : <ShieldAlert className="size-4 shrink-0" aria-hidden />}
          {a.intact ? "El documento coincide con lo aceptado." : "Atención: el documento cambió después de aceptarse."}
        </p>
      )}
    </div>
  );
}
