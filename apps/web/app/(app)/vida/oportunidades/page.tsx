import { HORIZON_LABEL, LEVEL_LABEL, OPP_KIND_LABEL } from "@agencyos/core/lifeintel";
import { opportunitiesView } from "@agencyos/modules/life/intel";
import { Badge, Card, EmptyState, PageHeader } from "@agencyos/ui";
import { ArrowRight, Compass } from "lucide-react";
import Link from "next/link";
import { OppActions, ResetOppButton } from "@/components/life/intel-forms";
import { LIFE_ACCENT, lifeCtx } from "@/components/life/server";

export const metadata = { title: "Oportunidades" };

const KIND_TONE = { do: "accent", rest: "success", letgo: "info" } as const;

export default async function OportunidadesPage() {
  const ctx = await lifeCtx();
  const o = await opportunitiesView(ctx);

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        eyebrow={
          <Link href="/vida" className="hover:text-text">
            Vida · Resumen
          </Link>
        }
        title="Oportunidades"
        description="Lo que podrías hacer, descansar o soltar, según tus datos de hoy. Son sugerencias: vos decidís."
        accent={LIFE_ACCENT}
        actions={<ResetOppButton count={o.hiddenCount} />}
      />
      {o.items.length ? (
        <ul className="flex flex-col gap-3">
          {o.items.map((x) => (
            <li key={x.key}>
              <Card className="flex flex-col gap-3 p-4 md:p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={KIND_TONE[x.kind]}>{OPP_KIND_LABEL[x.kind]}</Badge>
                  <Badge tone="neutral">{HORIZON_LABEL[x.horizon]}</Badge>
                  <h2 className="w-full text-[16px] font-medium text-text sm:w-auto">{x.title}</h2>
                </div>
                <p className="text-[14px] text-text">{x.reason}</p>
                <p className="text-[14px] text-text-muted">{x.benefit}</p>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-[12px] sm:grid-cols-4">
                  <div>
                    <dt className="text-text-faint">Esfuerzo</dt>
                    <dd className="text-text">{LEVEL_LABEL[x.effort]}</dd>
                  </div>
                  <div>
                    <dt className="text-text-faint">Costo</dt>
                    <dd className="text-text">{x.cost ?? "Sin costo"}</dd>
                  </div>
                  <div>
                    <dt className="text-text-faint">Prioridad</dt>
                    <dd className="text-text">{x.priority}</dd>
                  </div>
                  <div>
                    <dt className="text-text-faint">Confianza</dt>
                    <dd className="text-text">{x.confidence} %</dd>
                  </div>
                </dl>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link href={x.next.href} className="inline-flex min-h-11 items-center gap-1.5 text-[14px] font-medium text-accent hover:underline">
                    {x.next.label} <ArrowRight className="size-4" aria-hidden />
                  </Link>
                  <OppActions k={x.key} title={x.title} />
                </div>
              </Card>
            </li>
          ))}
        </ul>
      ) : (
        <Card>
          <EmptyState
            icon={<Compass />}
            title="Nada que sugerirte por ahora"
            description="Cuando tus datos muestren algo (una semana sobrecargada, una meta frenada, un control vencido, mucho tiempo sin hacer algo que te guste) aparece acá, con el motivo."
            action={
              <Link href="/vida" className="inline-flex min-h-11 items-center text-[14px] text-accent hover:underline">
                Volver al resumen
              </Link>
            }
          />
        </Card>
      )}
    </div>
  );
}
