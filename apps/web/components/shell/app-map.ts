/**
 * Mapa de AGENCYOS: para qué sirve cada sección y qué hay adentro. Lo usan la pantalla «Mapa» y la paleta
 * (buscar «gastos» lleva a Finanzas aunque no diga «Finanzas»). Seguro para el cliente.
 */
export const APP_MAP: Record<string, { what: string; inside: string[] }> = {
  hoy: {
    what: "Tu día: lo que vence, lo que sigue y por dónde seguir.",
    inside: ["Tareas de hoy y vencidas", "Agenda", "Plata por cobrar y pagar", "Metas del mes", "Seguir donde estabas"],
  },
  bandeja: { what: "Todo lo que capturaste al pasar, para ordenar después.", inside: ["Ideas", "Gastos rápidos", "Links", "Notas sueltas"] },
  central: {
    what: "Tu agencia de IA: le pedís algo y reparte el trabajo entre los agentes, junta los resultados y marca contradicciones.",
    inside: [
      "Misiones",
      "Agentes por departamento",
      "Memoria compartida y personal",
      "Oportunidades",
      "Investigaciones",
      "Informes diario, semanal y mensual",
      "Integraciones",
      "Observabilidad",
    ],
  },
  negocios: {
    what: "Tus negocios propios e ideas: resultados por mes, competencia, proveedores y viabilidad.",
    inside: ["Ventas, costos y margen", "Precios de la competencia", "Proveedores más baratos", "Estudio de viabilidad", "WooCommerce"],
  },
  inteligencia: {
    what: "Noticias y alertas con fuente y fecha, ordenadas por lo que te importa.",
    inside: ["Mundo", "Argentina", "Tecnología e IA", "Startups", "Ciberseguridad", "Importación", "Tus temas"],
  },
  negocio: { what: "Cómo va el negocio en números.", inside: ["Ingresos y gastos del mes", "Metas del mes", "Clientes nuevos", "Embudo de ventas"] },
  clientes: {
    what: "Tus clientes, contactos y oportunidades de venta.",
    inside: ["Ficha del cliente", "Salud de la relación", "Contactos", "Oportunidades", "Respuestas rápidas", "WhatsApp"],
  },
  proyectos: {
    what: "Cada trabajo con su avance, próximo paso, bloqueos y entregas.",
    inside: ["Etapas", "Entregas", "Bloqueos", "Horas", "Plantillas de proyecto"],
  },
  tareas: { what: "Todo lo que tenés que hacer, por fecha.", inside: ["Hoy", "Próximas", "Sin fecha", "Completadas", "Tablero"] },
  presupuestos: { what: "Presupuestos para clientes, con PDF y enlace para aceptar.", inside: ["Servicios y precios", "Versiones", "Firma del cliente"] },
  finanzas: {
    what: "La plata: movimientos, cuentas, cobros, pagos y suscripciones.",
    inside: ["Ingresos y gastos", "Cuentas", "Por cobrar", "Por pagar", "Suscripciones", "Abonos mensuales", "Reportes"],
  },
  sitios: { what: "Los sitios web que hacés y mantenés.", inside: ["Contenidos", "Requisitos", "Lanzamiento", "Revisiones del cliente"] },
  activos: { what: "Dominios, hostings, certificados y accesos técnicos.", inside: ["Vencimientos", "Monitoreo de caídas", "SSL"] },
  seo: { what: "Auditorías SEO de los sitios.", inside: ["Problemas por página", "Lighthouse", "Auditorías programadas"] },
  repositorios: { what: "Tus repos de GitHub ordenados y con su salud.", inside: ["Tipo y estado", "Planes de cambios", "Plantillas"] },
  informes: {
    what: "Todo para imprimir: elegís el período y bajás el PDF.",
    inside: ["Ventas", "Compras y gastos", "Tareas", "Agenda", "Notas", "Metas", "Inversiones", "Facultad"],
  },
  conviene: {
    what: "Pensar antes de decidir: ¿conviene vender, comprar, pagar en cuotas o arrancar un negocio?",
    inside: ["Veredicto con los números", "Pros y contras", "Cómo salió", "Aprendizajes"],
  },
  comercios: { what: "Los comercios que usan tu sistema (SaaS).", inside: ["Cajas", "Reportes semanales"] },
  biblioteca: { what: "Archivos, logos, kits de marca y plantillas reutilizables.", inside: ["Carpetas", "Versiones", "Kits de marca"] },
  inversiones: {
    what: "Tu cartera: cripto, acciones, ETFs, bonos y su plan.",
    inside: [
      "Cartera",
      "Operaciones",
      "Estudiar una cripto, acción o ETF (por qué sube o baja)",
      "Comité de inversión",
      "Plan de cada activo",
      "Informe anual para el contador",
    ],
  },
  divisas: {
    what: "Dólar oficial, MEP, blue, CCL, tarjeta y cripto, euro y otras monedas: qué pasa, qué conviene y cómo te afecta.",
    inside: [
      "Todos los dólares con brecha y variaciones",
      "Qué está pasando y por qué (inflación, tasa, riesgo país)",
      "Qué conviene hoy y dónde comprar más barato",
      "Si el dólar sube o baja: qué productos y sectores se ven afectados",
      "Calculadora de monedas",
      "Alertas de precio",
    ],
  },
  vida: {
    what: "Tu vida personal organizada: hábitos, metas, tu gente, papeles que vencen y tu plata del mes.",
    inside: [
      "Hábitos con racha (rutinas de mañana, tarde y noche)",
      "Metas con avance",
      "Cumpleaños y a quién llamar",
      "Papeles (DNI, VTV, seguros)",
      "Presupuesto por categoría",
      "Rueda de la vida mensual",
    ],
  },
  trading: {
    what: "Mercados con datos reales identificados, estrategias probadas con costos, práctica en papel y repaso del pasado. Nada opera dinero real.",
    inside: [
      "Terminal de gráficos (indicadores, dibujos, varias pantallas)",
      "Mapa de mercados, Forex y Futuros",
      "Régimen de mercado",
      "Estrategias, pruebas y Arena",
      "Papel, Repaso y Academia",
      "Diario, Riesgo, Alertas y Listas",
      "Datos y su calidad",
    ],
  },
  notas: { what: "Tus anotaciones, con carpetas, enlaces entre notas y diarias.", inside: ["Carpetas", "Notas diarias", "Plantillas de nota"] },
  cerebro: {
    what: "Preguntale a todo lo que guardaste (notas, documentos, decisiones).",
    inside: ["Preguntar", "Documentos (PDF, Word)", "Grafo de conexiones"],
  },
  calendario: { what: "Todo lo que tiene fecha, en un solo lugar.", inside: ["Tareas", "Cobros y pagos", "Vencimientos", "Evaluaciones de la facultad"] },
  facultad: { what: "Materias, parciales, finales y notas.", inside: ["Materias", "Evaluaciones", "Plan de estudio"] },
  control: { what: "Objetivos para Claude y las habilidades del agente.", inside: ["Objetivos", "Skills"] },
  revision: { what: "Una vez por semana: mirar lo hecho, ordenar y planificar.", inside: ["Lo que hiciste", "Lo que quedó", "Plan de la semana"] },
  automatizaciones: { what: "Reglas que hacen cosas solas cuando pasa algo.", inside: ["Reglas", "Webhooks", "Historial"] },
  ia: { what: "Proveedores de IA y agentes.", inside: ["Modelos", "Agentes", "Uso"] },
};

/** Otras pantallas que no están en el menú pero conviene encontrar. */
export const EXTRA_PAGES = [
  { href: "/central/misiones", label: "Misiones de la Central", what: "Lo que le pediste a la Central y qué respondió cada agente." },
  { href: "/central/memoria", label: "Memoria de la Central", what: "Reglas, preferencias y datos que los agentes tienen que recordar." },
  { href: "/central/oportunidades", label: "Oportunidades", what: "Ideas de negocio, producto o inversión para evaluar, detectadas en tus datos." },
  { href: "/central/investigaciones", label: "Investigaciones", what: "Un tema investigado con fuentes públicas por área, contrastadas." },
  { href: "/central/informes", label: "Informes de la Central", what: "Informe diario, semanal ejecutivo y mensual, con PDF." },
  { href: "/central/observabilidad", label: "Observabilidad", what: "Trabajos programados, errores y costo de la IA." },
  { href: "/inversiones/comite", label: "Comité de inversión", what: "Seis miradas votan sobre un activo. Nunca opera." },
  { href: "/notificaciones", label: "Notificaciones", what: "Todos tus avisos, para leer y archivar." },
  { href: "/configuracion/notificaciones", label: "Qué avisos me llegan", what: "Elegí por tipo: campana, celular o email, y horario de silencio." },
  { href: "/configuracion", label: "Configuración", what: "Tu cuenta, la marca, seguridad y el espacio de trabajo." },
  { href: "/bienvenida", label: "Bienvenida", what: "Los datos de tu negocio y qué secciones usás, en un solo paso." },
  { href: "/papelera", label: "Papelera", what: "Lo que borraste: se puede recuperar." },
  { href: "/configuracion/actividad", label: "Actividad", what: "Todo lo que pasó, quién y cuándo." },
  { href: "/foco", label: "Modo foco", what: "Una sola tarea en pantalla, con temporizador." },
  { href: "/mapa", label: "Mapa de AGENCYOS", what: "Dónde está cada cosa." },
  { href: "/ayuda", label: "Ayuda", what: "Guías paso a paso, glosario y preguntas frecuentes." },
];

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** ¿La sección responde a lo que escribiste? Busca en el nombre, la descripción y lo que hay adentro. */
export function mapMatches(q: string, label: string, key?: string) {
  const words = norm(q).split(/\s+/).filter(Boolean);
  if (!words.length) return false;
  const m = key ? APP_MAP[key] : undefined;
  const hay = norm([label, m?.what ?? "", ...(m?.inside ?? [])].join(" "));
  return words.every((w) => hay.includes(w));
}
