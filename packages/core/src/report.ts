/**
 * Modelo de los informes para imprimir (lo arman los módulos y lo dibuja @agencyos/pdf/report).
 * Solo tipos: seguro para el cliente.
 */
export type ReportBrand = { name: string; initials: string; email: string | null; phone: string | null; website: string | null; city?: string | null };
export type ReportFact = { k: string; v: string; hl?: boolean; big?: boolean };
export type ReportColumn = { label: string; align?: "r"; width?: string };
export type ReportBlock =
  | { type: "facts"; items: ReportFact[] }
  | { type: "table"; columns: ReportColumn[]; rows: string[][]; total?: string[]; empty?: string; note?: string; highlight?: number[] }
  | { type: "bars"; rows: { label: string; value: number; display: string }[]; empty?: string; max?: number }
  | { type: "list"; items: { title: string; meta?: string; body?: string; mark?: string }[]; empty?: string }
  | { type: "checklist"; items: { title: string; meta?: string; done?: boolean }[]; empty?: string }
  | { type: "text"; md: string }
  | { type: "note"; text: string }
  | { type: "subtitle"; text: string }
  | { type: "lines"; label?: string; count: number };
export type ReportSection = { title: string; blocks: ReportBlock[]; pageBreak?: boolean };
export type ReportDoc = {
  brand: ReportBrand;
  /** Línea chica sobre el título: «Informe de ventas · ARS». */
  eyebrow: string;
  title: string;
  /** Texto bajo el título (período, alcance). */
  subtitle?: string;
  generatedOn: string; // YYYY-MM-DD
  facts?: ReportFact[];
  sections: ReportSection[];
  closing?: string;
  /** Texto corto para el encabezado de cada página. */
  short?: string;
};
