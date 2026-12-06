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
 * Activo de PRUEBA (solo en la base e2e, que se recrea en cada corrida): 10 años de cierres con ciclos largos y ruido
 * repetible para «ZZLAB», un ticker que no existe. Se borra lo que dejó una corrida anterior del mismo archivo.
 */
async function seed() {
  const [{ today } = { today: "" }] = await q<{ today: string }>(
    "select to_char((now() at time zone 'America/Argentina/Buenos_Aires')::date, 'YYYY-MM-DD') as today",
  );
  await q("delete from strategy_signal where strategy_id in (select id from strategy where symbol = 'us:ZZLAB')");
  await q("delete from strategy where symbol = 'us:ZZLAB'");
  await q("delete from strategy_search where symbol = 'us:ZZLAB'");
  // Caminata al azar repetible (el «azar» sale del md5 de cada día) con una tendencia de fondo y ciclos de años.
  await q(
    `insert into market_bar (symbol, day, close)
     select 'us:ZZLAB', day, round((100 * exp(sum(step) over (order by day)))::numeric, 4)
     from (
       select d::date as day,
         0.0003 + 0.0006 * sin((3650 - ($1::date - d::date)) / 260.0)
           + 0.013 * (((('x' || substr(md5('zzlab' || d::date::text), 1, 8))::bit(32)::int)::float8 / 2147483648.0) * 1.7)
         as step
       from generate_series($1::date - 3650, $1::date, interval '1 day') d
       where extract(isodow from d) < 6
     ) w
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

test("estrategias: clásica, guardar y seguir, editar, buscar, armar y papelera @visual", async ({ page }, info) => {
  test.setTimeout(300_000);
  await login(page);
  await seed();
  const main = page.locator("main");

  // Inicio: tres caminos, clásicas y explicación (sin estrategias guardadas todavía)
  await page.goto("/inversiones/estrategias");
  await expect(page.getByRole("heading", { name: "Estrategias", level: 1 })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Que la busque por vos" })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Clásicas para probar" })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Ruptura de 55 días" })).toBeVisible();
  await check(page, "estrategias-inicio", info.project.name);

  // Probar una clásica sobre el activo de prueba: nota, pruebas, curva, reglas y código
  await page.goto("/inversiones/estrategias/probar?s=us:ZZLAB&plantilla=media-200");
  await expect(page.getByRole("heading", { name: "Arriba de la media de 200", level: 1 })).toBeVisible();
  await expect(main.getByRole("img", { name: /^Confianza: \d+ de 100/ })).toBeVisible();
  await expect(main.getByText("¿Es de confianza o fue suerte?", { exact: true })).toBeVisible();
  await expect(main.getByText("Con datos que no vio", { exact: true })).toBeVisible();
  await expect(main.getByText("El precio está arriba de la media de 200 días", { exact: true })).toBeVisible();
  await main.getByText("Llevarla a TradingView o Python").click();
  await expect(main.locator("pre code")).toContainText("//@version=5");
  await main.getByRole("tab", { name: "Python" }).click();
  await expect(main.locator("pre code")).toContainText("rolling(200)");
  await check(page, "estrategias-probar", info.project.name);

  // Guardar y seguir → ficha con lo que dice hoy y el seguimiento
  await main.getByRole("button", { name: "Guardar y seguir" }).click();
  await expect(page).toHaveURL(/\/inversiones\/estrategias\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "Arriba de la media de 200", level: 1 })).toBeVisible();
  await expect(main.getByRole("button", { name: "Dejar de seguir" })).toBeVisible();
  await expect(main.getByText(/^Desde que la seguís/)).toBeVisible();
  await expect(main.getByText(/^Qué dice hoy/)).toBeVisible();

  // Cambiar nombre, costo y notas
  await main.getByRole("button", { name: /^Más acciones de/ }).click();
  await page.getByRole("menuitem", { name: "Cambiar nombre, costo o notas" }).click();
  const sheet = page.getByRole("dialog", { name: "Cambiar la estrategia" });
  await sheet.getByLabel("Nombre").fill("Media 200 (e2e)");
  await sheet.getByLabel("Costo por operación (%)").fill("0,3");
  await sheet.getByLabel("Notas").fill("La sigo en papel antes de poner plata.");
  await sheet.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByRole("heading", { name: "Media 200 (e2e)", level: 1 })).toBeVisible();
  await expect(main.getByText("La sigo en papel antes de poner plata.")).toBeVisible();
  await expect(main.getByText(/con 0,3 % de costo/)).toBeVisible();
  await check(page, "estrategias-ficha", info.project.name);
  const detailUrl = page.url();

  // Buscar: otro ticker escrito a mano, tendencia; candidatas ordenadas por confianza
  await page.goto("/inversiones/estrategias/buscar");
  await expect(page.getByRole("heading", { name: "Buscar estrategias", level: 1 })).toBeVisible();
  await main.getByLabel("¿Otro? Escribí el ticker (opcional)").fill("zzlab");
  await main.getByRole("radio", { name: /^Seguir la tendencia/ }).check();
  await main.getByRole("radio", { name: /^Equilibrado/ }).check();
  await check(page, "estrategias-buscar", info.project.name);
  await main.getByRole("button", { name: "Buscar estrategias" }).click();
  await expect(page).toHaveURL(/\/inversiones\/estrategias\/buscar\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  await expect(page.getByRole("heading", { name: "Estrategias para ZZLAB", level: 1 })).toBeVisible();
  await expect(main.getByText(/^#1 · /)).toBeVisible();
  await expect(main.getByText("Con datos que no vio").first()).toBeVisible();
  await check(page, "estrategias-resultados", info.project.name);
  await main.getByRole("button", { name: "Solo guardar" }).first().click();
  await expect(page).toHaveURL(/\/inversiones\/estrategias\/[0-9a-f-]{36}$/);
  await expect(main.getByRole("button", { name: "Seguir y avisarme" })).toBeVisible();

  // Armar: arranca de la media de 200; se suma un filtro de RSI y se prueba
  await page.goto("/inversiones/estrategias/armar?s=us:ZZLAB");
  await expect(page.getByRole("heading", { name: "Armar una estrategia", level: 1 })).toBeVisible();
  await main.getByLabel("Agregar una condición para comprar").selectOption("rsi_bajo");
  await main.getByRole("button", { name: "Agregar" }).first().click();
  await expect(main.getByLabel("Número 2 de la condición 2")).toHaveValue("10");
  await main.getByLabel("Número 2 de la condición 2").selectOption("30");
  await main.getByLabel("Stop", { exact: true }).selectOption("10");
  await check(page, "estrategias-armar", info.project.name);
  await main.getByRole("button", { name: "Probar con el pasado" }).click();
  await expect(page).toHaveURL(/\/inversiones\/estrategias\/probar\?/);
  await expect(page.getByRole("heading", { name: "Rebote con RSI de 2 con filtro", level: 1 })).toBeVisible();
  await expect(main.getByText("El RSI de 2 días está debajo de 30", { exact: true })).toBeVisible();
  await expect(main.getByText("Stop: si cae 10 % desde la compra, se vende.", { exact: true })).toBeVisible();

  // Inicio con las guardadas
  await page.goto("/inversiones/estrategias");
  await expect(main.getByText("Media 200 (e2e)", { exact: true })).toBeVisible();
  await expect(main.getByText("La seguís").first()).toBeVisible();
  await expect(main.getByText("Búsquedas recientes", { exact: true })).toBeVisible();
  await check(page, "estrategias", info.project.name);

  // Papelera (con confirmación) → ya no aparece
  await page.goto(detailUrl);
  page.once("dialog", (d) => void d.accept());
  await main.getByRole("button", { name: /^Más acciones de/ }).click();
  await page.getByRole("menuitem", { name: "Mandar a la papelera" }).click();
  await expect(page).toHaveURL(/\/inversiones\/estrategias$/);
  await expect(main.getByText("Media 200 (e2e)", { exact: true })).toHaveCount(0);
});
