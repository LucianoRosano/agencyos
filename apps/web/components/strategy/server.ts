import "server-only";
import { STYLE_HINT, STYLE_LABEL } from "@agencyos/core/strategy";
import { RISK_HINT, RISK_LABEL } from "@agencyos/core/strategy-lab";
import { STRATEGY_UNIVERSE } from "@agencyos/modules/strategy/data";
import type { Universe } from "./search-form";

/** El universo para elegir, agrupado por mercado (para los `<optgroup>`). */
export function universeGroups(extra?: { key: string; label: string } | null): Universe {
  const groups: Universe = [];
  for (const u of STRATEGY_UNIVERSE) {
    let g = groups.find((x) => x.group === u.group);
    if (!g) {
      g = { group: u.group, items: [] };
      groups.push(g);
    }
    g.items.push({ key: u.key, label: u.label });
  }
  if (extra && !STRATEGY_UNIVERSE.some((u) => u.key === extra.key)) groups.unshift({ group: "Elegido", items: [extra] });
  return groups;
}

export const styleChoices = (["cualquiera", "tendencia", "rebote", "ruptura"] as const).map((k) => ({ value: k, label: STYLE_LABEL[k], hint: STYLE_HINT[k] }));
export const riskChoices = (["baja", "media", "alta"] as const).map((k) => ({ value: k, label: RISK_LABEL[k], hint: RISK_HINT[k] }));

export const labHref = {
  home: "/inversiones/estrategias",
  search: "/inversiones/estrategias/buscar",
  build: "/inversiones/estrategias/armar",
  test: (p: { s: string; u?: string; c?: number | string; plantilla?: string; r?: unknown; fromSearch?: boolean }) => {
    const q = new URLSearchParams({ s: p.s });
    if (p.u && p.u !== "USD") q.set("u", p.u);
    if (p.c !== undefined && p.c !== "") q.set("c", String(p.c).replace(".", ","));
    if (p.plantilla) q.set("plantilla", p.plantilla);
    else if (p.r) q.set("r", JSON.stringify(p.r));
    if (p.fromSearch) q.set("origen", "busqueda");
    return `/inversiones/estrategias/probar?${q}`;
  },
};
