import { PURCHASE_ORDER_STATUS_LABEL, type PurchaseOrderStatus } from "@agencyos/core/procurement";
import {
  INCIDENT_SEVERITY_LABEL,
  INCIDENT_STATUS_LABEL,
  type IncidentSeverity,
  type IncidentStatus,
  RISK_LEVEL_LABEL,
  type RiskLevel,
} from "@agencyos/core/risk";
import { OBJECTIVE_STATUS_LABEL, type ObjectiveStatus, STEP_STATUS_LABEL, type StepStatus } from "@agencyos/modules/objectives/plan";
import { Badge } from "@agencyos/ui";

/** Insignias de estado del ecosistema 3.0 (sin JS de cliente). */

type Tone = "neutral" | "accent" | "info" | "success" | "warning" | "danger";

const OBJECTIVE_TONE: Record<ObjectiveStatus, Tone> = {
  draft: "info",
  active: "accent",
  paused: "warning",
  done: "success",
  cancelled: "neutral",
  failed: "danger",
};
export function ObjectiveStatusBadge({ status }: { status: string }) {
  const s = status as ObjectiveStatus;
  return <Badge tone={OBJECTIVE_TONE[s] ?? "neutral"}>{OBJECTIVE_STATUS_LABEL[s] ?? status}</Badge>;
}

const STEP_TONE: Record<StepStatus, Tone> = {
  pending: "neutral",
  running: "info",
  done: "success",
  failed: "danger",
  skipped: "neutral",
  waiting_approval: "warning",
  waiting_human: "info",
};
export function StepStatusBadge({ status }: { status: string }) {
  const s = status as StepStatus;
  return <Badge tone={STEP_TONE[s] ?? "neutral"}>{STEP_STATUS_LABEL[s] ?? status}</Badge>;
}

const LEVEL_TONE: Record<RiskLevel, Tone> = { bajo: "success", medio: "info", alto: "warning", critico: "danger" };
export function RiskLevelBadge({ level }: { level: string }) {
  const l = level as RiskLevel;
  return <Badge tone={LEVEL_TONE[l] ?? "neutral"}>{RISK_LEVEL_LABEL[l] ?? level}</Badge>;
}

const SEVERITY_TONE: Record<IncidentSeverity, Tone> = { baja: "neutral", media: "info", alta: "warning", critica: "danger" };
export function SeverityBadge({ severity }: { severity: string }) {
  const s = severity as IncidentSeverity;
  return <Badge tone={SEVERITY_TONE[s] ?? "neutral"}>{INCIDENT_SEVERITY_LABEL[s] ?? severity}</Badge>;
}

const INCIDENT_TONE: Record<IncidentStatus, Tone> = { abierto: "danger", investigando: "warning", mitigado: "info", resuelto: "success" };
export function IncidentStatusBadge({ status }: { status: string }) {
  const s = status as IncidentStatus;
  return <Badge tone={INCIDENT_TONE[s] ?? "neutral"}>{INCIDENT_STATUS_LABEL[s] ?? status}</Badge>;
}

const PO_TONE: Record<PurchaseOrderStatus, Tone> = {
  borrador: "neutral",
  aprobada: "info",
  enviada: "accent",
  recibida_parcial: "warning",
  recibida: "success",
  cancelada: "neutral",
};
export function PurchaseOrderBadge({ status }: { status: string }) {
  const s = status as PurchaseOrderStatus;
  return <Badge tone={PO_TONE[s] ?? "neutral"}>{PURCHASE_ORDER_STATUS_LABEL[s] ?? status}</Badge>;
}
