import { addDays, fillVariables, todayAR } from "@agencyos/core";
import { getDb, schema } from "@agencyos/db";
import {
  createQuickReply,
  DEFAULT_REPLIES,
  ensureQuickReplies,
  listQuickReplies,
  recordReplyUse,
  replyContext,
  updateQuickReply,
  varsFor,
} from "@agencyos/modules/crm/replies";
import { createClient } from "@agencyos/modules/crm/service";
import { moveToTrash, restoreFromTrash } from "@agencyos/modules/trash/service";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { makeWorkspace } from "./helpers";

describe("Respuestas rápidas", () => {
  it("siembra las iniciales una sola vez y se pueden crear, editar y mandar a la papelera", async () => {
    const ws = await makeWorkspace();
    expect(await ensureQuickReplies(ws)).toBe(true);
    expect(await ensureQuickReplies(ws)).toBe(false);
    const seeded = await listQuickReplies(ws);
    expect(seeded).toHaveLength(DEFAULT_REPLIES.length);
    // Borradas todas, no se vuelven a sembrar
    for (const r of seeded) await moveToTrash(ws, "quick_reply", r.id);
    expect(await ensureQuickReplies(ws)).toBe(false);
    expect(await listQuickReplies(ws)).toHaveLength(0);
    await restoreFromTrash(ws, "quick_reply", seeded[0]?.id as string);
    expect(await listQuickReplies(ws)).toHaveLength(1);

    const r = await createQuickReply(ws, { title: "Turno de reunión", body: "Hola {{nombre}}, ¿te viene bien el jueves?", channel: "whatsapp" });
    expect(r.channel).toBe("whatsapp");
    const u = await updateQuickReply(ws, r.id, { title: "Turno de reunión", body: "Hola {{nombre}}, ¿jueves o viernes?", channel: "any" });
    expect(u.body).toContain("viernes");
    await expect(createQuickReply(ws, { title: "", body: "x" })).rejects.toThrow("El título");
    await expect(createQuickReply(ws, { title: "Larga", body: "x".repeat(4001) })).rejects.toThrow("demasiado largo");

    // Aislamiento
    const other = await makeWorkspace("Otro");
    await expect(updateQuickReply(other, r.id, { title: "X", body: "Y" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    // Un colaborador no usa el CRM
    await expect(listQuickReplies({ ...ws, role: "member" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("se completa con el contacto, el proyecto y el saldo del cliente; al usarla queda en Conversaciones", async () => {
    const ws = await makeWorkspace();
    const db = getDb();
    const c = await createClient(ws, { name: "Panadería La Espiga", status: "active", contactName: "Marta Gómez", contactPhone: "11 5555-1234" });
    await db
      .insert(schema.project)
      .values({ workspaceId: ws.workspaceId, spaceId: ws.spaces[0]?.id as string, clientId: c.id, name: "Tienda online", status: "planning" });
    await db.insert(schema.receivable).values([
      { workspaceId: ws.workspaceId, clientId: c.id, concept: "Anticipo", amount: "85000.00", currency: "ARS", dueDate: addDays(todayAR(), -5) },
      { workspaceId: ws.workspaceId, clientId: c.id, concept: "Hosting", amount: "300.00", currency: "USD", dueDate: addDays(todayAR(), 10) },
    ]);
    const rc = await replyContext(ws, c.id);
    expect(rc.contacts.map((x) => x.name)).toEqual(["Marta Gómez"]);
    expect(rc.base.proyecto).toBe("Tienda online");
    expect(rc.base.saldo).toMatch(/^\$\s?85\.000 \+ US\$\s?300$/);
    const text = fillVariables("Hola {{nombre}}, debés {{saldo}} de {{proyecto}}. {{firma}}", varsFor(rc.base, rc.contacts[0]));
    expect(text).toMatch(/^Hola Marta, debés \$\s?85\.000 \+ US\$\s?300 de Tienda online\. Test$/);

    await ensureQuickReplies(ws);
    const [first] = await listQuickReplies(ws);
    const used = await recordReplyUse(ws, first?.id as string, { clientId: c.id, contactId: rc.contacts[0]?.id, channel: "whatsapp", text, register: true });
    expect(used.registered).toBe(true);
    const [inter] = await db
      .select()
      .from(schema.interaction)
      .where(and(eq(schema.interaction.clientId, c.id), eq(schema.interaction.kind, "whatsapp")));
    expect(inter?.summaryMd).toContain("Hola Marta");
    expect(inter?.summaryMd).toContain(first?.title as string);
    // Sin registrar: solo cuenta el uso
    await recordReplyUse(ws, first?.id as string, { clientId: c.id, channel: "copy", text, register: false });
    const [again] = await listQuickReplies(ws);
    expect(again).toMatchObject({ id: first?.id, useCount: 2 });
    await expect(recordReplyUse(ws, first?.id as string, { clientId: c.id, channel: "copy", text: " ", register: false })).rejects.toThrow(
      "El mensaje está vacío",
    );
  });
});
