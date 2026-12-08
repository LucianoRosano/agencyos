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
 * Perfil, oportunidades, equilibrio y privacidad de cero. Datos SOLO de test: tres salidas al aire libre puntuadas
 * con 5 hace más de un mes (dan una preferencia derivada y la oportunidad «guardate medio día…»).
 */
async function reset() {
  const [ws] = await q<{ id: string }>("select id from workspace order by created_at limit 1");
  const id = ws?.id as string;
  for (const t of ["profile_fact", "life_balance_month", "experience", "trip"]) await q(`delete from ${t} where workspace_id = $1`, [id]);
  await q("delete from user_preference where key in ('life_modules', 'life_opp_feedback', 'life_balance_prefs', 'exp_prefs')");
  // Alguien en Personas, para que el Resumen no esté vacío
  await q("delete from person where workspace_id = $1 and name = 'Tía Marta (prueba)'", [id]);
  await q("insert into person (id, workspace_id, name) values (gen_random_uuid(), $1, 'Tía Marta (prueba)')", [id]);
  for (const [title, ago] of [
    ["Caminata por la costa", 40],
    ["Kayak en el delta", 50],
    ["Picnic en el parque", 60],
  ] as const) {
    await q(
      `insert into experience (id, workspace_id, title, kind, status, done_on, rating)
       values (gen_random_uuid(), $1, $2, 'outdoors', 'done', ((now() at time zone 'America/Argentina/Buenos_Aires')::date - $3::int), 5)`,
      [id, title, ago],
    );
  }
}

const FUN = "Guardate medio día para algo que disfrutes";

async function check(page: import("@playwright/test").Page, name: string, project: string) {
  await settleAnimations(page);
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await shot(page, name, project);
}

test("vida: perfil con lo derivado y lo propio, oportunidades con motivo, equilibrio honesto y privacidad por módulo @visual", async ({ page }, info) => {
  test.setTimeout(180_000);
  await login(page);
  await reset();
  const main = page.locator("main");

  // Resumen: bloques nuevos
  await page.goto("/vida");
  await expect(main.getByText("Oportunidades", { exact: true })).toBeVisible();
  // El Resumen muestra las 3 principales; con datos de otras pruebas la nuestra puede quedar afuera
  await expect(main.locator('a[href="/vida/oportunidades"]')).toBeVisible();
  await expect(main.getByText("Equilibrio", { exact: true })).toBeVisible();

  // Oportunidades: motivo, posponer y deshacer
  await main.locator('a[href="/vida/oportunidades"]').click();
  await expect(page.getByRole("heading", { name: "Oportunidades", level: 1 })).toBeVisible();
  const fun = main.getByRole("listitem").filter({ hasText: FUN });
  await expect(fun.getByText(/Hace \d+ días que no anotás algo hecho de tu lista/)).toBeVisible();
  await check(page, "vida-oportunidades", info.project.name);
  await fun.getByRole("button", { name: /Posponer/ }).click();
  await expect(page.getByText("Te lo recuerdo en 7 días")).toBeVisible();
  await expect(fun).toHaveCount(0);
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(main.getByRole("listitem").filter({ hasText: FUN })).toBeVisible();
  // Descartar y volver a mostrar
  await main
    .getByRole("listitem")
    .filter({ hasText: FUN })
    .getByRole("button", { name: /Descartar/ })
    .click();
  await expect(page.getByText("Descartada", { exact: true })).toBeVisible();
  await expect(main.getByRole("listitem").filter({ hasText: FUN })).toHaveCount(0);
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: /Mostrar las \d+ ocultas/ }).click();
  await expect(main.getByRole("listitem").filter({ hasText: FUN })).toBeVisible();

  // Perfil: la preferencia derivada pide validación, con evidencia
  await page.goto("/vida/perfil");
  await expect(page.getByRole("heading", { name: "Perfil", level: 1 })).toBeVisible();
  await expect(page.getByRole("navigation").getByRole("link", { name: "Perfil" })).toHaveAttribute("aria-current", "page");
  const liked = main.getByRole("listitem").filter({ hasText: "Disfrutás especialmente: Aire libre." });
  await expect(liked.getByText(/Por qué: Promedio de 4 o más/)).toBeVisible();
  await check(page, "vida-perfil", info.project.name);
  await liked.getByRole("button", { name: "Es cierto" }).click();
  await expect(page.getByText("Validado", { exact: true })).toBeVisible();
  await expect(main.getByText("Validado · 1")).toBeVisible();

  // Algo propio
  await main.getByRole("button", { name: "Agregar" }).click();
  const d = page.getByRole("dialog", { name: "Algo que es cierto de vos" });
  await d.getByRole("textbox", { name: "Qué *" }).fill("Rindo mejor a la mañana");
  await d.getByLabel("Tipo").selectOption("pattern");
  await d.getByRole("button", { name: "Guardar" }).click();
  await expect(d).toBeHidden();
  await expect(main.getByText("Validado · 2")).toBeVisible();
  // «Ya no es así» lo manda a descartado
  await main.getByRole("listitem").filter({ hasText: "Rindo mejor a la mañana" }).getByRole("button", { name: "Ya no es así" }).click();
  await expect(main.getByText("Descartado · 1")).toBeVisible();
  await check(page, "vida-perfil-validado", info.project.name);

  // Equilibrio: sin datos suficientes no inventa un puntaje
  await page.goto("/vida/equilibrio");
  await expect(page.getByRole("heading", { name: "Equilibrio", level: 1 })).toBeVisible();
  await expect(main.getByText("Por dimensión")).toBeVisible();
  await expect(main.getByText("Disfrute").first()).toBeVisible();
  await check(page, "vida-equilibrio", info.project.name);
  await main.getByRole("combobox", { name: "Disfrute" }).selectOption("3");
  await main.getByRole("button", { name: "Guardar pesos" }).click();
  await expect(page.getByText("Guardado", { exact: true })).toBeVisible();
  await page.reload();
  await expect(main.getByRole("combobox", { name: "Disfrute" })).toHaveValue("3");

  // Mi día: lo de fuera del trabajo; Semana: cierre con tus datos y una pregunta
  await page.goto("/vida/dia");
  await expect(main.getByText("Fuera del trabajo", { exact: true })).toBeVisible();
  // La primera oportunidad depende de todos los datos (otras pruebas cargan sueño, hogar…): alcanza con que haya algo con enlace
  await expect(
    main
      .getByRole("listitem")
      .filter({ has: page.locator('a[href^="/vida/"]') })
      .first(),
  ).toBeVisible();
  await check(page, "vida-dia-fuera-del-trabajo", info.project.name);
  await page.goto("/vida/semana");
  await expect(main.getByText("Tu semana, con tus datos")).toBeVisible();
  await expect(main.getByText(/Hace \d+ días que no hacés algo de tu lista de disfrute/)).toBeVisible();
  await expect(main.getByText("Para pensar:")).toBeVisible();
  await check(page, "vida-semana-con-datos", info.project.name);

  // Privacidad: apagar Experiencias saca su pestaña y sus sugerencias
  await page.goto("/vida/ajustes");
  await expect(main.getByText("Privacidad", { exact: true })).toBeVisible();
  await main.getByRole("checkbox", { name: "Experiencias" }).uncheck();
  await main.getByRole("button", { name: "Guardar módulos" }).click();
  await expect(page.getByText("Guardado", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("navigation").getByRole("link", { name: "Experiencias" })).toHaveCount(0);
  await check(page, "vida-ajustes-privacidad", info.project.name);
  await page.goto("/vida/oportunidades");
  await expect(main.getByRole("listitem").filter({ hasText: FUN })).toHaveCount(0);

  // Exportar: pide contraseña; con la equivocada no descarga
  await page.goto("/vida/ajustes");
  await main.getByLabel("Contraseña").fill("equivocada");
  await main.getByRole("button", { name: "Exportar mis datos" }).click();
  await expect(page.getByText("Contraseña incorrecta")).toBeVisible();

  // Volver a prender
  await main.getByRole("checkbox", { name: "Experiencias" }).check();
  await main.getByRole("button", { name: "Guardar módulos" }).click();
  await expect(page.getByText("Guardado", { exact: true }).first()).toBeVisible();
  await page.reload();
  await expect(page.getByRole("navigation").getByRole("link", { name: "Experiencias" })).toBeVisible();
});
