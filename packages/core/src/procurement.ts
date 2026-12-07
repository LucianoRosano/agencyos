/**
 * Compras y proveedores (docs/21 §2): comparación de cotizaciones con criterios explícitos y estimador del costo de
 * importación. Las alícuotas por defecto son **supuestos típicos, no verificados**: cambian por posición arancelaria,
 * régimen y normativa vigente. Siempre se muestran como supuestos y se pide confirmarlas con el despachante.
 */

export type QuoteInput = {
  id: string;
  currency: string;
  unitPrice: number;
  leadTimeDays: number | null;
  /** Calificación del proveedor (1–5) o null si no lo calificaste. */
  supplierRating: number | null;
  /** Días de plazo de pago (0 = contado/anticipado). */
  paymentTermsDays: number | null;
};

export type QuoteWeights = { price: number; leadTime: number; rating: number; paymentTerms: number };
export const DEFAULT_QUOTE_WEIGHTS: QuoteWeights = { price: 45, leadTime: 20, rating: 20, paymentTerms: 15 };
export const QUOTE_CRITERIA_LABEL: Record<keyof QuoteWeights, string> = {
  price: "Precio",
  leadTime: "Demora de entrega",
  rating: "Calificación del proveedor",
  paymentTerms: "Plazo de pago",
};

export type ScoredQuote = {
  id: string;
  score: number;
  parts: Record<keyof QuoteWeights, number | null>;
  notes: string[];
};

/** 0 a 1, donde 1 es lo mejor. Si todos son iguales, todos valen 1. */
function norm(values: (number | null)[], higherIsBetter: boolean): (number | null)[] {
  const known = values.filter((v): v is number => v !== null && Number.isFinite(v));
  if (!known.length) return values.map(() => null);
  const min = Math.min(...known);
  const max = Math.max(...known);
  return values.map((v) => {
    if (v === null || !Number.isFinite(v)) return null;
    if (max === min) return 1;
    return higherIsBetter ? (v - min) / (max - min) : (max - v) / (max - min);
  });
}

/**
 * Puntaje 0–100 de cada cotización **dentro de la misma moneda** (no se compara pesos con dólares sin un tipo de
 * cambio explícito). Un criterio sin dato no suma ni resta: se reparte su peso entre los demás y se anota.
 */
export function scoreQuotes(quotes: QuoteInput[], weights: QuoteWeights = DEFAULT_QUOTE_WEIGHTS): { byCurrency: Record<string, ScoredQuote[]> } {
  const groups = new Map<string, QuoteInput[]>();
  for (const q of quotes) groups.set(q.currency, [...(groups.get(q.currency) ?? []), q]);
  const byCurrency: Record<string, ScoredQuote[]> = {};
  for (const [cur, qs] of groups) {
    const price = norm(
      qs.map((q) => q.unitPrice),
      false,
    );
    const lead = norm(
      qs.map((q) => q.leadTimeDays),
      false,
    );
    const rating = norm(
      qs.map((q) => q.supplierRating),
      true,
    );
    const terms = norm(
      qs.map((q) => q.paymentTermsDays),
      true,
    );
    byCurrency[cur] = qs
      .map((q, i) => {
        const parts = { price: price[i] ?? null, leadTime: lead[i] ?? null, rating: rating[i] ?? null, paymentTerms: terms[i] ?? null };
        let wsum = 0;
        let acc = 0;
        const notes: string[] = [];
        for (const k of Object.keys(parts) as (keyof QuoteWeights)[]) {
          const v = parts[k];
          if (v === null) {
            if (weights[k] > 0) notes.push(`Sin dato de ${QUOTE_CRITERIA_LABEL[k].toLowerCase()}`);
            continue;
          }
          wsum += weights[k];
          acc += weights[k] * v;
        }
        return { id: q.id, score: wsum > 0 ? Math.round((acc / wsum) * 100) : 0, parts, notes };
      })
      .sort((a, b) => b.score - a.score);
  }
  return { byCurrency };
}

export type ImportInput = {
  /** Valor FOB total en USD. */
  fobUsd: number;
  freightUsd: number;
  /** Seguro en USD; si es null se supone 1 % de FOB + flete. */
  insuranceUsd: number | null;
  quantity: number;
  /** Tipo de cambio ARS por USD. */
  fxRate: number;
  /** Derecho de importación (%) según la posición arancelaria. */
  dutyPct: number;
  /** Tasa de estadística (%). */
  statisticsPct: number;
  vatPct: number;
  additionalVatPct: number;
  incomeTaxPct: number;
  grossIncomePct: number;
  /** Honorarios del despachante, gastos de puerto/depósito y flete interno, en ARS. */
  brokerArs: number;
  portArs: number;
  inlandArs: number;
};

/** Supuestos típicos (no verificados) para completar el formulario. Confirmalos con tu despachante. */
export const IMPORT_DEFAULTS: Pick<ImportInput, "dutyPct" | "statisticsPct" | "vatPct" | "additionalVatPct" | "incomeTaxPct" | "grossIncomePct"> = {
  dutyPct: 16,
  statisticsPct: 3,
  vatPct: 21,
  additionalVatPct: 20,
  incomeTaxPct: 6,
  grossIncomePct: 2.5,
};

export type ImportLine = { key: string; label: string; ars: number; recoverable: boolean };
export type ImportResult = {
  cifUsd: number;
  lines: ImportLine[];
  /** Plata que tenés que poner en total (incluye impuestos que después podés computar). */
  cashArs: number;
  /** Lo que queda como costo real si sos responsable inscripto y computás IVA y percepciones. */
  landedArs: number;
  landedPerUnitArs: number | null;
  landedPerUnitUsd: number | null;
  /** Costo final sobre FOB (cuánto se encarece cada dólar de mercadería). */
  multiplier: number | null;
  assumptions: string[];
};

/**
 * Costo de importación estimado: CIF → derechos y tasa → IVA y percepciones (recuperables si sos responsable
 * inscripto) → gastos locales. Es una estimación para comparar opciones, no una liquidación aduanera.
 */
export function importCost(i: ImportInput): ImportResult {
  const assumptions: string[] = [
    "Alícuotas a confirmar con tu despachante: cambian según la posición arancelaria, el régimen y la normativa vigente.",
    "IVA y percepciones se consideran recuperables solo si sos responsable inscripto y las computás.",
  ];
  const insurance = i.insuranceUsd ?? (i.fobUsd + i.freightUsd) * 0.01;
  if (i.insuranceUsd === null) assumptions.push("Seguro supuesto en 1 % de FOB + flete.");
  const cifUsd = i.fobUsd + i.freightUsd + insurance;
  const cif = cifUsd * i.fxRate;
  const duty = (cif * i.dutyPct) / 100;
  const stats = (cif * i.statisticsPct) / 100;
  const vatBase = cif + duty + stats;
  const lines: ImportLine[] = [
    { key: "cif", label: "Mercadería + flete + seguro (CIF)", ars: cif, recoverable: false },
    { key: "duty", label: `Derecho de importación (${i.dutyPct} %)`, ars: duty, recoverable: false },
    { key: "stats", label: `Tasa de estadística (${i.statisticsPct} %)`, ars: stats, recoverable: false },
    { key: "vat", label: `IVA (${i.vatPct} %)`, ars: (vatBase * i.vatPct) / 100, recoverable: true },
    { key: "vat_add", label: `Percepción de IVA adicional (${i.additionalVatPct} %)`, ars: (vatBase * i.additionalVatPct) / 100, recoverable: true },
    { key: "income", label: `Percepción de Ganancias (${i.incomeTaxPct} %)`, ars: (vatBase * i.incomeTaxPct) / 100, recoverable: true },
    { key: "gross", label: `Percepción de Ingresos Brutos (${i.grossIncomePct} %)`, ars: (vatBase * i.grossIncomePct) / 100, recoverable: true },
    { key: "broker", label: "Despachante", ars: i.brokerArs, recoverable: false },
    { key: "port", label: "Puerto y depósito", ars: i.portArs, recoverable: false },
    { key: "inland", label: "Flete hasta tu depósito", ars: i.inlandArs, recoverable: false },
  ];
  const cashArs = lines.reduce((s, l) => s + l.ars, 0);
  const landedArs = lines.filter((l) => !l.recoverable).reduce((s, l) => s + l.ars, 0);
  const q = i.quantity > 0 ? i.quantity : null;
  return {
    cifUsd,
    lines: lines.map((l) => ({ ...l, ars: Math.round(l.ars) })),
    cashArs: Math.round(cashArs),
    landedArs: Math.round(landedArs),
    landedPerUnitArs: q ? landedArs / q : null,
    landedPerUnitUsd: q && i.fxRate > 0 ? landedArs / i.fxRate / q : null,
    multiplier: i.fobUsd > 0 && i.fxRate > 0 ? landedArs / (i.fobUsd * i.fxRate) : null,
    assumptions,
  };
}

export const PURCHASE_ORDER_STATUSES = ["borrador", "aprobada", "enviada", "recibida_parcial", "recibida", "cancelada"] as const;
export type PurchaseOrderStatus = (typeof PURCHASE_ORDER_STATUSES)[number];
export const PURCHASE_ORDER_STATUS_LABEL: Record<PurchaseOrderStatus, string> = {
  borrador: "Borrador",
  aprobada: "Aprobada",
  enviada: "Enviada por vos",
  recibida_parcial: "Recibida en parte",
  recibida: "Recibida",
  cancelada: "Cancelada",
};

/** Transiciones válidas de una orden de compra. AGENCYOS nunca la envía: «enviada» la marca la persona. */
export const PURCHASE_ORDER_NEXT: Record<PurchaseOrderStatus, PurchaseOrderStatus[]> = {
  borrador: ["aprobada", "cancelada"],
  aprobada: ["enviada", "cancelada"],
  enviada: ["recibida_parcial", "recibida", "cancelada"],
  recibida_parcial: ["recibida"],
  recibida: [],
  cancelada: [],
};
