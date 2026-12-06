import { formatDate, LP, label } from "@agencyos/core";
import { COMMITTEE_VERDICT_LABEL } from "@agencyos/core/committee";
import { listCommittees } from "@agencyos/modules/invest/committee";
import { getPortfolio } from "@agencyos/modules/invest/queries";
import { STUDYABLE_KINDS } from "@agencyos/modules/invest/study";
import { Badge, BlockCard, Card, EmptyState } from "@agencyos/ui";
import { Gavel, History } from "lucide-react";
import Link from "next/link";
import { CommitteeForm } from "@/components/invest/committee-form";
import { InvestHeader } from "@/components/invest/invest-header";
import { investCtx } from "@/components/invest/server";

export const metadata = { title: "Comité de inversión" };

const TONE = { favorable: "success", neutral: "neutral", desfavorable: "danger" } as const;

export default async function ComitePage() {
  const ctx = await investCtx();
  const [pf, rows] = await Promise.all([getPortfolio(ctx), listCommittees(ctx, { limit: 50 })]);
  const mine = [...pf.holdings, ...pf.watch]
    .filter((a) => STUDYABLE_KINDS.includes(a.kind as never))
    .map((a) => ({ value: a.id, label: `${a.symbol}${a.name ? ` · ${a.name}` : ""}` }));
  const kinds = STUDYABLE_KINDS.map((k) => ({ value: k, label: label(LP.investKind, k) }));

  return (
    <div className="mx-auto max-w-5xl">
      <InvestHeader
        active="comite"
        title="Comité de inversión"
        description="Seis miradas votan sobre un activo: fundamental, técnica, cuantitativa, macro, riesgo y tu cartera. Te muestra dónde coinciden y dónde no, con escenarios y un tamaño de posición según tus reglas. Nunca compra ni vende: decidís vos."
      />
      <div className="flex flex-col gap-5">
        <BlockCard icon={<Gavel />} title="Convocar al comité">
          <CommitteeForm mine={mine} kinds={kinds} />
        </BlockCard>
        <BlockCard icon={<History />} title="Reuniones anteriores">
          {rows.length ? (
            <ul className="flex flex-col divide-y divide-border">
              {rows.map((r) => (
                <li key={r.id}>
                  <Link href={`/inversiones/comite/${r.id}`} className="flex min-h-12 items-center justify-between gap-3 py-2 hover:text-accent">
                    <span className="min-w-0">
                      <span className="font-medium">{r.symbol}</span>
                      {r.name ? <span className="text-text-muted"> · {r.name}</span> : null}
                      <span className="block text-[12px] text-text-muted">{formatDate(r.createdAt.toISOString().slice(0, 10))}</span>
                    </span>
                    <Badge tone={TONE[r.verdict as keyof typeof TONE] ?? "neutral"}>
                      {COMMITTEE_VERDICT_LABEL[r.verdict as keyof typeof COMMITTEE_VERDICT_LABEL] ?? r.verdict} · {r.score}/100
                    </Badge>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              compact
              icon={<Gavel />}
              title="Sin reuniones todavía"
              description="Elegí un activo y convocá al comité. Cada reunión queda guardada para comparar cómo cambió la opinión."
            />
          )}
        </BlockCard>
        <Card className="p-4 text-[12px] text-text-faint">
          Es un análisis con datos públicos y reglas explícitas, no asesoramiento financiero. Ningún agente puede operar: comprar o vender siempre lo hacés vos,
          en tu broker.
        </Card>
      </div>
    </div>
  );
}
