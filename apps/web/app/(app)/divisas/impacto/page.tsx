import { FX_IMPACTS, FX_PLAYBOOK, type FxImpact, IMPACT_AREA_LABEL, IMPACT_AREAS, type ImpactArea, SPEED_LABEL } from "@agencyos/core";
import { fxExposure } from "@agencyos/modules/fx/queries";
import { Badge, BlockCard, Card } from "@agencyos/ui";
import {
  Banknote,
  Bitcoin,
  Building2,
  Car,
  ChartCandlestick,
  ChartLine,
  Compass,
  Factory,
  Fuel,
  HardHat,
  House,
  KeyRound,
  Landmark,
  Lightbulb,
  Mountain,
  Package,
  PiggyBank,
  Pill,
  Plane,
  ScrollText,
  Server,
  Ship,
  ShoppingCart,
  Smartphone,
  Sofa,
  TrendingUp,
  Tv,
  Wallet,
  Wheat,
  Zap,
} from "lucide-react";
import type { ReactNode } from "react";
import { ars } from "@/components/fx/format";
import { Chip, FxFootnote, FxHeader, fxCtx } from "@/components/fx/server";

export const metadata = { title: "Si el dólar sube o baja" };

const ICONS: Record<string, ReactNode> = {
  Wallet: <Wallet />,
  ShoppingCart: <ShoppingCart />,
  House: <House />,
  Landmark: <Landmark />,
  KeyRound: <KeyRound />,
  Smartphone: <Smartphone />,
  Car: <Car />,
  Fuel: <Fuel />,
  Wheat: <Wheat />,
  Pill: <Pill />,
  Sofa: <Sofa />,
  Building2: <Building2 />,
  HardHat: <HardHat />,
  Tv: <Tv />,
  Server: <Server />,
  Plane: <Plane />,
  Mountain: <Mountain />,
  Package: <Package />,
  Zap: <Zap />,
  TrendingUp: <TrendingUp />,
  Ship: <Ship />,
  Factory: <Factory />,
  PiggyBank: <PiggyBank />,
  Banknote: <Banknote />,
  ChartCandlestick: <ChartCandlestick />,
  ChartLine: <ChartLine />,
  ScrollText: <ScrollText />,
  Bitcoin: <Bitcoin />,
};

const EFFECT = {
  good: { tone: "success", text: "Te conviene" },
  bad: { tone: "danger", text: "Te perjudica" },
  mixed: { tone: "warning", text: "Depende" },
} as const;
const SENS = { 1: "Impacto bajo", 2: "Impacto medio", 3: "Impacto alto" } as const;

type SP = { d?: string; a?: string };

export default async function ImpactoPage({ searchParams }: { searchParams: Promise<SP> }) {
  const ctx = await fxCtx();
  const sp = await searchParams;
  const dir: "sube" | "baja" = sp.d === "baja" ? "baja" : "sube";
  const area = (IMPACT_AREAS as readonly string[]).includes(sp.a ?? "") ? (sp.a as ImpactArea) : null;
  const ex = await fxExposure(ctx);
  const mine = new Set(ex.tags);
  const touches = (i: FxImpact) => (i.tags ?? []).some((t) => mine.has(t));
  const qs = (p: SP) => {
    const u = new URLSearchParams();
    const d = p.d ?? dir;
    if (d !== "sube") u.set("d", d);
    const a = p.a === undefined ? area : p.a;
    if (a) u.set("a", a);
    const s = u.toString();
    return `/divisas/impacto${s ? `?${s}` : ""}`;
  };
  const list = FX_IMPACTS.filter((i) => !area || i.area === area);
  const groups = IMPACT_AREAS.filter((a) => !area || a === area).map((a) => ({
    area: a,
    items: list.filter((i) => i.area === a).sort((x, y) => Number(touches(y)) - Number(touches(x)) || y.sensitivity - x.sensitivity),
  }));
  const s = ex.scenarios.find((x) => x.pct === (dir === "sube" ? 10 : -10));
  const play = FX_PLAYBOOK[dir];
  const effectOf = (i: FxImpact) => (dir === "sube" ? i.up : i.down);
  const counts = { good: list.filter((i) => effectOf(i).effect === "good").length, bad: list.filter((i) => effectOf(i).effect === "bad").length };

  return (
    <div className="mx-auto max-w-5xl">
      <FxHeader
        active="impacto"
        title="Si el dólar sube o baja"
        description="Qué productos, servicios, sectores y ahorros se ven afectados, para bien o para mal, y qué conviene hacer."
      />
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Dirección del dólar">
        <Chip href={qs({ d: "sube" })} active={dir === "sube"}>
          Si el dólar sube
        </Chip>
        <Chip href={qs({ d: "baja" })} active={dir === "baja"}>
          Si el dólar baja
        </Chip>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <BlockCard icon={<Compass />} title={play.title}>
          <ul className="flex flex-col gap-2">
            {play.points.map((p) => (
              <li key={p} className="flex gap-2 text-[14px] leading-relaxed">
                <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />
                {p}
              </li>
            ))}
          </ul>
        </BlockCard>
        <BlockCard icon={<Lightbulb />} title={ex.has && s ? `Con tus números, si ${dir} 10 %` : FX_PLAYBOOK.nose.title}>
          {ex.has && s ? (
            <div className="flex flex-col gap-2 text-[14px] leading-relaxed">
              <p>
                Tus ahorros en dólares valen{" "}
                <strong className={s.wealthArs >= 0 ? "text-success" : "text-danger"}>
                  {s.wealthArs >= 0 ? "+" : ""}
                  {ars(s.wealthArs, { round: true })}
                </strong>{" "}
                en pesos.
              </p>
              {ex.exposure.monthlyCostsUsd > 0 ? (
                <p>
                  Tus gastos en dólares te cuestan{" "}
                  <strong className={s.costsArs > 0 ? "text-danger" : "text-success"}>
                    {s.costsArs > 0 ? "+" : ""}
                    {ars(s.costsArs, { round: true })}
                  </strong>{" "}
                  por mes.
                </p>
              ) : null}
              {ex.exposure.monthlyIncomeUsd > 0 ? (
                <p>
                  Tus ingresos en dólares rinden{" "}
                  <strong className={s.incomeArs >= 0 ? "text-success" : "text-danger"}>
                    {s.incomeArs >= 0 ? "+" : ""}
                    {ars(s.incomeArs, { round: true })}
                  </strong>{" "}
                  por mes.
                </p>
              ) : null}
              <p className="text-[13px] text-text-muted">Los ítems que te tocan por tus datos están marcados con «Te toca».</p>
            </div>
          ) : (
            <ul className="flex flex-col gap-2">
              {FX_PLAYBOOK.nose.points.map((p) => (
                <li key={p} className="flex gap-2 text-[14px] leading-relaxed">
                  <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-text-faint" />
                  {p}
                </li>
              ))}
            </ul>
          )}
        </BlockCard>
      </div>

      <div className="no-scrollbar -mx-4 mt-6 mb-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0" role="group" aria-label="Filtrar por tema">
        <Chip href={qs({ a: "" })} active={!area}>
          Todo ({FX_IMPACTS.length})
        </Chip>
        {IMPACT_AREAS.map((a) => (
          <Chip key={a} href={qs({ a })} active={area === a}>
            {IMPACT_AREA_LABEL[a]}
          </Chip>
        ))}
      </div>
      <p className="mb-4 text-[13px] text-text-muted">
        Si el dólar {dir}: {counts.good} cosas te convienen y {counts.bad} te perjudican (mirado desde alguien que cobra y gasta en pesos, salvo que diga otra
        cosa).
      </p>

      <div className="flex flex-col gap-6">
        {groups.map((g) =>
          g.items.length ? (
            <section key={g.area} aria-labelledby={`area-${g.area}`}>
              <h2 id={`area-${g.area}`} className="mb-3 font-mono text-[11px] uppercase tracking-[0.06em] text-text-muted">
                {IMPACT_AREA_LABEL[g.area]}
              </h2>
              <ul className="grid gap-3 md:grid-cols-2">
                {g.items.map((i) => {
                  const e = effectOf(i);
                  return (
                    <li key={i.key}>
                      <Card className="flex h-full flex-col gap-2 p-4">
                        <div className="flex items-start gap-3">
                          <span className="mt-0.5 text-text-muted [&>svg]:size-5" aria-hidden>
                            {ICONS[i.icon]}
                          </span>
                          <div className="flex min-w-0 flex-1 flex-col gap-1">
                            <p className="text-[15px] font-semibold leading-snug">{i.title}</p>
                            {i.who ? <p className="text-[12px] text-text-muted">{i.who}</p> : null}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone={EFFECT[e.effect].tone}>{EFFECT[e.effect].text}</Badge>
                          {touches(i) ? <Badge tone="accent">Te toca</Badge> : null}
                          <span className="text-[12px] text-text-muted">
                            {SPEED_LABEL[i.speed]} · {SENS[i.sensitivity]}
                          </span>
                        </div>
                        <p className="text-[14px] leading-relaxed">{e.text}</p>
                        <p className="mt-auto flex gap-2 rounded-[var(--radius-control)] bg-surface-2 px-3 py-2 text-[13px] leading-relaxed text-text-muted">
                          <Lightbulb className="mt-0.5 size-3.5 shrink-0 text-accent" aria-hidden />
                          <span>
                            <span className="sr-only">Qué hacer: </span>
                            {i.tip}
                          </span>
                        </p>
                      </Card>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null,
        )}
      </div>
      <FxFootnote />
    </div>
  );
}
