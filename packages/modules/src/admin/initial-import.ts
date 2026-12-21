import { readFileSync } from "node:fs";
import { systemCtx } from "@agencyos/core";
import { recordEvent } from "@agencyos/core/events";
import { getDb, schema } from "@agencyos/db";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { installWorkspaceId } from "../shared/brand";

/**
 * Carga inicial desde un archivo JSON: clientes con sus proyectos, proyectos personales, vencimientos y
 * pendientes para la Bandeja. Sirve para cualquier negocio: los datos viven en el archivo, nunca en el código
 * (ADR 0020). Sin montos inventados: lo que falta se carga como pendiente en la Bandeja. Idempotente por nombre.
 * Por defecto solo muestra el plan; con `apply` lo ejecuta.
 */
const text = (max: number) => z.string().trim().min(1).max(max);
const optText = (max: number) => z.string().trim().max(max).optional();

const projectSchema = z.object({
  name: text(160),
  status: z.enum(["idea", "planning", "in_progress", "paused", "done"]).default("planning"),
  kind: z.enum(["website", "store", "panel", "seo", "maintenance", "personal", "study", "other"]).default("other"),
  goal: optText(500),
  nextAction: optText(500),
});

const clientSchema = z.object({
  name: text(160),
  relationship: z.enum(["family", "referral", "external"]).default("external"),
  status: z.enum(["prospect", "active", "paused", "finished"]).default("active"),
  industry: optText(160),
  website: optText(300),
  city: optText(120),
  province: optText(120),
  notes: optText(4000),
  projects: z.array(projectSchema).default([]),
});

export const initialImportSchema = z.object({
  clients: z.array(clientSchema).default([]),
  personal: z.array(projectSchema).default([]),
  reminders: z
    .array(
      z.object({
        title: text(200),
        kind: text(40).default("other"),
        dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha AAAA-MM-DD"),
        notifyDaysBefore: z.number().int().min(0).max(365).default(30),
      }),
    )
    .default([]),
  inbox: z.array(text(500)).default([]),
});

export type InitialImport = z.infer<typeof initialImportSchema>;
type P = z.infer<typeof projectSchema>;

/** Lee y valida el archivo. Los errores dicen qué fila y qué campo corregir. */
export function readInitialImport(file: string): InitialImport {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    throw new Error(`No pude leer ${file} como JSON: ${(e as Error).message}`);
  }
  const parsed = initialImportSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join(".") || "(archivo)"}: ${i.message}`).join("\n");
    throw new Error(`El archivo ${file} tiene errores:\n${issues}`);
  }
  return parsed.data;
}

export async function runInitialImport({ apply, file }: { apply: boolean; file: string }) {
  const data = readInitialImport(file);
  const db = getDb();
  const wsId = await installWorkspaceId();
  const [ws] = wsId ? await db.select().from(schema.workspace).where(eq(schema.workspace.id, wsId)) : [];
  if (!ws) throw new Error("Primero creá la cuenta del dueño en /setup.");
  const [m] = await db.select().from(schema.membership).where(eq(schema.membership.workspaceId, ws.id)).limit(1);
  const ctx = { ...systemCtx(ws.id), actor: { type: "system" as const, id: null, name: "Carga inicial" }, userId: m?.userId ?? null };
  const spaces = await db.select().from(schema.space).where(eq(schema.space.workspaceId, ws.id));
  const agency = spaces.find((s) => s.kind === "agency");
  const personal = spaces.find((s) => s.kind === "personal");
  if (!agency) throw new Error("Falta el espacio del negocio.");
  if (data.personal.length && !personal) throw new Error("Falta el espacio Personal para los proyectos personales.");

  console.log(`\nPlan de carga inicial desde ${file} (${apply ? "APLICANDO" : "solo vista previa; agregá --aplicar para ejecutar"}):`);
  for (const c of data.clients) {
    console.log(`\n• Cliente ${c.name} (${c.status})`);
    for (const p of c.projects) console.log(`   - ${p.name} [${p.status}]${p.nextAction ? ` → ${p.nextAction}` : ""}`);
  }
  if (data.personal.length) {
    console.log("\n• Personal:");
    for (const p of data.personal) console.log(`   - ${p.name} [${p.status}]`);
  }
  if (data.reminders.length) console.log("\n• Vencimientos:", data.reminders.map((r) => `${r.title} (${r.dueDate})`).join(" · "));
  if (data.inbox.length) console.log("• Bandeja:", data.inbox.length, "pendientes de completar");
  if (!apply) return;

  await db.transaction(async (t) => {
    for (const c of data.clients) {
      let [client] = await t
        .select()
        .from(schema.client)
        .where(and(eq(schema.client.workspaceId, ws.id), eq(schema.client.name, c.name)));
      if (!client) {
        [client] = await t
          .insert(schema.client)
          .values({
            workspaceId: ws.id,
            createdBy: ctx.userId,
            name: c.name,
            relationship: c.relationship,
            status: c.status,
            industry: c.industry,
            website: c.website,
            city: c.city,
            province: c.province,
            notesMd: c.notes,
            spaceId: agency.id,
            source: c.relationship === "family" ? "familia" : c.relationship === "referral" ? "referido" : "carga inicial",
          })
          .returning();
        await recordEvent(t, ctx, { type: "cliente.creado", entityType: "client", entityId: client?.id, summary: `Carga inicial: cliente «${c.name}»` });
      }
      if (!client) continue;
      for (const p of c.projects) await upsertProject(t, ws.id, ctx.userId, { ...p, spaceId: agency.id, clientId: client.id });
    }
    if (personal) for (const p of data.personal) await upsertProject(t, ws.id, ctx.userId, { ...p, spaceId: personal.id });
    for (const r of data.reminders) {
      const [exists] = await t
        .select()
        .from(schema.reminder)
        .where(and(eq(schema.reminder.workspaceId, ws.id), eq(schema.reminder.title, r.title)));
      if (!exists) await t.insert(schema.reminder).values({ workspaceId: ws.id, createdBy: ctx.userId, ...r });
    }
    for (const item of data.inbox) {
      const [exists] = await t
        .select()
        .from(schema.inboxItem)
        .where(and(eq(schema.inboxItem.workspaceId, ws.id), eq(schema.inboxItem.text, item)));
      if (!exists) await t.insert(schema.inboxItem).values({ workspaceId: ws.id, createdBy: ctx.userId, text: item, suggestedType: "task", source: "app" });
    }
  });
  console.log("\nCarga inicial aplicada.");
}

async function upsertProject(
  t: Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0],
  workspaceId: string,
  userId: string | null,
  p: P & { spaceId: string; clientId?: string },
) {
  const [exists] = await t
    .select({ id: schema.project.id })
    .from(schema.project)
    .where(and(eq(schema.project.workspaceId, workspaceId), eq(schema.project.name, p.name)));
  if (exists) return;
  await t.insert(schema.project).values({
    workspaceId,
    createdBy: userId,
    ownerId: userId,
    name: p.name,
    status: p.status,
    kind: p.kind,
    goal: p.goal,
    nextAction: p.nextAction,
    spaceId: p.spaceId,
    clientId: p.clientId ?? null,
    priority: p.status === "in_progress" ? 2 : 3,
  });
}
