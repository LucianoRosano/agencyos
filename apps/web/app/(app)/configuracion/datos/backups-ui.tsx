"use client";

import { Badge, Button, EmptyState, Input, Sheet } from "@agencyos/ui";
import { Archive, DatabaseBackup, Download } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";
import { createBackupAction } from "../actions";

export type CopyRow = {
  id: string;
  kind: string;
  status: string;
  size: string;
  when: string;
  detail: string;
  error: string | null;
};

/** Lista de copias de seguridad de la app, con «Hacer una copia ahora» y descarga (pide la contraseña). */
export function BackupsPanel({ copies }: { copies: CopyRow[] }) {
  const [pending, start] = useTransition();
  const [target, setTarget] = useState<CopyRow | null>(null);
  const [pw, setPw] = useState("");
  const [downloading, setDownloading] = useState(false);

  const makeCopy = () =>
    start(async () => {
      const r = await createBackupAction();
      if (r.ok) toast.success("Copia hecha y verificada");
      else toast.error(r.error.message);
    });

  const download = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target) return;
    setDownloading(true);
    const res = await fetch(`/api/copias/${target.id}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password: pw }),
    });
    setDownloading(false);
    if (!res.ok) return toast.error(res.status === 403 ? "Contraseña incorrecta" : "No se pudo descargar la copia");
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = (res.headers.get("content-disposition") ?? "").match(/filename="([^"]+)"/)?.[1] ?? "agencyos-copia.zip";
    a.click();
    URL.revokeObjectURL(a.href);
    setPw("");
    setTarget(null);
  };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <Button variant="primary" onClick={makeCopy} loading={pending}>
          <DatabaseBackup className="size-4" aria-hidden /> Hacer una copia ahora
        </Button>
      </div>
      {copies.length ? (
        <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
          {copies.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5">
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-2 text-[14px]">
                  {c.when}
                  <Badge tone={c.kind === "auto" ? "neutral" : "info"}>{c.kind === "auto" ? "Automática" : "A mano"}</Badge>
                  {c.status === "ok" ? <Badge tone="success">Verificada</Badge> : <Badge tone="danger">Falló</Badge>}
                </span>
                <span className="text-[13px] text-text-muted">{c.status === "ok" ? `${c.size} · ${c.detail}` : (c.error ?? "Sin detalle")}</span>
              </div>
              {c.status === "ok" ? (
                <Button variant="secondary" onClick={() => setTarget(c)} aria-label={`Descargar la copia del ${c.when}`}>
                  <Download className="size-4" aria-hidden /> Descargar
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={<Archive aria-hidden />}
          title="Todavía no hay copias"
          description="El worker hace una cada noche a las 3:10. Si querés una ya, tocá «Hacer una copia ahora»."
        />
      )}
      <Sheet open={target !== null} onOpenChange={(o) => !o && setTarget(null)} title="Descargar la copia">
        <form onSubmit={download} className="flex flex-col gap-3">
          <p className="text-[14px] text-text-muted">
            Tiene todos tus datos (también inversiones y Vida). Se descarga sin cifrar: guardala en un lugar seguro.
          </p>
          <Input
            type="password"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            placeholder="Confirmá tu contraseña"
            aria-label="Contraseña"
            autoComplete="current-password"
            required
          />
          <Button type="submit" variant="primary" loading={downloading}>
            <Download className="size-4" aria-hidden /> Descargar ZIP
          </Button>
        </form>
      </Sheet>
    </div>
  );
}
