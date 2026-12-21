import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getDb, schema } from "@agencyos/db";
import { readInitialImport, runInitialImport } from "@agencyos/modules/admin/initial-import";
import { installWorkspaceId } from "@agencyos/modules/shared/brand";
import { and, eq, like } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { makeWorkspace } from "./helpers";

const dir = mkdtempSync(join(tmpdir(), "carga-inicial-"));
const file = (name: string, data: unknown) => {
  const path = join(dir, name);
  writeFileSync(path, typeof data === "string" ? data : JSON.stringify(data));
  return path;
};

describe("carga inicial desde un archivo (sirve para cualquier negocio)", () => {
  it("valida el archivo y dice qué corregir", () => {
    expect(() => readInitialImport(file("roto.json", "{ no es json"))).toThrow(/No pude leer/);
    const bad = file("malo.json", {
      clients: [{ name: "Estudio Sur", status: "vendido", projects: [{ name: "Sitio", kind: "web" }] }],
      reminders: [{ title: "Dominio", dueDate: "27/10/2028" }],
    });
    expect(() => readInitialImport(bad)).toThrow(/clients\.0\.status/);
    expect(() => readInitialImport(bad)).toThrow(/clients\.0\.projects\.0\.kind/);
    expect(() => readInitialImport(bad)).toThrow(/reminders\.0\.dueDate/);
    const ok = readInitialImport(file("minimo.json", { clients: [{ name: "Estudio Sur" }] }));
    expect(ok.clients[0]).toMatchObject({ name: "Estudio Sur", relationship: "external", status: "active", projects: [] });
    expect(ok.inbox).toEqual([]);
    // El archivo de la instalación de Luciano (docs/contexto) sigue siendo válido.
    const real = readInitialImport(join(process.cwd(), "docs/contexto/carga-inicial.json"));
    expect(real.clients.length).toBeGreaterThan(0);
  });

  it("sin --aplicar solo muestra el plan; aplicado carga todo una sola vez", async () => {
    await makeWorkspace();
    const ws = (await installWorkspaceId()) as string;
    const tag = `Carga ${Date.now()}`;
    const path = file("datos.json", {
      clients: [
        {
          name: `${tag} cliente`,
          relationship: "referral",
          city: "Rosario",
          projects: [{ name: `${tag} sitio`, status: "in_progress", kind: "website", nextAction: "Pedir accesos" }],
        },
      ],
      reminders: [{ title: `${tag} dominio`, kind: "domain", dueDate: "2027-03-01" }],
      inbox: [`${tag}: cargar precios`],
    });
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const db = getDb();
    const clients = () =>
      db
        .select()
        .from(schema.client)
        .where(and(eq(schema.client.workspaceId, ws), like(schema.client.name, `${tag}%`)));

    await runInitialImport({ apply: false, file: path });
    expect(await clients()).toHaveLength(0);

    await runInitialImport({ apply: true, file: path });
    await runInitialImport({ apply: true, file: path }); // idempotente: no duplica
    log.mockRestore();

    const [c] = await clients();
    expect(await clients()).toHaveLength(1);
    expect(c).toMatchObject({ city: "Rosario", relationship: "referral", province: null });
    const projects = await db
      .select()
      .from(schema.project)
      .where(and(eq(schema.project.workspaceId, ws), eq(schema.project.name, `${tag} sitio`)));
    expect(projects).toHaveLength(1);
    expect(projects[0]).toMatchObject({ clientId: c?.id, status: "in_progress", nextAction: "Pedir accesos" });
    const reminders = await db
      .select()
      .from(schema.reminder)
      .where(and(eq(schema.reminder.workspaceId, ws), eq(schema.reminder.title, `${tag} dominio`)));
    expect(reminders).toHaveLength(1);
    const inbox = await db
      .select()
      .from(schema.inboxItem)
      .where(and(eq(schema.inboxItem.workspaceId, ws), eq(schema.inboxItem.text, `${tag}: cargar precios`)));
    expect(inbox).toHaveLength(1);
  });
});
