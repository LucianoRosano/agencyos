import { assertCan, type Ctx } from "@agencyos/core";
import { audit } from "@agencyos/core/events";
import { buildExportZip } from "../backups/service";
import { getDb } from "../shared/db";

/**
 * Exportación total: JSON por tabla (todas las del espacio: agencia, comercios, Vida, inversiones, estrategias…)
 * + notas en Markdown (compatibles con Obsidian). Lo personal solo sale para el dueño. Sin secretos.
 */
export async function exportWorkspace(ctx: Ctx): Promise<Buffer> {
  assertCan(ctx, "read", "export");
  const { buf, tables, rows } = await buildExportZip(ctx);
  await audit(getDb(), ctx, { action: "export.full", targetType: "workspace", targetId: ctx.workspaceId, after: { bytes: buf.length, tables, rows } });
  return buf;
}
