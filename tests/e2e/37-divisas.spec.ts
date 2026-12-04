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

/**
 * Cotizaciones de PRUEBA (solo en la base e2e, que se recrea en cada corrida): ~14 meses de los 7 dólares,
 * euro y real; inflación, riesgo país, plazo fijo y monedas del mundo. Más una cuenta en dólares.
 */
async function seedFx() {
  const [{ today } = { today: "" }] = await q<{ today: string }>(
    "select to_char((now() at time zone 'America/Argentina/Buenos_Aires')::date, 'YYYY-MM-DD') as today",
  );
  await q(
    `insert into fx_rate (day, source, buy, sell)
     select d::date, s.source,
            case when s.source = 'tarjeta' then null else round((s.base * 0.97 * (1 - 0.0007 * ($1::date - d::date)))::numeric, 2) end,
            round((s.base * (1 - 0.0007 * ($1::date - d::date)))::numeric, 2)
     from generate_series($1::date - 420, $1::date, interval '1 day') d,
          (values ('oficial', 1050), ('bolsa', 1200), ('blue', 1250), ('contadoconliqui', 1220), ('cripto', 1215), ('tarjeta', 1365), ('mayorista', 1020), ('eur', 1220), ('brl', 210)) s(source, base)
     on conflict (day, source) do update set buy = excluded.buy, sell = excluded.sell`,
    [today],
  );
  await q(
    `insert into econ_series (series, day, value)
     select 'inflacion', (date_trunc('month', m) + interval '1 month - 1 day')::date, 2.5
     from generate_series('2017-01-01'::date, ($1::date - interval '1 month'), interval '1 month') m
     on conflict (series, day) do update set value = excluded.value`,
    [today],
  );
  await q(
    `insert into econ_series (series, day, value)
     select s.series, d::date, s.v
     from generate_series($1::date - 400, $1::date, interval '1 day') d,
          (values ('riesgo_pais', 700), ('usd:EUR', 0.92), ('usd:BRL', 5.4), ('usd:GBP', 0.79), ('usd:JPY', 150)) s(series, v)
     on conflict (series, day) do update set value = excluded.value`,
    [today],
  );
  await q("insert into econ_series (series, day, value) values ('plazo_fijo', $1, 32) on conflict (series, day) do update set value = 32", [today]);

  const [ws] = await q<{ id: string }>("select id from workspace order by created_at limit 1");
  const [ledger] = await q<{ id: string }>("select id from ledger where workspace_id = $1 and deleted_at is null order by sort limit 1", [ws?.id]);
  await q("delete from money_account where workspace_id = $1 and name = 'Dólares de prueba'", [ws?.id]);
  await q(
    "insert into money_account (id, workspace_id, ledger_id, name, kind, currency, opening_balance, opening_date) values (gen_random_uuid(), $1, $2, 'Dólares de prueba', 'cash', 'USD', 5000, $3)",
    [ws?.id, ledger?.id, today],
  );
  await q("delete from fx_alert where workspace_id = $1", [ws?.id]);
}

async function check(page: import("@playwright/test").Page, name: string, project: string) {
  await settleAnimations(page);
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await shot(page, name, project);
}

test("divisas: dólares, ficha, monedas, si sube o baja, calculadora y alertas @visual", async ({ page }, info) => {
  test.setTimeout(240_000);
  await login(page);
  await seedFx();
  const main = page.locator("main");

  // Resumen: los 7 dólares, qué pasa, qué conviene, dónde comprar y cómo te afecta (con la cuenta en dólares)
  await page.goto("/divisas");
  await expect(page.getByRole("heading", { name: "Dólar y monedas", level: 1 })).toBeVisible();
  const cards = main.getByRole("region", { name: "Cotizaciones" });
  await expect(cards.getByText("Dólar MEP", { exact: true })).toBeVisible();
  await expect(cards.getByText("Dólar Tarjeta", { exact: true })).toBeVisible();
  await expect(main.getByText("Qué está pasando", { exact: true })).toBeVisible();
  await expect(main.getByText("Qué conviene hoy", { exact: true })).toBeVisible();
  await expect(main.getByText("Dónde comprar USD 1.000 hoy", { exact: true })).toBeVisible();
  await expect(main.getByText("Tus ahorros en pesos", { exact: true })).toBeVisible();
  await main.getByRole("group", { name: "Simular un cambio del dólar" }).getByRole("link", { name: "Si baja 20 %" }).click();
  await expect(page).toHaveURL(/sim=-20/);
  await check(page, "divisas", info.project.name);

  // Ficha de un dólar: gráfico, brecha y si está caro o barato
  await cards.getByRole("link", { name: /^Dólar MEP/ }).click();
  await expect(page.getByRole("heading", { name: "Dólar MEP", level: 1 })).toBeVisible();
  await expect(main.getByText("Cómo viene", { exact: true })).toBeVisible();
  await expect(main.getByText("Brecha con el oficial", { exact: true })).toBeVisible();
  await main.getByRole("link", { name: "5 años", exact: true }).click();
  await expect(page).toHaveURL(/r=5a/);
  await check(page, "divisas-dolar", info.project.name);

  // Cada dólar, explicado
  await page.goto("/divisas/dolares");
  await expect(page.getByRole("heading", { name: "Cada dólar, explicado", level: 1 })).toBeVisible();
  await check(page, "divisas-dolares", info.project.name);

  // Monedas del mundo
  await page.goto("/divisas/monedas?m=EUR");
  await expect(page.getByRole("heading", { name: "Monedas del mundo", level: 1 })).toBeVisible();
  await expect(main.getByText("Euro en pesos (al oficial, último año)", { exact: true })).toBeVisible();
  await check(page, "divisas-monedas", info.project.name);

  // Si sube o baja: productos, servicios y sectores, con lo que te toca por tus dólares
  await page.goto("/divisas/impacto");
  await expect(page.getByRole("heading", { name: "Si el dólar sube o baja", level: 1 })).toBeVisible();
  await expect(main.getByText("Te toca").first()).toBeVisible();
  await expect(main.getByText(/Con tus números, si sube 10 %/)).toBeVisible();
  await main.getByRole("link", { name: "Si el dólar baja" }).click();
  await expect(page).toHaveURL(/d=baja/);
  await main.getByRole("group", { name: "Filtrar por tema" }).getByRole("link", { name: "Productos", exact: true }).click();
  await expect(page).toHaveURL(/a=productos/);
  await check(page, "divisas-impacto", info.project.name);

  // Calculadora: 100 MEP a pesos (al precio de compra: 1200 × 0,97 = 1164)
  await page.goto("/divisas/calculadora");
  await expect(page.getByRole("heading", { name: "Calculadora", level: 1 })).toBeVisible();
  await main.getByLabel("Monto").fill("100");
  await main.getByLabel("De", { exact: true }).selectOption("bolsa");
  await main.getByLabel("A", { exact: true }).selectOption("ars");
  await expect(main.locator("output")).toContainText("116.400");
  await main.getByRole("button", { name: "Invertir monedas" }).click();
  await expect(main.locator("output")).toContainText("US$");
  await check(page, "divisas-calculadora", info.project.name);

  // Alertas: crear y borrar (con deshacer)
  await page.goto("/divisas/alertas");
  await expect(main.getByText("Sin alertas")).toBeVisible();
  await main.getByRole("button", { name: "Nueva alerta" }).first().click();
  const sheet = page.getByRole("dialog", { name: "Nueva alerta" });
  await sheet.getByLabel("Qué cotización").selectOption("blue");
  await sheet.getByLabel("Avisame cuando").selectOption("above");
  await sheet.getByLabel("Precio en pesos").fill("1.700");
  await sheet.getByRole("button", { name: "Crear alerta" }).click();
  await expect(page.getByText("Alerta creada").first()).toBeVisible();
  await expect(main.getByText(/Dólar Blue pasa \$\s?1\.700/)).toBeVisible();
  await check(page, "divisas-alertas", info.project.name);
  page.once("dialog", (d) => d.accept());
  await main.getByRole("button", { name: /Borrar la alerta/ }).click();
  await expect(page.getByText("Alerta borrada").first()).toBeVisible();
  await expect(main.getByText("Sin alertas")).toBeVisible();

  // Hoy: bloque del dólar
  await page.goto("/hoy");
  await expect(main.getByRole("link", { name: "Qué conviene" })).toBeVisible();
  await expect(main.getByText(/Brecha MEP–oficial/)).toBeVisible();
});
