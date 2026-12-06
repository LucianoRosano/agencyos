import { listReports, REPORT_KIND_LABEL, REPORT_KINDS, type ReportKind } from "@agencyos/modules/agency/reports";
import { Card, EmptyState } from "@agencyos/ui";
import { FileText } from "lucide-react";
import Link from "next/link";
import { GenerateReportButtons } from "@/components/central/forms";
import { CentralHeader, centralCtx, dateTime, SignalBadge } from "@/components/central/server";

export const metadata = { title: "Informes de la Central" };

export default async function InformesCentralPage({ searchParams }: { searchParams: Promise<{ tipo?: string }> }) {
  const sp = await searchParams;
  const kind = (REPORT_KINDS as readonly string[]).includes(sp.tipo ?? "") ? (sp.tipo as ReportKind) : undefined;
  const ctx = await centralCtx();
  const rows = await listReports(ctx, { kind });
  const kinds = REPORT_KINDS.map((k) => ({ value: k, label: REPORT_KIND_LABEL[k] }));
  return (
    <div className="mx-auto max-w-5xl">
      <CentralHeader
        active="informes"
        title="Informes"
        description="Diario (8:20), semanal ejecutivo (lunes) y mensual (el 1.º). Se arman con tus datos, sin IA, y quedan guardados para comparar."
        actions={<GenerateReportButtons kinds={kinds} />}
      />
      <nav aria-label="Tipo" className="mb-4 flex flex-wrap gap-1.5">
        {[{ value: "", label: "Todos" }, ...kinds].map((k) => (
          <Link
            key={k.value || "all"}
            href={k.value ? `/central/informes?tipo=${k.value}` : "/central/informes"}
            aria-current={(kind ?? "") === k.value ? "page" : undefined}
            className={`inline-flex min-h-9 items-center rounded-full border px-3 text-[13px] ${(kind ?? "") === k.value ? "border-accent bg-accent-soft" : "border-border text-text-muted hover:text-text"}`}
          >
            {k.label}
          </Link>
        ))}
      </nav>
      {rows.length ? (
        <Card className="p-2 md:p-3">
          <ul className="flex flex-col divide-y divide-border">
            {rows.map((r) => (
              <li key={r.id}>
                <Link
                  href={`/central/informes/${r.id}`}
                  className="flex min-h-14 flex-col gap-1 rounded-md px-2 py-2.5 hover:bg-surface-2 md:flex-row md:items-center md:justify-between"
                >
                  <span className="min-w-0">
                    <span className="block font-medium">{r.title}</span>
                    <span className="text-[12px] text-text-muted">
                      {REPORT_KIND_LABEL[r.kind as ReportKind]} · generado {dateTime(r.createdAt)}
                    </span>
                  </span>
                  <SignalBadge signal={r.signal} />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : (
        <Card>
          <EmptyState
            icon={<FileText />}
            title="Todavía no hay informes"
            description="Se generan solos. Si querés ver uno ya, generalo con los botones de arriba."
          />
        </Card>
      )}
    </div>
  );
}
