import type { AutonomyAction } from "@agencyos/core/autonomy";
import type { EngineKey } from "../agency/registry";

/**
 * Planificador de objetivos (docs/21 §2, Objective-Driven Intelligence): interpreta el objetivo (tipo y datos) y arma un
 * plan con pasos concretos. Cada paso dice QUÉ lo resuelve (un motor propio, el simulador, el pronóstico, los riesgos,
 * una tarea para una persona o una aprobación) y QUÉ acción de autonomía implica (core/autonomy). Determinista: el
 * mismo objetivo da el mismo plan, y la persona lo revisa antes de activarlo.
 */

export const OBJECTIVE_KINDS = [
  "crecer_ventas",
  "mejorar_margen",
  "reducir_costos",
  "lanzar_producto",
  "abrir_sucursal",
  "importar",
  "personal",
  "otro",
] as const;
export type ObjectiveKind = (typeof OBJECTIVE_KINDS)[number];
export const OBJECTIVE_KIND_LABEL: Record<ObjectiveKind, string> = {
  crecer_ventas: "Crecer en ventas",
  mejorar_margen: "Mejorar el margen",
  reducir_costos: "Reducir costos",
  lanzar_producto: "Lanzar un producto o línea",
  abrir_sucursal: "Abrir una sucursal",
  importar: "Importar o cambiar de proveedor",
  personal: "Personal",
  otro: "Otro",
};

export const STEP_KINDS = ["engine", "simulate", "forecast", "risk", "task", "approval", "measure"] as const;
export type StepKind = (typeof STEP_KINDS)[number];
export const STEP_KIND_LABEL: Record<StepKind, string> = {
  engine: "Análisis",
  simulate: "Simulación",
  forecast: "Pronóstico",
  risk: "Riesgos",
  task: "Tarea",
  approval: "Aprobación",
  measure: "Medición",
};

export const STEP_STATUSES = ["pending", "running", "done", "failed", "skipped", "waiting_approval", "waiting_human"] as const;
export type StepStatus = (typeof STEP_STATUSES)[number];
export const STEP_STATUS_LABEL: Record<StepStatus, string> = {
  pending: "Pendiente",
  running: "En curso",
  done: "Hecho",
  failed: "Falló",
  skipped: "Salteado",
  waiting_approval: "Espera tu aprobación",
  waiting_human: "Tarea para una persona",
};

export const OBJECTIVE_STATUSES = ["draft", "active", "paused", "done", "cancelled", "failed"] as const;
export type ObjectiveStatus = (typeof OBJECTIVE_STATUSES)[number];
export const OBJECTIVE_STATUS_LABEL: Record<ObjectiveStatus, string> = {
  draft: "Plan para revisar",
  active: "En marcha",
  paused: "En pausa",
  done: "Cumplido",
  cancelled: "Cancelado",
  failed: "No se logró",
};

export type StepTemplate = {
  title: string;
  kind: StepKind;
  engine?: EngineKey;
  action: AutonomyAction;
  /** Índices (dentro del plan) que tienen que terminar antes. */
  dependsOn?: number[];
  detail?: string;
  /** Días desde el inicio para la fecha sugerida (tareas y aprobaciones). */
  dueInDays?: number;
};

/** Pistas de tipo por palabras (si la persona no lo eligió). */
const KIND_WORDS: [ObjectiveKind, string[]][] = [
  ["abrir_sucursal", ["sucursal", "local nuevo", "abrir un local", "segundo local"]],
  ["importar", ["importar", "importacion", "alibaba", "1688", "china", "proveedor"]],
  ["lanzar_producto", ["lanzar", "producto nuevo", "linea nueva", "nueva linea", "nuevo producto"]],
  ["reducir_costos", ["reducir costos", "bajar costos", "gastos", "ahorrar"]],
  ["mejorar_margen", ["margen", "rentabilidad", "precio"]],
  ["crecer_ventas", ["vender", "ventas", "facturar", "clientes nuevos", "crecer"]],
  ["personal", ["salud", "estudiar", "facultad", "habito", "personal", "aprender", "leer"]],
];

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

export function guessKind(text: string): ObjectiveKind {
  const t = norm(text);
  for (const [kind, words] of KIND_WORDS) if (words.some((w) => t.includes(w))) return kind;
  return "otro";
}

/**
 * Plan según el tipo. Con negocio: se mide con sus números reales; sin negocio, los pasos que dependen de esos números
 * no se incluyen (no se inventa una línea base). Con presupuesto: la plata siempre pasa por una aprobación.
 */
export function planFor(kind: ObjectiveKind, opts: { hasVenture: boolean; hasBudget: boolean }): StepTemplate[] {
  const v = opts.hasVenture;
  const steps: StepTemplate[] = [{ title: "Revisar lo que ya se sabe (memoria y Cerebro)", kind: "engine", engine: "memoria", action: "analyze" }];
  const add = (s: StepTemplate) => steps.push(s) - 1;
  const base = v ? add({ title: "Medir el punto de partida con los números reales", kind: "measure", action: "read", dependsOn: [0] }) : 0;

  if (kind === "crecer_ventas") {
    const sit = add({ title: "Situación del negocio", kind: "engine", engine: "negocios", action: "analyze", dependsOn: [base] });
    const comp = add({ title: "Competencia y precios relevados", kind: "engine", engine: "competencia", action: "analyze", dependsOn: [base] });
    const opp = add({ title: "Buscar oportunidades en tus datos", kind: "engine", engine: "oportunidades", action: "analyze", dependsOn: [sit] });
    const fc = v ? add({ title: "Pronóstico de ventas (sin cambios)", kind: "forecast", action: "create_record", dependsOn: [base] }) : sit;
    const sim = v ? add({ title: "Simular la meta: cuánta demanda extra hace falta", kind: "simulate", action: "create_record", dependsOn: [fc] }) : sit;
    const plan = add({
      title: "Elegir las 3 acciones comerciales del mes",
      kind: "task",
      action: "create_task",
      dependsOn: [comp, opp, sim],
      detail: "Con el análisis, la competencia y la simulación: definí 3 acciones concretas (qué, quién, cuándo).",
      dueInDays: 7,
    });
    if (opts.hasBudget)
      add({
        title: "Aprobar el presupuesto de las acciones",
        kind: "approval",
        action: "financial",
        dependsOn: [plan],
        detail: "AGENCYOS solo registra la aprobación: no paga ni contrata nada.",
      });
    add({ title: "Revisar riesgos del objetivo", kind: "risk", action: "read", dependsOn: [plan] });
  } else if (kind === "mejorar_margen") {
    const sit = add({ title: "Situación del negocio y margen", kind: "engine", engine: "negocios", action: "analyze", dependsOn: [base] });
    const comp = add({ title: "Precios de la competencia", kind: "engine", engine: "competencia", action: "analyze", dependsOn: [base] });
    const sim = v ? add({ title: "Simular una suba de precio con su efecto en la demanda", kind: "simulate", action: "create_record", dependsOn: [sit] }) : sit;
    const rev = add({
      title: "Revisar precios y costos de los productos más vendidos",
      kind: "task",
      action: "create_task",
      dependsOn: [comp, sim],
      detail: "Compará tu precio con la competencia y tu costo actualizado. Marcá cuáles subir y cuáles renegociar con el proveedor.",
      dueInDays: 7,
    });
    add({
      title: "Decidir los cambios de precio",
      kind: "approval",
      action: "update_record",
      dependsOn: [rev],
      detail: "Los precios los cambiás vos (en tu comercio o tienda). Esta aprobación deja constancia de la decisión.",
    });
    add({ title: "Revisar riesgos del objetivo", kind: "risk", action: "read", dependsOn: [rev] });
  } else if (kind === "reducir_costos") {
    const cfo = add({ title: "Gastos y compromisos actuales", kind: "engine", engine: "cfo", action: "analyze", dependsOn: [base] });
    const sim = v ? add({ title: "Simular una baja de gastos fijos", kind: "simulate", action: "create_record", dependsOn: [cfo] }) : cfo;
    const list = add({
      title: "Listar gastos y proveedores a renegociar",
      kind: "task",
      action: "create_task",
      dependsOn: [cfo, sim],
      detail: "Los 10 gastos más grandes: cuáles se pueden bajar, cambiar de proveedor o eliminar. Pedí cotizaciones en Compras.",
      dueInDays: 10,
    });
    add({ title: "Aprobar los recortes", kind: "approval", action: "irreversible", dependsOn: [list], detail: "Cortar servicios o proveedores lo hacés vos." });
    add({ title: "Revisar riesgos del objetivo", kind: "risk", action: "read", dependsOn: [list] });
  } else if (kind === "lanzar_producto") {
    const res = add({ title: "Investigar el mercado del producto", kind: "engine", engine: "investigacion", action: "create_record", dependsOn: [0] });
    const opp = add({ title: "Cruzar con oportunidades detectadas", kind: "engine", engine: "oportunidades", action: "analyze", dependsOn: [0] });
    const sim = v ? add({ title: "Simular el lanzamiento (ventas y stock inicial)", kind: "simulate", action: "create_record", dependsOn: [base] }) : opp;
    const q = add({
      title: "Conseguir al menos 3 cotizaciones",
      kind: "task",
      action: "create_task",
      dependsOn: [res, opp],
      detail: "Cargalas en Central → Compras para compararlas con los mismos criterios.",
      dueInDays: 14,
    });
    add({ title: "Revisar riesgos del lanzamiento", kind: "risk", action: "read", dependsOn: [q] });
    add({
      title: "Aprobar la compra inicial",
      kind: "approval",
      action: "financial",
      dependsOn: [q, sim],
      detail: "La orden de compra queda registrada; enviarla y pagarla lo hacés vos.",
    });
  } else if (kind === "abrir_sucursal") {
    const sit = add({ title: "Situación del negocio actual", kind: "engine", engine: "negocios", action: "analyze", dependsOn: [base] });
    const fc = v ? add({ title: "Pronóstico del negocio actual", kind: "forecast", action: "create_record", dependsOn: [base] }) : sit;
    const sim = v
      ? add({ title: "Simular la sucursal (inversión, maduración y recupero)", kind: "simulate", action: "create_record", dependsOn: [sit, fc] })
      : sit;
    const loc = add({
      title: "Relevar 3 locales posibles",
      kind: "task",
      action: "create_task",
      dependsOn: [sit],
      detail: "Alquiler, expensas, tránsito de gente, competencia cerca y costo de acondicionarlo.",
      dueInDays: 21,
    });
    add({ title: "Revisar riesgos de la apertura", kind: "risk", action: "read", dependsOn: [loc] });
    add({
      title: "Aprobar la inversión",
      kind: "approval",
      action: "financial",
      dependsOn: [loc, sim],
      detail: "Firmar, pagar o contratar lo hacés vos. Acá queda la decisión con sus números.",
    });
  } else if (kind === "importar") {
    const res = add({ title: "Investigar proveedores y requisitos", kind: "engine", engine: "investigacion", action: "create_record", dependsOn: [0] });
    const q = add({
      title: "Cargar cotizaciones de proveedores",
      kind: "task",
      action: "create_task",
      dependsOn: [res],
      detail: "En Central → Compras (Alibaba y 1688 se cargan a mano por ahora).",
      dueInDays: 14,
    });
    const est = add({
      title: "Estimar el costo puesto en tu depósito",
      kind: "task",
      action: "create_task",
      dependsOn: [q],
      detail: "Con el estimador de importación y las alícuotas confirmadas por tu despachante.",
      dueInDays: 21,
    });
    add({ title: "Revisar riesgos de importar", kind: "risk", action: "read", dependsOn: [q] });
    add({
      title: "Aprobar la primera orden",
      kind: "approval",
      action: "financial",
      dependsOn: [est],
      detail: "La orden queda registrada; enviarla y pagarla lo hacés vos.",
    });
  } else if (kind === "personal") {
    add({ title: "Cómo vienen tus metas y hábitos", kind: "engine", engine: "objetivos", action: "analyze", dependsOn: [0] });
    const pr = add({ title: "Qué tenés en agenda", kind: "engine", engine: "prioridades", action: "analyze", dependsOn: [0] });
    add({
      title: "Definir el primer paso concreto y cuándo lo hacés",
      kind: "task",
      action: "create_task",
      dependsOn: [pr],
      detail: "Algo que se pueda hacer en menos de una hora esta semana.",
      dueInDays: 3,
    });
  } else {
    const pr = add({ title: "Prioridades y pendientes relacionados", kind: "engine", engine: "prioridades", action: "analyze", dependsOn: [0] });
    const plan = add({
      title: "Definir las acciones y responsables",
      kind: "task",
      action: "create_task",
      dependsOn: [pr],
      detail: "Qué hay que hacer, quién y para cuándo. Podés agregar pasos al plan.",
      dueInDays: 7,
    });
    if (opts.hasBudget) add({ title: "Aprobar el presupuesto", kind: "approval", action: "financial", dependsOn: [plan] });
    add({ title: "Revisar riesgos del objetivo", kind: "risk", action: "read", dependsOn: [plan] });
  }
  if (v) add({ title: "Medir el resultado contra la meta", kind: "measure", action: "read", dependsOn: steps.map((_, i) => i).filter((i) => i > 0) });
  return steps;
}

/** Palancas del simulador según el tipo de objetivo y la meta (sin inventar: lo que no se sabe queda en 0). */
export function simulationLeversFor(kind: ObjectiveKind, kpi: { metric: string; baseline: number | null; target: number } | null, budget: number | null) {
  const growthPct = kpi && kpi.metric === "venture_sales" && kpi.baseline && kpi.baseline > 0 ? ((kpi.target - kpi.baseline) / kpi.baseline) * 100 : null;
  if (kind === "crecer_ventas") return { demandChangePct: growthPct !== null ? Math.max(-90, Math.min(500, Math.round(growthPct))) : 10 };
  if (kind === "mejorar_margen") return { priceChangePct: 5, elasticity: -1 };
  if (kind === "reducir_costos") return { fixedCostsChangePct: -10 };
  if (kind === "lanzar_producto") return { newProducts: 1 };
  if (kind === "abrir_sucursal") return { branchInvestment: budget ?? 0, branchRampMonths: 6 };
  return {};
}
