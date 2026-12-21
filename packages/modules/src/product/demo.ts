import { assertCan, systemCtx, validation, zEmail, zOptText, zPhone, zRequired } from "@agencyos/core";
import { recordEvent } from "@agencyos/core/events";
import { schema } from "@agencyos/db";
import { z } from "zod";
import { notify } from "../notifications/notify";
import { installWorkspaceId } from "../shared/brand";
import { getDb } from "../shared/db";

/**
 * Pedido de demo desde la página pública del producto (/producto, vuelta 24).
 * Cae en la Bandeja del negocio dueño de la instalación y avisa a dueños y administradores.
 * No manda nada afuera: quien lo recibe decide cómo y cuándo responder.
 */
export const demoRequestInput = z
  .object({
    name: zRequired(80, "Tu nombre"),
    business: zOptText(120),
    email: zEmail,
    phone: zPhone,
    message: zOptText(1000),
    /** Trampa para robots: un campo oculto que una persona nunca completa. */
    website: z.string().optional(),
  })
  .superRefine((v, c) => {
    if (!v.email && !v.phone) c.addIssue({ code: "custom", path: ["email"], message: "Dejanos un email o un teléfono para responderte" });
  });

export type DemoRequestResult = { received: true };

export async function requestDemo(raw: unknown): Promise<DemoRequestResult> {
  const input = demoRequestInput.parse(raw);
  // Robot: se responde igual que a una persona, pero no se guarda nada.
  if (input.website?.trim()) return { received: true };
  const workspaceId = await installWorkspaceId();
  if (!workspaceId) throw validation("Todavía no se puede pedir una demo. Probá más tarde.");
  const ctx = { ...systemCtx(workspaceId), actor: { type: "system" as const, id: null, name: "Página del producto" } };
  assertCan(ctx, "create", "inbox");
  const lines = [
    `Pedido de demo: ${input.name}${input.business ? ` (${input.business})` : ""}`,
    [input.email, input.phone].filter(Boolean).join(" · "),
    input.message ?? "",
  ].filter(Boolean);
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.inboxItem)
      .values({ workspaceId, createdBy: null, text: lines.join("\n").slice(0, 2000), suggestedType: "task", source: "producto" })
      .returning();
    if (!row) throw new Error("No se pudo guardar el pedido");
    await recordEvent(t, ctx, {
      type: "producto.demo_pedida",
      entityType: "inbox_item",
      entityId: row.id,
      summary: `Pidió una demo: ${input.name}${input.business ? ` (${input.business})` : ""}`,
    });
    await notify(
      {
        workspaceId,
        type: "producto.demo",
        title: `Pedido de demo: ${input.name}`,
        body: input.business ?? null,
        url: "/bandeja",
        entityType: "inbox_item",
        entityId: row.id,
        dedupeKey: `demo:${row.id}`,
      },
      t,
    );
    return { received: true as const };
  });
}
