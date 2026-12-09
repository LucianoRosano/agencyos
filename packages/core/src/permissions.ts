import type { Ctx } from "./context";
import { forbidden } from "./errors";

export type Resource =
  | "workspace"
  | "space"
  | "inbox"
  | "project"
  | "task"
  | "crm"
  | "fiscal"
  | "quote"
  | "service"
  | "finance"
  | "note"
  | "study"
  | "settings"
  | "audit"
  | "mcp_token"
  | "approval"
  | "tag"
  | "link"
  | "comment"
  | "reminder"
  | "export"
  /** Cobros y movimientos vinculados a un proyecto (lectura desde la ficha del proyecto). */
  | "project_finance"
  /** Ficha del cliente de un proyecto (lectura desde la ficha del proyecto). */
  | "project_crm"
  /** Cargar la tarifa al registrar horas. */
  | "time_rate"
  /** Sistema operativo de desarrollo: skills y objetivos del agente (dueño y admin; el agente por MCP con «work:goals»). */
  | "agent"
  /** Inversiones personales (cripto, acciones, ETFs, bonos…): solo el dueño. */
  | "investment"
  /** Vida (hábitos, metas, personas, rueda, papeles y presupuesto personal): solo el dueño. */
  | "life"
  /** Salud (sueño, actividad, entrenamientos, turnos): solo el dueño; separado de Vida, con su propio alcance MCP. */
  | "health"
  /** «¿Conviene?»: evaluaciones de ventas, compras, cuotas y negocios (dueño y admin). */
  | "evaluation"
  /** Divisas: dólares, monedas, qué conviene y alertas (dueño y admin; datos públicos más tu exposición). */
  | "fx"
  /** Central de inteligencia: misiones, memoria, oportunidades, informes, negocios propios, inteligencia e investigaciones (dueño y admin). */
  | "agency"
  /** Trading (terminal, estrategias, simulación, diario y riesgo): solo el dueño. Nunca opera con dinero real. */
  | "trading";
export type Action = "read" | "create" | "update" | "delete" | "manage";

/** Mapa de alcances MCP → permisos (docs/14 §3). */
const SCOPE_GRANTS: Record<string, [Resource, Action[]][]> = {
  "read:all": [
    ["space", ["read"]],
    ["inbox", ["read"]],
    ["project", ["read"]],
    ["task", ["read"]],
    ["crm", ["read"]],
    ["quote", ["read"]],
    ["service", ["read"]],
    ["finance", ["read"]],
    ["note", ["read"]],
    ["study", ["read"]],
    ["tag", ["read"]],
    ["link", ["read"]],
    ["comment", ["read"]],
    ["reminder", ["read"]],
    ["approval", ["read"]],
    ["project_finance", ["read"]],
    ["project_crm", ["read"]],
    ["evaluation", ["read"]],
    ["fx", ["read"]],
  ],
  "write:inbox": [["inbox", ["create"]]],
  "write:tasks": [["task", ["create", "update"]]],
  "write:notes": [
    ["note", ["create", "update"]],
    ["link", ["create"]],
  ],
  "write:decisions": [["project", ["update"]]],
  "write:crm": [["crm", ["create", "update"]]],
  "write:finance": [["finance", ["create"]]],
  "propose:*": [["approval", ["create"]]],
  "write:comments": [["comment", ["create"]]],
  /** Ejecutar objetivos: leer, proponer el plan, avanzar pasos y terminar (aprobar y revisar es siempre humano). */
  "work:goals": [["agent", ["read", "update"]]],
  /** Ver la cartera de inversiones (fuera de «read:all»: es información personal). */
  "read:investments": [["investment", ["read"]]],
  /** Ver hábitos, metas, cumpleaños y papeles (fuera de «read:all»: es información personal). */
  "read:life": [["life", ["read"]]],
  /** Registrar hábitos y avances de metas desde Claude. */
  "write:life": [["life", ["update"]]],
  /** Ver salud (sueño, actividad, entrenamientos, controles): fuera de «read:all» y de «read:life». Nunca por defecto. */
  "read:health": [["health", ["read"]]],
  /** Ver la Central: departamentos, misiones, memoria (no personal), oportunidades, negocios, inteligencia e informes. */
  "read:agency": [["agency", ["read"]]],
  /** Pedirle cosas a la Central (misiones con motores, sin gastar en IA), guardar memoria y oportunidades. */
  "write:agency": [["agency", ["create", "update"]]],
  /** Ver trading: mercados, estrategias, pruebas, operaciones simuladas, diario y riesgo (solo lectura, fuera de «read:all»). */
  "read:trading": [["trading", ["read"]]],
};

/**
 * Colaborador (`member`): proyectos (leer y trabajar; no crear, borrar ni administrar), tareas, comentarios y etiquetas.
 * Sin CRM, presupuestos, finanzas, notas, facultad, bandeja, configuración, auditoría, exportación, IA ni MCP.
 */
const MEMBER_GRANTS: Partial<Record<Resource, Action[]>> = {
  space: ["read"],
  project: ["read", "update"],
  task: ["read", "create", "update", "delete"],
  comment: ["read", "create", "delete"],
  tag: ["read", "create"],
};

/**
 * Permisos extra de un colaborador (Configuración → Usuarios). Se guardan en user_preference
 * (`grants:<workspaceId>`) y llegan en `ctx.grants`. Siguen acotados a sus proyectos asignados:
 * los casos de uso que los habilitan verifican además assertProjectAccess.
 */
export const MEMBER_GRANT_KEYS = ["project_finance", "project_crm", "time_rate"] as const;
export type MemberGrant = (typeof MEMBER_GRANT_KEYS)[number];
const MEMBER_GRANT_PERMS: Record<MemberGrant, [Resource, Action[]]> = {
  project_finance: ["project_finance", ["read"]],
  project_crm: ["project_crm", ["read"]],
  time_rate: ["time_rate", ["read", "create", "update"]],
};
export const isMemberGrant = (g: string): g is MemberGrant => (MEMBER_GRANT_KEYS as readonly string[]).includes(g);

function memberCan(ctx: Ctx, action: Action, resource: Resource): boolean {
  if (MEMBER_GRANTS[resource]?.includes(action)) return true;
  return (ctx.grants ?? []).some((g) => {
    if (!isMemberGrant(g)) return false;
    const [r, acts] = MEMBER_GRANT_PERMS[g];
    return r === resource && acts.includes(action);
  });
}

export const MCP_SCOPES = Object.keys(SCOPE_GRANTS);
export const DEFAULT_MCP_SCOPES = ["read:all", "write:inbox", "write:tasks", "write:notes", "write:decisions", "propose:*", "work:goals", "read:agency"];

export function can(ctx: Ctx, action: Action, resource: Resource): boolean {
  if (ctx.actor.type === "agent") {
    const scopes = ctx.scopes ?? [];
    const scopeOk = scopes.some((s) => SCOPE_GRANTS[s]?.some(([r, acts]) => r === resource && acts.includes(action)));
    // El token nunca puede más que el rol de la persona que lo creó.
    return scopeOk && can({ ...ctx, actor: { ...ctx.actor, type: "user" }, scopes: undefined }, action, resource);
  }
  if (ctx.actor.type === "system") return true;
  switch (ctx.role) {
    case "owner":
      return true;
    case "admin":
      // Las inversiones, la vida personal y la salud son del dueño: un administrador de la agencia no las ve.
      return (
        !(resource === "workspace" && action === "delete") &&
        resource !== "investment" &&
        resource !== "life" &&
        resource !== "health" &&
        resource !== "trading"
      );
    case "member":
      // Colaborador (docs/08 §2, M15): solo sus proyectos asignados y lo que cuelga de ellos.
      // El alcance por proyecto lo aplican projectScope/assertProjectAccess (modules/shared/db).
      // Permisos extra (ctx.grants) habilitan lecturas puntuales, siempre dentro de sus proyectos.
      return memberCan(ctx, action, resource);
    case "client":
      // El cliente nunca usa la app interna: el portal tiene sus propios casos de uso (modules/portal).
      return false;
    default:
      return false;
  }
}

export function assertCan(ctx: Ctx, action: Action, resource: Resource): void {
  if (!can(ctx, action, resource)) {
    throw forbidden(
      ctx.actor.type === "agent" ? `El token no tiene alcance para ${action} en ${resource}. Usá proponer_cambio para pedir aprobación.` : undefined,
    );
  }
}
