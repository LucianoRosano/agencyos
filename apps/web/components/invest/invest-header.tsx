import { PageHeader, Tabs } from "@agencyos/ui";
import type { ReactNode } from "react";

export const INVEST_TABS = [
  { key: "resumen", label: "Cartera", href: "/inversiones" },
  { key: "mercado", label: "Mercado", href: "/inversiones/mercado" },
  { key: "analisis", label: "Análisis", href: "/inversiones/analisis" },
  { key: "operaciones", label: "Operaciones", href: "/inversiones/operaciones" },
  { key: "diario", label: "Diario y riesgo", href: "/inversiones/diario" },
  { key: "estudiar", label: "Estudiar", href: "/inversiones/estudiar" },
  { key: "comite", label: "Comité", href: "/inversiones/comite" },
  { key: "estrategias", label: "Estrategias", href: "/inversiones/estrategias" },
  { key: "simulador", label: "Simulador", href: "/inversiones/simulador" },
  { key: "rentas", label: "Vivir de rentas", href: "/inversiones/rentas" },
  { key: "informe", label: "Informe anual", href: "/inversiones/informe" },
] as const;

export function InvestHeader({
  active,
  title,
  description,
  actions,
}: {
  active: (typeof INVEST_TABS)[number]["key"];
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <>
      <PageHeader eyebrow="Personal · Inversiones" title={title} description={description} accent="#4F7A52" actions={actions} />
      <Tabs items={[...INVEST_TABS]} active={active} />
    </>
  );
}
