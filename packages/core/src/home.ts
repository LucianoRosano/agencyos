import { diffDays } from "./dates";

/** Hogar y proyectos DIY (docs/22 fase 7): inventario con garantías, mantenimiento, reparaciones y proyectos propios. */

export const HOME_ITEM_KINDS = ["appliance", "device", "furniture", "tool", "vehicle", "other"] as const;
export type HomeItemKind = (typeof HOME_ITEM_KINDS)[number];
export const HOME_ITEM_KIND_LABEL: Record<HomeItemKind, string> = {
  appliance: "Electrodoméstico",
  device: "Dispositivo",
  furniture: "Mueble",
  tool: "Herramienta",
  vehicle: "Vehículo",
  other: "Otro",
};

export const REPAIR_STATUS = ["open", "waiting", "done"] as const;
export const REPAIR_STATUS_LABEL = { open: "Por arreglar", waiting: "Esperando (técnico, repuesto)", done: "Arreglado" } as const;

export const DIY_KINDS = ["electronics", "woodwork", "home", "software", "other"] as const;
export type DiyKind = (typeof DIY_KINDS)[number];
export const DIY_KIND_LABEL: Record<DiyKind, string> = {
  electronics: "Electrónica",
  woodwork: "Carpintería",
  home: "Casa",
  software: "Software",
  other: "Otro",
};
export const DIY_STATUS = ["idea", "planning", "building", "paused", "done"] as const;
export type DiyStatus = (typeof DIY_STATUS)[number];
export const DIY_STATUS_LABEL: Record<DiyStatus, string> = {
  idea: "Idea",
  planning: "Planificando",
  building: "Armando",
  paused: "En pausa",
  done: "Terminado",
};
export const DIY_LOG_KINDS = ["progress", "problem", "solution", "note"] as const;
export type DiyLogKind = (typeof DIY_LOG_KINDS)[number];
export const DIY_LOG_LABEL: Record<DiyLogKind, string> = { progress: "Avance", problem: "Problema", solution: "Solución", note: "Nota" };

export type WarrantyStatus = { status: "none" | "active" | "expiring" | "expired"; days: number | null; text: string };

/** Garantía: vigente, por vencer (60 días o menos) o vencida. */
export function warrantyStatus(until: string | null, today: string): WarrantyStatus {
  if (!until) return { status: "none", days: null, text: "Sin garantía anotada" };
  const d = diffDays(until, today);
  if (d < 0) return { status: "expired", days: d, text: `Garantía vencida hace ${-d} ${d === -1 ? "día" : "días"}` };
  if (d <= 60) return { status: "expiring", days: d, text: d === 0 ? "La garantía vence hoy" : `La garantía vence en ${d} ${d === 1 ? "día" : "días"}` };
  return { status: "active", days: d, text: "Con garantía" };
}

export type DueStatus = { status: "overdue" | "soon" | "ok" | "none"; days: number | null; text: string };

/** Mantenimiento: atrasado, en 14 días o menos, o al día. */
export function dueStatus(next: string | null, today: string): DueStatus {
  if (!next) return { status: "none", days: null, text: "Sin fecha" };
  const d = diffDays(next, today);
  if (d < 0) return { status: "overdue", days: d, text: `Atrasado ${-d} ${d === -1 ? "día" : "días"}` };
  if (d <= 14) return { status: "soon", days: d, text: d === 0 ? "Toca hoy" : `En ${d} ${d === 1 ? "día" : "días"}` };
  return { status: "ok", days: d, text: `En ${d} días` };
}

export type DiyComponent = { id: string; name: string; qty: number; price: string | null; have: boolean; link: string | null };
export type DiyTool = { id: string; name: string; have: boolean };

/** Presupuesto de un proyecto: lo que cuesta todo, lo que falta comprar y cuánto, contra el presupuesto que pusiste. */
export function diyBudget(components: DiyComponent[], budget: number | null) {
  const cost = (c: DiyComponent) => (c.price ? Number(c.price) * c.qty : 0);
  const total = components.reduce((s, c) => s + cost(c), 0);
  const missing = components.filter((c) => !c.have);
  const missingCost = missing.reduce((s, c) => s + cost(c), 0);
  const unpriced = components.filter((c) => !c.price).length;
  return {
    total: Math.round(total * 100) / 100,
    missingCost: Math.round(missingCost * 100) / 100,
    missingCount: missing.length,
    unpriced,
    over: budget !== null && total > budget ? Math.round((total - budget) * 100) / 100 : 0,
  };
}

/** Lista de compras de un proyecto: lo que falta, con cantidad y precio, lista para copiar. */
export function shoppingList(components: DiyComponent[], tools: DiyTool[]) {
  const lines = [
    ...components
      .filter((c) => !c.have)
      .map((c) => `- ${c.qty > 1 ? `${c.qty} × ` : ""}${c.name}${c.price ? ` ($ ${Number(c.price).toLocaleString("es-AR")} c/u)` : ""}`),
    ...tools.filter((t) => !t.have).map((t) => `- ${t.name} (herramienta)`),
  ];
  return lines.join("\n");
}

/** Parsea líneas «2 × Resistencia 220Ω — 50» o «Arduino Nano - 12000» en componentes. */
export function parseComponentLines(text: string, newId: () => string): DiyComponent[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 100)
    .map((l) => {
      let rest = l;
      let qty = 1;
      const q = /^(\d{1,4})\s*(?:x|×|\*)\s+/i.exec(rest);
      if (q) {
        qty = Math.max(1, Number(q[1]));
        rest = rest.slice(q[0].length);
      }
      let price: string | null = null;
      const p = /\s+[—–-]\s*\$?\s*([\d.,]+)\s*$/.exec(rest);
      if (p) {
        const raw = (p[1] as string).replace(/\./g, "").replace(",", ".");
        if (Number.isFinite(Number(raw)) && Number(raw) >= 0) {
          price = String(Number(raw));
          rest = rest.slice(0, p.index);
        }
      }
      return { id: newId(), name: rest.slice(0, 160), qty, price, have: false, link: null };
    });
}
