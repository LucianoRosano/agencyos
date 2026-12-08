import { DomainError, formatDate, formatMoney, todayAR } from "@agencyos/core";
import { DIY_KIND_LABEL, DIY_LOG_LABEL, DIY_STATUS_LABEL, type DiyKind, type DiyLogKind, type DiyStatus } from "@agencyos/core/home";
import { getDiy } from "@agencyos/modules/life/home";
import { Badge, BlockCard, Card, PageHeader, Progress, SectionLabel } from "@agencyos/ui";
import { BookOpen, Cpu, Link2, NotebookPen, ShoppingCart, Wrench } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  AddComponentsForm,
  AddLinkForm,
  AddToolForm,
  ComponentRow,
  CopyShopping,
  DiyMenu,
  LinkRow,
  LogActions,
  LogForm,
  ToolRow,
} from "@/components/life/home-forms";
import { LIFE_ACCENT, lifeCtx } from "@/components/life/server";

export const metadata = { title: "Proyecto" };

const LOG_TONE = { progress: "accent", problem: "warning", solution: "success", note: "neutral" } as const;

export default async function DiyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await lifeCtx();
  const d = await getDiy(ctx, id).catch((e) => {
    if (e instanceof DomainError && e.code === "NOT_FOUND") notFound();
    throw e;
  });
  const p = d.project;
  const cur = p.currency as "ARS";
  const money = (v: number) => formatMoney(String(v), cur);
  const have = p.components.length - d.budget.missingCount;
  const today = todayAR();
  const values = { id: p.id, title: p.title, kind: p.kind, goal: p.goal, budget: p.budget, currency: p.currency, skillId: p.skillId };
  const skills = d.skills.map((s) => ({ value: s.id, label: s.title }));
  const problems = d.openProblems.map((l) => ({ value: l.id, label: l.text.length > 70 ? `${l.text.slice(0, 70)}…` : l.text }));
  const solvedBy = new Map(d.logs.filter((l) => l.solves).map((l) => [l.solves as string, l]));

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow={
          <span className="flex flex-wrap items-center gap-2">
            <Link href="/vida/hogar" className="hover:text-text">
              Vida · Hogar
            </Link>
            <span aria-hidden>·</span>
            <span>
              {DIY_KIND_LABEL[p.kind as DiyKind]} · {DIY_STATUS_LABEL[p.status as DiyStatus]}
            </span>
          </span>
        }
        title={p.title}
        description={p.goal ?? undefined}
        accent={LIFE_ACCENT}
        actions={<DiyMenu p={values} status={p.status} skills={skills} />}
      />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-5">
          <BlockCard icon={<NotebookPen />} title="Bitácora">
            <LogForm projectId={p.id} problems={problems} today={today} />
            {d.openProblems.length ? (
              <p className="mt-4 text-[13px] text-warning">
                {d.openProblems.length === 1 ? "Hay 1 problema sin resolver." : `Hay ${d.openProblems.length} problemas sin resolver.`}
              </p>
            ) : null}
            {d.logs.length ? (
              <ul className="mt-4 flex flex-col divide-y divide-border border-t border-border">
                {d.logs.map((l) => {
                  const fix = l.kind === "problem" ? solvedBy.get(l.id) : undefined;
                  return (
                    <li key={l.id} className="flex items-start gap-2 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-2">
                          <Badge tone={LOG_TONE[l.kind as DiyLogKind]}>{DIY_LOG_LABEL[l.kind as DiyLogKind]}</Badge>
                          {l.kind === "problem" ? <Badge tone={l.resolved ? "success" : "warning"}>{l.resolved ? "Resuelto" : "Abierto"}</Badge> : null}
                          <span className="font-mono text-[11px] text-text-faint">{formatDate(l.day)}</span>
                        </p>
                        <p className="mt-1 whitespace-pre-wrap text-[14px] text-text">{l.text}</p>
                        {fix ? <p className="mt-1 text-[12px] text-text-muted">Se resolvió con: {fix.text}</p> : null}
                      </div>
                      <LogActions projectId={p.id} id={l.id} kind={l.kind} resolved={l.resolved} />
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mt-4 text-[14px] text-text-muted">
                Anotá avances, los problemas que aparecen y cómo los resolviste: la próxima vez que algo falle, la respuesta está acá.
              </p>
            )}
          </BlockCard>
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <Card className="p-4 md:p-5">
            <SectionLabel className="mb-3">Presupuesto</SectionLabel>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[14px]">
              <dt className="text-text-muted">Componentes</dt>
              <dd className="text-right tabular-nums">{money(d.budget.total)}</dd>
              <dt className="text-text-muted">Falta comprar</dt>
              <dd className="text-right tabular-nums">{money(d.budget.missingCost)}</dd>
              {p.budget ? (
                <>
                  <dt className="text-text-muted">Presupuesto</dt>
                  <dd className="text-right tabular-nums">{formatMoney(p.budget, cur)}</dd>
                </>
              ) : null}
            </dl>
            {d.budget.over ? <p className="mt-2 text-[13px] text-danger">Te pasás {money(d.budget.over)} del presupuesto.</p> : null}
            {d.budget.unpriced ? (
              <p className="mt-2 text-[12px] text-text-faint">
                {d.budget.unpriced === 1
                  ? "1 componente sin precio: no entra en la cuenta."
                  : `${d.budget.unpriced} componentes sin precio: no entran en la cuenta.`}
              </p>
            ) : null}
            {d.skill ? (
              <p className="mt-3 flex items-center gap-2 text-[13px] text-text-muted">
                <BookOpen className="size-4 shrink-0" aria-hidden />
                <span>
                  Practicás{" "}
                  <Link href={`/vida/aprender/${d.skill.id}`} className="text-text underline">
                    {d.skill.title}
                  </Link>
                  : cada avance cuenta.
                </span>
              </p>
            ) : null}
          </Card>

          <BlockCard icon={<Cpu />} title={p.components.length ? `Componentes · ${have} de ${p.components.length}` : "Componentes"}>
            {p.components.length ? (
              <>
                <Progress value={Math.round((have / p.components.length) * 100)} label="Componentes que ya tenés" className="mb-2" />
                <ul>
                  {p.components.map((c) => (
                    <ComponentRow key={c.id} projectId={p.id} c={c} price={c.price ? money(Number(c.price) * c.qty) : null} />
                  ))}
                </ul>
              </>
            ) : (
              <p className="text-[14px] text-text-muted">Todavía sin componentes.</p>
            )}
            <AddComponentsForm projectId={p.id} />
          </BlockCard>

          <BlockCard icon={<Wrench />} title="Herramientas">
            {p.tools.length ? (
              <ul>
                {p.tools.map((t) => (
                  <ToolRow key={t.id} projectId={p.id} t={t} />
                ))}
              </ul>
            ) : (
              <p className="text-[14px] text-text-muted">Sumá lo que hace falta para armarlo.</p>
            )}
            <AddToolForm projectId={p.id} />
          </BlockCard>

          {d.shopping ? (
            <BlockCard icon={<ShoppingCart />} title="Lista de compras" action={<CopyShopping text={d.shopping} />}>
              <pre className="whitespace-pre-wrap font-sans text-[14px] text-text">{d.shopping}</pre>
            </BlockCard>
          ) : null}

          <BlockCard icon={<Link2 />} title="Diagramas, fotos y enlaces">
            {p.links.length ? (
              <ul>
                {p.links.map((l) => (
                  <LinkRow key={l.id} projectId={p.id} l={l} />
                ))}
              </ul>
            ) : (
              <p className="text-[14px] text-text-muted">Guardá el enlace al diagrama, a la carpeta de fotos o al datasheet (Drive, GitHub, lo que uses).</p>
            )}
            <AddLinkForm projectId={p.id} />
          </BlockCard>
        </div>
      </div>
    </div>
  );
}
