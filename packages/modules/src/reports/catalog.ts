/**
 * Catálogo de informes para imprimir (Informes). Puro: lo usan la pantalla y la ruta del PDF.
 * `period`: «range» = elegís desde/hasta (por defecto, este mes); «week» = una semana desde el día elegido; «none» = foto de hoy.
 */
import { addDays, addMonths, type Ctx, can, endOfMonth, formatDate, monthName, startOfMonth, todayAR } from "@agencyos/core";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export type ReportGroup = "Dinero" | "Trabajo" | "Clientes" | "Personal" | "Pensar";
export type ReportKey =
  | "ventas"
  | "compras"
  | "presupuestos"
  | "clientes"
  | "proyectos"
  | "tareas"
  | "agenda"
  | "tiempo"
  | "objetivos"
  | "notas"
  | "facultad"
  | "repositorios"
  | "inversiones"
  | "mercado"
  | "vida"
  | "divisas"
  | "conviene";

export type ReportDef = {
  key: ReportKey;
  title: string;
  description: string;
  group: ReportGroup;
  period: "range" | "week" | "none";
  allowed: (ctx: Ctx) => boolean;
};

const full = (ctx: Ctx) => ctx.role === "owner" || ctx.role === "admin";

export const REPORTS: ReportDef[] = [
  {
    key: "ventas",
    title: "Ventas y cobros",
    description: "Lo que cobraste en el período, por cliente y por categoría, y lo que falta cobrar.",
    group: "Dinero",
    period: "range",
    allowed: (c) => full(c) && can(c, "read", "finance"),
  },
  {
    key: "compras",
    title: "Compras y gastos",
    description: "En qué gastaste, por categoría, las cuentas por pagar y las suscripciones activas.",
    group: "Dinero",
    period: "range",
    allowed: (c) => full(c) && can(c, "read", "finance"),
  },
  {
    key: "presupuestos",
    title: "Presupuestos",
    description: "Presupuestos del período con su estado y monto: enviados, aceptados, rechazados.",
    group: "Dinero",
    period: "range",
    allowed: (c) => full(c) && can(c, "read", "quote"),
  },
  {
    key: "inversiones",
    title: "Inversiones",
    description: "Tu cartera hoy: cuánto vale cada activo, ganancia, distribución y el resultado del año.",
    group: "Dinero",
    period: "none",
    allowed: (c) => can(c, "read", "investment"),
  },
  {
    key: "mercado",
    title: "Mercado y tu cartera (hoy)",
    description:
      "Termómetro de miedo y codicia, referencias, el indicador de acciones (las más fuertes, las más débiles y las tuyas) y el análisis de tu cartera con salud y dividendos.",
    group: "Dinero",
    period: "none",
    allowed: (c) => can(c, "read", "investment"),
  },
  {
    key: "clientes",
    title: "Clientes",
    description: "Todos tus clientes por estado, con la última actividad y lo que te deben.",
    group: "Clientes",
    period: "none",
    allowed: (c) => full(c) && can(c, "read", "crm"),
  },
  {
    key: "proyectos",
    title: "Proyectos",
    description: "Proyectos en marcha con avance, fecha objetivo, próximo paso y bloqueos; y los entregados en el período.",
    group: "Trabajo",
    period: "range",
    allowed: (c) => full(c) && can(c, "read", "project"),
  },
  {
    key: "tareas",
    title: "Tareas",
    description: "Lista para tachar: vencidas, de hoy, de la semana y sin fecha. Más lo que terminaste en el período.",
    group: "Trabajo",
    period: "range",
    allowed: (c) => full(c) && can(c, "read", "task"),
  },
  {
    key: "agenda",
    title: "Agenda de la semana",
    description: "Día por día: tareas, cobros, pagos, vencimientos y evaluaciones, con renglones para anotar.",
    group: "Trabajo",
    period: "week",
    allowed: (c) => full(c) && can(c, "read", "task"),
  },
  {
    key: "tiempo",
    title: "Horas trabajadas",
    description: "Horas registradas en el período por proyecto y por día.",
    group: "Trabajo",
    period: "range",
    allowed: (c) => full(c) && can(c, "read", "project"),
  },
  {
    key: "repositorios",
    title: "Repositorios",
    description: "Tus repos de GitHub con su tipo, salud, último cambio y a qué cliente o proyecto pertenecen.",
    group: "Trabajo",
    period: "none",
    allowed: (c) => full(c) && can(c, "read", "project"),
  },
  {
    key: "objetivos",
    title: "Metas y objetivos",
    description: "Metas del mes con su avance y el ritmo esperado, y cómo te fue en cada mes del año.",
    group: "Pensar",
    period: "none",
    allowed: (c) => full(c),
  },
  {
    key: "conviene",
    title: "Decisiones (¿Conviene?)",
    description: "Todo lo que evaluaste: veredicto, qué decidiste, cómo salió y lo que aprendiste.",
    group: "Pensar",
    period: "none",
    allowed: (c) => can(c, "read", "evaluation"),
  },
  {
    key: "notas",
    title: "Notas y anotaciones",
    description: "Tus notas completas, ordenadas por carpeta: las que escribiste o cambiaste en el período.",
    group: "Personal",
    period: "range",
    allowed: (c) => full(c) && can(c, "read", "note"),
  },
  {
    key: "vida",
    title: "Mi vida (este mes)",
    description: "Hábitos con racha y cumplimiento, metas, rueda de la vida, cumpleaños, papeles por vencer y presupuesto, con espacio para tu revisión.",
    group: "Personal",
    period: "none",
    allowed: (c) => can(c, "read", "life"),
  },
  {
    key: "divisas",
    title: "Dólar y monedas (hoy)",
    description: "Todos los dólares con brecha y variaciones, otras monedas, inflación y tasa, qué conviene, cómo te afecta y qué pasa si sube o baja.",
    group: "Personal",
    period: "none",
    allowed: (c) => can(c, "read", "fx"),
  },
  {
    key: "facultad",
    title: "Facultad",
    description: "Materias, notas y las próximas evaluaciones con los temas para estudiar.",
    group: "Personal",
    period: "none",
    allowed: (c) => full(c) && can(c, "read", "study"),
  },
];

export const REPORT_GROUPS: ReportGroup[] = ["Dinero", "Trabajo", "Clientes", "Pensar", "Personal"];

export const reportDef = (key: string) => REPORTS.find((r) => r.key === key) ?? null;

export const PERIOD_PRESETS = [
  { key: "mes", label: "Este mes" },
  { key: "mes-pasado", label: "Mes pasado" },
  { key: "trimestre", label: "Últimos 3 meses" },
  { key: "anio", label: "Este año" },
  { key: "anio-pasado", label: "Año pasado" },
] as const;

export type Period = { from: string; to: string; label: string; preset: string | null };

const isDate = (s: string | null | undefined): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

/** Período del informe a partir de la URL (`periodo`, o `desde` y `hasta`). */
export function resolvePeriod(p: { periodo?: string | null; desde?: string | null; hasta?: string | null }, today = todayAR()): Period {
  if (isDate(p.desde) && isDate(p.hasta) && p.desde <= p.hasta) {
    const days = (Date.parse(p.hasta) - Date.parse(p.desde)) / 86_400_000;
    if (days <= 800) return { from: p.desde, to: p.hasta, label: `Del ${formatDate(p.desde)} al ${formatDate(p.hasta)}`, preset: null };
  }
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  switch (p.periodo) {
    case "mes-pasado": {
      const s = startOfMonth(addMonths(startOfMonth(today), -1));
      return { from: s, to: endOfMonth(s), label: `${cap(monthName(Number(s.slice(5, 7))))} ${s.slice(0, 4)}`, preset: "mes-pasado" };
    }
    case "trimestre": {
      const s = startOfMonth(addMonths(startOfMonth(today), -2));
      return { from: s, to: endOfMonth(today), label: `Del ${formatDate(s)} al ${formatDate(endOfMonth(today))}`, preset: "trimestre" };
    }
    case "anio":
      return { from: `${y}-01-01`, to: `${y}-12-31`, label: `Año ${y}`, preset: "anio" };
    case "anio-pasado":
      return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31`, label: `Año ${y - 1}`, preset: "anio-pasado" };
    default:
      return { from: startOfMonth(today), to: endOfMonth(today), label: `${cap(monthName(m))} ${y}`, preset: "mes" };
  }
}

/** Semana para la agenda: desde el día elegido (o hoy) y 6 días más. */
export function resolveWeek(desde: string | null | undefined, today = todayAR()): Period {
  const from = isDate(desde) ? desde : today;
  const to = addDays(from, 6);
  return { from, to, label: `Semana del ${formatDate(from)} al ${formatDate(to)}`, preset: null };
}
