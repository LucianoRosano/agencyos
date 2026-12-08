import { verifyPassword } from "@agencyos/modules/auth/reauth";
import { exportPersonal } from "@agencyos/modules/life/intel";
import { apiCtx } from "@/lib/session";

export const dynamic = "force-dynamic";

/** Exporta los datos personales (Vida) en JSON. Pide la contraseña otra vez, como la exportación completa. */
export async function POST(req: Request) {
  const ctx = await apiCtx();
  if (!ctx) return new Response("Sin sesión", { status: 401 });
  const { password } = (await req.json().catch(() => ({}))) as { password?: string };
  try {
    await verifyPassword(ctx.user.id, password ?? "");
  } catch {
    return new Response("Contraseña incorrecta", { status: 403 });
  }
  try {
    const data = await exportPersonal(ctx);
    return new Response(JSON.stringify(data, null, 2), {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="vida-export.json"`,
        "cache-control": "no-store",
      },
    });
  } catch {
    return new Response("Sin permiso", { status: 403 });
  }
}
