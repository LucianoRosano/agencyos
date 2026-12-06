import { formatDate, formatPrice } from "@agencyos/core";
import { COMMITTEE_VERDICT_LABEL, MEMBER_LABEL, VOTE_LABEL } from "@agencyos/core/committee";
import { getCommittee } from "@agencyos/modules/invest/committee";
import { Badge, BlockCard, Card, SectionLabel } from "@agencyos/ui";
import { ArrowLeft, ChartLine, CircleHelp, Scale, ShieldAlert, Split, Users } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PdfLink } from "@/components/central/forms";
import { CommitteeTrash } from "@/components/invest/committee-form";
import { investCtx } from "@/components/invest/server";

export const metadata = { title: "Comité" };

const TONE = { favorable: "success", neutral: "neutral", desfavorable: "danger" } as const;
const VOTE_TONE = { a_favor: "success", neutral: "neutral", en_contra: "danger", sin_datos: "neutral" } as const;
/** Porcentaje redondeado, sin «−0 %». */
const pct = (x: number | null, d = 0) => {
  if (x === null) return "—";
  const v = Number((x * 100).toFixed(d)) || 0;
  return `${v.toLocaleString("es-AR", { maximumFractionDigits: d })} %`;
};
/** Signo según el valor ya redondeado (un −0,3 % se muestra «0 %», sin signo ni color de pérdida). */
const sign = (x: number, d = 0) => Math.sign(Number((x * 100).toFixed(d)));

export default async function ComiteDetallePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const ctx = await investCtx();
  const c = await getCommittee(ctx, id);
  if (!c) notFound();
  const r = c.report;
  const cur = r.extra?.currency ?? "USD";

  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/inversiones/comite" className="mb-3 inline-flex min-h-11 items-center gap-1.5 text-[13px] text-text-muted hover:text-text">
        <ArrowLeft className="size-4" aria-hidden />
        Comité de inversión
      </Link>
      <header className="mb-5 flex flex-col gap-2 border-l-[3px] border-[#4F7A52] pl-4">
        <SectionLabel>Comité · {formatDate(c.createdAt.toISOString().slice(0, 10))}</SectionLabel>
        <h1 className="text-[24px] font-semibold leading-tight md:text-[28px]">
          {r.symbol}
          {r.name ? <span className="text-text-muted"> · {r.name}</span> : null}
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={TONE[r.verdict]}>
            {COMMITTEE_VERDICT_LABEL[r.verdict]} · {r.score}/100
          </Badge>
          {r.extra?.priceSource ? <span className="text-[12px] text-text-faint">Precios: {r.extra.priceSource}</span> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <PdfLink href={`/inversiones/comite/${c.id}/pdf`}>Descargar PDF</PdfLink>
          <Link
            href={
              r.extra?.assetId ? `/inversiones/estudiar?activo=${r.extra.assetId}` : `/inversiones/estudiar?tipo=${r.extra?.kind ?? ""}&simbolo=${r.symbol}`
            }
            className="inline-flex min-h-9 items-center px-2 text-[13px] text-accent hover:underline"
          >
            Ver el estudio completo
          </Link>
          <CommitteeTrash id={c.id} symbol={r.symbol} />
        </div>
      </header>

      <div className="flex flex-col gap-5">
        <Card className="flex flex-col gap-2 p-4 md:p-5">
          <SectionLabel>Tesis</SectionLabel>
          <p className="text-[15px]">{r.thesis}</p>
          <p className="text-[14px] text-text-muted">{r.conclusion}</p>
        </Card>

        <BlockCard icon={<Users />} title="Cómo votó cada uno">
          <div className="grid gap-3 md:grid-cols-2 [&>*]:min-w-0">
            {r.members.map((m) => (
              <div key={m.key} className="flex flex-col gap-1.5 rounded-md border border-border p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{MEMBER_LABEL[m.key]}</span>
                  <Badge tone={VOTE_TONE[m.vote]}>{VOTE_LABEL[m.vote]}</Badge>
                </div>
                <p className="text-[13px] text-text-muted">{m.summary}</p>
                {m.favor.length ? <p className="text-[12px] text-success">+ {m.favor.join(" · ")}</p> : null}
                {m.against.length ? <p className="text-[12px] text-danger">− {m.against.join(" · ")}</p> : null}
                <p className="text-[11px] text-text-faint">Confianza en su voto: {m.confidence}/100</p>
              </div>
            ))}
          </div>
        </BlockCard>

        {r.disagreements.length ? (
          <Card className="flex flex-col gap-2 border-warning/40 p-4 md:p-5">
            <SectionLabel icon={<Split />}>Dónde no coinciden</SectionLabel>
            <ul className="flex list-disc flex-col gap-1 pl-5 text-[14px]">
              {r.disagreements.map((d) => (
                <li key={`${d.a}-${d.b}`}>{d.text}</li>
              ))}
            </ul>
          </Card>
        ) : null}

        <div className="grid gap-5 md:grid-cols-2 [&>*]:min-w-0">
          <BlockCard icon={<Scale />} title="A favor y en contra">
            <ul className="flex flex-col gap-1 text-[13px]">
              {r.favor.map((f) => (
                <li key={f} className="text-success">
                  + {f}
                </li>
              ))}
              {r.against.map((f) => (
                <li key={f} className="text-danger">
                  − {f}
                </li>
              ))}
            </ul>
          </BlockCard>
          <BlockCard icon={<ShieldAlert />} title="Riesgos">
            <ul className="flex list-disc flex-col gap-1 pl-5 text-[13px]">
              {r.risks.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </BlockCard>
        </div>

        <div className="grid gap-5 md:grid-cols-2 [&>*]:min-w-0">
          <BlockCard icon={<ChartLine />} title="Escenarios a un año">
            {r.scenarios.length ? (
              <ul className="flex flex-col divide-y divide-border text-[13px]">
                {r.scenarios.map((s) => (
                  <li key={s.key} className="flex flex-col gap-0.5 py-2">
                    <span className="flex justify-between gap-2">
                      <span className="font-medium">{s.label}</span>
                      <span className={`tabular-nums ${sign(s.pct) < 0 ? "text-danger" : sign(s.pct) > 0 ? "text-success" : "text-text-muted"}`}>
                        {sign(s.pct) > 0 ? "+" : ""}
                        {pct(s.pct)}
                      </span>
                    </span>
                    <span className="text-text-muted">{s.text}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-text-muted">Faltan datos de precios para estimar escenarios.</p>
            )}
            <p className="mt-2 text-[12px] text-text-faint">
              Historia: rendimiento anual {pct(r.stats.cagr)}, volatilidad {pct(r.stats.vol)}, peor caída {pct(r.stats.maxDd)} ({r.stats.days} días). El pasado
              no se repite.
            </p>
          </BlockCard>
          <BlockCard icon={<Scale />} title="Tamaño según tus reglas">
            {r.sizing ? (
              <div className="flex flex-col gap-1.5 text-[13px]">
                <p>{r.sizing.text}</p>
                <p className="text-text-muted">
                  {r.sizing.maxUsd !== null ? `Hasta USD ${Math.round(r.sizing.maxUsd).toLocaleString("es-AR")}` : ""}
                  {r.sizing.stop !== null ? ` · stop de referencia ${formatPrice(String(r.sizing.stop), cur)}` : ""}
                  {r.sizing.riskUsd !== null ? ` · arriesgás USD ${Math.round(r.sizing.riskUsd).toLocaleString("es-AR")}` : ""}
                </p>
              </div>
            ) : (
              <p className="text-[13px] text-text-muted">Cargá tu cartera y tus reglas de riesgo (Inversiones → Diario y riesgo) para calcularlo.</p>
            )}
          </BlockCard>
        </div>

        {r.missing.length ? (
          <BlockCard icon={<CircleHelp />} title="Lo que no se pudo mirar">
            <ul className="flex list-disc flex-col gap-1 pl-5 text-[13px] text-text-muted">
              {r.missing.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </BlockCard>
        ) : null}

        <p className="text-[12px] text-text-faint">
          Análisis con datos públicos y reglas explícitas, no asesoramiento financiero. El comité nunca opera: comprar o vender lo decidís y lo hacés vos.
        </p>
      </div>
    </div>
  );
}
