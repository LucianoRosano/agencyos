import { assertCan, type Ctx, type Currency, can, firstName, formatDate, formatMoney, notFound, type ReplyVars, todayAR, zRequired } from "@agencyos/core";
import { recordEvent } from "@agencyos/core/events";
import { schema, type Tx } from "@agencyos/db";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, scoped } from "../shared/db";
import { logInteraction } from "./service";

/**
 * Respuestas rápidas (quick_reply): textos guardados para WhatsApp o email con variables del cliente. Se usan desde la
 * ficha del cliente: se completan con sus datos, se copian o se abren en WhatsApp/email y, si se quiere, quedan
 * registradas en Conversaciones (así la salud del cliente sabe que hablaron).
 */

export const REPLY_CHANNELS = ["any", "whatsapp", "email"] as const;
export type ReplyChannel = (typeof REPLY_CHANNELS)[number];

/** Estructura inicial (no son datos de ejemplo): se siembra una sola vez por workspace y se puede editar o borrar. */
export const DEFAULT_REPLIES: { title: string; channel: ReplyChannel; body: string }[] = [
  {
    title: "Recordatorio de pago",
    channel: "any",
    body: "Hola {{nombre}}, ¿cómo va? Te escribo por el saldo pendiente de {{saldo}} (vencía el {{vence}}). Si ya lo transferiste, mandame el comprobante así lo registro. ¡Gracias!\n{{firma}}",
  },
  {
    title: "Seguimiento del presupuesto",
    channel: "whatsapp",
    body: "Hola {{nombre}}, ¿pudiste ver el presupuesto que te mandé? Si tenés dudas o querés ajustar algo, lo vemos cuando te quede cómodo.",
  },
  {
    title: "Pedido de material",
    channel: "any",
    body: "Hola {{nombre}}, para avanzar con {{proyecto}} necesito que me mandes: textos, fotos y logo en buena calidad. Con eso arranco enseguida.",
  },
  {
    title: "Aviso de entrega",
    channel: "any",
    body: "Hola {{nombre}}, ¡ya está lista una entrega de {{proyecto}}! Revisala cuando puedas y contame qué te parece; si hace falta, ajustamos.",
  },
  {
    title: "Pedido de reseña",
    channel: "whatsapp",
    body: "Hola {{nombre}}, ¡gracias por confiar en mí para {{proyecto}}! Si quedaste conforme, ¿me dejarías una reseña? Me ayuda muchísimo a conseguir nuevos clientes.",
  },
  {
    title: "Fuera de horario",
    channel: "whatsapp",
    body: "Hola {{nombre}}, recibí tu mensaje. Ahora estoy fuera de horario: mañana a primera hora te respondo. ¡Gracias por la paciencia!",
  },
];

export const quickReplyInput = z.object({
  title: zRequired(80, "El título"),
  body: z.string().trim().min(1, "Escribí el texto").max(4000, "El texto es demasiado largo (hasta 4000 caracteres)"),
  channel: z.enum(REPLY_CHANNELS, { error: "Elegí el canal" }).default("any"),
});

type SeedFlag = { quickRepliesSeeded?: boolean };

/** Siembra las respuestas iniciales la primera vez (marca en workspace.settings para no re-sembrar si se borran). */
export async function ensureQuickReplies(ctx: Ctx) {
  const [ws] = await getDb().select({ settings: schema.workspace.settings }).from(schema.workspace).where(eq(schema.workspace.id, ctx.workspaceId));
  if ((ws?.settings as SeedFlag | undefined)?.quickRepliesSeeded) return false;
  if (!can(ctx, "create", "crm")) return false;
  return getDb().transaction(async (t) => {
    await t.execute(sql`select pg_advisory_xact_lock(hashtext(${`quick_reply:${ctx.workspaceId}`}))`);
    const [w] = await t.select().from(schema.workspace).where(eq(schema.workspace.id, ctx.workspaceId));
    if (!w || (w.settings as SeedFlag).quickRepliesSeeded) return false;
    const [{ n } = { n: 0 }] = await t
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.quickReply)
      .where(eq(schema.quickReply.workspaceId, ctx.workspaceId));
    if (!n) await t.insert(schema.quickReply).values(DEFAULT_REPLIES.map((d) => ({ workspaceId: ctx.workspaceId, createdBy: ctx.userId, ...d })));
    await t
      .update(schema.workspace)
      .set({ settings: { ...w.settings, quickRepliesSeeded: true } as typeof w.settings })
      .where(eq(schema.workspace.id, ctx.workspaceId));
    return true;
  });
}

/** Las más usadas primero. */
export async function listQuickReplies(ctx: Ctx) {
  assertCan(ctx, "read", "crm");
  return getDb().select().from(schema.quickReply).where(scoped(schema.quickReply, ctx)).orderBy(desc(schema.quickReply.useCount), asc(schema.quickReply.title));
}

async function getReply(t: Tx | ReturnType<typeof getDb>, ctx: Ctx, id: string) {
  const [row] = await t
    .select()
    .from(schema.quickReply)
    .where(and(eq(schema.quickReply.id, id), scoped(schema.quickReply, ctx)));
  if (!row) throw notFound("La respuesta");
  return row;
}

export async function createQuickReply(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "create", "crm");
  const input = quickReplyInput.parse(raw);
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.quickReply)
      .values({ workspaceId: ctx.workspaceId, createdBy: ctx.userId, ...input })
      .returning();
    if (!row) throw new Error("No se pudo crear la respuesta");
    await recordEvent(t, ctx, {
      type: "respuesta.creada",
      entityType: "quick_reply",
      entityId: row.id,
      summary: `Creó la respuesta rápida «${row.title}»`,
    });
    return row;
  });
}

export async function updateQuickReply(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "crm");
  const input = quickReplyInput.parse(raw);
  return getDb().transaction(async (t) => {
    await getReply(t, ctx, id);
    const [row] = await t.update(schema.quickReply).set(input).where(eq(schema.quickReply.id, id)).returning();
    if (!row) throw notFound("La respuesta");
    await recordEvent(t, ctx, {
      type: "respuesta.editada",
      entityType: "quick_reply",
      entityId: id,
      summary: `Editó la respuesta rápida «${row.title}»`,
    });
    return row;
  });
}

/**
 * Datos de un cliente para completar las respuestas: nombre del contacto elegido (o del principal), proyecto en curso
 * más reciente y saldo pendiente con su vencimiento más antiguo (solo si quien la usa puede ver finanzas).
 */
export async function replyContext(ctx: Ctx, clientId: string) {
  assertCan(ctx, "read", "crm");
  const db = getDb();
  const [c] = await db
    .select({ id: schema.client.id, name: schema.client.name })
    .from(schema.client)
    .where(and(eq(schema.client.id, clientId), scoped(schema.client, ctx, { withArchived: true })));
  if (!c) throw notFound("El cliente");
  const seeMoney = can(ctx, "read", "finance");
  const [contacts, [project], pending] = await Promise.all([
    db
      .select({
        id: schema.contact.id,
        name: schema.contact.name,
        email: schema.contact.email,
        phone: schema.contact.phone,
        whatsapp: schema.contact.whatsapp,
        isPrimary: schema.clientContact.isPrimary,
      })
      .from(schema.clientContact)
      .innerJoin(schema.contact, eq(schema.contact.id, schema.clientContact.contactId))
      .where(and(eq(schema.clientContact.clientId, clientId), eq(schema.clientContact.workspaceId, ctx.workspaceId), scoped(schema.contact, ctx)))
      .orderBy(desc(schema.clientContact.isPrimary), asc(schema.contact.name)),
    db
      .select({ name: schema.project.name })
      .from(schema.project)
      .where(
        and(
          scoped(schema.project, ctx),
          eq(schema.project.clientId, clientId),
          inArray(schema.project.status, ["planning", "in_progress", "paused", "blocked"]),
        ),
      )
      .orderBy(desc(schema.project.lastActivityAt))
      .limit(1),
    seeMoney
      ? db
          .select({
            currency: schema.receivable.currency,
            amount: sql<string>`sum(${schema.receivable.amount} - ${schema.receivable.paidAmount})::text`,
            oldest: sql<string | null>`min(${schema.receivable.dueDate})::text`,
          })
          .from(schema.receivable)
          .where(
            and(scoped(schema.receivable, ctx), eq(schema.receivable.clientId, clientId), inArray(schema.receivable.status, ["pending", "partial", "overdue"])),
          )
          .groupBy(schema.receivable.currency)
      : Promise.resolve([] as { currency: string; amount: string; oldest: string | null }[]),
  ]);
  const owed = pending.filter((p) => Number(p.amount) > 0).sort((a, b) => a.currency.localeCompare(b.currency));
  const oldest = owed
    .map((p) => p.oldest)
    .filter((d): d is string => !!d)
    .sort()[0];
  const base: ReplyVars = {
    cliente: c.name,
    proyecto: project?.name ?? "",
    saldo: owed.map((p) => formatMoney(p.amount, p.currency as Currency)).join(" + "),
    vence: oldest ? formatDate(oldest) : "",
    fecha: formatDate(todayAR()),
    firma: ctx.actor.name ?? "",
  };
  return { client: c, contacts, base };
}

/** Variables completas para un contacto (o el cliente si no tiene contactos). */
export function varsFor(base: ReplyVars, contact: { name: string } | null | undefined): ReplyVars {
  return { ...base, contacto: contact?.name ?? base.cliente ?? "", nombre: contact ? firstName(contact.name) : (base.cliente ?? "") };
}

export const useReplyInput = z.object({
  clientId: z.string().uuid("Elegí un cliente"),
  contactId: z.string().uuid().optional().nullable(),
  channel: z.enum(["whatsapp", "email", "copy"]),
  text: z.string().trim().min(1, "El mensaje está vacío").max(8000, "El mensaje es demasiado largo"),
  register: z.boolean().default(true),
});

/**
 * Marca una respuesta como usada (sube en la lista) y, si se pide, registra el mensaje en Conversaciones del cliente
 * (WhatsApp o email; copiar se registra como mensaje).
 */
export async function recordReplyUse(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "read", "crm");
  const input = useReplyInput.parse(raw);
  const reply = await getReply(getDb(), ctx, id);
  await getDb()
    .update(schema.quickReply)
    .set({ useCount: sql`${schema.quickReply.useCount} + 1`, lastUsedAt: new Date() })
    .where(eq(schema.quickReply.id, reply.id));
  if (!input.register) return { registered: false as const };
  const row = await logInteraction(ctx, {
    clientId: input.clientId,
    contactId: input.contactId ?? undefined,
    kind: input.channel === "email" ? "email" : input.channel === "whatsapp" ? "whatsapp" : "message",
    summaryMd: `**${reply.title}** (respuesta rápida)\n\n${input.text}`,
  });
  return { registered: true as const, interactionId: row.id };
}
