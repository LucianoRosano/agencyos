/**
 * Mejora continua (docs/CONTINUOUS_IMPROVEMENT.md): motor puro. Recibe métricas observadas del sistema y devuelve
 * (1) el estado de cada componente, (2) propuestas de mejora concretas con su evidencia y (3) el puntaje de cada agente.
 * No hay heurísticas "de moda": cada propuesta nace de un número medido, y dice cómo verificar que funcionó.
 */

export type HealthState = "operational" | "degraded" | "offline" | "error" | "config_required" | "maintenance";
export const HEALTH_LABEL: Record<HealthState, string> = {
  operational: "Operativo",
  degraded: "Degradado",
  offline: "Sin conexión",
  error: "Con error",
  config_required: "Falta configurar",
  maintenance: "En mantenimiento",
};

export const IMPROVEMENT_STATUS_LABEL: Record<string, string> = {
  discovered: "Detectada",
  researching: "Investigando",
  proposed: "Propuesta",
  approved: "Aprobada",
  in_development: "En desarrollo",
  testing: "En prueba",
  ready: "Lista para desplegar",
  deployed: "Desplegada",
  rejected: "Rechazada",
  deferred: "Postergada",
};

/** Estados que solo puede poner una persona (nivel 3 de gobernanza). */
export const HUMAN_ONLY_STATUSES = new Set(["approved", "in_development", "testing", "ready", "deployed", "rejected", "deferred"]);
export const OPEN_STATUSES = new Set(["discovered", "researching", "proposed", "approved", "in_development", "testing", "ready"]);

export const RADAR_RINGS = ["adopt", "trial", "assess", "hold", "reject"] as const;
export type RadarRing = (typeof RADAR_RINGS)[number];
export const RADAR_RING_LABEL: Record<RadarRing, string> = {
  adopt: "Adoptar",
  trial: "Probar",
  assess: "Evaluar",
  hold: "Esperar",
  reject: "Descartar",
};

export const AUTONOMY_LEVELS: { level: 1 | 2 | 3; name: string; can: string[] }[] = [
  {
    level: 1,
    name: "Análisis (sin aprobación)",
    can: [
      "Medir salud, costos y rendimiento",
      "Detectar problemas y proponer mejoras",
      "Armar el informe semanal",
      "Revisar dependencias y avisos de seguridad",
    ],
  },
  {
    level: 2,
    name: "Desarrollo aislado (rama aparte, reversible)",
    can: ["Cambiar código en una rama", "Escribir pruebas y documentación", "Probar dependencias nuevas", "Preparar migraciones (sin aplicarlas)"],
  },
  {
    level: 3,
    name: "Aprobación humana",
    can: [
      "Desplegar a producción",
      "Cambiar infraestructura, permisos o seguridad",
      "Migraciones destructivas o borrar datos",
      "Contratar servicios o generar costos",
      "Acciones financieras y operación real de trading",
      "Comunicaciones externas",
    ],
  },
];

// ───────────────────────── Entrada (métricas observadas) ─────────────────────────

export type JobStat = {
  name: string;
  runs: number;
  failed: number;
  avgMs: number;
  maxMs: number;
  lastAt: number | null;
  lastOkAt: number | null;
  medianGapMs: number | null;
  lastError: string | null;
};
export type AiAgentStat = {
  key: string;
  runs: number;
  failed: number;
  needsHuman: number;
  costUsd: number;
  monthCostUsd: number;
  monthlyBudgetUsd: number | null;
  tokensIn: number;
  tokensOut: number;
  avgMs: number | null;
  model: string | null;
};
export type EngineAgentStat = { key: string; name: string; runs: number; failed: number; avgMs: number | null };
export type IntegrationStat = { key: string; name: string; status: string; lastError: string | null; neededBy: string[] };
export type DepVuln = { severity: string; title: string; url?: string | null };
export type DepItem = {
  name: string;
  installed: string | null;
  latest: string | null;
  license: string | null;
  deprecated?: string | null;
  vulns: DepVuln[];
  usedBy: string[];
};
export type SeriesStat = { label: string; provider: string; lastError: string | null; issues: number; staleHours: number | null; expectedHours: number | null };
export type ModelPrice = { id: string; label: string; outPerM: number };

export type EvolutionInput = {
  now: number;
  worker: { lastSeenAt: number | null; instances: number };
  jobs: JobStat[];
  ai: { configured: boolean; agents: AiAgentStat[]; prices: ModelPrice[] };
  engines: EngineAgentStat[];
  integrations: IntegrationStat[];
  deps: { checkedAt: number | null; items: DepItem[] } | null;
  series: SeriesStat[];
  backups: { lastOkAt: number | null; lastFailAt: number | null };
  db: { ok: boolean; ms: number };
};

// ───────────────────────── Salud ─────────────────────────

export type ComponentHealth = { key: string; group: string; name: string; state: HealthState; detail: string; at: number | null };

const H = 3600_000;
const fmtAgo = (now: number, t: number | null) => {
  if (t == null) return "nunca";
  const m = Math.round((now - t) / 60_000);
  if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60);
  return h < 48 ? `hace ${h} h` : `hace ${Math.round(h / 24)} días`;
};

/** Un componente no se muestra operativo si no hay evidencia de que funciona. */
export function healthOf(x: EvolutionInput): ComponentHealth[] {
  const out: ComponentHealth[] = [];
  out.push({
    key: "db",
    group: "Infraestructura",
    name: "Base de datos",
    state: !x.db.ok ? "error" : x.db.ms > 500 ? "degraded" : "operational",
    detail: x.db.ok ? `Respondió en ${x.db.ms} ms` : "No respondió",
    at: x.now,
  });
  const wAge = x.worker.lastSeenAt == null ? null : x.now - x.worker.lastSeenAt;
  out.push({
    key: "worker",
    group: "Infraestructura",
    name: "Procesos automáticos (worker)",
    state: wAge == null ? "config_required" : wAge > 15 * 60_000 ? "offline" : "operational",
    detail:
      wAge == null
        ? "Nunca se registró un worker: los procesos programados no están corriendo (falta desplegarlo)."
        : `Último latido ${fmtAgo(x.now, x.worker.lastSeenAt)} · ${x.worker.instances} ${x.worker.instances === 1 ? "instancia" : "instancias"}`,
    at: x.worker.lastSeenAt,
  });
  out.push({
    key: "backups",
    group: "Infraestructura",
    name: "Copias de seguridad",
    state:
      x.backups.lastOkAt == null
        ? x.backups.lastFailAt
          ? "error"
          : "config_required"
        : x.now - x.backups.lastOkAt > 48 * H
          ? "degraded"
          : x.backups.lastFailAt && x.backups.lastFailAt > x.backups.lastOkAt
            ? "error"
            : "operational",
    detail: x.backups.lastOkAt ? `Última copia correcta ${fmtAgo(x.now, x.backups.lastOkAt)}` : "Sin copias registradas",
    at: x.backups.lastOkAt,
  });
  out.push({
    key: "ai",
    group: "IA",
    name: "Proveedor de IA",
    state: x.ai.configured ? "operational" : "config_required",
    detail: x.ai.configured ? "Clave cargada" : "Sin clave: los agentes de IA no corren (los motores propios sí).",
    at: null,
  });
  for (const i of x.integrations) {
    const state: HealthState =
      i.lastError && i.status !== "pendiente"
        ? "error"
        : i.status === "configurada" || i.status === "publica"
          ? "operational"
          : i.status === "sin_api"
            ? "maintenance"
            : "config_required";
    out.push({
      key: `int:${i.key}`,
      group: "Integraciones",
      name: i.name,
      state,
      detail: i.lastError ? `Último error: ${i.lastError.slice(0, 140)}` : i.status === "sin_api" ? "No tiene API oficial: se usa a mano." : i.status,
      at: null,
    });
  }
  for (const j of x.jobs) {
    const failRate = j.runs ? j.failed / j.runs : 0;
    const expected = j.medianGapMs ?? null;
    const stale = expected != null && j.lastAt != null && x.now - j.lastAt > Math.max(3 * expected, 20 * 60_000);
    const state: HealthState =
      wAge == null || (wAge != null && wAge > 15 * 60_000)
        ? "offline"
        : j.lastOkAt == null
          ? "error"
          : failRate >= 0.5
            ? "error"
            : failRate > 0.1 || stale
              ? "degraded"
              : "operational";
    out.push({
      key: `job:${j.name}`,
      group: "Procesos programados",
      name: j.name,
      state,
      detail: `${j.runs} corridas en 7 días${j.failed ? `, ${j.failed} con error` : ""} · última ${fmtAgo(x.now, j.lastAt)}${stale ? " (atrasado)" : ""}`,
      at: j.lastAt,
    });
  }
  const bad = x.series.filter((s) => s.lastError || (s.staleHours != null && s.expectedHours != null && s.staleHours > s.expectedHours * 3));
  if (x.series.length)
    out.push({
      key: "trading-data",
      group: "Datos",
      name: "Datos de mercado (Trading)",
      state: bad.length === 0 ? "operational" : bad.length === x.series.length ? "error" : "degraded",
      detail: bad.length ? `${bad.length} de ${x.series.length} series con error o atrasadas` : `${x.series.length} series al día`,
      at: null,
    });
  return out;
}

export function healthSummary(c: ComponentHealth[]): HealthState {
  if (c.some((x) => x.state === "error" && (x.key === "db" || x.key === "worker"))) return "error";
  if (c.some((x) => x.key === "worker" && (x.state === "offline" || x.state === "config_required"))) return "degraded";
  if (c.some((x) => x.state === "error")) return "degraded";
  if (c.some((x) => x.state === "degraded")) return "degraded";
  return "operational";
}

// ───────────────────────── Propuestas ─────────────────────────

export type ProposalDraft = {
  fingerprint: string;
  source: string;
  area: string;
  title: string;
  problem: string;
  current: string;
  proposal: string;
  rationale: string;
  benefit: string;
  cost: string;
  complexity: "baja" | "media" | "alta";
  risks: string;
  dependencies: string;
  priority: number;
  plan: string;
  verification: string;
  autonomyLevel: 1 | 2 | 3;
  evidence: Record<string, unknown>;
};

const pct = (f: number) => `${Math.round(f * 100)} %`;
const sec = (ms: number) => (ms >= 60_000 ? `${(ms / 60_000).toFixed(1)} min` : `${(ms / 1000).toFixed(1)} s`);

/** Huella estable de la evidencia (para no re-proponer lo rechazado si los datos no cambiaron). */
export function evidenceHash(e: Record<string, unknown>): string {
  const s = JSON.stringify(e, Object.keys(e).sort());
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

const major = (v: string | null) => (v ? Number(v.replace(/^[^\d]*/, "").split(".")[0]) : null);
const SEV_RANK: Record<string, number> = { critical: 4, high: 3, moderate: 2, low: 1, info: 0 };

export function detectImprovements(x: EvolutionInput): ProposalDraft[] {
  const out: ProposalDraft[] = [];
  const workerUp = x.worker.lastSeenAt != null && x.now - x.worker.lastSeenAt < 15 * 60_000;

  if (!workerUp)
    out.push({
      fingerprint: "worker:down",
      source: "worker",
      area: "Infraestructura",
      title: x.worker.lastSeenAt == null ? "Desplegar el worker para que corran los procesos programados" : "El worker dejó de responder",
      problem:
        x.worker.lastSeenAt == null
          ? "No hay ningún worker registrado: alertas, copias de seguridad, sincronización de datos, informes y esta misma revisión no corren solos."
          : `El último latido del worker fue ${fmtAgo(x.now, x.worker.lastSeenAt)}.`,
      current: "Lo programado solo se calcula cuando alguien abre una pantalla.",
      proposal: "Levantar el worker (apps/worker) en el servidor con su servicio de systemd/docker según docs/DEPLOYMENT.md y verificar el latido.",
      rationale: "Sin worker no hay monitoreo continuo ni copias automáticas: el sistema no puede detectar problemas antes que vos.",
      benefit: "Alertas, copias diarias, datos de mercado al día, informe semanal y revisión diaria automáticos.",
      cost: "Sin costo extra si corre en el mismo servidor; consume poca memoria.",
      complexity: "baja",
      risks: "Bajo: los trabajos usan exclusión mutua (job_lease) y no hacen cambios irreversibles.",
      dependencies: "Servidor (VPS) desplegado.",
      priority: 1,
      plan: "1) Desplegar con infra/scripts/deploy.sh. 2) Ver /api/health. 3) Ver en Observabilidad que corren los trabajos.",
      verification: "El componente «Procesos automáticos» pasa a Operativo y aparecen corridas en Observabilidad.",
      autonomyLevel: 3,
      evidence: { lastSeenAt: x.worker.lastSeenAt },
    });

  for (const j of x.jobs) {
    if (j.runs >= 3 && j.failed / j.runs >= 0.2)
      out.push({
        fingerprint: `job_failures:${j.name}`,
        source: "job_failures",
        area: "Procesos programados",
        title: `El trabajo «${j.name}» falla seguido`,
        problem: `Falló ${j.failed} de ${j.runs} veces en 7 días (${pct(j.failed / j.runs)}).`,
        current: j.lastError ? `Último error: ${j.lastError.slice(0, 300)}` : "Sin detalle del error.",
        proposal: "Reproducir el error con el mismo trabajo en desarrollo, corregir la causa y agregar una prueba que lo cubra.",
        rationale: "Un trabajo que falla deja datos viejos o avisos sin mandar sin que nadie se entere.",
        benefit: "Datos y avisos confiables; menos ruido en el monitoreo.",
        cost: "Tiempo de desarrollo; sin costo recurrente.",
        complexity: "media",
        risks: "Bajo si se prueba en una rama.",
        dependencies: "",
        priority: j.failed / j.runs >= 0.5 ? 1 : 2,
        plan: "1) Leer el error en Observabilidad. 2) Reproducir. 3) Corregir en una rama con prueba. 4) Desplegar con aprobación.",
        verification: "Tasa de error del trabajo < 5 % durante 7 días.",
        autonomyLevel: 2,
        evidence: { runs: j.runs, failed: j.failed, error: j.lastError?.slice(0, 120) ?? null },
      });
    if (j.runs >= 3 && j.avgMs > 90_000)
      out.push({
        fingerprint: `job_slow:${j.name}`,
        source: "job_slow",
        area: "Rendimiento",
        title: `El trabajo «${j.name}» tarda mucho`,
        problem: `Promedio ${sec(j.avgMs)}, máximo ${sec(j.maxMs)} en 7 días.`,
        current: "Corre en serie y retiene su turno mientras tanto.",
        proposal: "Medir qué parte tarda (consultas, llamadas externas) y paralelizar, cachear o procesar por lotes.",
        rationale: "Los trabajos lentos retrasan a los demás y pueden vencer su turno (lease).",
        benefit: "Menos atraso y menos riesgo de corridas superpuestas.",
        cost: "Tiempo de desarrollo.",
        complexity: "media",
        risks: "Medio: tocar concurrencia puede generar duplicados si no se prueba.",
        dependencies: "",
        priority: 3,
        plan: "1) Agregar tiempos por etapa al resultado del trabajo. 2) Optimizar la etapa más lenta. 3) Comparar antes y después.",
        verification: "Promedio por debajo de la mitad del actual durante 7 días.",
        autonomyLevel: 2,
        evidence: { avgMs: Math.round(j.avgMs / 1000) * 1000, runs: j.runs },
      });
  }

  const cheapest = [...x.ai.prices].sort((a, b) => a.outPerM - b.outPerM)[0];
  for (const a of x.ai.agents) {
    if (a.runs >= 4 && a.failed / a.runs >= 0.25)
      out.push({
        fingerprint: `ai_failures:${a.key}`,
        source: "ai_failures",
        area: "Agentes de IA",
        title: `El agente «${a.key}» falla en ${pct(a.failed / a.runs)} de las ejecuciones`,
        problem: `${a.failed} de ${a.runs} ejecuciones fallaron en 30 días.`,
        current: `Modelo ${a.model ?? "por defecto"}.`,
        proposal:
          "Revisar las trazas de las ejecuciones fallidas (IA → Ejecuciones), ajustar instrucciones o herramientas y probar la versión nueva contra las mismas entradas antes de reemplazar la estable.",
        rationale: "Un agente que falla obliga a intervenir a mano y gasta sin resultado.",
        benefit: "Menos intervención humana y menos gasto perdido.",
        cost: "Algunas ejecuciones de prueba (con tope por ejecución).",
        complexity: "media",
        risks: "Medio: un cambio de instrucciones puede empeorar otras respuestas; por eso se compara antes de adoptar.",
        dependencies: "Proveedor de IA configurado.",
        priority: 2,
        plan: "1) Agrupar errores por tipo. 2) Versión nueva de instrucciones. 3) Correr ambas sobre los mismos casos. 4) Adoptar solo si mejora.",
        verification: "Tasa de fallas < 10 % en las siguientes 20 ejecuciones.",
        autonomyLevel: 2,
        evidence: { runs: a.runs, failed: a.failed },
      });
    if (a.monthlyBudgetUsd && a.monthlyBudgetUsd > 0 && a.monthCostUsd / a.monthlyBudgetUsd >= 0.8)
      out.push({
        fingerprint: `ai_budget:${a.key}`,
        source: "ai_budget",
        area: "Costos",
        title: `El agente «${a.key}» usó ${pct(a.monthCostUsd / a.monthlyBudgetUsd)} de su tope mensual`,
        problem: `Gastó USD ${a.monthCostUsd.toFixed(2)} de USD ${a.monthlyBudgetUsd.toFixed(2)} este mes.`,
        current: `Modelo ${a.model ?? "por defecto"}, ${a.runs} ejecuciones en 30 días.`,
        proposal: "Revisar si el contexto enviado se puede achicar, si conviene cachear resultados o usar un modelo más barato para este tipo de tarea.",
        rationale: "Al llegar al tope el agente se frena; mejor bajar el costo por ejecución que subir el tope.",
        benefit: "Menor costo por ejecución sin perder el servicio.",
        cost: "Ninguno (es para bajar costos).",
        complexity: "baja",
        risks: "Bajo.",
        dependencies: "",
        priority: 2,
        plan: "1) Ver tokens por ejecución. 2) Probar contexto reducido o modelo más barato con los mismos casos. 3) Comparar calidad y costo.",
        verification: "Costo promedio por ejecución al menos 30 % menor con la misma tasa de éxito.",
        autonomyLevel: 3,
        evidence: { month: Math.round(a.monthCostUsd * 100) / 100, budget: a.monthlyBudgetUsd },
      });
    const price = x.ai.prices.find((p) => p.id === a.model);
    const avgOut = a.runs ? a.tokensOut / a.runs : 0;
    if (cheapest && price && price.id !== cheapest.id && price.outPerM >= 10 * cheapest.outPerM && a.runs >= 10 && avgOut < 600)
      out.push({
        fingerprint: `ai_model:${a.key}:${a.model}`,
        source: "ai_model",
        area: "Costos",
        title: `Probar un modelo más barato para «${a.key}»`,
        problem: `Usa ${price.label} para respuestas cortas (${Math.round(avgOut)} tokens de salida en promedio).`,
        current: `USD ${price.outPerM}/M de salida contra USD ${cheapest.outPerM}/M de ${cheapest.label}.`,
        proposal: `Comparar ${price.label} contra ${cheapest.label} con las últimas 20 entradas reales y adoptar el barato solo si la calidad no baja.`,
        rationale: "Las tareas cortas y repetitivas suelen resolverse igual con un modelo más chico.",
        benefit: `Hasta ${Math.round((1 - cheapest.outPerM / price.outPerM) * 100)} % menos de costo por ejecución.`,
        cost: "Las ejecuciones de la comparación.",
        complexity: "baja",
        risks: "Medio: menor calidad en casos difíciles; por eso la comparación es obligatoria y el cambio lo aprobás vos.",
        dependencies: "Proveedor de IA configurado.",
        priority: 3,
        plan: "1) Elegir 20 casos reales. 2) Correr los dos modelos. 3) Comparar exactitud, utilidad y costo. 4) Decidir.",
        verification: "Misma tasa de éxito y menor costo en las siguientes 20 ejecuciones.",
        autonomyLevel: 3,
        evidence: { model: a.model, avgOut: Math.round(avgOut / 50) * 50, runs: a.runs >= 50 ? "50+" : a.runs },
      });
  }

  for (const i of x.integrations) {
    if (i.status === "pendiente" && i.neededBy.length)
      out.push({
        fingerprint: `integration:${i.key}`,
        source: "integration",
        area: "Integraciones",
        title: `Configurar ${i.name}: hay ${i.neededBy.length} ${i.neededBy.length === 1 ? "agente que la necesita" : "agentes que la necesitan"}`,
        problem: `${i.neededBy.join(", ")} no ${i.neededBy.length === 1 ? "funciona" : "funcionan"} del todo sin ${i.name}.`,
        current: "Integración pendiente.",
        proposal: `Cargar la credencial de ${i.name} desde Central → Integraciones (referencia en tu gestor de contraseñas).`,
        rationale: "Desbloquea capacidades ya construidas sin desarrollo nuevo.",
        benefit: `${i.neededBy.length} ${i.neededBy.length === 1 ? "agente pasa" : "agentes pasan"} a funcionar completos.`,
        cost: "Depende del servicio: revisar su plan antes de contratar.",
        complexity: "baja",
        risks: "Bajo; la credencial se guarda cifrada.",
        dependencies: "Cuenta en el servicio.",
        priority: 3,
        plan: "1) Crear la credencial. 2) Cargarla. 3) Probar la conexión.",
        verification: "La integración figura Configurada y el agente corre sin «falta clave».",
        autonomyLevel: 3,
        evidence: { neededBy: i.neededBy },
      });
    if (i.lastError && i.status !== "pendiente")
      out.push({
        fingerprint: `integration_error:${i.key}`,
        source: "integration",
        area: "Integraciones",
        title: `${i.name} está dando error`,
        problem: `Último error: ${i.lastError.slice(0, 300)}`,
        current: "La integración está configurada pero su última sincronización falló.",
        proposal: "Verificar credenciales, límites de uso y cambios en la API del proveedor; corregir y volver a probar.",
        rationale: "Los datos de esa fuente quedan viejos sin aviso.",
        benefit: "Datos al día.",
        cost: "Ninguno.",
        complexity: "baja",
        risks: "Bajo.",
        dependencies: "",
        priority: 2,
        plan: "1) Leer el error. 2) Probar la conexión. 3) Corregir.",
        verification: "Próxima sincronización sin error.",
        autonomyLevel: 2,
        evidence: { error: i.lastError.slice(0, 120) },
      });
  }

  if (x.deps) {
    for (const d of x.deps.items) {
      const worst = d.vulns.reduce((m, v) => Math.max(m, SEV_RANK[v.severity] ?? 0), 0);
      if (d.vulns.length)
        out.push({
          fingerprint: `dep_vuln:${d.name}`,
          source: "dependency",
          area: "Seguridad",
          title: `${d.name} ${d.installed ?? ""} tiene ${d.vulns.length} ${d.vulns.length === 1 ? "aviso de seguridad" : "avisos de seguridad"}`,
          problem: d.vulns
            .slice(0, 3)
            .map((v) => `${v.severity}: ${v.title}`)
            .join(" · "),
          current: `Versión instalada ${d.installed ?? "?"}; última ${d.latest ?? "?"}. Usada en ${d.usedBy.join(", ")}.`,
          proposal: `Actualizar ${d.name} a una versión sin el aviso, correr typecheck, pruebas y e2e en una rama y desplegar con aprobación.`,
          rationale: "Una vulnerabilidad conocida es el riesgo de seguridad más barato de evitar.",
          benefit: "Menos superficie de ataque.",
          cost: "Tiempo de prueba; sin costo recurrente.",
          complexity: major(d.installed) !== major(d.latest) ? "media" : "baja",
          risks: major(d.installed) !== major(d.latest) ? "Cambio de versión mayor: puede romper APIs." : "Bajo (versión compatible).",
          dependencies: "",
          priority: worst >= 3 ? 1 : 2,
          plan: "1) Rama. 2) Actualizar. 3) pnpm typecheck, test y e2e. 4) Revisar el changelog. 5) Aprobación y despliegue.",
          verification: "El próximo informe de dependencias no muestra avisos para este paquete.",
          autonomyLevel: 3,
          evidence: { installed: d.installed, vulns: d.vulns.map((v) => v.title).sort() },
        });
      else if (d.deprecated)
        out.push({
          fingerprint: `dep_deprecated:${d.name}`,
          source: "dependency",
          area: "Dependencias",
          title: `${d.name} está marcado como obsoleto`,
          problem: d.deprecated.slice(0, 300),
          current: `Versión ${d.installed ?? "?"}, usada en ${d.usedBy.join(", ")}.`,
          proposal: "Buscar el reemplazo recomendado por sus autores, evaluarlo en el radar y migrar en una rama.",
          rationale: "Un paquete abandonado deja de recibir correcciones de seguridad.",
          benefit: "Mantenimiento asegurado.",
          cost: "Tiempo de migración.",
          complexity: "media",
          risks: "Medio.",
          dependencies: "",
          priority: 3,
          plan: "1) Evaluar alternativas. 2) Migrar en rama con pruebas. 3) Aprobación.",
          verification: "El paquete deja de figurar en el informe.",
          autonomyLevel: 3,
          evidence: { installed: d.installed },
        });
      else if (
        d.installed &&
        d.latest &&
        major(d.latest) != null &&
        major(d.installed) != null &&
        (major(d.latest) as number) - (major(d.installed) as number) >= 2
      )
        out.push({
          fingerprint: `dep_major:${d.name}:${major(d.latest)}`,
          source: "dependency",
          area: "Dependencias",
          title: `${d.name} quedó ${(major(d.latest) as number) - (major(d.installed) as number)} versiones mayores atrás`,
          problem: `Instalada ${d.installed}, última ${d.latest}.`,
          current: `Usada en ${d.usedBy.join(", ")}.`,
          proposal: "Planificar la actualización leyendo las notas de cada versión mayor; actualizar de a una en una rama con pruebas.",
          rationale: "Cuanto más atrás queda, más cara es la actualización y antes deja de tener soporte.",
          benefit: "Correcciones, rendimiento y soporte.",
          cost: "Tiempo de migración.",
          complexity: "alta",
          risks: "Alto: cambios incompatibles.",
          dependencies: "",
          priority: 4,
          plan: "1) Leer cambios. 2) Rama. 3) Actualizar. 4) Pruebas completas. 5) Aprobación.",
          verification: "Versión instalada a una mayor de distancia o menos.",
          autonomyLevel: 3,
          evidence: { installed: major(d.installed), latest: major(d.latest) },
        });
    }
  }

  for (const s of x.series) {
    if (s.lastError)
      out.push({
        fingerprint: `data:${s.provider}:${s.label}`,
        source: "data_quality",
        area: "Trading · datos",
        title: `La serie ${s.label} (${s.provider}) no se está actualizando`,
        problem: `Último error del proveedor: ${s.lastError.slice(0, 200)}`,
        current: "Los gráficos y alertas de ese activo usan datos viejos (se avisa en pantalla).",
        proposal: "Verificar si el proveedor cambió su API o sus límites y ajustar el conector; si no hay solución gratuita, documentar alternativas.",
        rationale: "Las alertas y el papel dependen de datos al día.",
        benefit: "Datos confiables.",
        cost: "Ninguno si es un cambio del conector.",
        complexity: "baja",
        risks: "Bajo.",
        dependencies: "",
        priority: 2,
        plan: "1) Probar el endpoint. 2) Ajustar. 3) Volver a sincronizar.",
        verification: "La serie vuelve a sincronizar sin error.",
        autonomyLevel: 2,
        evidence: { error: s.lastError.slice(0, 80) },
      });
  }

  if (x.backups.lastOkAt != null && x.now - x.backups.lastOkAt > 48 * H)
    out.push({
      fingerprint: "backups:stale",
      source: "backups",
      area: "Infraestructura",
      title: "La última copia de seguridad correcta tiene más de 2 días",
      problem: `Última copia correcta ${fmtAgo(x.now, x.backups.lastOkAt)}.`,
      current: "Si algo se rompe hoy, se pierde lo cargado desde entonces.",
      proposal: "Revisar el trabajo backups-daily en Observabilidad, corregir y verificar una restauración de prueba.",
      rationale: "Una copia que no se hace no protege.",
      benefit: "Protección de datos.",
      cost: "Ninguno.",
      complexity: "baja",
      risks: "Bajo.",
      dependencies: "Worker activo.",
      priority: 1,
      plan: "1) Ver error. 2) Corregir. 3) Verificar restauración (infra/scripts).",
      verification: "Copia diaria correcta durante 7 días.",
      autonomyLevel: 3,
      evidence: { lastOkDay: Math.floor(x.backups.lastOkAt / (24 * H)) },
    });

  return out.sort((a, b) => a.priority - b.priority);
}

// ───────────────────────── Puntaje de agentes ─────────────────────────

export type AgentScore = { score: number | null; reason: string; parts: { label: string; value: number | null; weight: number }[] };

/**
 * Puntaje observable (0–100) de un agente con al menos 5 ejecuciones: éxito (50 %), sin intervención humana (20 %),
 * velocidad relativa al resto (15 %) y costo relativo (15 %). No cuenta tareas completadas: cuenta cómo salieron.
 * La calidad percibida (exactitud, utilidad) necesita tu opinión: sin ella, se dice que falta.
 */
export function agentScore(
  s: { runs: number; failed: number; needsHuman: number; avgMs: number | null; costPerRun: number | null },
  ref: { medianMs: number | null; medianCost: number | null },
): AgentScore {
  if (s.runs < 5) return { score: null, reason: `Pocas ejecuciones (${s.runs}): hacen falta al menos 5 para puntuar.`, parts: [] };
  const success = 1 - s.failed / s.runs;
  const autonomy = 1 - s.needsHuman / s.runs;
  const speed = s.avgMs != null && ref.medianMs ? Math.max(0, Math.min(1, ref.medianMs / Math.max(1, s.avgMs))) : null;
  const cost = s.costPerRun != null && ref.medianCost ? Math.max(0, Math.min(1, ref.medianCost / Math.max(1e-9, s.costPerRun))) : s.costPerRun === 0 ? 1 : null;
  const parts = [
    { label: "Éxito", value: success, weight: 0.5 },
    { label: "Sin intervención", value: autonomy, weight: 0.2 },
    { label: "Velocidad", value: speed, weight: 0.15 },
    { label: "Costo", value: cost, weight: 0.15 },
  ];
  const usable = parts.filter((p) => p.value != null);
  const w = usable.reduce((t, p) => t + p.weight, 0);
  const score = Math.round((100 * usable.reduce((t, p) => t + (p.value as number) * p.weight, 0)) / w);
  return { score, reason: "Calculado con ejecuciones de los últimos 30 días. Falta tu valoración de calidad para completarlo.", parts };
}

export const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2;
};
