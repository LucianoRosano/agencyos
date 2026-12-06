/**
 * Registro de agentes de la Central (docs/20 §3). Un agente es una de tres cosas:
 * - `module`: una sección de AGENCYOS que ya hace ese trabajo (no se duplica: se enlaza).
 * - `engine`: un motor determinista nuevo que calcula con tus datos y fuentes públicas (costo cero). Corre en misiones.
 * - `ai`: un agente con modelo de lenguaje (ai/agents.ts), con herramientas MCP, tope de gasto y trazas.
 *
 * Niveles de autonomía: 1 investiga y presenta · 2 planifica (planes, tareas, propuestas) · 3 ejecuta lo reversible
 * con tu aprobación · 4 corre solo en procesos programados que ya aprobaste. Ningún agente puede cambiar su nivel:
 * el registro está en el código y la configuración de los agentes de IA solo la cambia una persona desde /ia.
 */

export const DEPARTMENTS = [
  {
    key: "central",
    name: "Central Intelligence",
    short: "Central",
    description: "Coordina a los demás: recibe pedidos, los reparte, junta resultados, detecta contradicciones y prioriza.",
  },
  {
    key: "finanzas",
    name: "Finanzas y Quant",
    short: "Finanzas",
    description: "Investigación cuantitativa, cartera, macro, cripto y comité de inversión. Nunca opera solo.",
  },
  { key: "ceo", name: "CEO Office", short: "Dirección", description: "Números, operaciones, crecimiento, competencia y desarrollo de tus negocios." },
  {
    key: "negocios",
    name: "Mis negocios",
    short: "Negocios",
    description: "Un equipo por negocio (Librería Uno, Sofía Casa Editorial, Bellezatecnia) y New Ventures para ideas nuevas.",
  },
  { key: "tech", name: "AI & Technology Lab", short: "Tecnología", description: "IA, automatizaciones, arquitectura, seguridad, infraestructura y calidad." },
  { key: "personal", name: "Personal OS", short: "Personal", description: "Prioridades, agenda, tareas, objetivos, conocimiento, decisiones y compras." },
  { key: "academico", name: "Academic Intelligence", short: "Facultad", description: "Materias, evaluaciones, plan de estudio y tutorías." },
  {
    key: "inteligencia",
    name: "Global & Market Intelligence",
    short: "Inteligencia",
    description: "Noticias y alertas con fuente, fecha y relevancia: mundo, Argentina, tecnología, IA, ciberseguridad e importación.",
  },
] as const;

export type DepartmentKey = (typeof DEPARTMENTS)[number]["key"];
export const DEPARTMENT_KEYS = DEPARTMENTS.map((d) => d.key) as DepartmentKey[];
export const departmentOf = (key: string) => DEPARTMENTS.find((d) => d.key === key);

/** Motores deterministas que puede ejecutar una misión. */
export const ENGINES = [
  "prioridades",
  "cfo",
  "coo",
  "comite",
  "cartera",
  "macro",
  "investigacion",
  "oportunidades",
  "inteligencia",
  "competencia",
  "negocios",
  "decisiones",
  "objetivos",
  "memoria",
  "seguridad",
  "ejecutivo",
] as const;
export type EngineKey = (typeof ENGINES)[number];

export type AgentEngine =
  | { kind: "module"; href: string }
  | { kind: "engine"; engine: EngineKey; href?: string }
  | { kind: "ai"; aiKey: string; href?: string };

export type Autonomy = 1 | 2 | 3 | 4;
export const AUTONOMY_LABEL: Record<Autonomy, string> = {
  1: "Investigación",
  2: "Planificación",
  3: "Ejecución controlada",
  4: "Automatización programada",
};
export const AUTONOMY_HINT: Record<Autonomy, string> = {
  1: "Consulta información y te la presenta.",
  2: "Arma planes, tareas y propuestas.",
  3: "Hace cambios reversibles solo con tu aprobación.",
  4: "Corre solo en procesos programados que ya aprobaste.",
};

/** Integraciones de agency/integrations.ts que un agente necesita para funcionar del todo. */
export type AgencyAgent = {
  key: string;
  name: string;
  department: DepartmentKey;
  specialty: string;
  description: string;
  engine: AgentEngine;
  autonomy: Autonomy;
  /** Herramientas (del MCP o internas) que usa. */
  tools: string[];
  needs?: string[];
  /** Qué parte de AGENCYOS reutiliza (para no duplicar). */
  reuses?: string;
  /** Solo para los equipos de cada negocio: a qué rubros aplica. */
  ventureKinds?: string[];
};

const A = (a: AgencyAgent) => a;

export const AGENCY_AGENTS: AgencyAgent[] = [
  // ——— Central ———
  A({
    key: "chief_of_staff",
    name: "Chief of Staff",
    department: "central",
    specialty: "Prioridades y pendientes",
    description: "Ordena lo vencido, lo de hoy, los bloqueos y las aprobaciones en una lista corta de prioridades.",
    engine: { kind: "engine", engine: "prioridades", href: "/hoy" },
    autonomy: 1,
    tools: ["ver_hoy", "listar_tareas"],
    reuses: "Hoy y Tareas",
  }),
  A({
    key: "ceo_agent",
    name: "CEO",
    department: "central",
    specialty: "Rendimiento general",
    description: "Supervisa todos los departamentos y arma el informe ejecutivo con problemas, oportunidades y recomendaciones.",
    engine: { kind: "engine", engine: "ejecutivo", href: "/central/informes" },
    autonomy: 4,
    tools: ["ver_central", "ver_finanzas_resumen", "ver_negocios"],
  }),
  A({
    key: "orchestrator",
    name: "Orchestrator",
    department: "central",
    specialty: "Repartir y coordinar",
    description: "Divide un pedido en subtareas, elige qué agentes intervienen, junta los resultados y marca contradicciones.",
    engine: { kind: "module", href: "/central/misiones" },
    autonomy: 2,
    tools: ["pedir_a_la_central"],
  }),
  A({
    key: "strategic_advisor",
    name: "Strategic Advisor",
    department: "central",
    specialty: "Decisiones importantes",
    description: "Analiza decisiones grandes con tus datos y propone estrategias, con lo que falta saber marcado.",
    engine: { kind: "ai", aiKey: "strategic_advisor" },
    autonomy: 2,
    tools: ["ver_central", "buscar_memoria", "preguntar_cerebro", "calcular_conviene", "proponer_cambio"],
    needs: ["anthropic"],
  }),
  // ——— Finanzas y Quant ———
  A({
    key: "quant",
    name: "Quant Research",
    department: "finanzas",
    specialty: "Estrategias, backtesting y sobreajuste",
    description: "Backtest sin mirar el futuro, walk-forward, Monte Carlo, contra el azar, parámetros vecinos y señales diarias.",
    engine: { kind: "module", href: "/inversiones/estrategias" },
    autonomy: 4,
    tools: ["ver_estrategias", "probar_estrategia"],
    reuses: "Inversiones → Estrategias",
  }),
  A({
    key: "portfolio_manager",
    name: "Portfolio Manager",
    department: "finanzas",
    specialty: "Cartera, riesgo y diversificación",
    description: "Rendimiento real, exposición por sector y moneda, correlación, concentración, volatilidad y objetivos.",
    engine: { kind: "engine", engine: "cartera", href: "/inversiones/analisis" },
    autonomy: 1,
    tools: ["analizar_cartera", "ver_inversiones", "vivir_de_rentas"],
    reuses: "Inversiones → Análisis",
  }),
  A({
    key: "macro",
    name: "Macro & Economic Intelligence",
    department: "finanzas",
    specialty: "Inflación, dólar, tasas y mercados",
    description: "Dólar oficial, MEP, CCL y blue, brecha, inflación, riesgo país, tasas, S&P 500, Nasdaq, VIX y qué significa para cada mercado.",
    engine: { kind: "engine", engine: "macro", href: "/divisas" },
    autonomy: 1,
    tools: ["ver_dolar", "ver_mercado"],
    reuses: "Divisas y Mercado",
  }),
  A({
    key: "crypto",
    name: "Crypto Intelligence",
    department: "finanzas",
    specialty: "Bitcoin, Ethereum y altcoins",
    description: "Tendencia, miedo y codicia cripto, dominancia, estudio de cualquier moneda y riesgos del proyecto.",
    engine: { kind: "module", href: "/inversiones/estudiar" },
    autonomy: 1,
    tools: ["estudiar_activo", "ver_mercado"],
    reuses: "Inversiones → Estudiar y Mercado",
  }),
  A({
    key: "investment_committee",
    name: "Investment Committee",
    department: "finanzas",
    specialty: "Comité de seis miradas",
    description:
      "Fundamental, técnico, cuantitativo, macro, riesgo y cartera opinan por separado; el coordinador junta, marca desacuerdos e informa. Nunca opera.",
    engine: { kind: "engine", engine: "comite", href: "/inversiones/comite" },
    autonomy: 1,
    tools: ["comite_inversion"],
  }),
  A({
    key: "trading_journal",
    name: "Risk Manager",
    department: "finanzas",
    specialty: "Diario y gestión del riesgo",
    description: "Tamaño de posición, riesgo abierto, Kelly fraccionado y en qué te equivocás más caro.",
    engine: { kind: "module", href: "/inversiones/diario" },
    autonomy: 1,
    tools: ["ver_diario"],
    reuses: "Inversiones → Diario y riesgo",
  }),
  // ——— CEO Office ———
  A({
    key: "cfo",
    name: "CFO",
    department: "ceo",
    specialty: "Ingresos, márgenes y flujo de caja",
    description: "Resultado del mes contra el anterior, por cobrar y por pagar, gastos fijos y flujo de caja a 90 días, por moneda.",
    engine: { kind: "engine", engine: "cfo", href: "/finanzas" },
    autonomy: 1,
    tools: ["ver_finanzas_resumen", "listar_abonos"],
    reuses: "Finanzas y Negocio",
  }),
  A({
    key: "coo",
    name: "COO",
    department: "ceo",
    specialty: "Operaciones e ineficiencias",
    description: "Tareas atrasadas, proyectos frenados o sin siguiente acción, bloqueos viejos, trabajo sin estimar y carga contra tu capacidad.",
    engine: { kind: "engine", engine: "coo", href: "/proyectos" },
    autonomy: 2,
    tools: ["listar_proyectos", "listar_tareas", "ver_capacidad"],
    reuses: "Proyectos y Tareas",
  }),
  A({
    key: "business_analyst",
    name: "Business Analyst",
    department: "ceo",
    specialty: "Indicadores e informes",
    description: "KPIs con rango y comparación, pipeline, rentabilidad por cliente y metas del mes.",
    engine: { kind: "module", href: "/negocio" },
    autonomy: 1,
    tools: ["metas_del_mes", "salud_clientes"],
    reuses: "Negocio",
  }),
  A({
    key: "growth",
    name: "Growth Strategist",
    department: "ceo",
    specialty: "Crecimiento y marketing",
    description: "Ideas de adquisición, retención y posicionamiento a partir de tus clientes, negocios y oportunidades.",
    engine: { kind: "ai", aiKey: "growth" },
    autonomy: 2,
    tools: ["ver_negocios", "salud_clientes", "ver_oportunidades", "capturar"],
    needs: ["anthropic"],
  }),
  A({
    key: "competitive",
    name: "Competitive Intelligence",
    department: "ceo",
    specialty: "Precios y competidores",
    description: "Tus precios contra los de cada competidor relevado, dónde estás caro o barato y cuándo fue el último relevamiento.",
    engine: { kind: "engine", engine: "competencia", href: "/negocios" },
    autonomy: 1,
    tools: ["ver_negocios"],
  }),
  A({
    key: "business_development",
    name: "Business Development",
    department: "ceo",
    specialty: "Oportunidades comerciales",
    description: "Escanea tus datos en busca de clientes para ofrecer más, márgenes para mejorar y mercados para probar.",
    engine: { kind: "engine", engine: "oportunidades", href: "/central/oportunidades" },
    autonomy: 2,
    tools: ["ver_oportunidades"],
  }),
  A({
    key: "business_agent",
    name: "Business Agent",
    department: "ceo",
    specialty: "Asistente empresarial (IA)",
    description: "Lee finanzas, proyectos y Hoy y propone hasta 5 prioridades de la semana.",
    engine: { kind: "ai", aiKey: "business" },
    autonomy: 2,
    tools: ["ver_finanzas_resumen", "ver_hoy", "capturar", "proponer_cambio"],
    needs: ["anthropic"],
  }),
  // ——— Mis negocios (equipo según el rubro) ———
  A({
    key: "ecommerce_manager",
    name: "Ecommerce Manager",
    department: "negocios",
    specialty: "Tienda online",
    description: "Ventas, pedidos, más vendidos y stock bajo de la tienda WooCommerce.",
    engine: { kind: "engine", engine: "negocios", href: "/negocios" },
    autonomy: 1,
    tools: ["ver_negocios"],
    needs: ["woocommerce"],
    ventureKinds: ["libreria", "mayorista", "tienda", "editorial"],
  }),
  A({
    key: "stock_intelligence",
    name: "Stock Intelligence",
    department: "negocios",
    specialty: "Stock y rotación",
    description: "Productos de mayor rotación, stock bajo y qué reponer (del punto de venta o de WooCommerce).",
    engine: { kind: "engine", engine: "negocios", href: "/comercios" },
    autonomy: 1,
    tools: ["ver_negocios"],
    needs: ["woocommerce"],
    reuses: "Comercios (punto de venta y stock)",
    ventureKinds: ["libreria", "mayorista", "tienda"],
  }),
  A({
    key: "pricing",
    name: "Pricing Agent",
    department: "negocios",
    specialty: "Precios y márgenes",
    description: "Compara tus precios con la competencia y los costos de cada proveedor para cuidar el margen.",
    engine: { kind: "engine", engine: "competencia", href: "/negocios" },
    autonomy: 1,
    tools: ["ver_negocios"],
    ventureKinds: ["libreria", "mayorista", "tienda", "editorial"],
  }),
  A({
    key: "sales_analyst",
    name: "Sales Analyst",
    department: "negocios",
    specialty: "Ventas y márgenes del mes",
    description: "Ventas, margen bruto, resultado y tendencia de 12 meses de cada negocio.",
    engine: { kind: "engine", engine: "negocios", href: "/negocios" },
    autonomy: 1,
    tools: ["ver_negocios"],
    ventureKinds: ["libreria", "editorial", "mayorista", "tienda", "servicios", "otro"],
  }),
  A({
    key: "supplier_intelligence",
    name: "Wholesale & Supplier Intelligence",
    department: "negocios",
    specialty: "Proveedores",
    description: "Proveedor más barato por producto, plazos de entrega, mínimos y calificación.",
    engine: { kind: "engine", engine: "competencia", href: "/negocios" },
    autonomy: 1,
    tools: ["ver_negocios"],
    ventureKinds: ["libreria", "mayorista", "tienda", "editorial"],
  }),
  A({
    key: "marketing_manager",
    name: "Marketing Manager",
    department: "negocios",
    specialty: "Marketing y contenidos",
    description: "Campañas, calendario de temporada y textos en el tono de cada negocio.",
    engine: { kind: "ai", aiKey: "content" },
    autonomy: 2,
    tools: ["ver_negocios", "capturar", "crear_tarea"],
    needs: ["anthropic"],
    ventureKinds: ["libreria", "editorial", "mayorista", "tienda", "servicios"],
  }),
  A({
    key: "editorial_manager",
    name: "Editorial Manager",
    department: "negocios",
    specialty: "Catálogo, manuscritos y autores",
    description: "Ordena manuscritos, autores y lanzamientos como proyectos con etapas; analiza manuscritos subidos al Cerebro.",
    engine: { kind: "module", href: "/proyectos" },
    autonomy: 2,
    tools: ["listar_proyectos", "leer_documento"],
    reuses: "Proyectos y documentos del Cerebro",
    ventureKinds: ["editorial"],
  }),
  A({
    key: "automation_manager",
    name: "Automation Manager",
    department: "negocios",
    specialty: "Pedidos y procesos automáticos",
    description: "Reglas por evento o programadas, webhooks firmados y avisos para los procesos de cada negocio.",
    engine: { kind: "module", href: "/automatizaciones" },
    autonomy: 4,
    tools: [],
    reuses: "Automatizaciones",
    ventureKinds: ["libreria", "editorial", "mayorista", "tienda", "servicios", "otro"],
  }),
  A({
    key: "new_ventures",
    name: "New Ventures",
    department: "negocios",
    specialty: "Ideas → estudio de viabilidad",
    description: "Demanda, competencia, inversión, costos, ingresos, crecimiento, barreras y riesgos, con VAN y TIR en ¿Conviene?.",
    engine: { kind: "module", href: "/negocios" },
    autonomy: 2,
    tools: ["ver_negocios", "calcular_conviene"],
    reuses: "¿Conviene? → negocio nuevo",
  }),
  // ——— Tecnología ———
  A({
    key: "ai_scout",
    name: "AI Researcher & Tools Scout",
    department: "tech",
    specialty: "Modelos, papers y herramientas nuevas",
    description: "Sigue repositorios nuevos de GitHub (MCP, agentes), Hacker News y arXiv; cada hallazgo se puede pasar a oportunidad para evaluarlo.",
    engine: { kind: "engine", engine: "inteligencia", href: "/inteligencia?canal=ia" },
    autonomy: 1,
    tools: ["ver_inteligencia"],
  }),
  A({
    key: "automation_engineer",
    name: "Automation Engineer",
    department: "tech",
    specialty: "MCP, webhooks e integraciones",
    description: "Servidor MCP con alcances, webhooks entrantes y salientes, automatizaciones y registro de integraciones.",
    engine: { kind: "module", href: "/central/integraciones" },
    autonomy: 3,
    tools: [],
    reuses: "MCP, Automatizaciones e Integraciones",
  }),
  A({
    key: "architect",
    name: "Software Architect & Code Reviewer",
    department: "tech",
    specialty: "Diseño y revisión técnica",
    description: "Revisa decisiones técnicas y planes, con riesgos por severidad.",
    engine: { kind: "ai", aiKey: "code_reviewer" },
    autonomy: 2,
    tools: ["ver_proyecto", "proponer_cambio"],
    needs: ["anthropic"],
  }),
  A({
    key: "cybersecurity",
    name: "Cybersecurity Analyst",
    department: "tech",
    specialty: "Vulnerabilidades y configuración",
    description: "Cruza el catálogo de vulnerabilidades explotadas de CISA con tus sitios WordPress, plugins y PHP; certificados y dominios por vencer.",
    engine: { kind: "engine", engine: "seguridad", href: "/inteligencia?canal=ciber" },
    autonomy: 1,
    tools: ["ver_inteligencia"],
    reuses: "Monitoreo de sitios",
  }),
  A({
    key: "devops",
    name: "DevOps Engineer",
    department: "tech",
    specialty: "Servidores, copias y monitoreo",
    description: "Uptime cada 5 minutos, SSL, dominios, copias cifradas verificadas cada noche y salud del worker.",
    engine: { kind: "module", href: "/activos/monitoreo" },
    autonomy: 4,
    tools: [],
    reuses: "Monitoreo, Copias de seguridad y /api/health",
  }),
  A({
    key: "data_engineer",
    name: "Data Engineer",
    department: "tech",
    specialty: "Procesos y fuentes de datos",
    description: "Historial de cada trabajo del worker (tiempos y errores), fuentes de datos y su estado.",
    engine: { kind: "module", href: "/central/observabilidad" },
    autonomy: 4,
    tools: [],
  }),
  A({
    key: "qa",
    name: "QA Engineer",
    department: "tech",
    specialty: "Control de calidad",
    description: "Checklists antes de publicar un sitio, con lo que falta.",
    engine: { kind: "ai", aiKey: "qa" },
    autonomy: 2,
    tools: ["ver_proyecto", "proponer_cambio"],
    needs: ["anthropic"],
  }),
  A({
    key: "ai_benchmarking",
    name: "AI Benchmarking",
    department: "tech",
    specialty: "Comparar modelos",
    description: "Calidad, velocidad y costo de Claude, GPT, Gemini y modelos locales con las mismas pruebas.",
    engine: { kind: "module", href: "/central/integraciones" },
    autonomy: 1,
    tools: [],
    needs: ["anthropic", "openai", "google_ai"],
  }),
  // ——— Personal OS ———
  A({
    key: "personal_chief",
    name: "Personal Chief of Staff",
    department: "personal",
    specialty: "Semana y objetivos",
    description: "Revisión semanal guiada, foco del día y objetivos que se atrasan.",
    engine: { kind: "engine", engine: "objetivos", href: "/revision-semanal" },
    autonomy: 2,
    tools: ["ver_hoy", "ver_vida"],
    reuses: "Revisión semanal, Vida y Metas del mes",
  }),
  A({
    key: "calendar_manager",
    name: "Calendar Manager",
    department: "personal",
    specialty: "Agenda",
    description: "Clases, reuniones, vencimientos, cumpleaños y recordatorios en un solo calendario, con iCal.",
    engine: { kind: "module", href: "/calendario" },
    autonomy: 4,
    tools: [],
    reuses: "Calendario",
  }),
  A({
    key: "task_manager",
    name: "Task Manager",
    department: "personal",
    specialty: "Tareas y proyectos",
    description: "Prioridades, fechas, recurrencia, subtareas y carga de la semana.",
    engine: { kind: "module", href: "/tareas" },
    autonomy: 3,
    tools: ["crear_tarea", "actualizar_tarea"],
    reuses: "Tareas",
  }),
  A({
    key: "goal_tracker",
    name: "Goal Tracker",
    department: "personal",
    specialty: "Objetivos y ritmo",
    description: "Metas de vida y del mes con su ritmo: cuáles van atrasadas y cuánto falta por día.",
    engine: { kind: "engine", engine: "objetivos", href: "/vida/metas" },
    autonomy: 1,
    tools: ["ver_vida", "metas_del_mes"],
    reuses: "Vida → Metas y Negocio → Metas del mes",
  }),
  A({
    key: "knowledge_manager",
    name: "Knowledge Manager",
    department: "personal",
    specialty: "Notas, documentos y memoria",
    description: "Busca en notas, documentos, decisiones y la memoria compartida, con la fuente y la fecha.",
    engine: { kind: "engine", engine: "memoria", href: "/cerebro" },
    autonomy: 1,
    tools: ["preguntar_cerebro", "buscar_memoria", "recordar"],
    reuses: "Cerebro",
  }),
  A({
    key: "decision_journal",
    name: "Decision Journal",
    department: "personal",
    specialty: "Decisiones y aprendizaje",
    description: "Decisiones con alternativas, predicción y confianza; al revisarlas mide cuánto acertás.",
    engine: { kind: "engine", engine: "decisiones", href: "/conviene" },
    autonomy: 2,
    tools: ["calcular_conviene"],
    reuses: "¿Conviene?",
  }),
  A({
    key: "research_assistant",
    name: "Research Assistant",
    department: "personal",
    specialty: "Investigación con fuentes",
    description: "Divide el tema en áreas, junta fuentes con fecha y confiabilidad, las contrasta y arma el informe.",
    engine: { kind: "engine", engine: "investigacion", href: "/central/investigaciones" },
    autonomy: 1,
    tools: ["investigar"],
  }),
  A({
    key: "shopping_analyst",
    name: "Shopping Analyst",
    department: "personal",
    specialty: "Compras con criterio",
    description: "Compara productos con criterios y pesos (precio, calidad, garantía, disponibilidad en Argentina) y contado contra cuotas.",
    engine: { kind: "module", href: "/conviene/nueva?tipo=compare" },
    autonomy: 1,
    tools: ["calcular_conviene"],
    reuses: "¿Conviene? → comparar y cuotas",
  }),
  // ——— Académico ———
  A({
    key: "study_planner",
    name: "Study Planner",
    department: "academico",
    specialty: "Materias y evaluaciones",
    description: "Materias, parciales con cuenta regresiva, promedio y plan de estudio convertido en tareas.",
    engine: { kind: "module", href: "/facultad" },
    autonomy: 2,
    tools: ["ver_facultad"],
    reuses: "Facultad",
  }),
  A({
    key: "tutor",
    name: "Tutor",
    department: "academico",
    specialty: "Explicaciones y ejercicios",
    description: "Explica conceptos, arma ejercicios y prepara parciales a partir de tus apuntes y documentos de cada materia.",
    engine: { kind: "ai", aiKey: "tutor" },
    autonomy: 1,
    tools: ["ver_facultad", "preguntar_cerebro", "leer_documento", "capturar"],
    needs: ["anthropic"],
  }),
  // ——— Inteligencia ———
  ...(
    [
      ["world", "World Intelligence", "Geopolítica y economía mundial", "mundo"],
      ["argentina", "Argentina Intelligence", "Economía, regulaciones, impuestos y empresas", "argentina"],
      ["tech_intel", "Tech Intelligence", "Innovación y empresas tecnológicas", "tecnologia"],
      ["ai_intel", "AI Intelligence", "Modelos, investigación y aplicaciones", "ia"],
      ["startups", "Startup Radar", "Startups y modelos de negocio", "startups"],
      ["market_research", "Market Research", "Tus temas: industrias, tendencias y competidores", "mercados"],
      ["cyber_threat", "Cyber Threat Intelligence", "Vulnerabilidades explotadas y alertas", "ciber"],
      ["import_intel", "Import Intelligence", "Importación, aduana y regulaciones argentinas", "importacion"],
    ] as const
  ).map(([key, name, specialty, channel]) =>
    A({
      key,
      name,
      department: "inteligencia",
      specialty,
      description: `Canal «${specialty}»: noticias y alertas de fuentes públicas con fecha, fuente, confiabilidad y relevancia según tus temas.`,
      engine: { kind: "engine", engine: "inteligencia", href: `/inteligencia?canal=${channel}` },
      autonomy: 4,
      tools: ["ver_inteligencia"],
      ...(key === "import_intel" ? { needs: ["alibaba"] } : {}),
    }),
  ),
];

export const agencyAgent = (key: string) => AGENCY_AGENTS.find((a) => a.key === key);
export const agentsOf = (dept: DepartmentKey) => AGENCY_AGENTS.filter((a) => a.department === dept);
export const ventureTeam = (kind: string) => AGENCY_AGENTS.filter((a) => a.ventureKinds?.includes(kind));
export const ENGINE_LABEL: Record<AgentEngine["kind"], string> = { module: "Sección de AGENCYOS", engine: "Motor propio (sin costo)", ai: "Agente de IA" };

/**
 * Ruteo del orquestador: palabras que llevan un pedido a cada agente (sin tildes, en minúscula).
 * Determinista y visible: el plan se puede editar antes de ejecutar.
 */
export const ROUTES: { agent: string; words: string[] }[] = [
  { agent: "investment_committee", words: ["invertir", "comprar accion", "conviene comprar", "comite", "tesis", "cedear", "etf", "accion de", "acciones de"] },
  { agent: "portfolio_manager", words: ["cartera", "portafolio", "diversific", "patrimonio", "concentracion", "rebalance"] },
  { agent: "macro", words: ["dolar", "inflacion", "tasa", "macro", "economia", "riesgo pais", "fed", "brecha", "mep", "ccl"] },
  { agent: "cfo", words: ["finanza", "flujo de caja", "caja", "cobro", "pago", "margen", "rentabil", "gasto", "ingreso", "presupuesto del mes"] },
  { agent: "coo", words: ["operacion", "proceso", "atras", "frenad", "ineficien", "productiv", "carga", "bloque"] },
  { agent: "chief_of_staff", words: ["prioridad", "que hago", "pendiente", "hoy", "semana", "organiz"] },
  { agent: "competitive", words: ["competencia", "competidor", "precio", "proveedor"] },
  { agent: "sales_analyst", words: ["venta", "libreria", "editorial", "bellezatecnia", "negocio", "tienda", "stock"] },
  { agent: "business_development", words: ["oportunidad", "crecer", "nuevo mercado", "cliente potencial", "alianza"] },
  { agent: "research_assistant", words: ["investig", "averigu", "informe sobre", "estudio de", "comparar", "analiza"] },
  { agent: "knowledge_manager", words: ["recorda", "nota", "documento", "que se sobre", "memoria", "dije"] },
  { agent: "decision_journal", words: ["decision", "decidir", "alternativa", "elegir"] },
  { agent: "goal_tracker", words: ["objetivo", "meta", "habito"] },
  { agent: "cybersecurity", words: ["seguridad", "vulnerab", "hack", "wordpress", "plugin"] },
  { agent: "ai_scout", words: ["herramienta", "modelo de ia", "mcp", "github", "agente", "ia "] },
];
