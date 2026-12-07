/**
 * Riesgos e incidentes (docs/21 §2): matriz probabilidad × impacto 5 × 5, niveles, y métricas de incidentes.
 */

export const RISK_CATEGORIES = ["financiero", "operativo", "legal", "tecnologico", "comercial", "reputacional", "personal"] as const;
export type RiskCategory = (typeof RISK_CATEGORIES)[number];
export const RISK_CATEGORY_LABEL: Record<RiskCategory, string> = {
  financiero: "Financiero",
  operativo: "Operativo",
  legal: "Legal y normativo",
  tecnologico: "Tecnológico",
  comercial: "Comercial",
  reputacional: "Reputación",
  personal: "Personal",
};

export const RISK_STATUSES = ["abierto", "mitigando", "aceptado", "cerrado"] as const;
export type RiskStatus = (typeof RISK_STATUSES)[number];
export const RISK_STATUS_LABEL: Record<RiskStatus, string> = {
  abierto: "Abierto",
  mitigando: "Mitigando",
  aceptado: "Aceptado",
  cerrado: "Cerrado",
};

export const PROBABILITY_LABEL: Record<number, string> = { 1: "Muy baja", 2: "Baja", 3: "Media", 4: "Alta", 5: "Casi segura" };
export const IMPACT_LABEL: Record<number, string> = { 1: "Mínimo", 2: "Menor", 3: "Moderado", 4: "Grave", 5: "Crítico" };

export type RiskLevel = "bajo" | "medio" | "alto" | "critico";
export const RISK_LEVEL_LABEL: Record<RiskLevel, string> = { bajo: "Bajo", medio: "Medio", alto: "Alto", critico: "Crítico" };

const clamp15 = (x: number) => Math.max(1, Math.min(5, Math.round(x)));

export function riskScore(probability: number, impact: number): number {
  return clamp15(probability) * clamp15(impact);
}

export function riskLevel(score: number): RiskLevel {
  if (score >= 15) return "critico";
  if (score >= 10) return "alto";
  if (score >= 5) return "medio";
  return "bajo";
}

/** Matriz 5 × 5: `cells[impacto-1][probabilidad-1]` = cantidad de riesgos en esa celda. */
export function riskMatrix(risks: { probability: number; impact: number }[]): number[][] {
  const cells = Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => 0));
  for (const r of risks) {
    const row = cells[clamp15(r.impact) - 1] as number[];
    row[clamp15(r.probability) - 1] = (row[clamp15(r.probability) - 1] as number) + 1;
  }
  return cells;
}

export const INCIDENT_SEVERITIES = ["baja", "media", "alta", "critica"] as const;
export type IncidentSeverity = (typeof INCIDENT_SEVERITIES)[number];
export const INCIDENT_SEVERITY_LABEL: Record<IncidentSeverity, string> = { baja: "Baja", media: "Media", alta: "Alta", critica: "Crítica" };
export const SEVERITY_RANK: Record<IncidentSeverity, number> = { baja: 1, media: 2, alta: 3, critica: 4 };

export const INCIDENT_STATUSES = ["abierto", "investigando", "mitigado", "resuelto"] as const;
export type IncidentStatus = (typeof INCIDENT_STATUSES)[number];
export const INCIDENT_STATUS_LABEL: Record<IncidentStatus, string> = {
  abierto: "Abierto",
  investigando: "Investigando",
  mitigado: "Mitigado",
  resuelto: "Resuelto",
};

/** Tiempo medio de resolución en horas (solo incidentes resueltos). */
export function mttrHours(incidents: { openedAt: Date; resolvedAt: Date | null }[]): number | null {
  const done = incidents.filter((i) => i.resolvedAt);
  if (!done.length) return null;
  const total = done.reduce((s, i) => s + ((i.resolvedAt as Date).getTime() - i.openedAt.getTime()), 0);
  return total / done.length / 3_600_000;
}
