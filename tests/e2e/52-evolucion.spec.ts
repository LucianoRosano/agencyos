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

test("evolución: revisar el sistema, decidir una mejora, radar e informe semanal @visual", async ({ page }, info) => {
  test.setTimeout(240_000);
  await login(page);
  const [ws] = await q<{ id: string }>("select id from workspace order by created_at limit 1");
  for (const t of ["improvement", "tech_radar_item", "evolution_snapshot"]) await q(`delete from ${t} where workspace_id = $1`, [ws?.id]);
  const main = page.locator("main");

  await page.goto("/central/evolucion");
  await expect(page.getByRole("heading", { name: "Evolución", level: 1 })).toBeVisible();
  await expect(main.getByText("Sin mejoras abiertas")).toBeVisible();

  // Revisar ahora: en e2e no corre el worker, así que lo detecta como algo a resolver (nunca como operativo).
  await main.getByRole("button", { name: "Revisar ahora" }).click();
  const proposal = main.getByRole("link", { name: /worker/i }).first();
  await expect(proposal).toBeVisible();
  await expect(main.getByText("Falta configurar").first()).toBeVisible();
  await check(page, "evolucion", info.project.name);

  // Decidir: aprobar es de una persona y queda registrado.
  await proposal.click();
  await expect(page).toHaveURL(/\/central\/evolucion\/[0-9a-f-]{36}$/);
  await expect(main.getByText("3. Mejora propuesta")).toBeVisible();
  await expect(main.getByText("12. Cómo verificar el resultado")).toBeVisible();
  await main.getByLabel("Estado").selectOption("approved");
  await main.getByLabel("Nota de la decisión").fill("Lo despliego con el VPS");
  await main.getByRole("button", { name: "Guardar" }).click();
  await expect
    .poll(async () => (await q<{ s: string }>("select status as s from improvement where workspace_id = $1 and fingerprint = 'worker:down'", [ws?.id]))[0]?.s)
    .toBe("approved");
  await expect(main.getByLabel("Estado")).toHaveValue("approved");
  await check(page, "evolucion-propuesta", info.project.name);

  // Radar: agregar una tecnología a evaluar.
  await page.goto("/central/evolucion/radar");
  await expect(page.getByRole("heading", { name: "Radar tecnológico", level: 1 })).toBeVisible();
  await main.getByRole("button", { name: "Agregar tecnología" }).first().click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Nombre").fill("DuckDB");
  await sheet.getByLabel("Categoría").fill("Base de datos analítica");
  await sheet.getByLabel("Recomendación", { exact: true }).selectOption("trial");
  await sheet.getByRole("button", { name: "Guardar" }).click();
  await expect(main.getByText("DuckDB")).toBeVisible();
  await check(page, "evolucion-radar", info.project.name);

  // Informe semanal: separa lo realizado de lo recomendado.
  await page.goto("/central/evolucion");
  await main.getByRole("button", { name: "Armar informe semanal" }).click();
  await main.getByRole("link", { name: "Ver el informe completo" }).click();
  await expect(page.getByRole("heading", { name: "Informe semanal de evolución", level: 1 })).toBeVisible();
  await expect(main.getByText("2. Mejoras realizadas")).toBeVisible();
  await expect(main.getByText(/Prioridad|worker/i).first()).toBeVisible();
  await check(page, "evolucion-informe", info.project.name);
});
