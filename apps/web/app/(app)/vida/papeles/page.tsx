import { diffDays, formatDate, L, label, todayAR } from "@agencyos/core";
import { listPapers } from "@agencyos/modules/life/queries";
import { Badge, BlockCard, Card, EmptyState } from "@agencyos/ui";
import { CircleCheck, FileClock, Plus } from "lucide-react";
import { PaperActions } from "@/components/life/paper-actions";
import { PaperSheet, RenewPaperSheet } from "@/components/life/paper-form";
import { PAPER_PRESETS } from "@/components/life/presets";
import { inDaysText, LifeHeader, lifeCtx } from "@/components/life/server";

export const metadata = { title: "Papeles" };

function Presets({ have }: { have: Set<string> }) {
  const list = PAPER_PRESETS.filter((p) => !have.has(p.title.toLowerCase()));
  if (!list.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {list.map((p) => (
        <PaperSheet
          key={p.title}
          preset={p}
          trigger={
            <button
              type="button"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-dashed border-border-strong px-3 text-[13px] text-text-muted hover:border-accent hover:text-accent md:min-h-9"
            >
              <Plus className="size-3.5" aria-hidden />
              {p.title}
            </button>
          }
        />
      ))}
    </div>
  );
}

export default async function PapelesPage() {
  const ctx = await lifeCtx();
  const today = todayAR();
  const { open, done } = await listPapers(ctx);
  const have = new Set(open.map((r) => r.title.toLowerCase()));
  const late = open.filter((r) => r.dueDate < today).length;
  const soon = open.filter((r) => r.dueDate >= today && diffDays(r.dueDate, today) <= r.notifyDaysBefore).length;

  return (
    <div className="mx-auto max-w-4xl">
      <LifeHeader
        active="papeles"
        title="Papeles"
        description={
          open.length
            ? `${open.length} vencimiento${open.length === 1 ? "" : "s"}${late ? ` · ${late} vencido${late === 1 ? "" : "s"}` : ""}${soon ? ` · ${soon} para renovar ya` : ""}. Solo los ves vos.`
            : "DNI, pasaporte, licencia, VTV, seguros, prepaga, impuestos: te avisamos antes de que venzan."
        }
        actions={<PaperSheet />}
      />
      {!open.length && !done.length ? (
        <Card>
          <EmptyState
            icon={<FileClock />}
            title="Cargá lo que vence"
            description="Tocá uno para agregarlo con el aviso sugerido; solo tenés que poner la fecha. Estos vencimientos son personales: tu equipo no los ve."
            action={<Presets have={have} />}
          />
        </Card>
      ) : (
        <div className="flex flex-col gap-5">
          <BlockCard icon={<FileClock />} title="Por vencer">
            {open.length ? (
              <ul className="flex flex-col divide-y divide-border">
                {open.map((r) => {
                  const n = diffDays(r.dueDate, today);
                  const tone = n < 0 ? "danger" : n <= r.notifyDaysBefore ? "warning" : "neutral";
                  const recurring = r.recurring || !!r.recurMonths;
                  return (
                    <li key={r.id} className="flex flex-col gap-2 py-3 md:flex-row md:items-center md:justify-between">
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="text-[15px] font-medium">{r.title}</span>
                          <Badge tone={tone}>{inDaysText(n)}</Badge>
                        </span>
                        <span className="text-[12px] text-text-muted">
                          {label(L.reminderKind, r.kind)} · vence el {formatDate(r.dueDate)} · aviso {r.notifyDaysBefore} días antes
                          {recurring ? ` · se repite ${r.recurMonths === 1 ? "cada mes" : r.recurMonths === 6 ? "cada 6 meses" : "cada año"}` : ""}
                        </span>
                        {r.notesMd ? <span className="whitespace-pre-line text-[13px] text-text-muted">{r.notesMd}</span> : null}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {recurring ? null : <RenewPaperSheet id={r.id} title={r.title} />}
                        <PaperActions id={r.id} title={r.title} recurring={recurring} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-[14px] text-text-muted">No hay nada por vencer. 🎉</p>
            )}
          </BlockCard>
          <BlockCard icon={<Plus />} title="Sumar otro">
            <Presets have={have} />
          </BlockCard>
          {done.length ? (
            <BlockCard icon={<CircleCheck />} title="Resueltos hace poco">
              <ul className="flex flex-col divide-y divide-border">
                {done.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3 py-2">
                    <span className="min-w-0 text-[14px] text-text-muted">
                      {r.title} · {formatDate(r.dueDate)}
                    </span>
                    <PaperActions id={r.id} title={r.title} recurring={false} done />
                  </li>
                ))}
              </ul>
            </BlockCard>
          ) : null}
        </div>
      )}
    </div>
  );
}
