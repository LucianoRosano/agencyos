import { createHash } from "node:crypto";
import { assertCan, type Ctx, formatDateTime, type SignatureStrokes, shortHash, signatureSvg } from "@agencyos/core";
import { schema } from "@agencyos/db";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "../shared/db";
import { getQuoteDocument } from "./queries";

type Doc = NonNullable<Awaited<ReturnType<typeof getQuoteDocument>>>;

/**
 * Huella (SHA-256) de lo que el cliente aceptó: número, versión, fechas, textos, ítems, totales y plan de cobro.
 * Deja afuera la marca y los datos de contacto (cambiarlos después no altera lo acordado).
 */
export function quoteDocHash(doc: Doc): string {
  const content = {
    number: doc.number,
    version: doc.version,
    title: doc.title,
    currency: doc.currency,
    exchangeRateRef: doc.exchangeRateRef,
    issueDate: doc.issueDate,
    validUntil: doc.validUntil,
    introMd: doc.introMd,
    scopeMd: doc.scopeMd,
    exclusionsMd: doc.exclusionsMd,
    termsMd: doc.termsMd,
    notesMd: doc.notesMd,
    items: doc.items,
    totals: doc.totals,
    plan: doc.plan,
  };
  return createHash("sha256").update(JSON.stringify(content)).digest("hex");
}

export type QuoteAcceptance = {
  signerName: string;
  at: Date;
  ip: string | null;
  userAgent: string | null;
  via: "public" | "portal" | null;
  signature: SignatureStrokes | null;
  signatureKind: "drawn" | "typed";
  docHash: string | null;
  version: number;
  /** El documento de esa versión coincide con lo aceptado (null si es una aceptación anterior a la huella). */
  intact: boolean | null;
};

/**
 * Constancia de aceptación de un presupuesto: quién, cuándo, desde dónde, con qué firma y si el documento sigue igual.
 * El contexto ya pasó por el control de acceso (ficha interna, enlace público o portal).
 */
export async function acceptanceFor(ctx: Ctx, quoteId: string): Promise<QuoteAcceptance | null> {
  const [d] = await getDb()
    .select()
    .from(schema.quoteDecision)
    .where(and(eq(schema.quoteDecision.quoteId, quoteId), eq(schema.quoteDecision.workspaceId, ctx.workspaceId), eq(schema.quoteDecision.decision, "accepted")))
    .orderBy(desc(schema.quoteDecision.at))
    .limit(1);
  if (!d) return null;
  const doc = await getQuoteDocument(ctx, quoteId, d.versionId);
  return {
    signerName: d.signerName,
    at: d.at,
    ip: d.ip,
    userAgent: d.userAgent,
    via: d.via === "public" || d.via === "portal" ? d.via : null,
    signature: (d.signature as SignatureStrokes | null) ?? null,
    signatureKind: d.signatureKind === "drawn" ? "drawn" : "typed",
    docHash: d.docHash,
    version: doc?.version ?? 1,
    intact: d.docHash && doc ? quoteDocHash(doc) === d.docHash : null,
  };
}

/** Constancia para la ficha interna del presupuesto. */
export async function quoteAcceptance(ctx: Ctx, quoteId: string) {
  assertCan(ctx, "read", "quote");
  return acceptanceFor(ctx, quoteId);
}

/** Bloque de aceptación para el documento (HTML del PDF y vista previa). */
export function acceptanceBlock(a: QuoteAcceptance) {
  return {
    signerName: a.signerName,
    when: formatDateTime(a.at),
    via: a.via === "portal" ? "el portal de clientes" : "el enlace del presupuesto",
    signatureSvg: a.signature ? signatureSvg(a.signature, { color: "#1b1b1b", label: `Firma de ${a.signerName}` }) : null,
    hash: a.docHash ? shortHash(a.docHash) : null,
  };
}
