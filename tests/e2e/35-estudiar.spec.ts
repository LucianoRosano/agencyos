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

/** ETF seguido con 260 días de precios guardados (suba suave con vaivén y una caída fuerte hace 5 días). Datos SOLO de test. */
async function seedStudyAsset(symbol: string) {
  const [ws] = await q<{ id: string }>("select id from workspace order by created_at limit 1");
  await q("delete from invest_asset where workspace_id = $1 and symbol = $2", [ws?.id, symbol]);
  const [a] = await q<{ id: string }>(
    `insert into invest_asset (id, workspace_id, kind, symbol, name, currency, price_source, watch, buy_below, thesis_md)
     values (gen_random_uuid(), $1, 'etf', $2, 'Fondo de prueba', 'USD', 'manual', true, 90, 'Comprar en bajas para largo plazo')
     returning id`,
    [ws?.id, symbol],
  );
  await q(
    `insert into invest_price (id, workspace_id, asset_id, day, price, source)
     select gen_random_uuid(), $1, $2, (now() at time zone 'America/Argentina/Buenos_Aires')::date - g,
            round((100 * power(1.0015, 260 - g) * (1 + 0.01 * sin(g)) * (case when g <= 5 then 0.91 else 1 end))::numeric, 2), 'manual'
     from generate_series(0, 259) g
     on conflict do nothing`,
    [ws?.id, a?.id],
  );
  return a?.id as string;
}

test("estudiar: buscar, ver qué pasa y por qué, números explicados, qué conviene, PDF y seguir uno nuevo @visual", async ({ page }, info) => {
  test.setTimeout(150_000);
  const tag = info.project.name.replace(/[^a-z]/gi, "").toUpperCase();
  const symbol = `EST${tag}`.slice(0, 20);
  await login(page);
  const id = await seedStudyAsset(symbol);

  // Sin elegir: explicación, atajos a los tuyos y a los más seguidos
  await page.goto("/inversiones/estudiar");
  await expect(page.getByRole("heading", { name: "Estudiar un activo", level: 1 })).toBeVisible();
  await expect(
    page
      .getByRole("tab", { name: "Estudiar" })
      .or(page.getByRole("link", { name: "Estudiar", exact: true }))
      .first(),
  ).toBeVisible();
  await expect(page.getByText("Elegí qué querés estudiar")).toBeVisible();
  const shortcuts = page.getByRole("navigation", { name: "Atajos para estudiar" });
  await expect(shortcuts.getByRole("link", { name: "Bitcoin" })).toBeVisible();
  await expect(shortcuts.getByRole("link", { name: symbol })).toBeVisible();
  await settleAnimations(page);
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await shot(page, "estudiar-inicio", info.project.name);

  // Símbolo inválido: error claro en el campo
  await page.getByLabel("Símbolo").fill("BT$");
  await page.getByRole("button", { name: "Estudiar" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Solo letras, números" })).toBeVisible();

  // El tuyo: titular, gráfico, explicación, días fuertes, números con significado, a favor / en contra, qué conviene y tu plan
  await shortcuts.getByRole("link", { name: symbol }).click();
  await page.waitForURL(new RegExp(`/inversiones/estudiar\\?activo=${id}`));
  const main = page.locator("main");
  await expect(main.getByRole("heading", { name: `${symbol} · Fondo de prueba`, level: 1 })).toBeVisible();
  await expect(main.getByText(/^Fondo de prueba: /)).toBeVisible();
  for (const title of [
    "Cómo viene el precio",
    "Qué está pasando",
    "Los días que más se movió",
    "Los números, explicados",
    "Precios para mirar",
    "¿Qué conviene?",
    "Tu plan",
    "Para aprender",
  ])
    await expect(main.getByText(title, { exact: true })).toBeVisible();
  await expect(main.getByRole("img", { name: `Precio de ${symbol} en dólares` })).toBeVisible();
  await expect(main.getByText("Media de 200 días").first()).toBeVisible();
  await expect(main.getByText(/Sin conexión a las fuentes de mercado/)).toBeVisible();
  await expect(main.getByText("Si pensás a largo plazo (años)")).toBeVisible();
  await expect(main.getByText(/no es una recomendación de inversión/)).toBeVisible();
  await expect(main.getByText(/Comprar en bajas para largo plazo/)).toBeVisible();
  const firstMeaning = main.getByText("¿Qué significa?").first();
  await firstMeaning.click();
  await expect(firstMeaning.locator("..").locator("p")).toBeVisible();
  await expect(
    main
      .getByRole("link", { name: "Ver mi activo" })
      .or(page.getByRole("link", { name: "Ver mi activo" }))
      .first(),
  ).toHaveAttribute("href", `/inversiones/activos/${id}`);
  await settleAnimations(page);
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await shot(page, "estudiar-activo", info.project.name);

  // PDF del estudio
  const pdf = await page.request.get(`/inversiones/estudiar/pdf?activo=${id}`);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect(pdf.headers()["content-disposition"]).toMatch(/estudio-est/);
  expect((await page.request.get("/inversiones/estudiar/pdf?tipo=crypto&simbolo=B$")).status()).toBe(400);

  // Desde la ficha del activo se llega al estudio
  await page.goto(`/inversiones/activos/${id}`);
  await page.getByRole("link", { name: "Estudiar" }).last().click();
  await page.waitForURL(new RegExp(`/inversiones/estudiar\\?activo=${id}`));

  // Uno que no tenés (sin precios ni internet): lo dice claro y se puede empezar a seguir
  const fresh = `NUEVA${tag}`.slice(0, 20);
  await q("delete from invest_asset where symbol = $1", [fresh]);
  await page.goto(`/inversiones/estudiar?tipo=crypto&simbolo=${fresh.toLowerCase()}`);
  await expect(page.getByRole("heading", { name: fresh, level: 1 })).toBeVisible();
  await expect(page.getByText(/Todavía no hay precios/)).toBeVisible();
  await expect(page.getByText("No lo tenés", { exact: false }).first()).toBeVisible();
  await page.getByRole("button", { name: "Seguir este activo" }).click();
  await page.waitForURL(/\/inversiones\/activos\/[0-9a-f-]{36}/);
  await expect(page.getByRole("heading", { name: new RegExp(`^${fresh}`), level: 1 })).toBeVisible();
  await expect(page.getByText("En seguimiento").first()).toBeVisible();
});
