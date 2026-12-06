import { expect, test } from "@playwright/test";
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

/** ETF seguido con 260 días de precios guardados (datos SOLO de la base e2e) para convocar al comité sin internet. */
async function seedAsset(symbol: string) {
  const [ws] = await q<{ id: string }>("select id from workspace order by created_at limit 1");
  await q("delete from invest_asset where workspace_id = $1 and symbol = $2", [ws?.id, symbol]);
  const [a] = await q<{ id: string }>(
    `insert into invest_asset (id, workspace_id, kind, symbol, name, currency, price_source, watch)
     values (gen_random_uuid(), $1, 'etf', $2, 'Fondo del comité', 'USD', 'manual', true) returning id`,
    [ws?.id, symbol],
  );
  await q(
    `insert into invest_price (id, workspace_id, asset_id, day, price, source)
     select gen_random_uuid(), $1, $2, (now() at time zone 'America/Argentina/Buenos_Aires')::date - g,
            round((100 * power(1.001, 260 - g) * (1 + 0.012 * sin(g / 3.0)))::numeric, 2), 'manual'
     from generate_series(0, 259) g
     on conflict do nothing`,
    [ws?.id, a?.id],
  );
  await q("delete from rate_limit_bucket where key like '%committee%' or key like '%central%'");
}

async function check(page: import("@playwright/test").Page, name: string, project: string) {
  await settleAnimations(page);
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await shot(page, name, project);
}

test("central: pedir una misión, recordar algo, negocios propios, inteligencia y comité @visual", async ({ page }, info) => {
  test.setTimeout(240_000);
  const tag = info.project.name
    .replace(/[^a-z]/gi, "")
    .toUpperCase()
    .slice(0, 8);
  await login(page);
  const symbol = `CMT${tag}`.slice(0, 20);
  await seedAsset(symbol);
  const main = page.locator("main");

  // Central: resumen y una misión pedida en lenguaje natural
  await page.goto("/central");
  await expect(page.getByRole("heading", { name: "Central", level: 1 })).toBeVisible();
  await expect(main.getByText("Pedile algo a la Central", { exact: true })).toBeVisible();
  await expect(main.getByText("Departamentos", { exact: true })).toBeVisible();
  await check(page, "central-resumen", info.project.name);
  await main.getByLabel("¿Qué necesitás?").fill(`¿Cómo vienen las finanzas este mes? (${tag})`);
  await main.getByRole("button", { name: "Pedir a la Central" }).click();
  await page.waitForURL(/\/central\/misiones\/[0-9a-f-]{36}$/);
  await expect(main.getByText("Quién intervino", { exact: true })).toBeVisible();
  await expect(main.getByText(`«¿Cómo vienen las finanzas este mes? (${tag})»`)).toBeVisible();
  await check(page, "central-mision", info.project.name);

  // Memoria compartida: guardar un recuerdo y encontrarlo
  await page.goto("/central/memoria");
  await expect(page.getByRole("heading", { name: "Memoria", level: 1 })).toBeVisible();
  await main.getByRole("button", { name: "Recordar algo" }).first().click();
  const memSheet = page.getByRole("dialog", { name: "Nuevo recuerdo" });
  await memSheet.getByLabel("Título").fill(`Margen mínimo ${tag}`);
  await memSheet.getByLabel("Qué hay que recordar").fill("No vender por debajo del 35 % de margen salvo liquidaciones.");
  await memSheet.getByRole("button", { name: "Recordar" }).click();
  await expect(page.getByText(/Guardado en la memoria|Ya existía: lo actualicé/)).toBeVisible();
  await expect(main.getByText(`Margen mínimo ${tag}`)).toBeVisible();
  await check(page, "central-memoria", info.project.name);

  // Agentes, informes, observabilidad e integraciones se abren sin errores
  for (const [path, heading] of [
    ["/central/agentes", "Agentes"],
    ["/central/informes", "Informes"],
    ["/central/oportunidades", "Oportunidades"],
    ["/central/integraciones", "Integraciones"],
    ["/central/observabilidad", "Observabilidad"],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: heading, level: 1 })).toBeVisible();
  }
  await check(page, "central-observabilidad", info.project.name);

  // Negocios propios: alta, un mes cargado y el resumen
  await page.goto("/negocios");
  await expect(page.getByRole("heading", { name: "Mis negocios", level: 1 })).toBeVisible();
  await main.getByRole("button", { name: "Nuevo negocio" }).first().click();
  const vSheet = page.getByRole("dialog", { name: "Nuevo negocio" });
  await vSheet.getByLabel("Nombre").fill(`Librería ${tag}`);
  await vSheet.getByRole("button", { name: "Agregar" }).click();
  await page.waitForURL(/\/negocios\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: `Librería ${tag}`, level: 1 })).toBeVisible();
  await expect(main.getByText("Sin meses cargados", { exact: true })).toBeVisible();
  await main.getByRole("button", { name: "Cargar mes" }).first().click();
  const mSheet = page.getByRole("dialog", { name: "Cargar un mes" });
  await mSheet.getByLabel("Ventas").fill("1.200.000");
  await mSheet.getByLabel("Costo de lo vendido").fill("700.000");
  await mSheet.getByLabel("Gastos").fill("250.000");
  await mSheet.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByText("Mes guardado")).toBeVisible();
  await expect(main.getByText("Resultado del mes", { exact: true })).toBeVisible();
  await expect(main.getByText("Sin tienda conectada", { exact: true })).toBeVisible();
  await check(page, "negocios-ficha", info.project.name);

  // Inteligencia: sin fuentes en las pruebas, pantalla vacía con explicación
  await page.goto("/inteligencia");
  await expect(page.getByRole("heading", { name: "Inteligencia", level: 1 })).toBeVisible();
  await expect(main.getByText(/Todavía no hay noticias|Nada con ese filtro/)).toBeVisible();
  await check(page, "inteligencia", info.project.name);

  // Comité de inversión: convocar sobre un activo de la cartera y ver la votación
  await page.goto("/inversiones/comite");
  await expect(page.getByRole("heading", { name: "Comité de inversión", level: 1 })).toBeVisible();
  await main.getByLabel("Activo", { exact: true }).selectOption({ label: `${symbol} · Fondo del comité` });
  await main.getByRole("button", { name: "Convocar al comité" }).click();
  await page.waitForURL(/\/inversiones\/comite\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  await expect(main.getByText("Cómo votó cada uno", { exact: true })).toBeVisible();
  await expect(main.getByText("Escenarios a un año", { exact: true })).toBeVisible();
  await check(page, "inversiones-comite", info.project.name);
});
