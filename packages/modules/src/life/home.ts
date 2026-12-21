import { addDays, assertCan, type Ctx, notFound, todayAR, validation, zMoney, zOptDate, zOptText, zOptUuid, zRequired, zUrl } from "@agencyos/core";
import { recordEvent } from "@agencyos/core/events";
import { nextCheckup } from "@agencyos/core/health";
import {
  DIY_KINDS,
  DIY_LOG_KINDS,
  DIY_STATUS,
  diyBudget,
  dueStatus,
  HOME_ITEM_KINDS,
  parseComponentLines,
  REPAIR_STATUS,
  shoppingList,
  warrantyStatus,
} from "@agencyos/core/home";
import { schema } from "@agencyos/db";
import type { DiyComponentRow, DiyLinkRow, DiyToolRow } from "@agencyos/db/schema";
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb, scoped } from "../shared/db";

/**
 * Vida → Hogar (docs/22 · fase 7): inventario con garantías, mantenimientos que se repiten, reparaciones y
 * proyectos DIY (componentes, herramientas, presupuesto, bitácora de problemas y soluciones). Solo el dueño (`life`).
 */

const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const zCur = z.enum(["ARS", "USD"]).default("ARS");
const optMoney = z.preprocess(blank, zMoney.optional());
const newId = () => crypto.randomUUID().slice(0, 8);
const n = (v: string | null | undefined) => (v === null || v === undefined ? null : Number(v));

async function own<T extends typeof schema.homeItem | typeof schema.homeMaintenance | typeof schema.homeRepair | typeof schema.diyProject>(
  ctx: Ctx,
  table: T,
  id: string,
  what: string,
) {
  // biome-ignore lint/suspicious/noExplicitAny: tablas del mismo módulo con id y workspace
  const tbl = table as any;
  const [row] = await getDb()
    .select()
    .from(tbl)
    .where(and(scoped(tbl, ctx), eq(tbl.id, id)))
    .limit(1);
  if (!row) throw notFound(what);
  return row as T["$inferSelect"];
}

async function assertItem(ctx: Ctx, itemId: string | undefined) {
  if (itemId) await own(ctx, schema.homeItem, itemId, "El objeto");
}

// ---------------------------------------------------------------- inventario

export const itemInput = z.object({
  name: zRequired(160, "El nombre"),
  kind: z.enum(HOME_ITEM_KINDS).default("appliance"),
  room: zOptText(80),
  brand: zOptText(80),
  model: zOptText(80),
  serial: zOptText(80),
  purchasedOn: zOptDate,
  price: optMoney,
  currency: zCur,
  store: zOptText(120),
  warrantyUntil: zOptDate,
  invoiceRef: zOptText(500),
  note: zOptText(2000),
});

const itemValues = (v: z.infer<typeof itemInput>) => ({
  name: v.name,
  kind: v.kind,
  room: v.room ?? null,
  brand: v.brand ?? null,
  model: v.model ?? null,
  serial: v.serial ?? null,
  purchasedOn: v.purchasedOn ?? null,
  price: v.price ?? null,
  currency: v.currency,
  store: v.store ?? null,
  warrantyUntil: v.warrantyUntil ?? null,
  invoiceRef: v.invoiceRef ?? null,
  note: v.note ?? null,
});

function checkItemDates(v: z.infer<typeof itemInput>) {
  if (v.purchasedOn && v.purchasedOn > todayAR()) throw validation("La fecha de compra no puede ser futura", { purchasedOn: "Elegí hoy o antes" });
  if (v.purchasedOn && v.warrantyUntil && v.warrantyUntil < v.purchasedOn)
    throw validation("La garantía no puede terminar antes de la compra", { warrantyUntil: "Tiene que ser después de la compra" });
}

export async function createItem(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = itemInput.parse(raw);
  checkItemDates(v);
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.homeItem)
      .values({ workspaceId: ctx.workspaceId, createdBy: ctx.actor.id, ...itemValues(v) })
      .returning();
    await recordEvent(t, ctx, { type: "vida.hogar.objeto", entityType: "home_item", entityId: row?.id ?? null, summary: `Sumó «${v.name}» al inventario` });
    return row;
  });
}

export async function updateItem(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = itemInput.parse(raw);
  checkItemDates(v);
  await own(ctx, schema.homeItem, id, "El objeto");
  return getDb().transaction(async (t) => {
    const [row] = await t.update(schema.homeItem).set(itemValues(v)).where(eq(schema.homeItem.id, id)).returning();
    await recordEvent(t, ctx, { type: "vida.hogar.objeto.editado", entityType: "home_item", entityId: id, summary: `Editó «${v.name}»` });
    return row;
  });
}

// ---------------------------------------------------------------- mantenimiento

export const maintenanceInput = z.object({
  title: zRequired(160, "El mantenimiento"),
  itemId: zOptUuid,
  everyMonths: z.preprocess(blank, z.coerce.number({ message: "Cada cuántos meses" }).int().min(1, "Mínimo 1 mes").max(120, "Máximo 120 meses")),
  nextDue: zOptDate,
  note: zOptText(1000),
});

export async function createMaintenance(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = maintenanceInput.parse(raw);
  await assertItem(ctx, v.itemId);
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.homeMaintenance)
      .values({
        workspaceId: ctx.workspaceId,
        createdBy: ctx.actor.id,
        title: v.title,
        itemId: v.itemId ?? null,
        everyMonths: v.everyMonths,
        nextDue: v.nextDue ?? todayAR(),
        note: v.note ?? null,
      })
      .returning();
    await recordEvent(t, ctx, { type: "vida.hogar.mantenimiento", entityType: "home_maintenance", entityId: row?.id ?? null, summary: `Agendó «${v.title}»` });
    return row;
  });
}

export async function updateMaintenance(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = maintenanceInput.parse(raw);
  await assertItem(ctx, v.itemId);
  const m = await own(ctx, schema.homeMaintenance, id, "El mantenimiento");
  return getDb().transaction(async (t) => {
    const [row] = await t
      .update(schema.homeMaintenance)
      .set({ title: v.title, itemId: v.itemId ?? null, everyMonths: v.everyMonths, nextDue: v.nextDue ?? m.nextDue, note: v.note ?? null })
      .where(eq(schema.homeMaintenance.id, id))
      .returning();
    await recordEvent(t, ctx, { type: "vida.hogar.mantenimiento.editado", entityType: "home_maintenance", entityId: id, summary: `Editó «${v.title}»` });
    return row;
  });
}

/** Lo hiciste hoy: la próxima fecha se corre según cada cuántos meses. Devuelve lo anterior para deshacer. */
export async function doMaintenance(ctx: Ctx, id: string) {
  assertCan(ctx, "update", "life");
  const m = await own(ctx, schema.homeMaintenance, id, "El mantenimiento");
  const today = todayAR();
  return getDb().transaction(async (t) => {
    const [row] = await t
      .update(schema.homeMaintenance)
      .set({ lastDone: today, nextDue: nextCheckup(today, m.everyMonths) })
      .where(eq(schema.homeMaintenance.id, id))
      .returning();
    await recordEvent(t, ctx, { type: "vida.hogar.mantenimiento.hecho", entityType: "home_maintenance", entityId: id, summary: `Hizo «${m.title}»` });
    return { row, previous: { lastDone: m.lastDone, nextDue: m.nextDue } };
  });
}

export async function undoMaintenance(ctx: Ctx, id: string, previous: { lastDone: string | null; nextDue: string }) {
  assertCan(ctx, "update", "life");
  await own(ctx, schema.homeMaintenance, id, "El mantenimiento");
  await getDb().update(schema.homeMaintenance).set({ lastDone: previous.lastDone, nextDue: previous.nextDue }).where(eq(schema.homeMaintenance.id, id));
  return { id };
}

// ---------------------------------------------------------------- reparaciones

export const repairInput = z.object({
  title: zRequired(200, "Qué hay que arreglar"),
  itemId: zOptUuid,
  status: z.enum(REPAIR_STATUS).default("open"),
  who: zOptText(160),
  cost: optMoney,
  currency: zCur,
  openedOn: zOptDate,
  note: zOptText(2000),
});

export async function createRepair(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = repairInput.parse(raw);
  await assertItem(ctx, v.itemId);
  const today = todayAR();
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.homeRepair)
      .values({
        workspaceId: ctx.workspaceId,
        createdBy: ctx.actor.id,
        title: v.title,
        itemId: v.itemId ?? null,
        status: v.status,
        who: v.who ?? null,
        cost: v.cost ?? null,
        currency: v.currency,
        openedOn: v.openedOn ?? today,
        doneOn: v.status === "done" ? today : null,
        note: v.note ?? null,
      })
      .returning();
    await recordEvent(t, ctx, {
      type: "vida.hogar.reparacion",
      entityType: "home_repair",
      entityId: row?.id ?? null,
      summary: `Anotó «${v.title}» para arreglar`,
    });
    return row;
  });
}

export async function updateRepair(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = repairInput.parse(raw);
  await assertItem(ctx, v.itemId);
  const r = await own(ctx, schema.homeRepair, id, "La reparación");
  return getDb().transaction(async (t) => {
    const [row] = await t
      .update(schema.homeRepair)
      .set({
        title: v.title,
        itemId: v.itemId ?? null,
        status: v.status,
        who: v.who ?? null,
        cost: v.cost ?? null,
        currency: v.currency,
        openedOn: v.openedOn ?? r.openedOn,
        doneOn: v.status === "done" ? (r.doneOn ?? todayAR()) : null,
        note: v.note ?? null,
      })
      .where(eq(schema.homeRepair.id, id))
      .returning();
    await recordEvent(t, ctx, { type: "vida.hogar.reparacion.editada", entityType: "home_repair", entityId: id, summary: `Editó «${v.title}»` });
    return row;
  });
}

export async function setRepairStatus(ctx: Ctx, id: string, status: (typeof REPAIR_STATUS)[number]) {
  assertCan(ctx, "update", "life");
  if (!REPAIR_STATUS.includes(status)) throw validation("Estado inválido");
  const r = await own(ctx, schema.homeRepair, id, "La reparación");
  return getDb().transaction(async (t) => {
    const [row] = await t
      .update(schema.homeRepair)
      .set({ status, doneOn: status === "done" ? todayAR() : null })
      .where(eq(schema.homeRepair.id, id))
      .returning();
    await recordEvent(t, ctx, {
      type: "vida.hogar.reparacion.estado",
      entityType: "home_repair",
      entityId: id,
      summary: status === "done" ? `Arregló «${r.title}»` : `«${r.title}»: ${status}`,
    });
    return { row, previous: r.status };
  });
}

// ---------------------------------------------------------------- proyectos DIY

export const diyInput = z.object({
  title: zRequired(160, "El proyecto"),
  kind: z.enum(DIY_KINDS).default("electronics"),
  goal: zOptText(2000),
  budget: optMoney,
  currency: zCur,
  skillId: zOptUuid,
  components: zOptText(8000),
});

async function assertSkill(ctx: Ctx, skillId: string | undefined) {
  if (!skillId) return;
  const [s] = await getDb()
    .select({ id: schema.learnSkill.id })
    .from(schema.learnSkill)
    .where(and(scoped(schema.learnSkill, ctx), eq(schema.learnSkill.id, skillId)))
    .limit(1);
  if (!s) throw notFound("La habilidad");
}

export async function createDiy(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = diyInput.parse(raw);
  await assertSkill(ctx, v.skillId);
  const components = v.components ? parseComponentLines(v.components, newId) : [];
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.diyProject)
      .values({
        workspaceId: ctx.workspaceId,
        createdBy: ctx.actor.id,
        title: v.title,
        kind: v.kind,
        goal: v.goal ?? null,
        budget: v.budget ?? null,
        currency: v.currency,
        skillId: v.skillId ?? null,
        components,
      })
      .returning();
    await recordEvent(t, ctx, { type: "vida.diy.creado", entityType: "diy_project", entityId: row?.id ?? null, summary: `Empezó el proyecto «${v.title}»` });
    return row;
  });
}

export async function updateDiy(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = diyInput.omit({ components: true }).parse(raw);
  await assertSkill(ctx, v.skillId);
  await own(ctx, schema.diyProject, id, "El proyecto");
  return getDb().transaction(async (t) => {
    const [row] = await t
      .update(schema.diyProject)
      .set({ title: v.title, kind: v.kind, goal: v.goal ?? null, budget: v.budget ?? null, currency: v.currency, skillId: v.skillId ?? null })
      .where(eq(schema.diyProject.id, id))
      .returning();
    await recordEvent(t, ctx, { type: "vida.diy.editado", entityType: "diy_project", entityId: id, summary: `Editó «${v.title}»` });
    return row;
  });
}

export async function setDiyStatus(ctx: Ctx, id: string, status: (typeof DIY_STATUS)[number]) {
  assertCan(ctx, "update", "life");
  if (!DIY_STATUS.includes(status)) throw validation("Estado inválido");
  const p = await own(ctx, schema.diyProject, id, "El proyecto");
  const today = todayAR();
  return getDb().transaction(async (t) => {
    const [row] = await t
      .update(schema.diyProject)
      .set({
        status,
        startedOn: status === "building" && !p.startedOn ? today : p.startedOn,
        finishedOn: status === "done" ? today : null,
      })
      .where(eq(schema.diyProject.id, id))
      .returning();
    await recordEvent(t, ctx, {
      type: "vida.diy.estado",
      entityType: "diy_project",
      entityId: id,
      summary: status === "done" ? `Terminó «${p.title}»` : `«${p.title}»: ${status}`,
    });
    return { row, previous: p.status };
  });
}

async function patchDiy(_ctx: Ctx, id: string, patch: Partial<{ components: DiyComponentRow[]; tools: DiyToolRow[]; links: DiyLinkRow[] }>) {
  const [row] = await getDb().update(schema.diyProject).set(patch).where(eq(schema.diyProject.id, id)).returning();
  return row;
}

export const componentsInput = z.object({ lines: zRequired(8000, "Los componentes") });
/** Suma componentes, uno por línea: «2 × Resistencia 220Ω — 50». */
export async function addComponents(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = componentsInput.parse(raw);
  const p = await own(ctx, schema.diyProject, id, "El proyecto");
  const add = parseComponentLines(v.lines, newId);
  if (p.components.length + add.length > 150) throw validation("Máximo 150 componentes", { lines: "Máximo 150 componentes" });
  return patchDiy(ctx, id, { components: [...p.components, ...add] });
}
export async function toggleComponent(ctx: Ctx, id: string, cid: string) {
  assertCan(ctx, "update", "life");
  const p = await own(ctx, schema.diyProject, id, "El proyecto");
  if (!p.components.some((c) => c.id === cid)) throw notFound("El componente");
  return patchDiy(ctx, id, { components: p.components.map((c) => (c.id === cid ? { ...c, have: !c.have } : c)) });
}
export async function removeComponent(ctx: Ctx, id: string, cid: string) {
  assertCan(ctx, "update", "life");
  const p = await own(ctx, schema.diyProject, id, "El proyecto");
  return patchDiy(ctx, id, { components: p.components.filter((c) => c.id !== cid) });
}

export const toolInput = z.object({
  name: zRequired(120, "La herramienta"),
  have: z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean()).default(false),
});
export async function addTool(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = toolInput.parse(raw);
  const p = await own(ctx, schema.diyProject, id, "El proyecto");
  if (p.tools.length >= 60) throw validation("Máximo 60 herramientas", { name: "Máximo 60" });
  return patchDiy(ctx, id, { tools: [...p.tools, { id: newId(), name: v.name, have: v.have }] });
}
export async function toggleTool(ctx: Ctx, id: string, tid: string) {
  assertCan(ctx, "update", "life");
  const p = await own(ctx, schema.diyProject, id, "El proyecto");
  if (!p.tools.some((x) => x.id === tid)) throw notFound("La herramienta");
  return patchDiy(ctx, id, { tools: p.tools.map((x) => (x.id === tid ? { ...x, have: !x.have } : x)) });
}
export async function removeTool(ctx: Ctx, id: string, tid: string) {
  assertCan(ctx, "update", "life");
  const p = await own(ctx, schema.diyProject, id, "El proyecto");
  return patchDiy(ctx, id, { tools: p.tools.filter((x) => x.id !== tid) });
}

export const linkInput = z.object({ title: zRequired(160, "El nombre"), url: zUrl });
/** Diagramas, fotos, hojas de datos o código: como enlace (Drive, GitHub, el datasheet). */
export async function addLink(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = linkInput.parse(raw);
  const p = await own(ctx, schema.diyProject, id, "El proyecto");
  if (p.links.length >= 40) throw validation("Máximo 40 enlaces", { url: "Máximo 40" });
  return patchDiy(ctx, id, { links: [...p.links, { id: newId(), title: v.title, url: v.url as string }] });
}
export async function removeLink(ctx: Ctx, id: string, lid: string) {
  assertCan(ctx, "update", "life");
  const p = await own(ctx, schema.diyProject, id, "El proyecto");
  return patchDiy(ctx, id, { links: p.links.filter((x) => x.id !== lid) });
}

export const logInput = z.object({
  kind: z.enum(DIY_LOG_KINDS).default("progress"),
  text: zRequired(4000, "Qué pasó"),
  day: zOptDate,
  solves: zOptUuid,
});

/** Bitácora: un avance cuenta como práctica de la habilidad vinculada; una solución puede cerrar un problema. */
export async function addLog(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "life");
  const v = logInput.parse(raw);
  const p = await own(ctx, schema.diyProject, id, "El proyecto");
  const today = todayAR();
  const day = v.day ?? today;
  if (day > today) throw validation("No se puede anotar en el futuro", { day: "Elegí hoy o antes" });
  const L = schema.diyLog;
  if (v.solves) {
    const [prob] = await getDb()
      .select({ id: L.id })
      .from(L)
      .where(and(eq(L.workspaceId, ctx.workspaceId), eq(L.projectId, id), eq(L.id, v.solves), eq(L.kind, "problem")))
      .limit(1);
    if (!prob) throw notFound("El problema");
  }
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(L)
      .values({ workspaceId: ctx.workspaceId, projectId: id, day, kind: v.kind, text: v.text, solves: v.kind === "solution" ? (v.solves ?? null) : null })
      .returning();
    if (v.kind === "solution" && v.solves) await t.update(L).set({ resolved: true }).where(eq(L.id, v.solves));
    if (v.kind === "progress" && p.skillId)
      await t
        .update(schema.learnSkill)
        .set({ lastPracticedOn: day })
        .where(and(eq(schema.learnSkill.workspaceId, ctx.workspaceId), eq(schema.learnSkill.id, p.skillId)));
    if (v.kind === "progress" && p.status !== "building" && p.status !== "done")
      await t
        .update(schema.diyProject)
        .set({ status: "building", startedOn: p.startedOn ?? day })
        .where(eq(schema.diyProject.id, id));
    await recordEvent(t, ctx, { type: "vida.diy.bitacora", entityType: "diy_project", entityId: id, summary: `Anotó en «${p.title}»` });
    return row;
  });
}

export async function toggleProblem(ctx: Ctx, id: string, logId: string) {
  assertCan(ctx, "update", "life");
  await own(ctx, schema.diyProject, id, "El proyecto");
  const L = schema.diyLog;
  const [l] = await getDb()
    .select()
    .from(L)
    .where(and(eq(L.workspaceId, ctx.workspaceId), eq(L.projectId, id), eq(L.id, logId), eq(L.kind, "problem")))
    .limit(1);
  if (!l) throw notFound("El problema");
  await getDb().update(L).set({ resolved: !l.resolved }).where(eq(L.id, logId));
  return { id: logId, resolved: !l.resolved };
}

export async function removeLog(ctx: Ctx, id: string, logId: string) {
  assertCan(ctx, "update", "life");
  await own(ctx, schema.diyProject, id, "El proyecto");
  const L = schema.diyLog;
  await getDb()
    .delete(L)
    .where(and(eq(L.workspaceId, ctx.workspaceId), eq(L.projectId, id), eq(L.id, logId)));
  return { id: logId };
}

// ---------------------------------------------------------------- lectura

export async function homeOverview(ctx: Ctx, today = todayAR()) {
  assertCan(ctx, "read", "life");
  const db = getDb();
  const [items, maint, repairs, projects, skills] = await Promise.all([
    db.select().from(schema.homeItem).where(scoped(schema.homeItem, ctx)).orderBy(asc(schema.homeItem.room), asc(schema.homeItem.name)),
    db.select().from(schema.homeMaintenance).where(scoped(schema.homeMaintenance, ctx)).orderBy(asc(schema.homeMaintenance.nextDue)),
    db.select().from(schema.homeRepair).where(scoped(schema.homeRepair, ctx)).orderBy(asc(schema.homeRepair.status), desc(schema.homeRepair.openedOn)),
    db.select().from(schema.diyProject).where(scoped(schema.diyProject, ctx)).orderBy(asc(schema.diyProject.status), desc(schema.diyProject.updatedAt)),
    db
      .select({ id: schema.learnSkill.id, title: schema.learnSkill.title })
      .from(schema.learnSkill)
      .where(and(scoped(schema.learnSkill, ctx), isNull(schema.learnSkill.archivedAt))),
  ]);
  const ids = projects.map((p) => p.id);
  const openProblems = ids.length
    ? await db
        .select({ projectId: schema.diyLog.projectId })
        .from(schema.diyLog)
        .where(
          and(
            eq(schema.diyLog.workspaceId, ctx.workspaceId),
            inArray(schema.diyLog.projectId, ids),
            eq(schema.diyLog.kind, "problem"),
            eq(schema.diyLog.resolved, false),
          ),
        )
    : [];
  const itemName = new Map(items.map((i) => [i.id, i.name]));
  const year = today.slice(0, 4);
  const repairCost = repairs.filter((r) => r.status === "done" && r.doneOn?.startsWith(year) && r.currency === "ARS").reduce((s, r) => s + (n(r.cost) ?? 0), 0);
  return {
    today,
    items: items.map((i) => ({ ...i, warranty: warrantyStatus(i.warrantyUntil, today) })),
    maintenance: maint.map((m) => ({ ...m, itemName: m.itemId ? (itemName.get(m.itemId) ?? null) : null, due: dueStatus(m.nextDue, today) })),
    repairs: repairs.map((r) => ({ ...r, itemName: r.itemId ? (itemName.get(r.itemId) ?? null) : null })),
    repairCostYear: repairCost,
    projects: projects.map((p) => ({
      ...p,
      budgetInfo: diyBudget(p.components, n(p.budget)),
      openProblems: openProblems.filter((o) => o.projectId === p.id).length,
    })),
    warrantiesSoon: items.filter((i) => warrantyStatus(i.warrantyUntil, today).status === "expiring").length,
    maintenanceDue: maint.filter((m) => m.nextDue <= addDays(today, 14)).length,
    skills,
  };
}
export type HomeOverview = Awaited<ReturnType<typeof homeOverview>>;

export async function getDiy(ctx: Ctx, id: string) {
  assertCan(ctx, "read", "life");
  const p = await own(ctx, schema.diyProject, id, "El proyecto");
  const db = getDb();
  const [logs, skills] = await Promise.all([
    db
      .select()
      .from(schema.diyLog)
      .where(and(eq(schema.diyLog.workspaceId, ctx.workspaceId), eq(schema.diyLog.projectId, id)))
      .orderBy(desc(schema.diyLog.day), desc(schema.diyLog.createdAt)),
    db
      .select({ id: schema.learnSkill.id, title: schema.learnSkill.title })
      .from(schema.learnSkill)
      .where(and(scoped(schema.learnSkill, ctx), isNull(schema.learnSkill.archivedAt))),
  ]);
  return {
    project: p,
    budget: diyBudget(p.components, n(p.budget)),
    shopping: shoppingList(p.components, p.tools),
    logs,
    openProblems: logs.filter((l) => l.kind === "problem" && !l.resolved),
    skill: p.skillId ? (skills.find((s) => s.id === p.skillId) ?? null) : null,
    skills,
  };
}
export type DiyView = Awaited<ReturnType<typeof getDiy>>;

/** Para Mi día y el informe: garantías por vencer, mantenimientos que tocan y reparaciones abiertas. */
export async function homeToday(ctx: Ctx, today = todayAR()) {
  const o = await homeOverview(ctx, today);
  return {
    maintenance: o.maintenance.filter((m) => m.due.status === "overdue" || m.due.status === "soon").slice(0, 5),
    warranties: o.items.filter((i) => i.warranty.status === "expiring").slice(0, 5),
    repairsOpen: o.repairs.filter((r) => r.status !== "done").length,
    building: o.projects.filter((p) => p.status === "building").map((p) => ({ id: p.id, title: p.title })),
  };
}
