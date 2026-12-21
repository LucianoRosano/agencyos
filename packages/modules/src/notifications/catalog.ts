/**
 * Catálogo de avisos: qué eventos notifican, cómo se llaman en Configuración y su prioridad por defecto.
 * `owners` = a quién le llega (dueño y administradores del workspace) salvo que el evento indique otra persona.
 */
export type Priority = "urgent" | "normal" | "low";
export type NotifyGroup =
  | "Día a día"
  | "Trabajo"
  | "Dinero"
  | "Negocio"
  | "Clientes"
  | "Sitios"
  | "Inversiones"
  | "Divisas"
  | "Vida"
  | "Facultad"
  | "Repositorios"
  | "Central"
  | "Agente y Claude"
  | "Seguridad";

export const NOTIFY_EVENTS: { type: string; label: string; group: NotifyGroup; priority: Priority; hint?: string }[] = [
  { type: "resumen.diario", label: "Resumen del día (a la hora que elijas)", group: "Día a día", priority: "normal" },
  { type: "resumen.cierre", label: "Cierre del día (lo que hiciste y lo de mañana)", group: "Día a día", priority: "low" },
  { type: "resumen.semanal", label: "Resumen de la semana (lunes)", group: "Día a día", priority: "normal" },
  { type: "tarea.recordatorio", label: "Tareas con hora (15 minutos antes)", group: "Día a día", priority: "normal" },
  { type: "recordatorio.vence", label: "Vencimientos agendados (días antes y el día)", group: "Día a día", priority: "normal" },
  { type: "tarea.vencida", label: "Tareas que quedaron sin hacer (una vez por día)", group: "Día a día", priority: "normal" },
  { type: "proyecto.fecha_cerca", label: "Un proyecto tiene fecha en 3 días o hoy", group: "Trabajo", priority: "normal" },
  { type: "proyecto.atrasado", label: "Un proyecto se pasó de la fecha objetivo", group: "Trabajo", priority: "normal" },
  { type: "proyecto.frenado", label: "Un proyecto en curso no se mueve hace 2 semanas", group: "Trabajo", priority: "low" },
  { type: "bloqueo.revisar", label: "Día de volver a preguntar por un bloqueo", group: "Trabajo", priority: "normal" },
  { type: "cobro.por_vencer", label: "Un cobro vence en 3 días o mañana", group: "Dinero", priority: "normal" },
  { type: "pago.por_vencer", label: "Un pago vence en 3 días, mañana u hoy", group: "Dinero", priority: "normal" },
  { type: "suscripcion.por_cobrar", label: "Una suscripción está por cobrarte", group: "Dinero", priority: "normal" },
  { type: "cobro.vencido", label: "Cobro vencido", group: "Dinero", priority: "normal" },
  { type: "pago.vencido", label: "Pago vencido", group: "Dinero", priority: "normal" },
  { type: "producto.demo", label: "Alguien pidió una demo desde la página del producto", group: "Clientes", priority: "normal" },
  { type: "presupuesto.visto", label: "El cliente abrió un presupuesto", group: "Clientes", priority: "normal" },
  { type: "presupuesto.aceptado", label: "Presupuesto aceptado", group: "Clientes", priority: "normal" },
  { type: "presupuesto.rechazado", label: "Presupuesto rechazado", group: "Clientes", priority: "normal" },
  { type: "presupuesto.por_vencer", label: "Un presupuesto vence en 2 días sin respuesta", group: "Clientes", priority: "normal" },
  { type: "cliente.en_riesgo", label: "Un cliente pasa a «en riesgo»", group: "Clientes", priority: "normal" },
  { type: "presupuesto.vencido", label: "Presupuesto vencido sin respuesta", group: "Clientes", priority: "low" },
  { type: "oportunidad.ganada", label: "Oportunidad ganada", group: "Clientes", priority: "low" },
  { type: "entrega.aprobada_por_cliente", label: "El cliente aprobó una entrega", group: "Clientes", priority: "normal" },
  { type: "entrega.cambios_pedidos", label: "El cliente pidió cambios", group: "Clientes", priority: "normal" },
  { type: "revision.feedback_cliente", label: "Comentarios del cliente en una revisión", group: "Clientes", priority: "normal" },
  { type: "satisfaccion.respondida", label: "Encuesta de satisfacción respondida", group: "Clientes", priority: "low" },
  { type: "usuario.unido", label: "Alguien aceptó una invitación", group: "Clientes", priority: "low" },
  { type: "sitio.caido", label: "Sitio caído", group: "Sitios", priority: "urgent" },
  { type: "sitio.recuperado", label: "Sitio recuperado", group: "Sitios", priority: "normal" },
  { type: "ssl.por_vencer", label: "Certificado SSL por vencer", group: "Sitios", priority: "normal" },
  { type: "dominio.por_vencer", label: "Dominio por vencer", group: "Sitios", priority: "normal" },
  { type: "auditoria.regresion_detectada", label: "Regresión en una auditoría SEO", group: "Sitios", priority: "normal" },
  { type: "inversion.objetivo", label: "Un activo llegó a tu precio objetivo", group: "Inversiones", priority: "normal" },
  { type: "inversion.revisar", label: "Un activo bajó a tu precio de revisión", group: "Inversiones", priority: "urgent" },
  { type: "inversion.oportunidad", label: "Algo que seguís bajó al precio que esperabas", group: "Inversiones", priority: "normal" },
  { type: "inversion.movimiento", label: "Movimiento fuerte del día (cripto ±10 %, resto ±7 %)", group: "Inversiones", priority: "low" },
  { type: "inversion.senal", label: "El indicador de algo que tenés o seguís cambia de tendencia", group: "Inversiones", priority: "normal" },
  { type: "estrategia.senal", label: "Una estrategia que seguís dice comprar o vender", group: "Inversiones", priority: "normal" },
  { type: "inversion.aporte", label: "Toca un aporte periódico", group: "Inversiones", priority: "normal" },
  { type: "inversion.revision_plan", label: "Fecha de revisión de un plan", group: "Inversiones", priority: "normal" },
  { type: "inversion.resumen_semanal", label: "Resumen de la semana de tus inversiones (sábados)", group: "Inversiones", priority: "low" },
  { type: "divisas.alerta", label: "Tus alertas de dólar y monedas (cuando se cumplen)", group: "Divisas", priority: "normal" },
  { type: "divisas.movimiento", label: "Un dólar se mueve 3 % o más en el día", group: "Divisas", priority: "normal" },
  { type: "vida.cumpleanos", label: "Cumpleaños de tu gente (el día antes y el día)", group: "Vida", priority: "normal" },
  { type: "vida.contacto", label: "A quién llamar esta semana (los lunes)", group: "Vida", priority: "low" },
  { type: "vida.habitos_pendientes", label: "Hábitos de hoy que faltan marcar (20:30)", group: "Vida", priority: "normal" },
  { type: "vida.meta_revisar", label: "Fecha de revisión de una meta", group: "Vida", priority: "normal" },
  { type: "vida.presupuesto", label: "Un gasto llegó al 80 % del tope o se pasó", group: "Vida", priority: "normal" },
  { type: "meta.cumplida", label: "Cumpliste una meta del mes", group: "Negocio", priority: "normal" },
  { type: "meta.atrasada", label: "Metas del mes atrasadas (los lunes)", group: "Negocio", priority: "normal" },
  { type: "evaluacion.revisar", label: "¿Cómo salió una decisión? (el día que marcaste para revisarla)", group: "Negocio", priority: "normal" },
  { type: "facultad.evaluacion", label: "Parciales, TP y finales (7, 3 y 1 día antes, y el día)", group: "Facultad", priority: "normal" },
  { type: "objetivo.pregunta", label: "El agente te hace una pregunta", group: "Agente y Claude", priority: "normal" },
  { type: "objetivo.plan_propuesto", label: "El agente propuso un plan", group: "Agente y Claude", priority: "normal" },
  { type: "objetivo.aprobacion_pedida", label: "El agente pide aprobación para un paso", group: "Agente y Claude", priority: "normal" },
  { type: "central.informe", label: "Informe diario, semanal ejecutivo o mensual de la Central", group: "Central", priority: "low" },
  { type: "central.alerta", label: "Algo te afecta: vulnerabilidad en tu stack u oportunidad nueva", group: "Central", priority: "normal" },
  {
    type: "monitoreo.senal",
    label: "Algo falló o está por vencer (centro de monitoreo)",
    group: "Central",
    priority: "normal",
    hint: "Uno por causa y por día; lo crítico suena aunque sea horario de descanso si lo permitís.",
  },
  { type: "objetivo.aprobacion", label: "Un objetivo espera tu decisión", group: "Central", priority: "normal" },
  { type: "objetivo.vencido", label: "Un objetivo pasó su fecha límite", group: "Central", priority: "low" },
  { type: "objetivo.para_revisar", label: "Un objetivo terminó y espera tu revisión", group: "Agente y Claude", priority: "normal" },
  { type: "aprobacion.solicitada", label: "Claude propone un cambio", group: "Agente y Claude", priority: "normal" },
  { type: "agente.actividad", label: "Todo lo que hace Claude por MCP", group: "Agente y Claude", priority: "low" },
  { type: "security.new_device", label: "Inicio de sesión desde un dispositivo nuevo", group: "Seguridad", priority: "urgent" },
  { type: "copia.fallida", label: "La copia de seguridad de la noche no se pudo hacer", group: "Seguridad", priority: "urgent" },
];

const BY_TYPE = new Map(NOTIFY_EVENTS.map((e) => [e.type, e]));
export const eventMeta = (type: string) => BY_TYPE.get(type);
export const defaultPriority = (type: string): Priority => BY_TYPE.get(type)?.priority ?? "normal";
