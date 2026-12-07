/**
 * Política única de autonomía (docs/21 §2). Dice qué puede hacer un agente o un proceso según su nivel y qué
 * necesita siempre a una persona. Los servicios de objetivos, misiones y monitoreo la consultan antes de actuar.
 *
 * Niveles: 1 Lectura · 2 Planificación · 3 Ejecución controlada (reversible) · 4 Automatización programada
 * (procesos ya aprobados, con límites) · 5 Aprobación humana (operaciones sensibles: siempre pasan por una persona).
 */

export const AUTONOMY_LEVELS = [1, 2, 3, 4, 5] as const;
export type AutonomyLevel = (typeof AUTONOMY_LEVELS)[number];

export const AUTONOMY_LEVEL_LABEL: Record<AutonomyLevel, string> = {
  1: "Lectura",
  2: "Planificación",
  3: "Ejecución controlada",
  4: "Automatización programada",
  5: "Aprobación humana",
};

export const AUTONOMY_LEVEL_HINT: Record<AutonomyLevel, string> = {
  1: "Consulta y analiza. No cambia nada.",
  2: "Arma planes, propuestas y tareas para que las revises.",
  3: "Hace cambios internos y reversibles que ya autorizaste.",
  4: "Corre procesos programados que aprobaste, con topes de frecuencia y costo.",
  5: "Lo sensible (enviar afuera, dinero, borrar, permisos) siempre lo decide una persona.",
};

export const AUTONOMY_ACTIONS = [
  "read",
  "analyze",
  "plan",
  "create_task",
  "create_record",
  "update_record",
  "schedule",
  "external_send",
  "financial",
  "irreversible",
  "permissions",
] as const;
export type AutonomyAction = (typeof AUTONOMY_ACTIONS)[number];

export const AUTONOMY_ACTION_LABEL: Record<AutonomyAction, string> = {
  read: "Consultar datos",
  analyze: "Analizar y calcular",
  plan: "Armar un plan",
  create_task: "Crear tareas",
  create_record: "Crear registros internos",
  update_record: "Cambiar registros internos",
  schedule: "Programar un proceso",
  external_send: "Enviar algo afuera (emails, mensajes, publicaciones)",
  financial: "Mover dinero, comprar o vender",
  irreversible: "Borrar o hacer algo sin vuelta atrás",
  permissions: "Cambiar permisos o controles de seguridad",
};

/** Nivel mínimo que debe tener quien actúa para hacerlo solo. `null` = nunca solo. */
const MIN_LEVEL: Record<AutonomyAction, AutonomyLevel | null> = {
  read: 1,
  analyze: 1,
  plan: 2,
  create_task: 2,
  create_record: 3,
  update_record: 3,
  schedule: 4,
  external_send: null,
  financial: null,
  irreversible: null,
  permissions: null,
};

/** Acciones que, con aprobación humana explícita, se pueden registrar. Cambiar permisos nunca la hace un agente. */
const APPROVABLE = new Set<AutonomyAction>(["create_record", "update_record", "schedule", "external_send", "irreversible", "financial"]);

export type AutonomyDecision = { allowed: boolean; needsApproval: boolean; reason: string };

/**
 * ¿Puede actuar solo alguien con este nivel? Si no, ¿se puede pedir aprobación? Las acciones de dinero se aprueban
 * para **registrarse** (una orden de compra, un plan), nunca para ejecutarse: AGENCYOS no transfiere ni opera.
 */
export function autonomyDecision(level: number, action: AutonomyAction): AutonomyDecision {
  if (action === "permissions") {
    return { allowed: false, needsApproval: false, reason: "Los permisos y controles de seguridad solo los cambia una persona desde Configuración." };
  }
  const min = MIN_LEVEL[action];
  if (min !== null && level >= min) return { allowed: true, needsApproval: false, reason: `Permitido con nivel ${min} o más.` };
  if (APPROVABLE.has(action)) {
    return {
      allowed: false,
      needsApproval: true,
      reason:
        min === null
          ? `«${AUTONOMY_ACTION_LABEL[action]}» siempre necesita tu aprobación.`
          : `Necesita nivel ${min}; con nivel ${level} queda para que lo apruebes.`,
    };
  }
  return { allowed: false, needsApproval: false, reason: `Necesita nivel ${min ?? 5}; con nivel ${level} no se hace.` };
}

/** Topes que ninguna ejecución automática puede pasar (objetivos, monitoreo, workflows). */
export const EXECUTION_LIMITS = {
  /** Pasos que un objetivo ejecuta como máximo por corrida automática. */
  stepsPerRun: 3,
  /** Replanificaciones de un objetivo antes de pedir que lo revises. */
  maxReplans: 5,
  /** Iteraciones totales de un objetivo (pasos ejecutados) antes de frenarse solo. */
  maxIterations: 60,
} as const;
