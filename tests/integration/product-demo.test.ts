import { getDb, schema } from "@agencyos/db";
import { requestDemo } from "@agencyos/modules/product/demo";
import { installWorkspaceId } from "@agencyos/modules/shared/brand";
import { and, eq, inArray, like } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { makeWorkspace } from "./helpers";

const items = async (workspaceId: string, text: string) =>
  getDb()
    .select()
    .from(schema.inboxItem)
    .where(and(eq(schema.inboxItem.workspaceId, workspaceId), like(schema.inboxItem.text, `%${text}%`)));

describe("pedido de demo (página del producto)", () => {
  it("cae en la Bandeja del negocio dueño de la instalación y avisa", async () => {
    await makeWorkspace(); // asegura que haya al menos un negocio
    const ws = await installWorkspaceId();
    expect(ws).toBeTruthy();
    const tag = `Demo ${Date.now()}`;
    await requestDemo({ name: tag, business: "Estudio Sur", email: "hola@estudiosur.com", phone: "", message: "Perdemos presupuestos" });
    const [row] = await items(ws as string, tag);
    expect(row?.source).toBe("producto");
    expect(row?.text).toContain("Estudio Sur");
    expect(row?.text).toContain("hola@estudiosur.com");
    expect(row?.text).toContain("Perdemos presupuestos");
    const notes = await getDb()
      .select()
      .from(schema.notification)
      .where(eq(schema.notification.dedupeKey, `demo:${row?.id}`));
    const owners = await getDb()
      .select()
      .from(schema.membership)
      .where(and(eq(schema.membership.workspaceId, ws as string), inArray(schema.membership.role, ["owner", "admin"]), eq(schema.membership.status, "active")));
    expect(notes).toHaveLength(owners.length); // un aviso por dueño o administrador
    expect(notes[0]?.title ?? `Pedido de demo: ${tag}`).toBe(`Pedido de demo: ${tag}`);
  });

  it("pide un nombre y un email o teléfono", async () => {
    await expect(requestDemo({ name: "", email: "", phone: "" })).rejects.toMatchObject({ name: "ZodError" });
    await expect(requestDemo({ name: "Ana", email: "", phone: "" })).rejects.toMatchObject({ name: "ZodError" });
    await expect(requestDemo({ name: "Ana", email: "no-es-un-email" })).rejects.toMatchObject({ name: "ZodError" });
  });

  it("un robot que completa el campo trampa recibe «ok» pero no se guarda nada", async () => {
    const ws = (await installWorkspaceId()) as string;
    const tag = `Robot ${Date.now()}`;
    await expect(requestDemo({ name: tag, email: "bot@spam.com", website: "http://spam.example" })).resolves.toEqual({ received: true });
    expect(await items(ws, tag)).toHaveLength(0);
  });
});
