import { expect, type Page, test } from "@playwright/test";
import pg from "pg";
import { expectAccessible, expectNoHorizontalScroll, login, settleAnimations, shot } from "./helpers";

const E2E_DB = process.env.E2E_DATABASE_URL ?? "postgres://agencyos:agencyos@127.0.0.1:5432/agencyos_e2e";

async function q<T = Record<string, unknown>>(text: string, params: unknown[] = []) {
  const c = new pg.Client({ connectionString: E2E_DB });
  await c.connect();
  try {
    return (await c.query(text, params)).rows as T[];
  } finally {
    await c.end();
  }
}

async function check(page: Page, name: string, project: string) {
  await settleAnimations(page);
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await shot(page, name, project);
}

test("producto: bienvenida, módulos agrupados y ayuda integrada @visual", async ({ page }, info) => {
  test.setTimeout(180_000);
  const mobile = info.project.name.startsWith("mobile");
  await login(page);
  const main = page.locator("main");
  const [ws] = await q<{ id: string; modules: number }>("select id, array_length(enabled_modules, 1) as modules from workspace order by created_at limit 1");

  // Bienvenida: deja la marca como está y elige «ver todo» + lo personal, así las demás pruebas siguen con todo prendido.
  await page.goto("/bienvenida");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(main.getByLabel("Nombre del negocio")).not.toHaveValue("");
  await expect(main.getByLabel("Tu nombre")).not.toHaveValue("");
  await main.getByText("Quiero ver todo").click();
  await main.getByLabel(/Sumar también lo personal/).check();
  await check(page, "bienvenida", info.project.name);
  await main.getByRole("button", { name: /^(Empezar|Guardar)$/ }).click();
  await expect(page).toHaveURL(/\/hoy$/);
  const [after] = await q<{ onboarded: string | null; modules: number }>(
    "select settings->>'onboardedAt' as onboarded, array_length(enabled_modules, 1) as modules from workspace where id = $1",
    [ws?.id],
  );
  expect(after?.onboarded).toBeTruthy();
  expect(after?.modules).toBe(ws?.modules);
  // El paso «Contanos de tu negocio» ya no está pendiente (si la tarjeta se ve, aparece como hecho).
  await expect(main.getByRole("link", { name: /Contanos de tu negocio \(pendiente\)/ })).toHaveCount(0);

  // Módulos: agrupados y con descripciones simples (no se guarda nada).
  await page.goto("/configuracion/modulos");
  await expect(main.getByText("Trabajo de todos los días")).toBeVisible();
  await expect(main.getByText("Personal (solo lo ve el dueño)")).toBeVisible();
  await expect(main.getByRole("link", { name: "bienvenida" })).toBeVisible();

  // Ayuda de la pantalla: en la computadora, el botón «?»; en el celular, el menú.
  await page.goto("/presupuestos");
  if (mobile) {
    await page.getByRole("button", { name: /más: módulos y configuración/ }).click();
    await page.getByRole("menuitem", { name: "Ayuda" }).click();
  } else {
    await page.getByRole("button", { name: "Ayuda de esta pantalla" }).click();
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByRole("heading", { name: "Ayuda: Presupuestos" })).toBeVisible();
    await expect(sheet.getByText("Cómo se usa")).toBeVisible();
    await expect(sheet.getByText(/Desde «Enlace»/)).toBeVisible();
    await check(page, "ayuda-hoja", info.project.name);
    await sheet.getByRole("link", { name: "Toda la ayuda y el glosario" }).click();
  }
  await expect(page).toHaveURL(/\/ayuda\?desde=%2Fpresupuestos/);
  await expect(page.getByRole("heading", { name: "¿En qué te ayudamos?", level: 1 })).toBeVisible();
  await expect(main.getByText("La pantalla que estabas viendo")).toBeVisible();
  await expect(main.getByRole("heading", { name: "Presupuestos", exact: true })).toBeVisible();
  await check(page, "ayuda", info.project.name);

  // Buscar: sin tildes ni mayúsculas, en guías, glosario y preguntas.
  const search = main.getByLabel("Buscar en la ayuda");
  await search.fill("COBRO");
  await expect(main.getByRole("heading", { name: "Registrar un cobro", exact: true })).toBeVisible();
  await expect(main.getByText("Por cobrar / Por pagar")).toBeVisible();
  await expect(main.getByRole("heading", { name: "Cargar un cliente nuevo", exact: true })).toHaveCount(0);
  await search.fill("palabra que no existe");
  await expect(main.getByText("No encontramos eso en la ayuda")).toBeVisible();
  await main.getByRole("button", { name: "Ver toda la ayuda" }).click();
  await expect(main.getByRole("heading", { name: "Cargar un cliente nuevo", exact: true })).toBeVisible();
  await expect(main.getByText("Preguntas frecuentes")).toBeVisible();
});
