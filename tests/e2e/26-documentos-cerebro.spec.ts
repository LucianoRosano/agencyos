import { expect, test } from "@playwright/test";
import { blankPdf, contractPdf } from "../fixtures/pdf";
import { expectAccessible, expectNoHorizontalScroll, login, settleAnimations, shot } from "./helpers";

test("Cerebro: subir PDFs como información, leerlos, preguntarles y buscar dentro @visual", async ({ page }, info) => {
  test.setTimeout(150_000);
  const tag = info.project.name.replace(/[^a-z]/gi, "");
  const name = `Contrato ${tag}.pdf`;
  const scan = `Escaneo ${tag}.pdf`;
  await login(page);
  await page.goto("/cerebro/documentos");
  await expect(page.getByRole("heading", { name: "Documentos", level: 1 })).toBeVisible();
  await page.waitForLoadState("networkidle");

  // Subir dos PDF a la vez: uno con texto y uno escaneado (sin texto)
  const input = page.getByTestId("doc-upload").locator("input[type=file]");
  await expect(async () => {
    await input.setInputFiles([
      { name, mimeType: "application/pdf", buffer: contractPdf(tag) },
      { name: scan, mimeType: "application/pdf", buffer: blankPdf(tag) },
    ]);
    await expect(page.getByTestId("doc-upload").getByRole("listitem").first()).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 20_000 });
  const item = page.getByTestId("doc-item").filter({ hasText: name });
  await expect(item).toContainText("Leído", { timeout: 30_000 });
  await expect(item).toContainText("2 páginas");
  await expect(page.getByTestId("doc-item").filter({ hasText: scan })).toContainText("Sin texto");

  // Buscar dentro de todos los documentos
  await page.locator("#doc-q").fill("renovación del dominio");
  await page.locator("#doc-q").press("Enter");
  await expect(page).toHaveURL(/q=renovaci/);
  const found = page.getByTestId("doc-item").filter({ hasText: name });
  await expect(found.locator("mark").first()).toBeVisible();
  await expect(page.getByTestId("doc-item").filter({ hasText: scan })).toHaveCount(0);
  await settleAnimations(page);
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await shot(page, "cerebro-documentos", info.project.name);

  // La ficha: resumen, datos detectados, preguntar y buscar en el texto
  await found.getByRole("link", { name }).click();
  await expect(page).toHaveURL(/\/cerebro\/documentos\/[0-9a-f-]{36}/);
  await expect(page.getByTestId("doc-summary")).toContainText("mantenimiento");
  const facts = page.getByTestId("doc-facts");
  await expect(facts).toContainText("30-71234567-1");
  await expect(facts).toContainText("$ 85.000");
  await expect(facts).toContainText("US$ 25");
  await expect(facts).toContainText("marta@laespiga.com.ar");
  await facts.getByRole("button", { name: "Crear tarea para el 15/03/2027" }).click();
  await expect(page.getByText("Tarea creada para el 15/03/2027")).toBeVisible();
  await expect(facts.getByRole("button", { name: "Crear tarea para el 15/03/2027" })).toContainText("Agendada");

  await page.locator("#doc-ask").fill("¿Cuánto cuesta el dominio?");
  await page.getByRole("button", { name: "Preguntar", exact: true }).click();
  await expect(page.getByTestId("doc-answer")).toContainText("USD 25");

  await page.locator("#doc-find").fill("copias de seguridad");
  await page.locator("#doc-find").press("Enter");
  await expect(page.getByTestId("doc-matches")).toContainText("2 coincidencias");
  await expect(page.getByTestId("doc-text").locator("mark")).toHaveCount(2);
  await settleAnimations(page);
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await shot(page, "cerebro-documento", info.project.name);

  // Guardar el resumen como nota (con enlace al documento)
  await page.getByRole("button", { name: "Guardar como nota" }).click();
  await expect(page).toHaveURL(/\/notas\/[0-9a-f-]{36}/, { timeout: 15_000 });
  await expect(page.getByRole("textbox", { name: "Título de la nota" })).toHaveValue(`Resumen: Contrato ${tag}`);

  // El escaneado explica por qué no tiene texto
  await page.goto("/cerebro/documentos");
  await page.getByTestId("doc-item").filter({ hasText: scan }).getByRole("link", { name: scan }).click();
  await expect(page.getByTestId("doc-empty")).toContainText("parece escaneado");
});
