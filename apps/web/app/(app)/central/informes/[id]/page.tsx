import { getReport, REPORT_KIND_LABEL } from "@agencyos/modules/agency/reports";
import { Card, SectionLabel } from "@agencyos/ui";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PdfLink } from "@/components/central/forms";
import { CENTRAL_ACCENT, centralCtx, dateTime, SignalBadge } from "@/components/central/server";
import { MarkdownView } from "@/components/markdown";
import { renderMarkdown } from "@/lib/markdown";

export const metadata = { title: "Informe" };

export default async function InformeCentralPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const ctx = await centralCtx();
  const r = await getReport(ctx, id);
  if (!r) notFound();
  const alerts = r.data.sections.filter((s) => s.signal === "alerta").length;
  const watch = r.data.sections.filter((s) => s.signal === "atencion").length;
  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/central/informes" className="mb-3 inline-flex min-h-11 items-center gap-1.5 text-[13px] text-text-muted hover:text-text">
        <ArrowLeft className="size-4" aria-hidden />
        Informes
      </Link>
      <header className="mb-5 flex flex-col gap-2 border-l-[3px] pl-4" style={{ borderColor: CENTRAL_ACCENT }}>
        <SectionLabel>Informe {REPORT_KIND_LABEL[r.kind].toLowerCase()}</SectionLabel>
        <h1 className="text-[24px] font-semibold leading-tight md:text-[28px]">{r.title}</h1>
        <div className="flex flex-wrap items-center gap-2 text-[13px] text-text-muted">
          <SignalBadge signal={r.data.signal} />
          <span>
            {alerts} alerta{alerts === 1 ? "" : "s"} · {watch} para mirar · generado {dateTime(r.createdAt)}
          </span>
        </div>
        <div>
          <PdfLink href={`/central/informes/${r.id}/pdf`}>Descargar PDF</PdfLink>
        </div>
      </header>
      <nav aria-label="Secciones del informe" className="mb-4 flex flex-wrap gap-1.5">
        {r.data.sections.map((s) => (
          <a
            key={s.key}
            href={`#${s.key}`}
            className="inline-flex min-h-9 items-center rounded-full border border-border px-3 text-[13px] text-text-muted hover:text-text"
          >
            {s.title}
          </a>
        ))}
      </nav>
      <div className="flex flex-col gap-4">
        {r.data.sections.map((s) => (
          <Card key={s.key} id={s.key} className="flex scroll-mt-20 flex-col gap-3 p-4 md:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[17px] font-semibold">{s.title}</h2>
              <SignalBadge signal={s.signal} />
            </div>
            <MarkdownView html={renderMarkdown(s.md)} className="text-[14px]" />
          </Card>
        ))}
        <p className="text-[12px] text-text-faint">Armado con los datos cargados en AGENCYOS y fuentes públicas. No es asesoramiento financiero ni contable.</p>
      </div>
    </div>
  );
}
