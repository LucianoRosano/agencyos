import { expect, test } from "@playwright/test";
import { expectAccessible, expectNoHorizontalScroll, login, settleAnimations, shot } from "./helpers";

test("orientación: mapa, seguir donde estabas y paleta @visual", async ({ page }, info) => {
  test.setTimeout(120_000);
  await login(page);

  // Mapa: dónde está cada cosa.
  await page.goto("/mapa");
  await expect(page.getByRole("heading", { name: "Mapa de AGENCYOS", level: 1 })).toBeVisible();
  await expect(page.locator("main").getByText("¿Conviene?").first()).toBeVisible();
  await settleAnimations(page);
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await shot(page, "mapa", info.project.name);

  // Visitar una página y volver a Hoy: aparece en «Seguir donde estabas».
  await page.goto("/informes");
  await expect(page.getByRole("heading", { name: "Informes", level: 1 })).toBeVisible();
  await page.waitForTimeout(1200);
  await page.goto("/hoy");
  const cont = page.getByRole("navigation", { name: "Seguir donde estabas" });
  await expect(cont).toBeVisible();
  await expect(cont.getByRole("link", { name: /Informes/ })).toBeVisible();
  await expectNoHorizontalScroll(page);

  // Paleta: buscar una sección por nombre o por lo que tiene adentro.
  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog", { name: "Paleta de comandos" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Seguir donde estabas")).toBeVisible();
  await dialog.getByRole("combobox").fill("imprimir");
  await expect(dialog.getByRole("option", { name: /Informes/ }).first()).toBeVisible();
});
