import { schema } from "@agencyos/db";
import { eq, getTableColumns } from "drizzle-orm";
import JSZip from "jszip";
import { decryptBytes } from "../shared/crypto";
import { getDb } from "../shared/db";
import { getStorage } from "../shared/storage";
import { verifyExportZip } from "./service";
import { backupTables } from "./tables";

class DryRun extends Error {}

/**
 * Recupera lo que falte desde una copia, SIN pisar ni borrar nada: inserta solo las filas cuyo id ya no está
 * (p. ej. algo borrado de la papelera o un error). Sin `apply` corre todo dentro de una transacción que se deshace
 * y solo informa cuántas filas recuperaría por tabla. Solo para la CLI de administración (`pnpm admin restaurar-copia`).
 */
export async function restoreMissing(zipBuf: Buffer, opts: { workspaceId: string; apply: boolean }) {
  const manifest = await verifyExportZip(zipBuf);
  if (manifest.workspaceId !== opts.workspaceId) throw new Error("La copia es de otro espacio de trabajo");
  const zip = await JSZip.loadAsync(zipBuf);
  const tables = new Map(backupTables().map((t) => [t.name, t]));
  const counts: Record<string, { inCopy: number; missing: number }> = {};
  try {
    await getDb().transaction(async (t) => {
      for (const name of Object.keys(manifest.tables)) {
        const def = tables.get(name);
        const f = zip.file(`datos/${name}.json`);
        if (!def || !f) continue;
        const rows = JSON.parse(await f.async("string")) as Record<string, unknown>[];
        // biome-ignore lint/suspicious/noExplicitAny: columnas genéricas
        const cols = getTableColumns(def.table) as Record<string, any>;
        const dateKeys = Object.entries(cols)
          .filter(([, c]) => c.columnType === "PgTimestamp")
          .map(([k]) => k);
        let missing = 0;
        for (let i = 0; i < rows.length; i += 200) {
          const chunk = rows.slice(i, i + 200).map((r) => {
            const o: Record<string, unknown> = {};
            for (const k of Object.keys(cols)) if (k in r) o[k] = dateKeys.includes(k) && typeof r[k] === "string" ? new Date(r[k] as string) : r[k];
            return o;
          });
          if (!chunk.length) continue;
          const inserted = await t
            .insert(def.table)
            // biome-ignore lint/suspicious/noExplicitAny: inserción genérica
            .values(chunk as any)
            .onConflictDoNothing()
            .returning();
          missing += inserted.length;
        }
        counts[name] = { inCopy: rows.length, missing };
      }
      if (!opts.apply) throw new DryRun();
    });
  } catch (e) {
    if (!(e instanceof DryRun)) throw e;
  }
  return { createdAt: manifest.createdAt, applied: opts.apply, counts };
}

/** Lee una copia guardada (por id) y la descifra. */
export async function loadBackupZip(id: string) {
  const db = getDb();
  const [c] = await db.select().from(schema.backupCopy).where(eq(schema.backupCopy.id, id));
  if (!c?.storageKey) throw new Error("No existe esa copia (o falló)");
  return { workspaceId: c.workspaceId, buf: decryptBytes(await getStorage().get(c.storageKey)) };
}
