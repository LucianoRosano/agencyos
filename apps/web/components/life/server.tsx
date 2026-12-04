import "server-only";
import { can, LIFE_AREA_COLORS, type LifeArea, LP, label } from "@agencyos/core";
import { EntityChip, PageHeader, Tabs } from "@agencyos/ui";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { requireCtx } from "@/lib/session";

/** Vida es personal: solo la ve el dueño del espacio. */
export async function lifeCtx() {
  const ctx = await requireCtx();
  if (!can(ctx, "read", "life")) redirect("/hoy");
  return ctx;
}

export const LIFE_TABS = [
  { key: "resumen", label: "Resumen", href: "/vida" },
  { key: "habitos", label: "Hábitos", href: "/vida/habitos" },
  { key: "metas", label: "Metas", href: "/vida/metas" },
  { key: "personas", label: "Personas", href: "/vida/personas" },
  { key: "papeles", label: "Papeles", href: "/vida/papeles" },
  { key: "presupuesto", label: "Presupuesto", href: "/vida/presupuesto" },
] as const;

export const LIFE_ACCENT = "#B5566B";

export function LifeHeader({
  active,
  title,
  description,
  actions,
}: {
  active: (typeof LIFE_TABS)[number]["key"];
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <>
      <PageHeader eyebrow="Personal · Vida" title={title} description={description} accent={LIFE_ACCENT} actions={actions} />
      <Tabs items={[...LIFE_TABS]} active={active} />
    </>
  );
}

export function AreaChip({ area }: { area: string }) {
  return <EntityChip color={LIFE_AREA_COLORS[area as LifeArea] ?? "#5F574D"}>{label(LP.lifeArea, area)}</EntityChip>;
}

/** Días que faltan, en palabras. */
export function inDaysText(n: number) {
  if (n < -1) return `Venció hace ${-n} días`;
  if (n === -1) return "Venció ayer";
  if (n === 0) return "Hoy";
  if (n === 1) return "Mañana";
  return `En ${n} días`;
}
