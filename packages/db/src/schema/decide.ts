import { sql } from "drizzle-orm";
import { check, date, index, jsonb, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { baseColumns, tz } from "./_common";

/**
 * «¿Conviene?»: una evaluación guardada (venta, compra, cuotas o negocio) con los números que cargaste, pros y
 * contras, lo que decidiste y, más adelante, cómo salió (para aprender de cada decisión).
 */
export const decisionEval = pgTable(
  "decision_eval",
  {
    ...baseColumns(),
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    currency: text("currency").notNull().default("ARS"),
    /** Valores de los campos tal como se escribieron (texto). */
    inputs: jsonb("inputs").$type<Record<string, string>>().notNull().default({}),
    /** Pros y contras con su peso (1 a 3). */
    pros: jsonb("pros").$type<{ text: string; kind: "pro" | "con"; weight: number }[]>().notNull().default([]),
    notesMd: text("notes_md"),
    /** Veredicto calculado al guardar (good | doubt | bad). */
    verdict: text("verdict").notNull(),
    /** Qué decidiste: pending | yes | no. */
    choice: text("choice").notNull().default("pending"),
    decidedOn: date("decided_on", { mode: "string" }),
    /** Cuándo mirar cómo salió (te llega un aviso ese día). */
    reviewOn: date("review_on", { mode: "string" }),
    reviewNotifiedOn: date("review_notified_on", { mode: "string" }),
    /** Cómo salió: better | as_expected | worse, y qué aprendiste. */
    outcome: text("outcome"),
    learnedMd: text("learned_md"),
    clientId: uuid("client_id"),
    projectId: uuid("project_id"),
    reviewedAt: tz("reviewed_at"),
  },
  (t) => [
    index("decision_eval_ws").on(t.workspaceId),
    check("decision_eval_kind", sql`${t.kind} in ('sale', 'purchase', 'installments', 'business', 'compare', 'import')`),
    check("decision_eval_currency", sql`${t.currency} in ('ARS', 'USD')`),
    check("decision_eval_choice", sql`${t.choice} in ('pending', 'yes', 'no')`),
  ],
);
