/**
 * Textos del pipeline del CRM, aparte de `L` para que el JS de las pantallas del CRM no descargue la tabla
 * completa (presupuesto de JS inicial < 170 KB por ruta). `L.stage`, `L.lostReason` y `L.quoteStatus` son estos mismos.
 */
export const STAGE_LABEL = {
  new: "Nuevo",
  contacted: "Contactado",
  meeting: "Reunión",
  proposal_sent: "Propuesta enviada",
  negotiation: "Negociación",
  won: "Ganada",
  lost: "Perdida",
} as const;
export const LOST_REASON_LABEL = { price: "Precio", time: "Tiempo", competitor: "Eligió otro", no_answer: "Sin respuesta", other: "Otro" } as const;
export const QUOTE_STATUS_LABEL = {
  draft: "Borrador",
  sent: "Enviado",
  viewed: "Visto",
  accepted: "Aceptado",
  rejected: "Rechazado",
  expired: "Vencido",
  void: "Anulado",
} as const;
