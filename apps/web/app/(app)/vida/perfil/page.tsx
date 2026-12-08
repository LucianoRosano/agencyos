import { formatDate } from "@agencyos/core";
import { FACT_CATEGORY_LABEL, type FactCategory, LIFE_MODULE_LABEL, type LifeModule } from "@agencyos/core/lifeintel";
import { profileView } from "@agencyos/modules/life/intel";
import { Badge, BlockCard, Card } from "@agencyos/ui";
import { CircleCheck, Info, Lightbulb, Undo2 } from "lucide-react";
import { FactActions, FactSheet } from "@/components/life/intel-forms";
import { LifeHeader, lifeCtx } from "@/components/life/server";

export const metadata = { title: "Perfil" };

type Fact = Awaited<ReturnType<typeof profileView>>["suggested"][number];
const values = (f: Fact) => ({ id: f.id, statement: f.statement, category: f.category, domain: f.domain });

function Meta({ f }: { f: Fact }) {
  return (
    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-text-faint">
      <Badge tone="neutral">{FACT_CATEGORY_LABEL[f.category as FactCategory] ?? f.category}</Badge>
      <span>{LIFE_MODULE_LABEL[f.domain as LifeModule] ?? f.domain}</span>
      <span>· {f.source === "manual" ? "lo dijiste vos" : `derivado · confianza ${f.confidence} %`}</span>
      <span>· {formatDate(f.observedOn)}</span>
    </p>
  );
}

export default async function PerfilPage() {
  const ctx = await lifeCtx();
  const p = await profileView(ctx);

  return (
    <div className="mx-auto max-w-4xl">
      <LifeHeader
        active="perfil"
        title="Perfil"
        description="Lo que el sistema cree saber de vos, con de dónde sale y cuánta confianza tiene. Nada se da por cierto hasta que lo validás."
        actions={<FactSheet />}
      />
      <Card className="mb-5 flex items-start gap-3 p-3 md:p-4">
        <Info className="mt-0.5 size-4 shrink-0 text-text-muted" aria-hidden />
        <p className="text-[13px] text-text-muted">
          Lo derivado sale de tus propios datos (hábitos, salud, experiencias, diario…) y solo aparece si hay suficientes. Lo que descartás no se vuelve a
          sugerir. Solo lo ves vos.
        </p>
      </Card>
      <div className="flex flex-col gap-5">
        <BlockCard icon={<Lightbulb />} title={`Para revisar · ${p.suggested.length}`}>
          {p.suggested.length ? (
            <ul className="flex flex-col divide-y divide-border">
              {p.suggested.map((f) => (
                <li key={f.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start">
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] text-text">{f.statement}</p>
                    {f.evidence ? <p className="mt-0.5 text-[13px] text-text-muted">Por qué: {f.evidence}</p> : null}
                    <Meta f={f} />
                  </div>
                  <FactActions f={values(f)} status="suggested" />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[14px] text-text-muted">
              Nada para revisar. A medida que anotes cosas (hábitos, sueño, experiencias puntuadas, diario) van a aparecer sugerencias con su evidencia.
            </p>
          )}
        </BlockCard>

        <BlockCard icon={<CircleCheck />} title={`Validado · ${p.validated.length}`}>
          {p.validated.length ? (
            <ul className="flex flex-col divide-y divide-border">
              {p.validated.map((f) => (
                <li key={f.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start">
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] text-text">{f.statement}</p>
                    <Meta f={f} />
                  </div>
                  <FactActions f={values(f)} status="validated" />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[14px] text-text-muted">Todavía nada validado. Agregá algo que sabés de vos o confirmá una sugerencia.</p>
          )}
        </BlockCard>

        {p.rejected.length ? (
          <BlockCard icon={<Undo2 />} title={`Descartado · ${p.rejected.length}`}>
            <ul className="flex flex-col divide-y divide-border">
              {p.rejected.map((f) => (
                <li key={f.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center">
                  <p className="min-w-0 flex-1 text-[14px] text-text-muted line-through">{f.statement}</p>
                  <FactActions f={values(f)} status="rejected" />
                </li>
              ))}
            </ul>
          </BlockCard>
        ) : null}
      </div>
    </div>
  );
}
