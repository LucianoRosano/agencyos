import { can, formatDate } from "@agencyos/core";
import { DOC_STATUS_LABEL, type DocListItem, documentStats, listDocuments } from "@agencyos/modules/brain/documents";
import { clientOptions } from "@agencyos/modules/crm/queries";
import { projectOptions } from "@agencyos/modules/projects/queries";
import { Badge, Button, buttonClass, Card, EmptyState, PageHeader, SectionLabel } from "@agencyos/ui";
import { FileText, MessageCircleQuestion, Search, Upload, Waypoints } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Highlight } from "@/components/brain/highlight";
import { requireCtx } from "@/lib/session";
import { DocUpload } from "./doc-upload";

export const metadata = { title: "Documentos del Cerebro" };

const TONE: Record<DocListItem["status"], "success" | "warning" | "danger" | "neutral"> = {
  ready: "success",
  empty: "warning",
  error: "danger",
  pending: "neutral",
};

const n = (x: number) => x.toLocaleString("es-AR");

function DocRow({ d, terms }: { d: DocListItem; terms: string[] }) {
  const meta = [
    d.pages ? `${n(d.pages)} ${d.pages === 1 ? "página" : "páginas"}` : null,
    d.words ? `${n(d.words)} palabras` : null,
    d.clientName,
    d.projectName,
    formatDate(d.createdAt),
  ].filter(Boolean);
  return (
    <li>
      <Card className="flex gap-3 p-4" data-testid="doc-item">
        <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg border border-border bg-surface-2 text-accent" aria-hidden>
          <FileText className="size-4" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/cerebro/documentos/${d.id}`} className="min-w-0 flex-1 truncate text-[15px] font-medium text-text hover:underline">
              {d.name}
            </Link>
            <Badge tone={TONE[d.status]}>{DOC_STATUS_LABEL[d.status]}</Badge>
          </div>
          <p className="text-[13px] text-text-muted">{meta.join(" · ")}</p>
          {d.excerpts.length ? (
            <ul className="flex flex-col gap-1">
              {d.excerpts.map((e) => (
                <li key={e} className="border-l-2 border-border pl-3 text-[14px] leading-relaxed text-text-muted">
                  <Highlight text={e} terms={terms} />
                </li>
              ))}
            </ul>
          ) : d.lead ? (
            <p className="line-clamp-2 text-[14px] leading-relaxed text-text-muted">{d.lead}</p>
          ) : null}
        </div>
      </Card>
    </li>
  );
}

export default async function DocumentsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const ctx = await requireCtx();
  if (!can(ctx, "read", "note") || ctx.role === "member") redirect("/hoy");
  const q = ((await searchParams).q ?? "").trim().slice(0, 300);
  const [list, stats, clients, projects] = await Promise.all([listDocuments(ctx, { q }), documentStats(ctx), clientOptions(ctx), projectOptions(ctx)]);
  const uploadId = "doc-upload-input";
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        eyebrow={
          <Link href="/cerebro" className="hover:text-text">
            Cerebro
          </Link>
        }
        title="Documentos"
        description="Subí PDFs, Word o textos y quedan guardados como información: el Cerebro los lee, los resume, detecta fechas, montos y contactos, y los usa para responder."
        accent="#A9471F"
        actions={
          <>
            <Button asChild variant="ghost">
              <Link href="/cerebro/preguntar">
                <MessageCircleQuestion className="size-4" /> Preguntar
              </Link>
            </Button>
            <Button asChild variant="ghost">
              <Link href="/cerebro">
                <Waypoints className="size-4" /> Ver el grafo
              </Link>
            </Button>
          </>
        }
      />

      <Card className="mb-5 p-4">
        <DocUpload clients={clients} projects={projects.map((p) => ({ id: p.id, name: p.name }))} inputId={uploadId} />
      </Card>

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SectionLabel icon={<FileText />}>
          {stats.docs
            ? `${n(stats.docs)} ${stats.docs === 1 ? "documento" : "documentos"}${stats.pages ? ` · ${n(stats.pages)} páginas` : ""}${stats.words ? ` · ${n(stats.words)} palabras leídas` : ""}`
            : "Documentos"}
        </SectionLabel>
        {stats.docs ? (
          <form action="/cerebro/documentos" role="search" className="relative sm:w-80">
            <label htmlFor="doc-q" className="sr-only">
              Buscar dentro de los documentos
            </label>
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-text-muted" aria-hidden />
            <input
              id="doc-q"
              name="q"
              defaultValue={q}
              maxLength={300}
              placeholder="Buscar dentro de los documentos"
              className="h-11 w-full rounded-[var(--radius-control)] border border-border bg-bg-elevated pr-3 pl-9 text-base text-text placeholder:text-text-faint focus:border-accent focus:outline-none md:text-sm"
            />
          </form>
        ) : null}
      </div>

      {list.items.length ? (
        <ul className="flex flex-col gap-3" data-testid="doc-list">
          {list.items.map((d) => (
            <DocRow key={d.id} d={d} terms={list.terms} />
          ))}
        </ul>
      ) : q ? (
        <Card className="p-2">
          <EmptyState
            icon={<Search />}
            title="Ningún documento habla de eso"
            description="Probá con otras palabras (un nombre, un monto o un término puntual del documento)."
            action={
              <Button asChild variant="secondary">
                <Link href="/cerebro/documentos">Ver todos los documentos</Link>
              </Button>
            }
          />
        </Card>
      ) : (
        <Card className="p-2">
          <EmptyState
            icon={<FileText />}
            title="Todavía no subiste documentos"
            description="Contratos, briefs, manuales, apuntes o normativas: subilos acá y el Cerebro los lee, los resume y los usa para responder tus preguntas."
            action={
              <label htmlFor={uploadId} className={buttonClass("primary", "lg", "cursor-pointer")}>
                <Upload className="size-4" aria-hidden /> Elegir documentos
              </label>
            }
          />
        </Card>
      )}
    </div>
  );
}
