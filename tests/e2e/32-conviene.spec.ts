import { expect, test } from "@playwright/test";
import { expectAccessible, expectNoHorizontalScroll, login, settleAnimations, shot } from "./helpers";

test("¿conviene?: evaluar una venta en vivo, guardar, decidir, anotar cómo salió y bajar el PDF @visual", async ({ page }, info) => {
  test.setTimeout(150_000);
  page.on("dialog", (d) => void d.accept());
  await login(page);

  await page.goto("/conviene/nueva?tipo=sale");
  await expect(page.getByRole("heading", { name: "Nueva evaluación", level: 1 })).toBeVisible();
  await page.getByLabel("Nombre").fill(`Plantillas ${info.project.name}`);
  await page.getByLabel("Precio de venta").fill("10.000");
  await page.getByLabel("Costo del producto o materiales").fill("3.000");
  await page.getByLabel("Comisión de la plataforma o del cobro").fill("10");
  await page.getByLabel("Costos fijos del mes").fill("50.000");
  await page.getByLabel("Ventas que esperás por mes").fill("20");
  // El veredicto se recalcula mientras escribís
  await expect(page.getByText("Cada venta te deja $ 6.000 limpios", { exact: false }).first()).toBeVisible();
  await page.getByLabel("Nuevo punto").fill("Ingreso pasivo");
  await page.getByLabel("Nuevo punto").press("Enter");
  await expect(page.getByText("Ingreso pasivo")).toBeVisible();
  await settleAnimations(page);
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await shot(page, "conviene-nueva", info.project.name);

  await page.getByRole("button", { name: "Guardar evaluación" }).click();
  await expect(page).toHaveURL(/\/conviene\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: `Plantillas ${info.project.name}`, level: 1 })).toBeVisible();

  // Decidir y anotar cómo salió
  await page.getByText("Lo hice", { exact: true }).click();
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(page.getByText("Decisión guardada")).toBeVisible();
  await page.getByText("Mejor de lo esperado", { exact: false }).first().click();
  await page.getByLabel("¿Qué aprendiste?").fill("Subir el precio desde el principio.");
  await page.getByRole("button", { name: "Guardar aprendizaje" }).click();
  await expect(page.getByText("Aprendizaje guardado")).toBeVisible();
  await settleAnimations(page);
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await shot(page, "conviene-ficha", info.project.name);

  // PDF
  const res = await page.request.get(`${page.url()}/pdf`);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toBe("application/pdf");
  expect((await res.body()).subarray(0, 4).toString()).toBe("%PDF");

  // Lista con el aprendizaje
  await page.goto("/conviene");
  await expect(page.getByRole("link", { name: new RegExp(`Plantillas ${info.project.name}`) }).first()).toBeVisible();
  await expect(page.getByText("Subir el precio desde el principio.").first()).toBeVisible();
  await settleAnimations(page);
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await shot(page, "conviene-lista", info.project.name);
});
