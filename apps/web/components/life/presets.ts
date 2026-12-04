/** Datos fijos de Vida que usan tanto el servidor como el cliente (no pueden vivir en un módulo "use client"). */

export type PaperPreset = { title: string; kind: string; notify: number; months?: number };

/** Papeles comunes con su aviso sugerido (para no arrancar de cero). */
export const PAPER_PRESETS: PaperPreset[] = [
  { title: "DNI", kind: "id_doc", notify: 60 },
  { title: "Pasaporte", kind: "id_doc", notify: 120 },
  { title: "Licencia de conducir", kind: "id_doc", notify: 45 },
  { title: "VTV", kind: "vehicle", notify: 30, months: 12 },
  { title: "Seguro del auto", kind: "vehicle", notify: 15, months: 12 },
  { title: "Patente", kind: "vehicle", notify: 7 },
  { title: "Prepaga / obra social", kind: "health", notify: 15, months: 12 },
  { title: "Chequeo médico anual", kind: "health", notify: 30, months: 12 },
  { title: "Contrato de alquiler", kind: "home", notify: 90 },
  { title: "Seguro del hogar", kind: "home", notify: 15, months: 12 },
  { title: "Ganancias / Bienes Personales", kind: "tax", notify: 30, months: 12 },
  { title: "Garantía de…", kind: "warranty", notify: 30 },
];
