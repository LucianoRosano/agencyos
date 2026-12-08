import { sql } from "drizzle-orm";
import { check, date, index, integer, jsonb, numeric, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { baseColumns, pk, tz } from "./_common";

/**
 * Plata personal (docs/22 fase 5): objetivos de ahorro, bienes y deudas (para el patrimonio) y compras planificadas.
 * Los movimientos, cuentas y presupuesto siguen siendo los de Finanzas (libro Personal): acá no hay otra contabilidad.
 */

const amount = (n: string) => numeric(n, { precision: 14, scale: 2 });

export const savingsGoal = pgTable(
  "savings_goal",
  {
    ...baseColumns(),
    title: text("title").notNull(),
    target: amount("target").notNull(),
    currency: text("currency").notNull().default("ARS"),
    /** Si está vinculado a una cuenta, lo ahorrado es el saldo de esa cuenta; si no, la suma de los aportes. */
    accountId: uuid("account_id"),
    /** Cuánto pensás apartar por mes (opcional). */
    monthly: amount("monthly"),
    startDate: date("start_date", { mode: "string" }).notNull(),
    dueDate: date("due_date", { mode: "string" }),
    goalId: uuid("goal_id"),
    status: text("status").notNull().default("active"),
  },
  (t) => [
    index("savings_goal_ws").on(t.workspaceId),
    check("savings_goal_status", sql`${t.status} in ('active','done','dropped')`),
    check("savings_goal_currency", sql`${t.currency} in ('ARS','USD')`),
    check("savings_goal_target_pos", sql`${t.target} > 0`),
  ],
);

/** Aporte (o retiro, en negativo) a un objetivo no vinculado a una cuenta. */
export const savingsMove = pgTable(
  "savings_move",
  {
    id: pk(),
    workspaceId: uuid("workspace_id").notNull(),
    goalId: uuid("goal_id").notNull(),
    day: date("day", { mode: "string" }).notNull(),
    amount: amount("amount").notNull(),
    note: text("note"),
    createdAt: tz("created_at").notNull().defaultNow(),
  },
  (t) => [index("savings_move_goal").on(t.goalId, t.day), check("savings_move_nonzero", sql`${t.amount} <> 0`)],
);

export const lifeAsset = pgTable(
  "life_asset",
  {
    ...baseColumns(),
    name: text("name").notNull(),
    kind: text("kind").notNull().default("other"),
    value: amount("value").notNull(),
    currency: text("currency").notNull().default("ARS"),
    valuedOn: date("valued_on", { mode: "string" }).notNull(),
    note: text("note"),
  },
  (t) => [
    index("life_asset_ws").on(t.workspaceId),
    check("life_asset_kind", sql`${t.kind} in ('property','vehicle','valuable','loan_given','debt','other')`),
    check("life_asset_currency", sql`${t.currency} in ('ARS','USD')`),
    check("life_asset_value_pos", sql`${t.value} >= 0`),
  ],
);

export type PurchaseAlternative = { id: string; title: string; price: string | null; note: string };

export const plannedPurchase = pgTable(
  "planned_purchase",
  {
    ...baseColumns(),
    title: text("title").notNull(),
    price: amount("price").notNull(),
    currency: text("currency").notNull().default("ARS"),
    /** 1 = la necesito, 2 = me haría bien, 3 = me gustaría. */
    priority: integer("priority").notNull().default(2),
    wantBy: date("want_by", { mode: "string" }),
    /** Hasta cuándo conviene esperar antes de decidir (enfriamiento). */
    waitUntil: date("wait_until", { mode: "string" }),
    alternatives: jsonb("alternatives").$type<PurchaseAlternative[]>().notNull().default([]),
    status: text("status").notNull().default("thinking"),
    note: text("note"),
    decidedAt: tz("decided_at"),
  },
  (t) => [
    index("planned_purchase_ws").on(t.workspaceId, t.status),
    check("planned_purchase_status", sql`${t.status} in ('thinking','bought','dropped')`),
    check("planned_purchase_priority", sql`${t.priority} between 1 and 3`),
    check("planned_purchase_currency", sql`${t.currency} in ('ARS','USD')`),
    check("planned_purchase_price_pos", sql`${t.price} > 0`),
  ],
);
