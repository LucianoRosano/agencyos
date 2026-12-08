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

/** Diario y decisiones de cero + 15 días cerrados con nota (SOLO de prueba) para que haya patrones. */
async function seed() {
  const [ws] = await q<{ id: string }>("select id from workspace order by created_at limit 1");
  const id = ws?.id as string;
  for (const t of ["journal_entry", "life_decision", "day_plan"]) await q(`delete from ${t} where workspace_id = $1`, [id]);
  await q(
    `insert into day_plan (id, workspace_id, day, rating, closed_at)
     select gen_random_uuid(), $1, (now() at time zone 'America/Argentina/Buenos_Aires')::date - g, 2 + (g % 3), now()
     from generate_series(1, 15) g`,
    [id],
  );
  const [d] = await q<{ ago31: string; yesterday: string }>(
    `select to_char(d - 31, 'YYYY-MM-DD') as ago31, to_char(d - 1, 'YYYY-MM-DD') as yesterday
     from (select (now() at time zone 'America/Argentina/Buenos_Aires')::date as d) x`,
  );
  return d as NonNullable<typeof d>;
}

async function check(page: import("@playwright/test").Page, name: string, project: string) {
  await settleAnimations(page);
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await shot(page, name, project);
}

test("vida: diario cifrado con pregunta del día, búsqueda y patrones; decisiones con revisión @visual", async ({ page }, info) => {
  test.setTimeout(240_000);
  await login(page);
  const d = await seed();
  const main = page.locator("main");

  // Diario vacío: invita con la pregunta del día
  await page.goto("/vida/diario");
  await expect(page.getByRole("heading", { name: "Diario", level: 1 })).toBeVisible();
  await expect(main.getByText("Empezá con una línea")).toBeVisible();
  await main.getByRole("button", { name: "Escribir" }).click();
  const sheet = page.getByRole("dialog", { name: "Escribir en el diario" });
  await expect(sheet.getByLabel("Tipo")).toHaveValue("reflection");
  await sheet.getByLabel("Lo que quieras escribir").fill("Hoy caminé por la costanera con Sofi y me despejé.");
  await sheet.getByLabel("Ánimo (opcional)").selectOption("4");
  await sheet.getByLabel("Etiquetas (opcional)").fill("familia, aire libre");
  await sheet.getByRole("button", { name: "Anotar" }).click();
  await expect(page.getByText("Anotado en tu diario").first()).toBeVisible();
  await expect(sheet).toBeHidden();
  await expect(main.getByText("Hoy caminé por la costanera con Sofi y me despejé.")).toBeVisible();
  await expect(main.getByText("Ánimo 4/5")).toBeVisible();
  await expect(main.getByRole("link", { name: /#familia/ })).toBeVisible();

  // El texto queda cifrado en la base
  const [row] = await q<{ body: string }>("select encode(body_enc, 'escape') as body from journal_entry order by created_at desc limit 1");
  expect(row?.body).not.toContain("costanera");

  // Patrones: 15 días cerrados + hoy alcanzan el mínimo
  await expect(main.getByText(/Son asociaciones, no causas/)).toBeVisible();
  await check(page, "vida-diario", info.project.name);

  // Buscar
  await main.getByLabel("Buscar en el diario").fill("costanera");
  await main.getByRole("button", { name: "Buscar" }).click();
  await expect(main.getByText("1 entrada con «costanera».")).toBeVisible();
  await main.getByLabel("Buscar en el diario").fill("montaña");
  await main.getByRole("button", { name: "Buscar" }).click();
  await expect(main.getByText("Nada con esa búsqueda")).toBeVisible();

  // Decisiones: anotar, opciones, decidir y revisar
  await page.goto("/vida/decisiones");
  await expect(main.getByText("¿Tenés algo para decidir?")).toBeVisible();
  await main.getByRole("button", { name: "Nueva decisión" }).click();
  const nd = page.getByRole("dialog", { name: "Nueva decisión" });
  await nd.getByLabel("¿Qué tenés que decidir?").fill("¿Me mudo a Córdoba?");
  await nd.getByLabel("Área (opcional)").selectOption("home");
  await nd.getByLabel("Contexto (opcional)").fill("Trabajo remoto; la familia queda lejos.");
  await nd.getByLabel("Opciones (opcional)").fill("Mudarme\nQuedarme");
  await nd.getByRole("button", { name: "Anotar" }).click();
  await expect(page.getByRole("heading", { name: "¿Me mudo a Córdoba?", level: 1 })).toBeVisible();
  await main.getByLabel("Otra opción").fill("Probar tres meses alquilando");
  await main.getByLabel("A favor (opcional)").fill("Es reversible");
  await main.getByRole("button", { name: "Agregar la opción" }).click();
  await expect(page.getByText("Opción agregada").first()).toBeVisible();
  await expect(main.getByText("A favor: Es reversible")).toBeVisible();

  await main.getByLabel("Elijo").selectOption({ label: "Probar tres meses alquilando" });
  await main.getByLabel("¿Por qué? (opcional)").fill("Puedo volver atrás");
  await main.getByLabel("¿Qué esperás que pase?").fill("Saber en tres meses si me adapto");
  await main.getByLabel("¿Qué tan seguro estás?").selectOption("4");
  await main.getByLabel("Decidida el").fill(d.ago31);
  await main.getByLabel("Revisarla el").fill(d.yesterday);
  await main.getByRole("button", { name: "Decidir" }).click();
  await expect(page.getByText(/Decisión tomada/).first()).toBeVisible();
  await expect(main.getByText("Elegida")).toBeVisible();
  await expect(main.getByText("Para revisar").first()).toBeVisible();
  await check(page, "vida-decision", info.project.name);

  // Mi día recuerda revisarla
  await page.goto("/vida/dia");
  await expect(main.getByText("Decisiones para revisar")).toBeVisible();
  await main.getByRole("link", { name: "¿Me mudo a Córdoba?" }).click();
  await expect(page.getByRole("heading", { name: "¿Me mudo a Córdoba?", level: 1 })).toBeVisible();

  await main.getByLabel("¿Cómo salió frente a lo que esperabas?").selectOption("4");
  await main.getByLabel("¿Qué pasó?").fill("Me gustó más de lo que pensaba");
  await main.getByLabel("¿Qué aprendiste para la próxima? (opcional)").fill("Probar antes de comprometerme");
  await main.getByRole("button", { name: "Guardar la revisión" }).click();
  await expect(page.getByText("Revisión guardada").first()).toBeVisible();
  await expect(main.getByText("Mejor de lo que esperaba")).toBeVisible();

  await page.goto("/vida/decisiones");
  await expect(main.getByText("Revisadas (1)")).toBeVisible();
  await expect(main.getByText(/Llevás\s+1\./)).toBeVisible();
  await check(page, "vida-decisiones", info.project.name);
});
