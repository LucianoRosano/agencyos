import { addDays, can, todayAR } from "@agencyos/core";
import { PERIOD_PRESETS, REPORT_GROUPS, REPORTS, type ReportDef, resolvePeriod } from "@agencyos/modules/reports/catalog";
import { Button, Card, Input, PageHeader, SectionLabel } from "@agencyos/ui";
import { Download, Eye, Printer } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireCtx } from "@/lib/session";

export const metadata = { title: "Informes" };

type SP = { periodo?: string; desde?: string; hasta?: string };

function qs(p: Record<string, string | undefined>) {
  const s = new URLSearchParams(Object.entries(p).filter((e): e is [string, string] => !!e[1])).toString();
  return s ? `?${s}` : "";
}

function ReportCard({ r, query }: { r: ReportDef; query: Record<string, string | undefined> }) {
  const base = `/informes/${r.key}/pdf`;
  const today = todayAR();
  const links =
    r.period === "week"
      ? [
          { label: "Esta semana", q: { semana: today } },
          { label: "La que viene", q: { semana: addDays(today, 7) } },
        ]
      : [{ label: "Descargar PDF", q: r.period === "range" ? query : {} }];
  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex flex-col gap-1">
        <h3 className="text-[15px] font-semibold text-text">{r.title}</h3>
        <p className="text-[13px] text-text-muted">{r.description}</p>
        {r.period === "none" ? <p className="text-[12px] text-text-muted">Foto de hoy (no depende del período).</p> : null}
      </div>
      <div className="mt-auto flex flex-wrap gap-2">
        {links.map((l) => (
          <Button key={l.label} asChild variant="secondary" size="sm">
            <a href={`${base}${qs(l.q)}`} download aria-label={`${l.label}: ${r.title}`}>
              <Download className="size-4" aria-hidden />
              {l.label}
            </a>
          </Button>
        ))}
        <Button asChild variant="ghost" size="sm">
          <a
            href={`${base}${qs({ ...(r.period === "range" ? query : r.period === "week" ? { semana: today } : {}), ver: "1" })}`}
            target="_blank"
            rel="noopener"
            aria-label={`Ver ${r.title} en el navegador`}
          >
            <Eye className="size-4" aria-hidden />
            Ver
          </a>
        </Button>
      </div>
    </Card>
  );
}

export default async function InformesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const ctx = await requireCtx();
  const mine = REPORTS.filter((r) => r.allowed(ctx));
  if (!mine.length) redirect("/hoy");
  const period = resolvePeriod(sp);
  const query = period.preset ? { periodo: period.preset } : { desde: period.from, hasta: period.to };

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow="Agencia · Papel"
        title="Informes"
        description="Todo para imprimir y tener ordenado en papel: elegí el período y descargá el PDF de lo que quieras. Son datos reales, al momento de bajarlos."
      />
      <Card className="mb-6 flex flex-col gap-3 p-4 md:p-5">
        <p className="flex items-center gap-2 text-[13px] font-semibold text-text">
          <Printer className="size-4 text-text-muted" aria-hidden /> Período: <span className="text-accent">{period.label}</span>
        </p>
        <nav aria-label="Período de los informes" className="flex flex-wrap gap-1.5">
          {PERIOD_PRESETS.map((p) => {
            const active = period.preset === p.key;
            return (
              <Link
                key={p.key}
                href={p.key === "mes" ? "/informes" : `/informes?periodo=${p.key}`}
                aria-current={active ? "page" : undefined}
                scroll={false}
                className={`flex min-h-11 items-center rounded-[10px] border px-3 text-[14px] md:min-h-9 md:text-[13px] ${active ? "border-accent bg-accent-soft text-text" : "border-border text-text-muted hover:text-text"}`}
              >
                {p.label}
              </Link>
            );
          })}
        </nav>
        <form method="get" action="/informes" className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-[13px] text-text-muted">
            Desde
            <Input type="date" name="desde" defaultValue={period.from} required className="text-base md:text-sm" />
          </label>
          <label className="flex flex-col gap-1 text-[13px] text-text-muted">
            Hasta
            <Input type="date" name="hasta" defaultValue={period.to} required className="text-base md:text-sm" />
          </label>
          <Button type="submit" variant="secondary" size="sm" className="min-h-11 md:min-h-9">
            Usar estas fechas
          </Button>
        </form>
      </Card>
      {REPORT_GROUPS.map((g) => {
        const list = mine.filter((r) => r.group === g);
        if (!list.length) return null;
        return (
          <section key={g} className="mb-6">
            <SectionLabel className="mb-2">{g}</SectionLabel>
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {list.map((r) => (
                <ReportCard key={r.key} r={r} query={query} />
              ))}
              {g === "Dinero" && can(ctx, "read", "finance") ? (
                <Card className="flex flex-col gap-3 p-4">
                  <div className="flex flex-col gap-1">
                    <h3 className="text-[15px] font-semibold text-text">Finanzas: resumen y rentabilidad</h3>
                    <p className="text-[13px] text-text-muted">
                      Ingresos, gastos y resultado por mes, por categoría y rentabilidad por cliente y proyecto, en una moneda.
                    </p>
                  </div>
                  <div className="mt-auto">
                    <Button asChild variant="secondary" size="sm">
                      <Link href="/finanzas/reportes">Abrir en Finanzas</Link>
                    </Button>
                  </div>
                </Card>
              ) : null}
            </div>
          </section>
        );
      })}
      <p className="text-[12px] text-text-muted">
        Cada evaluación de ¿Conviene? y cada presupuesto también tienen su propio PDF en su ficha. Los PDF salen en A4, pensados para blanco y negro.
      </p>
    </div>
  );
}
