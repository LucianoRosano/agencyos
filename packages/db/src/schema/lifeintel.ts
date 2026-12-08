import { sql } from "drizzle-orm";
import { check, date, index, integer, jsonb, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { baseColumns, pk, tz } from "./_common";

/**
 * Inteligencia personal (docs/22 fases 9 y 11). Recurso `life` (solo el dueño).
 * - profile_fact: lo que el sistema sabe de vos, con fuente, confianza y estado. Lo derivado entra como «sugerido».
 * - life_balance_month: foto mensual del equilibrio para ver la evolución (se guarda al mirarlo; sin datos, sin foto).
 */
export const profileFact = pgTable(
  "profile_fact",
  {
    ...baseColumns(),
    /** Regla que lo derivó (null si lo escribiste vos). Si lo descartás, esa regla no lo vuelve a sugerir. */
    key: text("key"),
    statement: text("statement").notNull(),
    category: text("category").notNull().default("other"),
    domain: text("domain").notNull().default("plan"),
    source: text("source").notNull().default("manual"),
    confidence: integer("confidence").notNull().default(100),
    status: text("status").notNull().default("suggested"),
    evidence: text("evidence"),
    observedOn: date("observed_on", { mode: "string" }).notNull(),
    decidedAt: tz("decided_at"),
  },
  (t) => [
    index("profile_fact_ws").on(t.workspaceId, t.status),
    uniqueIndex("profile_fact_key").on(t.workspaceId, t.key),
    check("profile_fact_status", sql`${t.status} in ('suggested','validated','rejected')`),
    check("profile_fact_source", sql`${t.source} in ('manual','derived')`),
    check("profile_fact_confidence", sql`${t.confidence} between 0 and 100`),
  ],
);

export const lifeBalanceMonth = pgTable(
  "life_balance_month",
  {
    id: pk(),
    workspaceId: uuid("workspace_id").notNull(),
    month: text("month").notNull(),
    score: integer("score"),
    dims: jsonb("dims").$type<{ dim: string; score: number | null }[]>().notNull().default([]),
    updatedAt: tz("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("life_balance_month_ws").on(t.workspaceId, t.month)],
);
