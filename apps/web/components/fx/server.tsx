import "server-only";
import { can, formatDate, type Insight } from "@agencyos/core";
import type { DollarCard as DollarCardData } from "@agencyos/modules/fx/queries";
import { Card, PageHeader, Sparkline, Tabs } from "@agencyos/ui";
import { CircleAlert, CircleCheck, Info, TrendingDown, TrendingUp } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { requireCtx } from "@/lib/session";
import { arrow, ars, pct } from "./format";

/** Divisas: dueño y administradores (los colaboradores no la ven). */
export async function fxCtx() {
  const ctx = await requireCtx();
  if (!can(ctx, "read", "fx")) redirect("/hoy");
  return ctx;
}

export const FX_ACCENT = "#2F7D6B";

export const FX_TABS = [
  { key: "resumen", label: "Resumen", href: "/divisas" },
  { key: "dolares", label: "Dólares", href: "/divisas/dolares" },
  { key: "monedas", label: "Monedas", href: "/divisas/monedas" },
  { key: "impacto", label: "Si sube o baja", href: "/divisas/impacto" },
  { key: "calculadora", label: "Calculadora", href: "/divisas/calculadora" },
  { key: "alertas", label: "Alertas", href: "/divisas/alertas" },
] as const;

export function FxHeader({
  active,
  title,
  description,
  actions,
}: {
  active: (typeof FX_TABS)[number]["key"];
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <>
      <PageHeader eyebrow="Personal · Divisas" title={title} description={description} accent={FX_ACCENT} actions={actions} />
      <Tabs items={[...FX_TABS]} active={active} />
    </>
  );
}

/** Variación con flecha (el dólar que sube no es «bueno» ni «malo»: depende de quién mire). */
export function Move({ v, label }: { v: number | null | undefined; label?: string }) {
  if (v === null || v === undefined) return <span className="text-text-faint">—</span>;
  return (
    <span className="whitespace-nowrap font-mono tabular-nums">
      <span aria-hidden className={v > 0.005 ? "text-warning" : v < -0.005 ? "text-info-text" : "text-text-faint"}>
        {arrow(v)}
      </span>{" "}
      {pct(v, { sign: true })}
      {label ? <span className="sr-only"> {label}</span> : null}
    </span>
  );
}

/** La mini línea arranca en cero: se resta el mínimo para que se vea el movimiento y no una raya. */
export const relative = (values: number[]) => {
  const lo = Math.min(...values);
  return values.map((v) => v - lo);
};

/** Tarjeta de un dólar: venta, compra, variación del día y brecha con el oficial. */
export function DollarCard({ c }: { c: DollarCardData }) {
  const gapLabel = c.key === "tarjeta" ? "sobre el oficial" : "brecha";
  return (
    <Link
      href={`/divisas/dolar/${c.slug}`}
      className="group flex min-w-0 flex-col gap-2 rounded-[var(--radius-card)] border border-border bg-surface p-4 transition-colors hover:border-border-strong focus-visible:outline-2 focus-visible:outline-accent"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-text-muted">Dólar {c.name}</p>
        <span className="text-[12px]">
          <Move v={c.changes.d1} label="en el día" />
        </span>
      </div>
      <p className="text-[24px] font-semibold leading-none tabular-nums md:text-[26px]">{ars(c.sell)}</p>
      <p className="flex flex-wrap gap-x-3 text-[12px] text-text-muted">
        <span>Compra {ars(c.buy)}</span>
        {c.gap !== null ? (
          <span>
            {gapLabel} {pct(c.gap, { sign: true })}
          </span>
        ) : null}
      </p>
      {c.spark.length > 5 ? (
        <Sparkline values={relative(c.spark)} className="h-8 w-full" color={c.key === "blue" ? "var(--accent-2)" : "var(--accent)"} />
      ) : null}
    </Link>
  );
}

const INSIGHT_ICON: Record<Insight["tone"], ReactNode> = {
  up: <TrendingUp className="size-4 text-warning" aria-hidden />,
  down: <TrendingDown className="size-4 text-info-text" aria-hidden />,
  neutral: <Info className="size-4 text-text-muted" aria-hidden />,
  good: <CircleCheck className="size-4 text-success" aria-hidden />,
  warn: <CircleAlert className="size-4 text-warning" aria-hidden />,
};

/** Lectura del momento: qué pasa y por qué importa (con el «por qué» desplegable). */
export function InsightList({ items }: { items: Insight[] }) {
  return (
    <ul className="flex flex-col divide-y divide-border">
      {items.map((i) => (
        <li key={i.key} className="flex gap-3 py-3 first:pt-0 last:pb-0">
          <span className="mt-0.5 shrink-0">{INSIGHT_ICON[i.tone]}</span>
          <div className="flex min-w-0 flex-col gap-1">
            <p className="text-[15px] font-medium leading-snug">{i.title}</p>
            <p className="text-[14px] text-text-muted">{i.body}</p>
            <details className="group text-[13px]">
              <summary className="inline-flex min-h-11 cursor-pointer items-center text-accent hover:underline md:min-h-0">¿Por qué importa?</summary>
              <p className="mt-1 leading-relaxed text-text-muted">{i.why}</p>
            </details>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function Stat({ title, children, hint }: { title: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <Card className="flex min-w-0 flex-col gap-1.5 p-4">
      <p className="font-mono text-[11px] uppercase tracking-[0.04em] text-text-muted">{title}</p>
      <div className="break-words text-[18px] font-semibold leading-snug tabular-nums md:text-[22px]">{children}</div>
      {hint ? <div className="text-[12px] text-text-muted">{hint}</div> : null}
    </Card>
  );
}

/** Pie con las fuentes y la advertencia (siempre visible donde hay números o ideas). */
export function FxFootnote({ updatedAt, day }: { updatedAt?: Date | null; day?: string | null }) {
  return (
    <p className="mt-6 text-[12px] leading-relaxed text-text-faint">
      {updatedAt || day ? `Cotizaciones del ${updatedAt ? formatDate(updatedAt) : formatDate(day ?? null)}. ` : ""}
      Fuentes públicas y gratuitas: DolarAPI y argentinadatos (dólares, inflación del INDEC, riesgo país y plazo fijo) y el Banco Central Europeo (monedas del
      mundo). Es información para entender y decidir mejor, no una recomendación de inversión: cada situación es distinta.
    </p>
  );
}

export function Chip({ href, active, children }: { href: string; active?: boolean; children: ReactNode }) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={active ? "page" : undefined}
      className={`inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-full border px-3 text-[13px] md:min-h-8 ${
        active ? "border-accent bg-accent-soft text-accent" : "border-border bg-surface text-text hover:border-border-strong"
      }`}
    >
      {children}
    </Link>
  );
}
