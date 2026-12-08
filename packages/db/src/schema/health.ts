import { sql } from "drizzle-orm";
import { check, customType, date, index, integer, numeric, pgTable, text, time, uniqueIndex } from "drizzle-orm/pg-core";
import { baseColumns } from "./_common";

/**
 * Salud y rendimiento (docs/22 fase 6). Recurso `health`, separado de `life`: solo el dueño, fuera de «read:all»
 * y de «read:life». Las notas van cifradas (AES-256-GCM). No hay diagnósticos: solo lo que anotás o importás.
 */

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });

/** Un dato: sueño (h), pasos, entrenamiento (min + km opcional), agua (L), peso (kg) o comida. */
export const healthLog = pgTable(
  "health_log",
  {
    ...baseColumns(),
    day: date("day", { mode: "string" }).notNull(),
    kind: text("kind").notNull(),
    value: numeric("value", { precision: 10, scale: 2 }),
    minutes: integer("minutes"),
    /** Calidad del sueño, intensidad del entrenamiento o cómo comiste (1 a 5). */
    quality: integer("quality"),
    /** Tipo de entrenamiento o comida (texto corto, sin cifrar). */
    label: text("label"),
    noteEnc: bytea("note_enc"),
    source: text("source").notNull().default("manual"),
    /** Para no duplicar al importar el mismo archivo dos veces. */
    externalId: text("external_id"),
  },
  (t) => [
    index("health_log_ws_day").on(t.workspaceId, t.day),
    uniqueIndex("health_log_external").on(t.workspaceId, t.externalId),
    check("health_log_kind", sql`${t.kind} in ('sleep','steps','workout','water','weight','meal')`),
    check("health_log_source", sql`${t.source} in ('manual','csv')`),
    check("health_log_quality", sql`${t.quality} is null or ${t.quality} between 1 and 5`),
    check("health_log_value", sql`${t.value} is null or ${t.value} >= 0`),
    check("health_log_minutes", sql`${t.minutes} is null or ${t.minutes} between 0 and 1440`),
  ],
);

/** Tus objetivos de bienestar (uno por tipo). */
export const healthTarget = pgTable(
  "health_target",
  {
    ...baseColumns(),
    kind: text("kind").notNull(),
    value: numeric("value", { precision: 10, scale: 2 }).notNull(),
  },
  (t) => [
    uniqueIndex("health_target_kind").on(t.workspaceId, t.kind),
    check("health_target_kind_chk", sql`${t.kind} in ('sleep','steps','workouts','water')`),
    check("health_target_value", sql`${t.value} > 0`),
  ],
);

/** Turnos, controles periódicos, estudios y vacunas. */
export const healthCheckup = pgTable(
  "health_checkup",
  {
    ...baseColumns(),
    title: text("title").notNull(),
    kind: text("kind").notNull().default("appointment"),
    /** Profesional o lugar (opcional). */
    who: text("who"),
    dueOn: date("due_on", { mode: "string" }),
    at: time("at"),
    /** Si se repite: cada cuántos meses (al marcarlo hecho, se agenda el siguiente). */
    everyMonths: integer("every_months"),
    doneOn: date("done_on", { mode: "string" }),
    noteEnc: bytea("note_enc"),
  },
  (t) => [
    index("health_checkup_ws").on(t.workspaceId),
    check("health_checkup_kind", sql`${t.kind} in ('appointment','checkup','test','vaccine')`),
    check("health_checkup_every", sql`${t.everyMonths} is null or ${t.everyMonths} between 1 and 120`),
  ],
);
