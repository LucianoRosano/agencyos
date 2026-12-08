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

/** Experiencias de cero. Datos SOLO de test. */
async function reset() {
  const [ws] = await q<{ id: string }>("select id from workspace order by created_at limit 1");
  const id = ws?.id as string;
  for (const t of ["experience", "trip"]) await q(`delete from ${t} where workspace_id = $1`, [id]);
  await q("delete from user_preference where key = 'exp_prefs'");
  const [d] = await q<{ s: string; e: string }>(
    `select to_char(x + 30, 'YYYY-MM-DD') as s, to_char(x + 32, 'YYYY-MM-DD') as e from (select (now() at time zone 'America/Argentina/Buenos_Aires')::date as x) t`,
  );
  return d as { s: string; e: string };
}

async function check(page: import("@playwright/test").Page, name: string, project: string) {
  await settleAnimations(page);
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await shot(page, name, project);
}

test("vida: experiencias con deseos, plata para salidas, recuerdos y un viaje con gastos, itinerario y lista @visual", async ({ page }, info) => {
  test.setTimeout(180_000);
  await login(page);
  const { s, e } = await reset();
  const main = page.locator("main");

  await page.goto("/vida/experiencias");
  await expect(page.getByRole("heading", { name: "Experiencias", level: 1 })).toBeVisible();
  await expect(main.getByText("Lo que te hace bien, a la vista")).toBeVisible();
  await check(page, "vida-experiencias-vacio", info.project.name);

  // Dos cosas para hacer
  const addExp = async (title: string, kind: string, cost: string) => {
    await main.getByRole("button", { name: "Quiero hacer" }).first().click();
    const d = page.getByRole("dialog", { name: "Algo que quiero hacer" });
    await d.getByRole("textbox", { name: "¿Qué? *" }).fill(title);
    await d.getByLabel("Tipo").selectOption(kind);
    await d.getByLabel("Cuánto sale (opcional)").fill(cost);
    await d.getByLabel("Cuánto dura (opcional)").selectOption("120");
    await d.getByRole("button", { name: "Guardar" }).click();
    await expect(d).toBeHidden();
    await expect(main.getByText(title, { exact: true }).first()).toBeVisible();
  };
  await addExp("Caminata por la costa", "outdoors", "0");
  await addExp("Recital en el Movistar", "show", "90.000");
  await expect(main.getByText("Quiero hacer · 2")).toBeVisible();

  // Plata para salidas: lo caro deja de recomendarse
  await main.getByRole("button", { name: "Definir" }).click();
  const lz = page.getByRole("dialog", { name: "Plata para salidas" });
  await lz.getByLabel("Por mes, en pesos").fill("50.000");
  await lz.getByRole("button", { name: "Guardar" }).click();
  await expect(lz).toBeHidden();
  await expect(main.getByText("$ 50.000", { exact: true })).toBeVisible();
  // La caminata aparece en la lista y en las sugerencias; el recital (no entra en la plata) solo en la lista
  await expect(main.getByText("Caminata por la costa", { exact: true })).toHaveCount(2);
  await expect(main.getByText("Recital en el Movistar", { exact: true })).toHaveCount(1);
  await check(page, "vida-experiencias", info.project.name);

  // Lo hice, con puntaje y recuerdo
  await main
    .getByRole("listitem")
    .filter({ hasText: "Caminata por la costa", has: page.getByRole("button", { name: "Lo hice" }) })
    .getByRole("button", { name: "Lo hice" })
    .click();
  const dn = page.getByRole("dialog", { name: "¿Cómo estuvo?" });
  await dn.getByLabel("Puntaje (opcional)").selectOption("5");
  await dn.getByLabel("Lo que te quedó (opcional)").fill("El atardecer en el muelle");
  await dn.getByRole("button", { name: "Guardar" }).click();
  await expect(dn).toBeHidden();
  await expect(page.getByText("¡Bien ahí!")).toBeVisible();
  await expect(main.getByText("El atardecer en el muelle")).toBeVisible();
  await expect(main.getByRole("img", { name: "5 de 5" })).toBeVisible();
  await expect(main.getByText("Quiero hacer · 1")).toBeVisible();

  // Viaje
  await main.getByRole("button", { name: "Viaje", exact: true }).click();
  const tr = page.getByRole("dialog", { name: "Viaje" });
  await tr.getByRole("textbox", { name: "Nombre *" }).fill("Bariloche");
  await tr.getByLabel("Ida (opcional)").fill(s);
  await tr.getByLabel("Vuelta (opcional)").fill(e);
  await tr.getByLabel("Presupuesto (opcional)").fill("300.000");
  await tr.getByRole("button", { name: "Crear" }).click();
  await expect(page.getByRole("heading", { name: "Bariloche", level: 1 })).toBeVisible();
  await expect(main.getByText(/faltan 30 días/)).toBeVisible();

  // Gastos: uno pagado y otro no, se pasa del presupuesto
  await main.getByRole("textbox", { name: "Gasto *" }).fill("Pasajes");
  await main.getByRole("textbox", { name: "Monto *" }).fill("200.000");
  await main.getByLabel("Ya está pagado").check();
  await main.getByRole("button", { name: "Sumar gasto" }).click();
  await expect(main.getByText("Pasajes")).toBeVisible();
  await expect(main.getByRole("textbox", { name: "Gasto *" })).toHaveValue("");
  await main.getByRole("textbox", { name: "Gasto *" }).fill("Cabaña");
  await main.getByLabel("Rubro").selectOption("lodging");
  await main.getByRole("textbox", { name: "Monto *" }).fill("150.000");
  await main.getByRole("button", { name: "Sumar gasto" }).click();
  await expect(main.getByText("Te pasás $ 50.000 del presupuesto.")).toBeVisible();
  await expect(main.getByText(/Para tener lo que falta antes de salir: \$ 150\.000 por mes/)).toBeVisible();

  // Itinerario y lista
  await main.getByLabel("Día", { exact: true }).selectOption({ index: 2 });
  await main.getByRole("textbox", { name: "Qué *" }).fill("Cerro Catedral");
  await main.getByRole("button", { name: "Sumar al itinerario" }).click();
  await expect(main.getByText("Cerro Catedral", { exact: true })).toBeVisible();
  await expect(main.getByText(/Día 2 ·/).filter({ visible: true })).toBeVisible();
  await main.getByRole("textbox", { name: "Para llevar o hacer antes *" }).fill("Campera\nDocumento");
  await main.getByRole("button", { name: "Sumar", exact: true }).click();
  await expect(main.getByText("Para llevar · 0 de 2")).toBeVisible();
  await main.getByRole("checkbox", { name: "Campera" }).check();
  await expect(main.getByText("Para llevar · 1 de 2")).toBeVisible();
  await check(page, "vida-experiencias-viaje", info.project.name);

  // En la lista de Experiencias
  await page.goto("/vida/experiencias");
  await expect(main.getByRole("link", { name: /Bariloche/ })).toBeVisible();
  await expect(main.getByText("Pasado de presupuesto")).toBeVisible();
});
