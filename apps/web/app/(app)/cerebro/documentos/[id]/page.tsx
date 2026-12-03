import { can, DomainError, formatDate, todayAR } from "@agencyos/core";
import { FACT_LABEL } from "@agencyos/modules/brain/doc-analysis";
import { askDocument, DOC_STATUS_LABEL, getDocument } from "@agencyos/modules/brain/documents";
import { clientOptions } from "@agencyos/modules/crm/queries";
import { projectOptions } from "@agencyos/modules/projects/queries";
import { Badge, Button, Card, EmptyState, PageHeader, SectionLabel } from "@agencyos/ui";
import {
  Download,
  ExternalLink,
  FileText,
  Link2,
  ListChecks,
  Mail,
  MessageCircle,
  MessageCircleQuestion,
  ScanText,
  Search,
  Sparkles,
  Waypoints,
} from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { Highlight } from "@/components/brain/highlight";
import { requireCtx } from "@/lib/session";
import { CopyFact, DocActions, LinkDocForm, ReminderButton } from "./doc-ui";

export const metadata = { title: "Documento" };

const SHOW_CHARS = 60_000;
const n = (x: number) => x.toLocaleString("es-AR");

const VOWELS: Record<string, string> = { a: "aáàäâ", e: "eéèëê", i: "iíìïî", o: "oóòöô", u: "uúùüû", n: "nñ" };
/** Regex que encuentra la búsqueda sin importar acentos ni mayúsculas. */
function looseRegex(q: string): RegExp | null {
  const base = q.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim().slice(0, 80);
  if (base.length < 2) return null;
  const src = [...base].map((ch) => (VOWELS[ch] ? `[${VOWELS[ch]}]` : /\s/.test(ch) ? "\\s+" : ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join("");
  return new RegExp(`(${src})`, "giu");
}

/** Texto con las coincidencias marcadas (la primera con ancla para saltar). */
function MarkedText({ text, re }: { text: string; re: RegExp | null }) {
  if (!re) return <>{text}</>;
  const parts = text.split(re);
  let k = 0;
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: fragmentos de un texto fijo
          <mark key={i} id={k++ === 0 ? "primera" : undefined} className="rounded bg-accent-soft px-0.5 text-text">
            {p}
          </mark>
        ) : (
          p
        ),
      )}
    </>
  );
}

const FACT_ICON: Record<string, ReactNode> = {
  email: <Mail className="size-4" aria-hidden />,
  phone: <MessageCircle className="size-4" aria-hidden />,
  url: <ExternalLink className="size-4" aria-hidden />,
};

export default async function DocumentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const ctx = await requireCtx();
  if (!can(ctx, "read", "note") || ctx.role === "member") redirect("/hoy");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const sp = await searchParams;
  const pregunta = (sp.pregunta ?? "").trim().slice(0, 300);
  const buscar = (sp.buscar ?? "").trim().slice(0, 80);
  const showAll = sp.todo === "1";

  let data: Awaited<ReturnType<typeof getDocument>>;
  try {
    data = await getDocument(ctx, id);
  } catch (e) {
    if (e instanceof DomainError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
  const { file, doc, client, project, related } = data;
  const [answer, clients, projects] = await Promise.all([
    pregunta && doc?.status === "ready" ? askDocument(ctx, id, pregunta) : Promise.resolve(null),
    clientOptions(ctx),
    projectOptions(ctx),
  ]);
  const status = (doc?.status ?? "error") as keyof typeof DOC_STATUS_LABEL;
  const text = doc?.text ?? "";
  const re = buscar ? looseRegex(buscar) : null;
  const matches = re ? (text.match(re)?.length ?? 0) : 0;
  const shown = showAll || text.length <= SHOW_CHARS ? text : text.slice(0, SHOW_CHARS);
  const today = todayAR();
  const facts = doc?.facts ?? [];
  const groups = [...new Set(facts.map((f) => f.kind))].map((kind) => ({ kind, items: facts.filter((f) => f.kind === kind) }));
  const meta = [
    doc?.pages ? `${n(doc.pages)} ${doc.pages === 1 ? "página" : "páginas"}` : null,
    doc?.words ? `${n(doc.words)} palabras` : null,
    `subido el ${formatDate(file.createdAt)}`,
    file.currentVersion > 1 ? `versión ${file.currentVersion}` : null,
  ].filter(Boolean);

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow={
          <span className="flex items-center gap-1.5">
            <Link href="/cerebro" className="hover:text-text">
              Cerebro
            </Link>
            <span aria-hidden>·</span>
            <Link href="/cerebro/documentos" className="hover:text-text">
              Documentos
            </Link>
          </span>
        }
        title={<span className="break-words">{file.name}</span>}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Badge tone={status === "ready" ? "success" : status === "empty" ? "warning" : "danger"}>{DOC_STATUS_LABEL[status]}</Badge>
            <span>{meta.join(" · ")}</span>
          </span>
        }
        accent="#A9471F"
        actions={
          <>
            <DocActions id={file.id} canNote={status === "ready"} />
            <Button asChild variant="ghost">
              <Link href={`/biblioteca/archivo/${file.id}`}>
                <FileText className="size-4" /> Ver original
              </Link>
            </Button>
            <Button asChild variant="ghost">
              <a href={`/api/files/${file.id}/link?dl=1`}>
                <Download className="size-4" /> Descargar
              </a>
            </Button>
          </>
        }
      />

      {status === "empty" ? (
        <Card className="mb-5 border-warning/40 p-4" data-testid="doc-empty">
          <p className="flex items-start gap-2 text-[14px] leading-relaxed text-text">
            <ScanText className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
            <span>
              Este PDF no tiene texto: parece escaneado (una foto de cada hoja). Quedó guardado y lo encontrás por el nombre, pero para leerlo hace falta
              reconocimiento de texto (OCR). Si tenés la versión digital del documento, subila como versión nueva desde «Ver original».
            </span>
          </p>
        </Card>
      ) : status === "error" ? (
        <Card className="mb-5 border-danger/40 p-4">
          <p className="text-[14px] leading-relaxed text-text">
            No se pudo leer el documento: puede estar protegido con contraseña, dañado o pesar más de 25 MB. Quedó guardado igual; probá «Volver a leer» o subí
            otra copia.
          </p>
        </Card>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-5">
          {doc?.summary.length ? (
            <Card className="p-5" data-testid="doc-summary">
              <SectionLabel icon={<Sparkles />} className="mb-3">
                Resumen
              </SectionLabel>
              <ul className="flex flex-col gap-2.5">
                {doc.summary.map((s) => (
                  <li key={s} className="border-l-2 border-accent/40 pl-3 text-[15px] leading-relaxed text-text">
                    {s}
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-[12px] text-text-faint">Resumen automático con las oraciones más importantes del documento, tal como están escritas.</p>
            </Card>
          ) : null}

          {status === "ready" ? (
            <Card className="p-5" id="preguntar">
              <SectionLabel icon={<MessageCircleQuestion />} className="mb-3">
                Preguntale a este documento
              </SectionLabel>
              <form action={`/cerebro/documentos/${file.id}#preguntar`} className="flex flex-col gap-2 sm:flex-row" role="search">
                <label htmlFor="doc-ask" className="sr-only">
                  Tu pregunta sobre el documento
                </label>
                <input
                  id="doc-ask"
                  name="pregunta"
                  defaultValue={pregunta}
                  maxLength={300}
                  placeholder="¿Cuándo vence? ¿Cuánto cuesta? ¿Qué incluye?"
                  className="h-11 min-w-0 flex-1 rounded-[var(--radius-control)] border border-border bg-bg-elevated px-3 text-base text-text placeholder:text-text-faint focus:border-accent focus:outline-none md:text-sm"
                />
                <Button type="submit" variant="primary" className="h-11">
                  Preguntar
                </Button>
              </form>
              {answer ? (
                answer.passages.length ? (
                  <ul className="mt-4 flex flex-col gap-2" data-testid="doc-answer">
                    {answer.passages.map((p) => (
                      <li key={p} className="border-l-2 border-border pl-3 text-[14px] leading-relaxed text-text">
                        <Highlight text={p} terms={answer.terms} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-4 text-[14px] text-text-muted" data-testid="doc-answer-empty">
                    El documento no habla de eso. Probá con otras palabras.
                  </p>
                )
              ) : null}
            </Card>
          ) : null}

          {text ? (
            <Card className="p-5" id="texto">
              <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <SectionLabel icon={<FileText />}>Texto completo</SectionLabel>
                <form action={`/cerebro/documentos/${file.id}#texto`} role="search" className="relative sm:w-72">
                  <label htmlFor="doc-find" className="sr-only">
                    Buscar en el texto
                  </label>
                  <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-text-muted" aria-hidden />
                  <input
                    id="doc-find"
                    name="buscar"
                    defaultValue={buscar}
                    maxLength={80}
                    placeholder="Buscar en el texto"
                    className="h-11 w-full rounded-[var(--radius-control)] border border-border bg-bg-elevated pr-3 pl-9 text-base text-text placeholder:text-text-faint focus:border-accent focus:outline-none md:h-10 md:text-sm"
                  />
                </form>
              </div>
              {buscar ? (
                <p className="mb-3 text-[13px] text-text-muted" data-testid="doc-matches">
                  {matches ? (
                    <>
                      {matches === 1 ? "1 coincidencia" : `${n(matches)} coincidencias`} de «{buscar}» ·{" "}
                      <a href="#primera" className="text-accent-text underline underline-offset-2">
                        ir a la primera
                      </a>
                    </>
                  ) : (
                    <>No aparece «{buscar}» en el texto.</>
                  )}
                </p>
              ) : null}
              <div
                className="max-h-[70vh] overflow-y-auto rounded-md border border-border bg-bg-elevated p-4 text-[14px] leading-relaxed break-words whitespace-pre-wrap text-text"
                data-testid="doc-text"
                // biome-ignore lint/a11y/noNoninteractiveTabindex: zona con scroll propio: se tiene que poder recorrer con el teclado
                tabIndex={0}
                role="region"
                aria-label="Texto del documento"
              >
                <MarkedText text={shown} re={re} />
              </div>
              {shown.length < text.length ? (
                <p className="mt-2 text-[13px] text-text-muted">
                  Se muestran los primeros {n(SHOW_CHARS)} caracteres de {n(text.length)}.{" "}
                  <Link
                    href={`/cerebro/documentos/${file.id}?todo=1${buscar ? `&buscar=${encodeURIComponent(buscar)}` : ""}#texto`}
                    className="text-accent-text underline underline-offset-2"
                  >
                    Mostrar todo
                  </Link>
                </p>
              ) : null}
            </Card>
          ) : null}
        </div>

        <aside className="flex min-w-0 flex-col gap-5">
          <Card className="p-5" data-testid="doc-facts">
            <SectionLabel icon={<ListChecks />} className="mb-3">
              Datos encontrados
            </SectionLabel>
            {groups.length ? (
              <div className="flex flex-col gap-4">
                {groups.map((g) => (
                  <div key={g.kind}>
                    <p className="mb-1 text-[12px] font-medium text-text-faint">{FACT_LABEL[g.kind]}</p>
                    <ul className="flex flex-col">
                      {g.items.map((f) => (
                        <li key={`${f.kind}:${f.value}:${f.iso ?? ""}`} className="flex items-center gap-1 border-b border-border/60 py-0.5 last:border-0">
                          <span className="min-w-0 flex-1 truncate text-[14px] text-text tabular-nums" title={f.label}>
                            {f.label}
                          </span>
                          {f.kind === "date" && f.iso ? (
                            <ReminderButton id={file.id} date={f.iso} label={f.label} past={f.iso < today} />
                          ) : f.kind === "email" ? (
                            <a
                              href={`mailto:${f.value}`}
                              className="grid size-11 place-items-center rounded-md text-text-muted hover:bg-surface-2 hover:text-text md:size-9"
                              aria-label={`Escribir a ${f.value}`}
                            >
                              {FACT_ICON.email}
                            </a>
                          ) : f.kind === "phone" ? (
                            <a
                              href={`https://wa.me/${f.value}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="grid size-11 place-items-center rounded-md text-text-muted hover:bg-surface-2 hover:text-text md:size-9"
                              aria-label={`WhatsApp a ${f.label}`}
                            >
                              {FACT_ICON.phone}
                            </a>
                          ) : f.kind === "url" ? (
                            <a
                              href={f.value.startsWith("http") ? f.value : `https://${f.value}`}
                              target="_blank"
                              rel="noopener noreferrer nofollow"
                              className="grid size-11 place-items-center rounded-md text-text-muted hover:bg-surface-2 hover:text-text md:size-9"
                              aria-label={`Abrir ${f.label}`}
                            >
                              {FACT_ICON.url}
                            </a>
                          ) : null}
                          <CopyFact value={f.label} label={f.label} />
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                compact
                icon={<ListChecks />}
                title="Sin datos detectados"
                description="Cuando el documento tiene fechas, montos, CUIT, emails, teléfonos o webs, aparecen acá para agendarlos o copiarlos."
              />
            )}
          </Card>

          <Card className="p-5">
            <SectionLabel icon={<Link2 />} className="mb-3">
              Guardado en
            </SectionLabel>
            <p className="mb-3 text-[13px] text-text-muted">
              {client || project ? (
                <>
                  {client ? (
                    <Link href={`/crm/clientes/${client.id}`} className="text-accent-text underline underline-offset-2">
                      {client.name}
                    </Link>
                  ) : null}
                  {client && project ? " · " : null}
                  {project ? (
                    <Link href={`/proyectos/${project.id}`} className="text-accent-text underline underline-offset-2">
                      {project.name}
                    </Link>
                  ) : null}
                </>
              ) : (
                "Sin cliente ni proyecto: elegí uno para verlo también en su ficha."
              )}
            </p>
            <LinkDocForm
              id={file.id}
              clientId={file.clientId}
              projectId={file.projectId}
              clients={clients}
              projects={projects.map((p) => ({ id: p.id, name: p.name }))}
            />
          </Card>

          <Card className="p-5">
            <SectionLabel icon={<Waypoints />} className="mb-3">
              Relacionado en el Cerebro
            </SectionLabel>
            {related.length ? (
              <ul className="flex flex-col gap-2.5">
                {related.map((r) => (
                  <li key={`${r.sourceType}:${r.sourceId}`} className="flex flex-col gap-0.5">
                    <Link href={r.href} className="text-[14px] font-medium text-text hover:underline">
                      {r.title}
                    </Link>
                    <span className="text-[12px] text-text-faint">
                      {r.typeLabel}
                      {r.date ? ` · ${formatDate(r.date)}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-text-muted">
                Todavía nada relacionado. A medida que escribas notas y subas documentos sobre el mismo tema, aparecen acá.
              </p>
            )}
          </Card>
        </aside>
      </div>
    </div>
  );
}
