import { getDb, schema } from "@agencyos/db";
import {
  askDocument,
  documentReminder,
  documentStats,
  documentToNote,
  getDocument,
  linkDocument,
  listDocuments,
  readDocuments,
} from "@agencyos/modules/brain/documents";
import { askBrain } from "@agencyos/modules/brain/knowledge";
import { createClient } from "@agencyos/modules/crm/service";
import { uploadFile, uploadVersion } from "@agencyos/modules/library/service";
import { moveToTrash } from "@agencyos/modules/trash/service";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { blankPdf, contractPdf, makePdf } from "../fixtures/pdf";
import { makeWorkspace } from "./helpers";

describe("Documentos del Cerebro (subir PDF como información)", () => {
  it("lee el PDF al subirlo: páginas, palabras, resumen, datos y búsqueda dentro del texto", async () => {
    const ws = await makeWorkspace();
    const { file } = await uploadFile(ws, "Contrato La Espiga.pdf", contractPdf());
    const [r] = await readDocuments(ws, [file.id]);
    expect(r).toMatchObject({ id: file.id, status: "ready", pages: 2 });
    expect(r?.words).toBeGreaterThan(80);

    const d = await getDocument(ws, file.id);
    expect(d.doc?.status).toBe("ready");
    expect(d.doc?.text).toContain("Panadería La Espiga");
    expect(d.doc?.summary.length).toBeGreaterThanOrEqual(2);
    const facts = d.doc?.facts ?? [];
    expect(facts.filter((f) => f.kind === "date").map((f) => f.iso)).toEqual(["2027-02-01", "2028-01-31", "2027-03-15"]);
    expect(facts.find((f) => f.kind === "cuit")?.label).toBe("30-71234567-1");
    expect(facts.filter((f) => f.kind === "money").map((f) => f.label)).toEqual(["$ 85.000", "US$ 25"]);
    expect(facts.find((f) => f.kind === "email")?.value).toBe("marta@laespiga.com.ar");

    const list = await listDocuments(ws);
    expect(list.items).toHaveLength(1);
    expect(list.items[0]).toMatchObject({ status: "ready", pages: 2, name: "Contrato La Espiga.pdf" });
    expect(list.items[0]?.lead).toBeTruthy();
    expect(await documentStats(ws)).toMatchObject({ docs: 1, pages: 2 });

    const found = await listDocuments(ws, { q: "renovación del dominio" });
    expect(found.items.map((i) => i.id)).toEqual([file.id]);
    expect(found.items[0]?.excerpts.join(" ")).toMatch(/dominio/);
    expect((await listDocuments(ws, { q: "facturación electrónica de ARCA" })).items).toHaveLength(0);

    const ask = await askDocument(ws, file.id, "¿Cuánto cuesta el dominio?");
    expect(ask.passages.join(" ")).toContain("USD 25");

    // Preguntar al Cerebro encuentra el documento con el enlace a su ficha de lectura
    const brain = await askBrain(ws, "copias de seguridad semanales");
    expect(brain.hits[0]?.href).toBe(`/cerebro/documentos/${file.id}`);
  });

  it("vincula a un cliente, guarda el resumen como nota y agenda una fecha del documento", async () => {
    const ws = await makeWorkspace();
    const c = await createClient(ws, { name: "Panadería La Espiga" });
    const { file } = await uploadFile(ws, "contrato.pdf", contractPdf());
    await readDocuments(ws, [file.id]);

    await linkDocument(ws, file.id, { clientId: c.id });
    expect((await listDocuments(ws, { clientId: c.id })).items.map((i) => i.id)).toEqual([file.id]);
    expect((await getDocument(ws, file.id)).client?.name).toBe("Panadería La Espiga");

    const note = await documentToNote(ws, file.id);
    expect(note.title).toBe("Resumen: contrato");
    expect(note.bodyMd).toContain("## Resumen");
    expect(note.bodyMd).toContain(`/cerebro/documentos/${file.id}`);
    expect(note.bodyMd).toContain("30-71234567-1");
    expect(note.entityType).toBe("client");
    // una segunda vez no choca con el título
    expect((await documentToNote(ws, file.id)).title).toBe("Resumen: contrato (2)");

    const task = await documentReminder(ws, file.id, { date: "2027-03-15" });
    expect(task.dueDate).toBe("2027-03-15");
    expect(task.title).toContain("contrato.pdf");
    await expect(documentReminder(ws, file.id, { date: "2027-04-01" })).rejects.toThrow(/no está en el documento/);
  });

  it("un PDF escaneado (sin texto) se guarda pero queda «Sin texto»; una versión nueva se vuelve a leer", async () => {
    const ws = await makeWorkspace();
    const { file } = await uploadFile(ws, "escaneo.pdf", blankPdf());
    const [r] = await readDocuments(ws, [file.id]);
    expect(r).toMatchObject({ status: "empty", pages: 1, words: 0 });
    await expect(documentToNote(ws, file.id)).rejects.toThrow(/no tiene texto/);

    await uploadVersion(ws, file.id, "escaneo.pdf", makePdf([["Ahora sí: acta de la reunión con la imprenta sobre los folletos de verano."]]));
    const d = await getDocument(ws, file.id);
    expect(d.doc).toMatchObject({ status: "ready", version: 2 });
    expect(d.doc?.text).toContain("imprenta");
  });

  it("aislamiento, permisos y papelera", async () => {
    const ws = await makeWorkspace();
    const other = await makeWorkspace();
    const { file } = await uploadFile(ws, "contrato.pdf", contractPdf());
    await readDocuments(ws, [file.id]);
    await expect(getDocument(other, file.id)).rejects.toThrow(/no existe|no encontr/i);
    await expect(readDocuments(other, [file.id])).rejects.toThrow(/no existe|no encontr/i);
    await expect(listDocuments({ ...ws, role: "member" })).rejects.toThrow();
    // una imagen no es un documento
    const png = Buffer.from(
      "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4c80000000049454e44ae426082",
      "hex",
    );
    const { file: img } = await uploadFile(ws, "foto.png", png);
    await expect(getDocument(ws, img.id)).rejects.toThrow();

    await moveToTrash(ws, "file", file.id);
    expect((await listDocuments(ws)).items).toHaveLength(0);
    const [row] = await getDb().select().from(schema.docText).where(eq(schema.docText.fileId, file.id));
    expect(row?.status).toBe("ready");
  });
});
