import { PageHeader, Tabs } from "@agencyos/ui";
import type { ReactNode } from "react";

export const TRADING_TABS = [
  { key: "panel", label: "Panel", href: "/trading" },
  { key: "terminal", label: "Terminal", href: "/trading/terminal" },
  { key: "mercados", label: "Mapa", href: "/trading/mercados" },
  { key: "forex", label: "Forex", href: "/trading/forex" },
  { key: "futuros", label: "Futuros", href: "/trading/futuros" },
  { key: "macro", label: "Macro y noticias", href: "/trading/macro" },
  { key: "regimen", label: "Régimen", href: "/trading/regimen" },
  { key: "estrategias", label: "Estrategias", href: "/trading/estrategias" },
  { key: "arena", label: "Arena", href: "/trading/arena" },
  { key: "papel", label: "Papel", href: "/trading/papel" },
  { key: "repaso", label: "Repaso", href: "/trading/repaso" },
  { key: "diario", label: "Diario", href: "/trading/diario" },
  { key: "riesgo", label: "Riesgo", href: "/trading/riesgo" },
  { key: "alertas", label: "Alertas", href: "/trading/alertas" },
  { key: "listas", label: "Listas", href: "/trading/listas" },
  { key: "academia", label: "Academia", href: "/trading/academia" },
  { key: "datos", label: "Datos", href: "/trading/datos" },
] as const;

export function TradingHeader({
  active,
  title,
  description,
  actions,
}: {
  active: (typeof TRADING_TABS)[number]["key"];
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <>
      <PageHeader eyebrow="Personal · Trading" title={title} description={description} accent="#3B6E8F" actions={actions} />
      <Tabs items={[...TRADING_TABS]} active={active} />
    </>
  );
}
