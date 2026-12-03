"use client";

import { Button, Select } from "@agencyos/ui";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { UploadZone } from "@/components/library/uploader";
import { toast } from "@/lib/toast";
import { readDocumentsAction } from "./actions";

export const DOC_ACCEPT = ".pdf,.docx,.txt,.md,.csv";

/**
 * Subir documentos al Cerebro: PDF, Word o texto (varios a la vez). Se guardan en la Biblioteca y se leen al instante
 * (resumen, datos detectados y búsqueda), sin esperar al proceso de fondo.
 */
export function DocUpload({
  clients,
  projects,
  inputId,
}: {
  clients: { id: string; name: string }[];
  projects: { id: string; name: string }[];
  inputId?: string;
}) {
  const [clientId, setClientId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [reading, start] = useTransition();
  const router = useRouter();
  const cid = useId();
  const pid = useId();

  function read(ids: string[]) {
    start(async () => {
      let ok = 0;
      let empty = 0;
      for (let i = 0; i < ids.length; i += 5) {
        const r = await readDocumentsAction(ids.slice(i, i + 5));
        if (!r.ok) {
          toast.error(r.error.message);
          continue;
        }
        ok += r.data.filter((d) => d.status === "ready").length;
        empty += r.data.filter((d) => d.status !== "ready").length;
      }
      if (ok) toast.success(ok === 1 ? "Documento leído: ya está en el Cerebro" : `${ok} documentos leídos: ya están en el Cerebro`);
      if (empty)
        toast.info(empty === 1 ? "Un documento no tiene texto (¿es un escaneo?): se guardó igual." : `${empty} documentos sin texto: se guardaron igual.`);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-3" data-testid="doc-upload">
      <UploadZone
        query={{ clientId: clientId || null, projectId: projectId || null, dedupe: "1" }}
        accept={DOC_ACCEPT}
        inputId={inputId}
        label="Subir documentos"
        hint="PDF, Word (.docx) o texto · hasta 100 MB cada uno. El Cerebro los lee, los resume y los usa para responder."
        onUploaded={(files) => read(files.map((f) => f.id))}
      />
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <span className="text-[13px] text-text-muted">Guardarlos en (opcional):</span>
        <label htmlFor={cid} className="sr-only">
          Cliente
        </label>
        <Select id={cid} value={clientId} onChange={(e) => setClientId(e.target.value)} className="sm:max-w-56">
          <option value="">Sin cliente</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
        <label htmlFor={pid} className="sr-only">
          Proyecto
        </label>
        <Select id={pid} value={projectId} onChange={(e) => setProjectId(e.target.value)} className="sm:max-w-56">
          <option value="">Sin proyecto</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
        {reading ? (
          <Button variant="ghost" size="sm" loading disabled className="sm:ml-auto">
            Leyendo…
          </Button>
        ) : null}
      </div>
    </div>
  );
}
