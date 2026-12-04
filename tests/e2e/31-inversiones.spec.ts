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

/** Historial de precios de los últimos 60 días (para ver el gráfico). */
async function seedPrices(assetId: string) {
  await q(
    `insert into invest_price (id, workspace_id, asset_id, day, price, source)
     select gen_random_uuid(), a.workspace_id, a.id, (now() at time zone 'America/Argentina/Buenos_Aires')::date - g, 60000 + (g % 7) * 1500 - g * 80, 'manual'
     from invest_asset a, generate_series(1, 60) g where a.id = $1
     on conflict do nothing`,
    [assetId],
  );
}

test("inversiones: activo con plan, compra, precio, venta, aporte periódico, cartera, operaciones e informe @visual", async ({ page }, info) => {
  test.setTimeout(180_000);
  const tag = info.project.name.replace(/[^a-z]/gi, "").toUpperCase();
  const symbol = `E2E${tag}`.slice(0, 20);
  page.on("dialog", (d) => void d.accept());
  await login(page);

  // Alta del activo con su plan
  await page.goto("/inversiones");
  await expect(page.getByRole("heading", { name: "Cartera", level: 1 })).toBeVisible();
  await page
    .getByRole("button", { name: /^(Agregar activo|Agregar el primero)$/ })
    .first()
    .click();
  const add = page.getByRole("dialog", { name: "Nuevo activo" });
  await add.getByLabel("Tipo").selectOption("crypto");
  await add.getByLabel("Símbolo").fill(symbol.toLowerCase());
  await add.getByLabel("Nombre (opcional)").fill("Cripto de prueba");
  await add.getByLabel("Broker, exchange o billetera").fill("Binance");
  await add.getByLabel("Estrategia").selectOption("long_term");
  await add.getByLabel("¿Por qué lo tenés?").fill("Reserva de valor a 5 años; vendo una parte si duplica.");
  await add.getByLabel("Precio objetivo").fill("120000");
  await add.getByLabel("Precio de revisión").fill("40000");
  await add.getByRole("button", { name: "Agregar" }).click();
  await page.waitForURL(/\/inversiones\/activos\/[0-9a-f-]{36}/);
  const assetId = page.url().split("/").pop()?.split("?")[0] as string;
  await expect(page.getByRole("heading", { name: `${symbol} · Cripto de prueba`, level: 1 })).toBeVisible();

  // Primera compra con vista previa
  await page.getByRole("button", { name: "Registrar compra" }).click();
  const buy = page.getByRole("dialog", { name: "Registrar operación" });
  await expect(buy.getByRole("radio", { name: "Compra" })).toBeChecked();
  await buy.getByLabel("Cantidad").fill("0,5");
  await buy.getByLabel(/^Precio/).fill("60000");
  await buy.getByLabel("Comisión y gastos (opcional)").fill("10");
  await expect(buy.getByText(/Pagás US\$\s?30\.010/)).toBeVisible();
  await expect(buy.getByText("Después vas a tener 0,5.")).toBeVisible();
  await buy.getByRole("button", { name: "Registrar" }).click();
  await expect(page.getByText("Operación registrada").first()).toBeVisible();
  await expect(page.getByText("Tenés", { exact: true }).locator("..")).toContainText("0,5");

  // Precio cargado a mano: se ve el resultado
  await page.getByRole("button", { name: `Más acciones de ${symbol}` }).click();
  await page.getByRole("menuitem", { name: "Cargar precio" }).click();
  const price = page.getByRole("dialog", { name: `Precio de ${symbol}` });
  await price.getByLabel(/^Precio/).fill("70000");
  await price.getByRole("button", { name: "Guardar precio" }).click();
  await expect(page.getByText("Precio guardado").first()).toBeVisible();
  await expect(page.getByText("Resultado total", { exact: true }).locator("..")).toContainText(/4\.990/);

  // Venta parcial: no deja vender más de lo que hay
  await page.getByRole("button", { name: "Registrar operación" }).click();
  const sell = page.getByRole("dialog", { name: "Registrar operación" });
  await sell.getByText("Venta", { exact: true }).click();
  await sell.getByLabel("Cantidad").fill("2");
  await sell.getByLabel(/^Precio/).fill("70000");
  await expect(sell.getByText("No te alcanza: tenés 0,5.")).toBeVisible();
  await sell.getByLabel("Cantidad").fill("0,2");
  await sell.getByRole("button", { name: "Registrar" }).click();
  await expect(page.getByText("Operación registrada").first()).toBeVisible();
  await expect(page.getByText("Tenés", { exact: true }).locator("..")).toContainText("0,3");

  // Aporte periódico (hoy): queda en «Para revisar»
  await page.getByRole("button", { name: `Más acciones de ${symbol}` }).click();
  await page.getByRole("menuitem", { name: "Programar aporte periódico" }).click();
  const plan = page.getByRole("dialog", { name: `Aporte periódico en ${symbol}` });
  await plan.getByLabel("Monto (USD)").fill("100");
  await plan.getByLabel("Cada cuánto").selectOption("monthly");
  await plan.getByRole("button", { name: "Guardar aporte" }).click();
  await expect(page.getByText("Aporte guardado").first()).toBeVisible();
  await expect(page.getByText(/Aporte mensual de US\$\s?100/)).toBeVisible();

  // Ficha con gráfico de precio
  await seedPrices(assetId);
  await page.reload();
  await expect(page.getByRole("img", { name: `Precio de ${symbol} en USD` })).toBeVisible();
  await expect(page.getByText("Por qué lo tenés")).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await settleAnimations(page);
  await shot(page, "inversiones-activo", info.project.name);

  // Aviso del aporte: abre la compra con la cantidad sugerida
  await page.goto(`/inversiones/activos/${assetId}?operar=buy&monto=100`);
  const dca = page.getByRole("dialog", { name: "Registrar operación" });
  await expect(dca).toBeVisible();
  await expect(dca.getByText(/Con tu aporte de US\$\s?100/)).toBeVisible();
  await page.keyboard.press("Escape");

  // Cartera
  await page.goto("/inversiones");
  await expect(page.getByRole("link", { name: new RegExp(symbol) }).first()).toBeVisible();
  await expect(page.getByText(`${symbol} · Toca el aporte periódico`)).toBeVisible();
  await page.getByRole("button", { name: /^(Fijar|Cambiar) objetivo$/ }).click();
  const targets = page.getByRole("dialog", { name: "Cómo querés repartir tu cartera" });
  await targets.getByLabel("Cripto (%)").fill("60");
  await targets.getByLabel("CEDEAR (%)").fill("40");
  for (const k of ["Acción argentina", "Acción del exterior", "ETF", "Bono / ON", "Fondo común (FCI)", "Plazo fijo / caución", "Dólares / efectivo", "Otro"])
    await targets.getByLabel(`${k} (%)`).fill("");
  await expect(targets.getByText(/Suma: 100 %/)).toBeVisible();
  await targets.getByRole("button", { name: "Guardar objetivos" }).click();
  await expect(page.getByText("Objetivos guardados").first()).toBeVisible();
  await expect(page.getByText("Para volver al plan", { exact: true })).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await settleAnimations(page);
  await shot(page, "inversiones-cartera", info.project.name);

  // Operaciones: filtro por activo, CSV y borrar con deshacer
  await page.goto(`/inversiones/operaciones?activo=${assetId}`);
  const items = page.locator("li").filter({ hasText: symbol });
  await expect(items).toHaveCount(2);
  const csv = await page.request.get(`/api/inversiones/operaciones?activo=${assetId}`);
  expect(csv.status()).toBe(200);
  const body = await csv.text();
  expect(body).toContain(`"${symbol}"`);
  expect(body).toContain(",0.2,70000,");
  await items.filter({ hasText: "Venta" }).getByRole("button", { name: "Borrar operación" }).click();
  await expect(page.getByText("Operación borrada").first()).toBeVisible();
  await expect(items).toHaveCount(1);
  await page.getByRole("button", { name: "Deshacer" }).first().click();
  await expect(page.getByText("Deshecho").first()).toBeVisible();
  await expect(items).toHaveCount(2);
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await settleAnimations(page);
  await shot(page, "inversiones-operaciones", info.project.name);

  // Informe anual: la venta da ganancia realizada
  await page.goto(`/inversiones/informe?anio=${new Date().getFullYear()}`);
  await expect(page.getByRole("heading", { name: /^Informe \d{4}$/, level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: symbol }).first()).toBeVisible();
  await expect(page.getByText("no asesoramiento impositivo", { exact: false })).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await settleAnimations(page);
  await shot(page, "inversiones-informe", info.project.name);
});

test("inversiones: seguir un activo sin tenerlo (lista de seguimiento)", async ({ page }, info) => {
  const tag = info.project.name.replace(/[^a-z]/gi, "").toUpperCase();
  const symbol = `W${tag}`.slice(0, 20);
  await login(page);
  await page.goto("/inversiones");
  // Con la cartera vacía el botón está en el estado vacío; si no, en el bloque de seguimiento.
  await page
    .getByRole("button", { name: /^(Seguir|Seguir uno sin tenerlo)$/ })
    .first()
    .click();
  const d = page.getByRole("dialog", { name: "Seguir un activo" });
  await d.getByLabel("Tipo").selectOption("etf");
  await d.getByLabel("Símbolo").fill(symbol);
  await d.getByLabel("Comprar si baja a").fill("450");
  await d.getByRole("button", { name: "Seguir" }).click();
  await page.waitForURL(/\/inversiones\/activos\//);
  await expect(page.getByText("En seguimiento").first()).toBeVisible();
  await expect(page.getByText("Comprarías a", { exact: true }).locator("..")).toContainText("450");
  await expect(page.getByRole("button", { name: /Registrar/ })).toHaveCount(0);
  await page.goto("/inversiones");
  await expect(page.getByRole("link", { name: new RegExp(`^${symbol}`) }).first()).toBeVisible();
});
