import { sql } from "drizzle-orm";
import { check, date, index, integer, jsonb, numeric, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { baseColumns } from "./_common";

/**
 * Experiencias (docs/22 fase 8): lo que querés hacer, lo que hiciste (recuerdos con puntaje) y viajes con
 * presupuesto, gastos, itinerario y lista de cosas para llevar. Recurso `life` (solo el dueño).
 */

const amount = (n: string) => numeric(n, { precision: 14, scale: 2 });

export const experience = pgTable(
  "experience",
  {
    ...baseColumns(),
    title: text("title").notNull(),
    kind: text("kind").notNull().default("other"),
    status: text("status").notNull().default("wish"),
    place: text("place"),
    link: text("link"),
    cost: amount("cost"),
    currency: text("currency").notNull().default("ARS"),
    durationMinutes: integer("duration_minutes"),
    withWhom: text("with_whom"),
    plannedOn: date("planned_on", { mode: "string" }),
    doneOn: date("done_on", { mode: "string" }),
    /** 1 a 5, al marcarla hecha. */
    rating: integer("rating"),
    /** Lo que te quedó: el recuerdo. */
    memory: text("memory"),
    /** Viaje al que pertenece (si es parte de uno). */
    tripId: uuid("trip_id"),
  },
  (t) => [
    index("experience_ws").on(t.workspaceId, t.status),
    check("experience_kind", sql`${t.kind} in ('food','outdoors','culture','show','sport','learning','social','getaway','other')`),
    check("experience_status", sql`${t.status} in ('wish','planned','done','dropped')`),
    check("experience_currency", sql`${t.currency} in ('ARS','USD')`),
    check("experience_rating", sql`${t.rating} is null or ${t.rating} between 1 and 5`),
  ],
);

export type TripCostRow = { id: string; concept: string; kind: "transport" | "lodging" | "food" | "activities" | "other"; amount: string; paid: boolean };
export type TripStopRow = { id: string; day: string | null; text: string };
export type TripCheckRow = { id: string; text: string; done: boolean };

export const trip = pgTable(
  "trip",
  {
    ...baseColumns(),
    title: text("title").notNull(),
    destination: text("destination"),
    status: text("status").notNull().default("idea"),
    startOn: date("start_on", { mode: "string" }),
    endOn: date("end_on", { mode: "string" }),
    budget: amount("budget"),
    currency: text("currency").notNull().default("ARS"),
    costs: jsonb("costs").$type<TripCostRow[]>().notNull().default([]),
    stops: jsonb("stops").$type<TripStopRow[]>().notNull().default([]),
    checklist: jsonb("checklist").$type<TripCheckRow[]>().notNull().default([]),
    note: text("note"),
    rating: integer("rating"),
    memory: text("memory"),
  },
  (t) => [
    index("trip_ws").on(t.workspaceId, t.startOn),
    check("trip_status", sql`${t.status} in ('idea','planning','booked','done','cancelled')`),
    check("trip_currency", sql`${t.currency} in ('ARS','USD')`),
    check("trip_rating", sql`${t.rating} is null or ${t.rating} between 1 and 5`),
    check("trip_dates", sql`${t.endOn} is null or ${t.startOn} is null or ${t.endOn} >= ${t.startOn}`),
  ],
);
