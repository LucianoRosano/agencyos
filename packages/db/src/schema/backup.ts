import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { pk, tz } from "./_common";

/**
 * Copia de seguridad hecha por la app (además del pg_dump del servidor): todos los datos del espacio en un ZIP
 * cifrado (AES-256-GCM con la clave maestra) guardado en el almacenamiento de archivos (disco o S3).
 * El worker hace una por noche y mantiene 7 diarias, 4 semanales y 12 mensuales; también se puede pedir a mano.
 */
export const backupCopy = pgTable(
  "backup_copy",
  {
    id: pk(),
    workspaceId: uuid("workspace_id").notNull(),
    /** auto (la del worker) | manual (pedida desde Configuración). */
    kind: text("kind").notNull(),
    /** ok (se verificó que abre) | failed. */
    status: text("status").notNull(),
    storageKey: text("storage_key"),
    bytes: integer("bytes"),
    /** SHA-256 del archivo cifrado guardado. */
    sha256: text("sha256"),
    tables: integer("tables"),
    rows: integer("rows"),
    error: text("error"),
    createdAt: tz("created_at").notNull().defaultNow(),
    createdBy: text("created_by"),
  },
  (t) => [
    index("backup_copy_ws").on(t.workspaceId, t.createdAt),
    check("backup_copy_kind", sql`${t.kind} in ('auto', 'manual')`),
    check("backup_copy_status", sql`${t.status} in ('ok', 'failed')`),
  ],
);
