import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, jsonb, numeric, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { baseColumns, pk, tz } from "./_common";

/**
 * Hogar y proyectos DIY (docs/22 fase 7). Recurso `life` (solo el dueño). Sin archivos propios todavía:
 * los archivos de la Biblioteca son de todo el espacio, así que fotos y diagramas van como enlaces.
 */

const amount = (n: string) => numeric(n, { precision: 14, scale: 2 });

/** Inventario: electrodomésticos, dispositivos, muebles, herramientas… con garantía y compra. */
export const homeItem = pgTable(
  "home_item",
  {
    ...baseColumns(),
    name: text("name").notNull(),
    kind: text("kind").notNull().default("appliance"),
    room: text("room"),
    brand: text("brand"),
    model: text("model"),
    serial: text("serial"),
    purchasedOn: date("purchased_on", { mode: "string" }),
    price: amount("price"),
    currency: text("currency").notNull().default("ARS"),
    store: text("store"),
    warrantyUntil: date("warranty_until", { mode: "string" }),
    /** Dónde está la factura o el manual (Drive, mail, cajón). */
    invoiceRef: text("invoice_ref"),
    note: text("note"),
  },
  (t) => [
    index("home_item_ws").on(t.workspaceId),
    check("home_item_kind", sql`${t.kind} in ('appliance','device','furniture','tool','vehicle','other')`),
    check("home_item_currency", sql`${t.currency} in ('ARS','USD')`),
  ],
);

/** Mantenimiento que se repite (cambiar el filtro, service del aire, limpiar la caldera). */
export const homeMaintenance = pgTable(
  "home_maintenance",
  {
    ...baseColumns(),
    title: text("title").notNull(),
    itemId: uuid("item_id"),
    everyMonths: integer("every_months").notNull(),
    lastDone: date("last_done", { mode: "string" }),
    nextDue: date("next_due", { mode: "string" }).notNull(),
    note: text("note"),
  },
  (t) => [index("home_maintenance_ws").on(t.workspaceId, t.nextDue), check("home_maintenance_every", sql`${t.everyMonths} between 1 and 120`)],
);

/** Reparaciones: qué se rompió, quién lo arregla, cuánto costó. */
export const homeRepair = pgTable(
  "home_repair",
  {
    ...baseColumns(),
    title: text("title").notNull(),
    itemId: uuid("item_id"),
    status: text("status").notNull().default("open"),
    who: text("who"),
    cost: amount("cost"),
    currency: text("currency").notNull().default("ARS"),
    openedOn: date("opened_on", { mode: "string" }).notNull(),
    doneOn: date("done_on", { mode: "string" }),
    note: text("note"),
  },
  (t) => [
    index("home_repair_ws").on(t.workspaceId),
    check("home_repair_status", sql`${t.status} in ('open','waiting','done')`),
    check("home_repair_currency", sql`${t.currency} in ('ARS','USD')`),
  ],
);

export type DiyComponentRow = { id: string; name: string; qty: number; price: string | null; have: boolean; link: string | null };
export type DiyToolRow = { id: string; name: string; have: boolean };
export type DiyLinkRow = { id: string; title: string; url: string };

/** Proyecto propio (electrónica, carpintería, casa…): componentes, herramientas, presupuesto y enlaces. */
export const diyProject = pgTable(
  "diy_project",
  {
    ...baseColumns(),
    title: text("title").notNull(),
    kind: text("kind").notNull().default("electronics"),
    status: text("status").notNull().default("idea"),
    goal: text("goal"),
    budget: amount("budget"),
    currency: text("currency").notNull().default("ARS"),
    /** Habilidad de Aprender que practicás con este proyecto (anotar un avance cuenta como práctica). */
    skillId: uuid("skill_id"),
    components: jsonb("components").$type<DiyComponentRow[]>().notNull().default([]),
    tools: jsonb("tools").$type<DiyToolRow[]>().notNull().default([]),
    links: jsonb("links").$type<DiyLinkRow[]>().notNull().default([]),
    startedOn: date("started_on", { mode: "string" }),
    finishedOn: date("finished_on", { mode: "string" }),
  },
  (t) => [
    index("diy_project_ws").on(t.workspaceId),
    check("diy_project_kind", sql`${t.kind} in ('electronics','woodwork','home','software','other')`),
    check("diy_project_status", sql`${t.status} in ('idea','planning','building','paused','done')`),
    check("diy_project_currency", sql`${t.currency} in ('ARS','USD')`),
  ],
);

/** Bitácora del proyecto: avances, problemas, soluciones y notas. */
export const diyLog = pgTable(
  "diy_log",
  {
    id: pk(),
    workspaceId: uuid("workspace_id").notNull(),
    projectId: uuid("project_id").notNull(),
    day: date("day", { mode: "string" }).notNull(),
    kind: text("kind").notNull().default("progress"),
    text: text("text").notNull(),
    /** Para problemas: si ya está resuelto. */
    resolved: boolean("resolved").notNull().default(false),
    /** Para soluciones: el problema que resuelve. */
    solves: uuid("solves"),
    createdAt: tz("created_at").notNull().defaultNow(),
  },
  (t) => [index("diy_log_project").on(t.projectId, t.day), check("diy_log_kind", sql`${t.kind} in ('progress','problem','solution','note')`)],
);
