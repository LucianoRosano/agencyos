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

/** Hogar de cero. Datos SOLO de test. */
async function reset() {
  const [ws] = await q<{ id: string }>("select id from workspace order by created_at limit 1");
  const id = ws?.id as string;
  for (const t of ["diy_log", "diy_project", "home_repair", "home_maintenance", "home_item"]) await q(`delete from ${t} where workspace_id = $1`, [id]);
  const [d] = await q<{ in30: string }>(`select to_char((now() at time zone 'America/Argentina/Buenos_Aires')::date + 30, 'YYYY-MM-DD') as in30`);
  return d as { in30: string };
}

async function check(page: import("@playwright/test").Page, name: string, project: string) {
  await settleAnimations(page);
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await shot(page, name, project);
}

test("vida: hogar con inventario, garantías, mantenimiento, reparaciones y proyecto DIY con bitácora @visual", async ({ page }, info) => {
  test.setTimeout(180_000);
  await login(page);
  const { in30 } = await reset();
  const main = page.locator("main");

  await page.goto("/vida/hogar");
  await expect(page.getByRole("heading", { name: "Hogar", level: 1 })).toBeVisible();
  await expect(main.getByText("Tu casa, ordenada")).toBeVisible();
  await check(page, "vida-hogar-vacio", info.project.name);

  // Objeto con garantía que vence en 30 días
  await main.getByRole("button", { name: "Objeto" }).click();
  const it = page.getByRole("dialog", { name: "Algo de tu casa" });
  await it.getByRole("textbox", { name: "Nombre *" }).fill("Heladera");
  await it.getByLabel("Dónde está (opcional)").fill("Cocina");
  await it.getByLabel("Garantía hasta (opcional)").fill(in30);
  await it.getByLabel("Factura o manual (opcional)").fill("Mail de la tienda");
  await it.getByRole("button", { name: "Guardar" }).click();
  await expect(it).toBeHidden();
  await expect(main.getByText("La garantía vence en 30 días")).toBeVisible();

  // Mantenimiento cada 6 meses, hoy
  await main.getByRole("button", { name: "Mantenimiento" }).click();
  const mt = page.getByRole("dialog", { name: "Mantenimiento" });
  await mt.getByRole("textbox", { name: "¿Qué hay que hacer? *" }).fill("Limpiar el filtro");
  await mt.getByRole("textbox", { name: "Cada cuántos meses *" }).fill("6");
  await mt.getByLabel("De qué (opcional)").selectOption({ label: "Heladera" });
  await mt.getByRole("button", { name: "Guardar" }).click();
  await expect(mt).toBeHidden();
  await expect(main.getByText("Toca hoy")).toBeVisible();
  await main.getByRole("button", { name: "Hecho" }).click();
  await expect(main.getByText("Toca hoy")).toBeHidden();
  await expect(main.getByText(/cada 6 meses · próxima/)).toBeVisible();

  // Reparación que se arregla
  await main.getByRole("button", { name: "Reparación" }).click();
  const rp = page.getByRole("dialog", { name: "Algo para arreglar" });
  await rp.getByRole("textbox", { name: "¿Qué pasa? *" }).fill("Pierde agua la canilla");
  await rp.getByLabel("Quién (opcional)").fill("Plomero");
  await rp.getByLabel("Costo (opcional)").fill("25.000");
  await rp.getByRole("button", { name: "Guardar" }).click();
  await expect(rp).toBeHidden();
  await expect(main.getByText("Pierde agua la canilla")).toBeVisible();
  await check(page, "vida-hogar", info.project.name);
  await main.getByRole("button", { name: "Arreglado" }).click();
  await expect(main.getByText("Nada roto. Bien.")).toBeVisible();
  await expect(main.getByText(/en reparaciones este año: \$ 25\.000/)).toBeVisible();

  // Proyecto DIY con componentes: va a la ficha
  await page.getByRole("button", { name: "Proyecto", exact: true }).first().click();
  const dy = page.getByRole("dialog", { name: "Proyecto propio" });
  await dy.getByRole("textbox", { name: "¿Qué vas a hacer? *" }).fill("Estación meteorológica");
  await dy.getByLabel("Presupuesto (opcional)").fill("20.000");
  await dy.getByLabel("Componentes (opcional)").fill("Arduino Nano — 12000\n2 × Sensor DHT22 — 5000\nCables");
  await dy.getByRole("button", { name: "Crear" }).click();
  await expect(page.getByRole("heading", { name: "Estación meteorológica", level: 1 })).toBeVisible();
  await expect(main.getByText("Componentes · 0 de 3")).toBeVisible();
  await expect(main.getByText("Te pasás $ 2.000 del presupuesto.")).toBeVisible();
  await expect(main.getByText("1 componente sin precio: no entra en la cuenta.")).toBeVisible();

  // Ya tengo el Arduino: baja lo que falta comprar
  await main.getByRole("checkbox", { name: "Arduino Nano" }).check();
  await expect(main.getByText("Componentes · 1 de 3")).toBeVisible();
  await expect(main.getByText(/2 × Sensor DHT22/).last()).toBeVisible();

  // Herramienta que falta → aparece en la lista de compras
  await main.getByRole("textbox", { name: "Herramienta *" }).fill("Soldador");
  await main.getByRole("button", { name: "Sumar" }).nth(1).click();
  await expect(main.getByText("- Soldador (herramienta)")).toBeVisible();

  // Enlace inválido se rechaza; uno válido se guarda
  await main.getByRole("textbox", { name: "Nombre *" }).fill("Diagrama");
  await main.getByRole("textbox", { name: "Enlace *" }).fill("javascript:alert(1)");
  await main.getByRole("button", { name: "Sumar" }).nth(2).click();
  await expect(main.getByText("URL inválida")).toBeVisible();
  await expect(main.getByRole("link", { name: "Diagrama" })).toHaveCount(0);
  await main.getByRole("textbox", { name: "Enlace *" }).fill("https://example.com/diagrama");
  await main.getByRole("button", { name: "Sumar" }).nth(2).click();
  await expect(main.getByRole("link", { name: "Diagrama" })).toBeVisible();

  // Bitácora: un problema y su solución
  await main.getByLabel("Qué es").selectOption("problem");
  await main.getByRole("textbox", { name: "Qué pasó *" }).fill("El sensor devuelve NaN");
  await main.getByRole("button", { name: "Anotar" }).click();
  await expect(page.getByText("Anotado", { exact: true })).toBeVisible();
  await expect(main.getByText("Hay 1 problema sin resolver.")).toBeVisible();
  await main.getByLabel("Qué es").selectOption("solution");
  await main.getByLabel("Resuelve (opcional)").selectOption({ label: "El sensor devuelve NaN" });
  await main.getByRole("textbox", { name: "Qué pasó *" }).fill("Faltaba la resistencia de 10k");
  await main.getByRole("button", { name: "Anotar" }).click();
  await expect(main.getByText("Se resolvió con: Faltaba la resistencia de 10k")).toBeVisible();
  await expect(main.getByText("Hay 1 problema sin resolver.")).toBeHidden();
  await check(page, "vida-hogar-proyecto", info.project.name);

  // En la lista de Hogar
  await page.goto("/vida/hogar");
  await expect(main.getByRole("link", { name: /Estación meteorológica/ })).toBeVisible();
  await expect(main.getByText(/1 de 3 componentes/)).toBeVisible();
});
