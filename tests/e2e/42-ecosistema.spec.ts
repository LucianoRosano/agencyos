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

/** Negocio con 8 meses cerrados (datos SOLO de la base e2e) para objetivos, simulador y predicciones. */
async function seedVenture(name: string) {
  const [ws] = await q<{ id: string }>("select id from workspace order by created_at limit 1");
  await q("delete from venture where workspace_id = $1 and name = $2", [ws?.id, name]);
  const [v] = await q<{ id: string }>(
    "insert into venture (id, workspace_id, name, kind, status, currency) values (gen_random_uuid(), $1, $2, 'libreria', 'activo', 'ARS') returning id",
    [ws?.id, name],
  );
  await q(
    `insert into venture_month (id, workspace_id, venture_id, month, sales, cogs, expenses)
     select gen_random_uuid(), $1, $2,
            to_char((date_trunc('month', now() at time zone 'America/Argentina/Buenos_Aires') - make_interval(months => g))::date, 'YYYY-MM'),
            round(1000000 * power(1.03, 8 - g)), round(600000 * power(1.03, 8 - g)), 250000
     from generate_series(1, 8) g`,
    [ws?.id, v?.id],
  );
  return v?.id as string;
}

async function check(page: import("@playwright/test").Page, name: string, project: string) {
  await settleAnimations(page);
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await shot(page, name, project);
}

test("ecosistema 3.0: objetivo con plan, simulador, predicciones, riesgos, monitoreo y compras @visual", async ({ page }, info) => {
  test.setTimeout(240_000);
  const tag = info.project.name
    .replace(/[^a-z0-9]/gi, "")
    .toUpperCase()
    .slice(0, 12);
  await login(page);
  const ventureName = `Librería ${tag}`;
  const ventureId = await seedVenture(ventureName);
  const main = page.locator("main");
  page.on("dialog", (d) => void d.accept());

  // Objetivos: proponer → revisar el plan → activar → avanzar
  await page.goto("/central/objetivos");
  await expect(page.getByRole("heading", { name: "Objetivos", level: 1 })).toBeVisible();
  await main.getByRole("button", { name: "Nuevo objetivo" }).first().click();
  const sheet = page.getByRole("dialog", { name: "Nuevo objetivo" });
  await sheet.getByLabel(/^Objetivo/).fill(`Vender 20 % más (${tag})`);
  await sheet.getByLabel("Negocio").selectOption({ label: ventureName });
  await sheet.getByLabel("Cómo se mide").selectOption("venture_sales");
  await sheet.getByLabel("Meta").fill("1500000");
  await sheet.getByRole("button", { name: "Proponer el plan" }).click();
  await page.waitForURL(/\/central\/objetivos\/[0-9a-f-]{36}$/);
  await expect(main.getByText("Plan para revisar").first()).toBeVisible();
  await expect(main.getByText("Revisar lo que ya se sabe")).toBeVisible();
  await check(page, "eco-objetivo-borrador", info.project.name);
  await main.getByRole("button", { name: "Aprobar el plan y activar" }).click();
  await expect(main.getByRole("button", { name: "Avanzar" })).toBeVisible();
  await main.getByRole("button", { name: "Avanzar" }).click();
  await expect(page.getByText(/pasos? hechos?|esperan tu decisión|Plan completo/).first()).toBeVisible();
  await expect(main.getByText("Hecho").first()).toBeVisible();
  await check(page, "eco-objetivo-en-marcha", info.project.name);

  // Simulador: subir 10 % el precio con datos reales y guardarlo
  await page.goto(`/central/simulador?ventureId=${ventureId}&priceChangePct=10&calcular=1`);
  await expect(page.getByRole("heading", { name: "Simulador de negocios", level: 1 })).toBeVisible();
  await expect(main.getByText("Es una estimación, no una promesa.")).toBeVisible();
  await expect(main.getByText("Datos reales", { exact: true })).toBeVisible();
  await check(page, "eco-simulador", info.project.name);
  await main.getByLabel("Nombre").fill(`Subir precios ${tag}`);
  await main.getByRole("button", { name: "Guardar para comparar" }).click();
  await page.waitForURL(/\/central\/simulador\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: `Subir precios ${tag}`, level: 1 })).toBeVisible();

  // Predicciones con rango
  await page.goto(`/central/predicciones?negocio=${ventureId}`);
  await expect(main.getByText("Ventas: real y estimado")).toBeVisible();
  await expect(main.getByText(/80 %: /).first()).toBeVisible();
  await check(page, "eco-predicciones", info.project.name);

  // Riesgos: uno crítico exige plan de contingencia
  await page.goto("/central/riesgos");
  await expect(page.getByRole("heading", { name: "Riesgos", level: 1 })).toBeVisible();
  await main.getByRole("button", { name: "Registrar riesgo" }).first().click();
  const rs = page.getByRole("dialog", { name: "Nuevo riesgo" });
  await rs.getByLabel(/^Riesgo/).fill(`Se corta el proveedor ${tag}`);
  await rs.getByLabel("Categoría").selectOption("operativo");
  await rs.getByLabel("Probabilidad").selectOption("4");
  await rs.getByLabel("Impacto").selectOption("5");
  await rs.getByRole("button", { name: "Registrar" }).click();
  await expect(page.getByText("Un riesgo crítico necesita un plan de contingencia.").first()).toBeVisible();
  await rs.getByLabel("Qué hacés si pasa (contingencia)").fill("Pasar al proveedor alternativo y avisar a los clientes.");
  await rs.getByRole("button", { name: "Registrar" }).click();
  await expect(main.getByText(`Se corta el proveedor ${tag}`)).toBeVisible();
  await check(page, "eco-riesgos", info.project.name);

  // Monitoreo: abrir un incidente y seguirlo
  await page.goto("/central/monitoreo");
  await expect(page.getByRole("heading", { name: "Monitoreo", level: 1 })).toBeVisible();
  await check(page, "eco-monitoreo", info.project.name);
  await main.getByRole("button", { name: "Abrir incidente" }).first().click();
  const is = page.getByRole("dialog", { name: "Abrir un incidente" });
  await is.getByLabel("Qué pasó").fill(`Se cayó la tienda ${tag}`);
  await is.getByLabel("Gravedad").selectOption("alta");
  await is.getByRole("button", { name: "Abrir", exact: true }).click();
  await page.waitForURL(/\/central\/monitoreo\/[0-9a-f-]{36}$/);
  await main.getByLabel("Qué se hizo o se supo").fill("Se reinició el servidor.");
  await main.getByRole("button", { name: "Agregar a la bitácora" }).click();
  await expect(main.getByText("Se reinició el servidor.")).toBeVisible();
  await main.getByRole("button", { name: "Resuelto" }).click();
  await expect(page.getByText(/escribí la causa/).first()).toBeVisible();
  await check(page, "eco-incidente", info.project.name);

  // Compras: dos cotizaciones del mismo producto → la mejor → orden en borrador → aprobada
  await page.goto("/central/compras");
  await expect(page.getByRole("heading", { name: "Compras", level: 1 })).toBeVisible();
  for (const [sup, price] of [
    [`Proveedor A ${tag}`, "2,50"],
    [`Proveedor B ${tag}`, "3,10"],
  ] as const) {
    await main.getByRole("button", { name: "Cargar cotización" }).first().click();
    const qs = page.getByRole("dialog", { name: "Cargar cotización" });
    await qs.getByLabel("Nombre del proveedor").fill(sup);
    await qs.getByLabel("Producto").fill(`Cuaderno ${tag}`);
    await qs.getByLabel("Moneda").selectOption("USD");
    await qs.getByLabel("Precio por unidad").fill(price);
    await qs.getByRole("button", { name: "Cargar", exact: true }).click();
    await expect(page.getByText("Cotización cargada").first()).toBeVisible();
    await expect(qs).toBeHidden();
  }
  await expect(main.getByText("Mejor en USD").first()).toBeVisible();
  await check(page, "eco-compras", info.project.name);
  await main.getByRole("button", { name: `Armar orden con «Proveedor A ${tag} · Cuaderno ${tag}»` }).click();
  await page.waitForURL(/\/central\/compras\/ordenes\/[0-9a-f-]{36}$/);
  await main.getByRole("button", { name: "Aprobar" }).click();
  await expect(main.getByText("Aprobada", { exact: true }).first()).toBeVisible();
  await check(page, "eco-orden", info.project.name);

  // Importación: alícuotas por defecto marcadas como supuestos sin verificar
  await page.goto("/central/compras/importacion?calcular=1&fobUsd=1000&fxRate=1000&quantity=100");
  await expect(main.getByText("Costo real", { exact: true })).toBeVisible();
  await expect(main.getByText(/Valores típicos sin verificar/)).toBeVisible();
  await check(page, "eco-importacion", info.project.name);
});
