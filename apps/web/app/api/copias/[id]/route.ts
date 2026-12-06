import { verifyPassword } from "@agencyos/modules/auth/reauth";
import { readBackup } from "@agencyos/modules/backups/service";
import { requireCtx } from "@/lib/session";

export const dynamic = "force-dynamic";

/** Descarga una copia de seguridad (ya descifrada, en ZIP). Pide la contraseña: tiene todos tus datos. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireCtx();
  const { id } = await params;
  const { password } = (await req.json().catch(() => ({}))) as { password?: string };
  try {
    await verifyPassword(ctx.user.id, password ?? "");
  } catch {
    return new Response("Contraseña incorrecta", { status: 403 });
  }
  try {
    const { buf, createdAt } = await readBackup(ctx, id);
    const name = `agencyos-copia-${createdAt.toISOString().slice(0, 16).replace(/[:T]/g, "-")}.zip`;
    return new Response(new Uint8Array(buf), {
      headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store" },
    });
  } catch (e) {
    return new Response(e instanceof Error ? e.message : "No se pudo leer la copia", { status: 404 });
  }
}
