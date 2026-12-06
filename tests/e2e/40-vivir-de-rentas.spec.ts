import { expect, test } from "@playwright/test";
import pg from "pg";
import { expectAccessible, expectNoHorizontalScroll, login, OWNER, settleAnimations, shot } from "./helpers";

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

/**
 * Datos de PRUEBA (solo en la base e2e, que se recrea en cada corrida): un ETF inventado con compra con stop, venta
 * anotada en el diario y dividendos; y 4 años de cierres de dos tickers que no existen para probar carteras.
 */
async function seed(tag: string) {
  const [{ today } = { today: "" }] = await q<{ today: string }>(
    "select to_char((now() at time zone 'America/Argentina/Buenos_Aires')::date, 'YYYY-MM-DD') as today",
  );
  const [ws] = await q<{ id: string }>("select id from workspace order by created_at limit 1");
  const symbol = `ZZR${tag}`;
  await q("delete from invest_asset where workspace_id = $1 and symbol = $2", [ws?.id, symbol]);
  const [a] = await q<{ id: string }>(
    `insert into invest_asset (id, workspace_id, kind, symbol, name, currency, price_source, last_price, last_price_at, broker)
     values (gen_random_uuid(), $1, 'etf', $2, 'Fondo de rentas (e2e)', 'USD', 'manual', 120, now(), 'IBKR') returning id`,
    [ws?.id, symbol],
  );
  await q(
    `insert into invest_tx (id, workspace_id, asset_id, kind, date, quantity, price, planned_stop, planned_target, setup, emotion)
     values (gen_random_uuid(), $1, $2, 'buy', $3::date - 300, 50, 100, 90, 140, 'Dividendos', 'tranquilo')`,
    [ws?.id, a?.id, today],
  );
  await q(
    `insert into invest_tx (id, workspace_id, asset_id, kind, date, quantity, price, mistakes, discipline, lesson)
     values (gen_random_uuid(), $1, $2, 'sell', $3::date - 20, 10, 115, '{sali_antes}', 4, 'Respetar el objetivo')`,
    [ws?.id, a?.id, today],
  );
  await q(
    `insert into invest_tx (id, workspace_id, asset_id, kind, date, amount)
     select gen_random_uuid(), $1, $2, 'dividend', $3::date - g * 91, 42.5 from generate_series(0, 3) g`,
    [ws?.id, a?.id, today],
  );
  // Cada proyecto hace una copia a mano: se limpia el límite de 3 por hora para que las 4 corridas pasen.
  await q("delete from rate_limit_bucket where key like '%backup%'");
  await q(
    `insert into market_bar (symbol, day, close)
     select s.symbol, d::date,
       round((100 * exp(s.drift * ($1::date - (d::date)) * -1 + s.wave * sin(($1::date - d::date) / 23.0)))::numeric, 4)
     from (values ('us:ZZRA', 0.0004, 0.06), ('us:ZZRB', 0.0001, 0.01)) s(symbol, drift, wave),
          generate_series($1::date - 1460, $1::date, interval '1 day') d
     where extract(isodow from d) < 6
     on conflict (symbol, day) do update set close = excluded.close`,
    [today],
  );
}

async function check(page: import("@playwright/test").Page, name: string, project: string) {
  await settleAnimations(page);
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await shot(page, name, project);
}

test("vivir de rentas, diario, probar carteras, Excel y copias de seguridad @visual", async ({ page }, info) => {
  test.setTimeout(240_000);
  const tag = info.project.name
    .replace(/[^a-z]/gi, "")
    .toUpperCase()
    .slice(0, 6);
  await login(page);
  await seed(tag);
  const main = page.locator("main");

  // Diario y riesgo: la venta anotada, el error y la calculadora
  await page.goto("/inversiones/diario");
  await expect(page.getByRole("heading", { name: "Diario y riesgo", level: 1 })).toBeVisible();
  await expect(main.getByText(/Operaciones cerradas \(\d+\)/)).toBeVisible();
  await expect(main.getByText(`ZZR${tag}`).first()).toBeVisible();
  await expect(main.getByText("Cuánto comprar: tus reglas de riesgo")).toBeVisible();
  await check(page, "inversiones-diario", info.project.name);

  // Vivir de rentas: cargar el gasto → número de libertad, cobros y retiro con barandas
  await page.goto("/inversiones/rentas");
  await expect(page.getByRole("heading", { name: "Vivir de rentas", level: 1 })).toBeVisible();
  await main.getByLabel("Gasto por mes (US$)").fill("1.500");
  await main.getByLabel("Sacar por año (%)").fill("3,5");
  await main.getByRole("button", { name: "Guardar" }).click();
  await expect(main.getByText(/^Tu número de libertad: US\$/)).toBeVisible();
  await expect(main.getByText("Cuánto cobrarías cada mes (próximos 12)")).toBeVisible();
  await expect(main.getByText("Con barandas (Guyton-Klinger)")).toBeVisible();
  await expect(main.getByRole("progressbar")).toBeVisible();
  await check(page, "inversiones-rentas", info.project.name);

  // Probar carteras: dos activos de prueba, referencia y repartos alternativos
  await page.goto("/inversiones/simulador");
  await main.getByRole("link", { name: "Probar carteras con el pasado" }).click();
  await expect(page.getByRole("heading", { name: "Probar carteras", level: 1 })).toBeVisible();
  await main.getByLabel("Activo 1", { exact: true }).fill("ZZRA");
  await main.getByLabel("% del activo 1").fill("70");
  await main.getByLabel("Activo 2", { exact: true }).fill("ZZRB");
  await main.getByLabel("% del activo 2").fill("30");
  await main.getByLabel("Comparar con").fill("ZZRA");
  await main.getByLabel("Aportás por mes (US$)").fill("200");
  await main.getByRole("button", { name: "Probar" }).click();
  await expect(main.getByText("Tu cartera contra ZZRA")).toBeVisible();
  await expect(main.getByText("Mínima volatilidad", { exact: true })).toBeVisible();
  await expect(main.getByText("Paridad de riesgo", { exact: true })).toBeVisible();
  await check(page, "inversiones-carteras", info.project.name);
  await main.getByRole("link", { name: "Probar este reparto" }).first().click();
  await expect(main.getByText("Tu cartera contra ZZRA")).toBeVisible();

  // Excel completo desde Operaciones
  await page.goto("/inversiones/operaciones");
  const [xlsx] = await Promise.all([page.waitForEvent("download"), main.getByRole("link", { name: "Excel completo" }).click()]);
  expect(xlsx.suggestedFilename()).toMatch(/^inversiones-\d{4}-\d{2}-\d{2}\.xlsx$/);

  // Copias de seguridad: hacer una, verla verificada y descargarla con la contraseña
  await page.goto("/configuracion/datos");
  await expect(main.getByText("Copias de seguridad")).toBeVisible();
  await main.getByRole("button", { name: "Hacer una copia ahora" }).click();
  await expect(page.getByText("Copia hecha y verificada")).toBeVisible({ timeout: 30_000 });
  await expect(main.getByText("Verificada").first()).toBeVisible();
  await check(page, "configuracion-copias", info.project.name);
  await main
    .getByRole("button", { name: /^Descargar la copia del / })
    .first()
    .click();
  const sheet = page.getByRole("dialog", { name: "Descargar la copia" });
  await sheet.getByLabel("Contraseña").fill("incorrecta");
  await sheet.getByRole("button", { name: "Descargar ZIP" }).click();
  await expect(page.getByText("Contraseña incorrecta")).toBeVisible();
  await sheet.getByLabel("Contraseña").fill(OWNER.password);
  const [zip] = await Promise.all([page.waitForEvent("download"), sheet.getByRole("button", { name: "Descargar ZIP" }).click()]);
  expect(zip.suggestedFilename()).toMatch(/\.zip$/);
});
