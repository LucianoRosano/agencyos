"use client";

import { Button } from "@agencyos/ui";
import { Check, Copy } from "lucide-react";
import { useState } from "react";

/** El código de la estrategia para TradingView (Pine Script) o Python, con botón para copiar. */
export function CodeTabs({ pine, python }: { pine: string; python: string }) {
  const [tab, setTab] = useState<"pine" | "python">("pine");
  const [copied, setCopied] = useState(false);
  const code = tab === "pine" ? pine : python;
  const tabCls = (on: boolean) =>
    `min-h-11 rounded-md px-3 text-[13px] font-medium transition-colors ${on ? "bg-surface-2 text-text" : "text-text-muted hover:text-text"}`;
  return (
    <div className="mt-3 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" aria-label="Lenguaje" className="flex gap-1">
          <button type="button" role="tab" aria-selected={tab === "pine"} className={tabCls(tab === "pine")} onClick={() => setTab("pine")}>
            TradingView
          </button>
          <button type="button" role="tab" aria-selected={tab === "python"} className={tabCls(tab === "python")} onClick={() => setTab("python")}>
            Python
          </button>
        </div>
        <Button
          variant="secondary"
          onClick={() => {
            void navigator.clipboard.writeText(code).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            });
          }}
        >
          {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
          {copied ? "Copiado" : "Copiar"}
        </Button>
      </div>
      <p className="text-[13px] text-text-muted">
        {tab === "pine"
          ? "En TradingView: abrí el editor de Pine, pegá el código y tocá «Agregar al gráfico». Vas a ver las compras y ventas en el gráfico."
          : "Necesita pandas y una serie de cierres diarios (por ejemplo, de yfinance). Devuelve el capital día a día."}
      </p>
      <pre className="whitespace-pre-wrap break-words rounded-md border border-border bg-bg-elevated p-3 font-mono text-[12px] leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}
