import { expect, test } from "@playwright/test";
import { expectAccessible, expectNoHorizontalScroll, login, settleAnimations, shot } from "./helpers";

test("metas del mes: definir, ver el avance en Negocio y el resumen en Hoy @visual", async ({ page }, info) => {
  test.setTimeout(90_000);
  await login(page);
  await page.goto("/negocio");
  const block = page.getByTestId("goals");
  await expect(block).toBeVisible();
  const trigger = block.getByRole("button", { name: /Definir metas|Cambiar metas/ });
  const sheet = page.getByRole("dialog", { name: "Metas del mes" });
  await expect(async () => {
    if (!(await sheet.isVisible())) await trigger.click({ timeout: 2000 });
    await expect(sheet).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 15_000 });
  await sheet.getByLabel("Cobros del mes en ARS").fill("3.000.000");
  await sheet.getByLabel("Clientes nuevos").fill("2");
  await sheet.getByLabel("Proyectos entregados").fill("abc");
  await sheet.getByRole("button", { name: "Guardar metas" }).click();
  await expect(sheet.getByText("Tiene que ser un número entero")).toBeVisible();
  // Con el error no se pierde lo escrito en los otros campos
  await expect(sheet.getByLabel("Cobros del mes en ARS")).toHaveValue("3.000.000");
  await expect(sheet.getByLabel("Clientes nuevos")).toHaveValue("2");
  await sheet.getByLabel("Proyectos entregados").fill("3");
  await sheet.getByRole("button", { name: "Guardar metas" }).click();
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: "Metas guardadas" })).toBeVisible();
  await expect(sheet).toBeHidden();

  const goals = block.getByTestId("goal");
  await expect(goals).toHaveCount(3);
  await expect(goals.first()).toContainText("Cobros en ARS");
  await expect(goals.first()).toContainText("de $ 3.000.000");
  await expect(goals.first().getByRole("progressbar")).toHaveAttribute("aria-label", /se esperaba \d+%/);
  await expect(goals.nth(1)).toContainText("Clientes nuevos");
  await settleAnimations(page);
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await shot(page, "negocio-metas", info.project.name);

  // Hoy: el resumen de la meta principal, con enlace a Negocio
  await page.goto("/hoy");
  const pill = page.getByRole("link", { name: /Cobros en ARS: \d+%/ });
  await expect(pill).toBeVisible();
  await expect(pill).toHaveAttribute("href", "/negocio");
});
