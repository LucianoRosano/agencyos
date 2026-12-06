import { assertCan, type Ctx, notFound, systemCtx, todayAR, validation } from "@agencyos/core";
import { audit } from "@agencyos/core/events";
import { schema } from "@agencyos/db";
import { and, desc, eq, getTableColumns, inArray, isNull } from "drizzle-orm";
import JSZip from "jszip";
import { ownerIds } from "../invest/alerts";
import { notify } from "../notifications/notify";
import { decryptBytes, encryptBytes } from "../shared/crypto";
import { getDb } from "../shared/db";
import { log } from "../shared/log";
import { getStorage, sha256 } from "../shared/storage";
import { copiesToDelete } from "./retention";
import { backupTables, canExportTable } from "./tables";

/** Versión del formato del ZIP (manifest.json). */
export const BACKUP_FORMAT = 1;

const safeName = (s: string) =>
  s
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100) || "sin-titulo";

export type Manifest = {
  format: number;
  app: "agencyos";
  workspaceId: string;
  createdAt: string;
  /** Filas por tabla (nombre de la tabla en la base). */
  tables: Record<string, number>;
};

/**
 * Arma el ZIP con todos los datos del espacio que esta persona puede ver: `datos/<tabla>.json` (una tabla por archivo,
 * con el nombre que tiene en la base), las notas en Markdown (Obsidian) y un `manifest.json` para poder recuperarlo.
 * Sin contraseñas, tokens ni claves.
 */
export async function buildExportZip(ctx: Ctx) {
  const db = getDb();
  const zip = new JSZip();
  const [ws] = await db.select().from(schema.workspace).where(eq(schema.workspace.id, ctx.workspaceId));
  zip.file("workspace.json", JSON.stringify(ws, null, 2));
  const shopIds = (await db.select({ id: schema.shop.id }).from(schema.shop).where(eq(schema.shop.workspaceId, ctx.workspaceId))).map((s) => s.id);
  const manifest: Manifest = { format: BACKUP_FORMAT, app: "agencyos", workspaceId: ctx.workspaceId, createdAt: new Date().toISOString(), tables: {} };
  let rows = 0;
  for (const { name, table, scope } of backupTables()) {
    if (!canExportTable(ctx, name)) continue;
    // biome-ignore lint/suspicious/noExplicitAny: acceso genérico a la columna de alcance
    const cols = getTableColumns(table) as any;
    const data =
      scope === "workspace"
        ? await db.select().from(table).where(eq(cols.workspaceId, ctx.workspaceId))
        : shopIds.length
          ? await db.select().from(table).where(inArray(cols.shopId, shopIds))
          : [];
    manifest.tables[name] = data.length;
    rows += data.length;
    zip.file(`datos/${name}.json`, JSON.stringify(data, null, 2));
  }
  const notes = await db
    .select()
    .from(schema.note)
    .where(and(eq(schema.note.workspaceId, ctx.workspaceId), isNull(schema.note.deletedAt)));
  const used = new Set<string>();
  for (const n of notes) {
    const folder = n.folderPath ? `${n.folderPath.split("/").map(safeName).join("/")}/` : "";
    let file = `notas/${folder}${safeName(n.title)}.md`;
    let k = 2;
    while (used.has(file)) file = `notas/${folder}${safeName(n.title)} (${k++}).md`;
    used.add(file);
    const fm =
      Object.keys(n.frontmatter ?? {}).length || n.aliases.length
        ? `---\n${Object.entries({ ...n.frontmatter, ...(n.aliases.length ? { aliases: n.aliases } : {}) })
            .map(([k2, v]) => `${k2}: ${Array.isArray(v) ? `[${v.join(", ")}]` : String(v)}`)
            .join("\n")}\n---\n\n`
        : "";
    zip.file(file, fm + n.bodyMd);
  }
  zip.file("manifest.json", JSON.stringify(manifest, null, 2));
  zip.file(
    "LEEME.txt",
    [
      `Copia de AGENCYOS · ${manifest.createdAt}`,
      "",
      "- datos/*.json: una tabla por archivo (con el nombre que tiene en la base).",
      "- notas/: tus notas en Markdown, abribles con Obsidian.",
      "- manifest.json: cuántas filas hay de cada tabla (sirve para recuperar lo que falte).",
      "- No incluye contraseñas, tokens ni claves. Los archivos subidos (PDF, imágenes) los cubre el backup del servidor.",
      "",
    ].join("\n"),
  );
  const buf = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 6 } });
  return { buf, manifest, tables: Object.keys(manifest.tables).length, rows };
}

/** Abre un ZIP y verifica que esté completo (manifest y un JSON legible por tabla con la cantidad de filas anotada). */
export async function verifyExportZip(buf: Buffer): Promise<Manifest> {
  const zip = await JSZip.loadAsync(buf);
  const mf = zip.file("manifest.json");
  if (!mf) throw new Error("La copia no tiene manifest.json");
  const manifest = JSON.parse(await mf.async("string")) as Manifest;
  if (manifest.app !== "agencyos" || manifest.format !== BACKUP_FORMAT) throw new Error("Formato de copia desconocido");
  for (const [name, n] of Object.entries(manifest.tables)) {
    const f = zip.file(`datos/${name}.json`);
    if (!f) throw new Error(`Falta datos/${name}.json`);
    const rows = JSON.parse(await f.async("string")) as unknown[];
    if (!Array.isArray(rows) || rows.length !== n) throw new Error(`datos/${name}.json no tiene las ${n} filas esperadas`);
  }
  return manifest;
}

/** Las copias guardan todo, incluido lo personal: solo las maneja quien puede verlo todo (el dueño). */
function assertBackupAccess(ctx: Ctx) {
  assertCan(ctx, "read", "export");
  assertCan(ctx, "read", "investment");
  assertCan(ctx, "read", "life");
}

const copyKey = (workspaceId: string, stamp: string, id: string) => `copias/${workspaceId}/${stamp}-${id.slice(-8)}.zip.enc`;

/**
 * Hace una copia de seguridad: arma el ZIP, lo cifra (AES-256-GCM, clave maestra APP_ENCRYPTION_KEY), lo guarda en el
 * almacenamiento, lo vuelve a leer, lo descifra y verifica que abra completo. Después aplica la retención.
 * Si algo falla queda registrada como fallida (y la del worker avisa).
 */
export async function createBackup(ctx: Ctx, kind: "auto" | "manual") {
  assertBackupAccess(ctx);
  const db = getDb();
  const storage = getStorage();
  const now = new Date();
  const [row] = await db
    .insert(schema.backupCopy)
    .values({ workspaceId: ctx.workspaceId, kind, status: "failed", error: "En curso", createdBy: ctx.userId, createdAt: now })
    .returning();
  if (!row) throw new Error("No se pudo registrar la copia");
  try {
    const { buf, tables, rows } = await buildExportZip(ctx);
    const enc = encryptBytes(buf);
    const stamp = now.toISOString().replace(/[:.]/g, "").slice(0, 15);
    const key = copyKey(ctx.workspaceId, stamp, row.id);
    await storage.put(key, enc);
    // Verificación de verdad: se lee lo guardado, se descifra y se abre.
    const back = await storage.get(key);
    if (sha256(back) !== sha256(enc)) throw new Error("Lo guardado no coincide con lo escrito");
    await verifyExportZip(decryptBytes(back));
    const [ok] = await db
      .update(schema.backupCopy)
      .set({ status: "ok", error: null, storageKey: key, bytes: enc.length, sha256: sha256(enc), tables, rows })
      .where(eq(schema.backupCopy.id, row.id))
      .returning();
    await audit(db, ctx, { action: "backup.app", targetType: "backup_copy", targetId: row.id, after: { kind, bytes: enc.length, tables, rows } });
    await pruneBackups(ctx.workspaceId);
    return ok ?? row;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await db
      .update(schema.backupCopy)
      .set({ status: "failed", error: message.slice(0, 500) })
      .where(eq(schema.backupCopy.id, row.id));
    throw e;
  }
}

/** Borra (archivo y registro) las copias que quedan fuera de la retención y las fallidas viejas (se guardan 10). */
export async function pruneBackups(workspaceId: string) {
  const db = getDb();
  const storage = getStorage();
  const all = await db.select().from(schema.backupCopy).where(eq(schema.backupCopy.workspaceId, workspaceId)).orderBy(desc(schema.backupCopy.createdAt));
  const ok = all.filter((c) => c.status === "ok");
  const drop = new Set(copiesToDelete(ok.map((c) => ({ id: c.id, kind: c.kind as "auto" | "manual", day: todayAR(c.createdAt), createdAt: c.createdAt }))));
  for (const c of all.filter((x) => x.status === "failed" && x.error !== "En curso").slice(10)) drop.add(c.id);
  for (const c of all.filter((x) => drop.has(x.id))) {
    if (c.storageKey) await storage.delete(c.storageKey).catch((e) => log.warn({ err: String(e), key: c.storageKey }, "backup: no se pudo borrar"));
    await db.delete(schema.backupCopy).where(eq(schema.backupCopy.id, c.id));
  }
  return drop.size;
}

export async function listBackups(ctx: Ctx) {
  assertBackupAccess(ctx);
  return getDb()
    .select({
      id: schema.backupCopy.id,
      kind: schema.backupCopy.kind,
      status: schema.backupCopy.status,
      bytes: schema.backupCopy.bytes,
      tables: schema.backupCopy.tables,
      rows: schema.backupCopy.rows,
      error: schema.backupCopy.error,
      createdAt: schema.backupCopy.createdAt,
    })
    .from(schema.backupCopy)
    .where(eq(schema.backupCopy.workspaceId, ctx.workspaceId))
    .orderBy(desc(schema.backupCopy.createdAt))
    .limit(40);
}

/** La última copia buena (para Configuración → Estado). */
export async function lastGoodBackup(workspaceId: string) {
  const [c] = await getDb()
    .select({ createdAt: schema.backupCopy.createdAt, bytes: schema.backupCopy.bytes })
    .from(schema.backupCopy)
    .where(and(eq(schema.backupCopy.workspaceId, workspaceId), eq(schema.backupCopy.status, "ok")))
    .orderBy(desc(schema.backupCopy.createdAt))
    .limit(1);
  return c ?? null;
}

/** Descarga una copia ya descifrada (ZIP). La ruta pide la contraseña antes. */
export async function readBackup(ctx: Ctx, id: string) {
  assertBackupAccess(ctx);
  const db = getDb();
  const [c] = await db
    .select()
    .from(schema.backupCopy)
    .where(and(eq(schema.backupCopy.id, id), eq(schema.backupCopy.workspaceId, ctx.workspaceId)));
  if (!c?.storageKey || c.status !== "ok") throw notFound("La copia");
  const enc = await getStorage().get(c.storageKey);
  if (c.sha256 && sha256(enc) !== c.sha256) throw validation("La copia guardada está dañada (no coincide su huella). Usá otra.");
  const buf = decryptBytes(enc);
  await audit(db, ctx, { action: "backup.download", targetType: "backup_copy", targetId: id, after: { bytes: buf.length } });
  return { buf, createdAt: c.createdAt };
}

/** Job de la noche: una copia por espacio de trabajo. Si falla, avisa al dueño (urgente). */
export async function dailyBackups() {
  const db = getDb();
  const spaces = await db.select({ id: schema.workspace.id }).from(schema.workspace);
  let ok = 0;
  let failed = 0;
  for (const w of spaces) {
    try {
      await createBackup(systemCtx(w.id), "auto");
      ok++;
    } catch (e) {
      failed++;
      log.error({ err: String(e), workspaceId: w.id }, "backup: falló la copia de la noche");
      const users = await ownerIds(w.id);
      if (users.length)
        await notify({
          workspaceId: w.id,
          userIds: users,
          type: "copia.fallida",
          title: "La copia de seguridad de esta noche no se pudo hacer",
          body: `${e instanceof Error ? e.message : String(e)}`.slice(0, 300),
          url: "/configuracion/datos",
          dedupeKey: `backup:failed:${w.id}:${todayAR()}`,
          priority: "urgent",
        });
    }
  }
  return { ok, failed };
}
