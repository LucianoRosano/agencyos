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

/** Arranca Vida de cero (base de pruebas que se recrea en cada corrida). */
async function resetLife() {
  const [ws] = await q<{ id: string }>("select id from workspace order by created_at limit 1");
  const id = ws?.id;
  for (const t of ["habit_log", "habit", "life_goal", "person", "life_check", "budget"]) await q(`delete from ${t} where workspace_id = $1`, [id]);
  await q("delete from reminder where workspace_id = $1 and kind in ('id_doc','vehicle','health','home','tax','warranty')", [id]);
  const [d] = await q<{ today: string; yesterday_dmy: string; tomorrow: string; tomorrow_dm: string; in30: string; in10y: string }>(
    `select to_char(d, 'YYYY-MM-DD') as today, to_char(d - 1, 'DD/MM/YYYY') as yesterday_dmy, to_char(d + 1, 'YYYY-MM-DD') as tomorrow, to_char(d + 1, 'DD/MM') as tomorrow_dm,
            to_char(d + 30, 'YYYY-MM-DD') as in30, to_char(d + 3650, 'YYYY-MM-DD') as in10y
     from (select (now() at time zone 'America/Argentina/Buenos_Aires')::date as d) x`,
  );
  return { ws: id as string, ...(d as NonNullable<typeof d>) };
}

/** Un gasto de $ 9.000 este mes en una categoría de gasto (para ver el tope al 90 %). Datos SOLO de test. */
async function seedExpense(ws: string, today: string) {
  const [cat] = await q<{ id: string; ledger_id: string | null }>(
    "select id, ledger_id from category where workspace_id = $1 and kind = 'expense' and parent_id is null and deleted_at is null order by name limit 1",
    [ws],
  );
  const [ledger] = await q<{ id: string }>("select id from ledger where workspace_id = $1 and deleted_at is null order by sort limit 1", [ws]);
  const ledgerId = cat?.ledger_id ?? ledger?.id;
  let [acc] = await q<{ id: string }>("select id from money_account where workspace_id = $1 and ledger_id = $2 and deleted_at is null limit 1", [ws, ledgerId]);
  if (!acc)
    [acc] = await q<{ id: string }>(
      "insert into money_account (id, workspace_id, ledger_id, name, kind, currency, opening_balance, opening_date) values (gen_random_uuid(), $1, $2, 'Caja de prueba', 'cash', 'ARS', 0, $3) returning id",
      [ws, ledgerId, today],
    );
  await q("delete from transaction where workspace_id = $1 and description = 'Gasto de prueba vida'", [ws]);
  await q(
    `insert into transaction (id, workspace_id, ledger_id, account_id, kind, date, amount, currency, category_id, description)
     values (gen_random_uuid(), $1, $2, $3, 'expense', $4, 9000, 'ARS', $5, 'Gasto de prueba vida')`,
    [ws, ledgerId, acc?.id, today, cat?.id],
  );
  return cat?.id as string;
}

async function check(page: import("@playwright/test").Page, name: string, project: string) {
  await settleAnimations(page);
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await shot(page, name, project);
}

test("vida: hábitos con racha, metas, personas, papeles, presupuesto, rueda, Hoy y calendario @visual", async ({ page }, info) => {
  test.setTimeout(240_000);
  await login(page);
  const d = await resetLife();
  const main = page.locator("main");

  // Vacío: explica qué es y deja empezar con un toque
  await page.goto("/vida");
  await expect(page.getByRole("heading", { name: "Vida", level: 1 })).toBeVisible();
  await expect(page.getByText("Organizá tu vida, de a poco")).toBeVisible();
  await check(page, "vida-vacia", info.project.name);

  // Un hábito desde las ideas y marcarlo hecho
  await main.getByRole("button", { name: "Meditar 10 minutos" }).click();
  await expect(page.getByText("Agregado: Meditar 10 minutos").first()).toBeVisible();
  const mark = main.getByRole("button", { name: "Marcar «Meditar 10 minutos»" });
  await expect(mark).toBeVisible();
  await mark.click();
  await expect(main.getByRole("button", { name: "Desmarcar «Meditar 10 minutos»" })).toHaveAttribute("aria-pressed", "true");
  await page.waitForLoadState("networkidle"); // la marca es optimista: esperar a que el servidor la guarde
  await page.reload();
  await expect(main.getByText("¡Todo hecho por hoy!")).toBeVisible();

  // Hábitos: uno de cantidad desde las ideas y otro desde el formulario, agrupados en rutinas
  await page.goto("/vida/habitos");
  await main.getByRole("button", { name: "Tomar agua" }).click();
  await expect(page.getByText("Agregado: Tomar agua").first()).toBeVisible();
  const water = main.getByRole("group", { name: "Cantidad de «Tomar agua»" });
  await water.getByRole("button", { name: "Sumar 1" }).click();
  await expect(water.getByText("1/8")).toBeVisible();
  await water.getByRole("button", { name: "Sumar 1" }).click();
  await expect(water.getByText("2/8")).toBeVisible();
  await main.getByRole("button", { name: "Nuevo hábito" }).first().click();
  const sheet = page.getByRole("dialog", { name: "Nuevo hábito" });
  await sheet.getByLabel("¿Qué hábito?").fill("Estudiar inglés");
  await sheet.getByLabel("Momento del día (arma tus rutinas)").selectOption("evening");
  await sheet.getByLabel("¿Para qué? (opcional)").fill("Para el viaje del año que viene");
  await sheet.getByRole("button", { name: "Agregar hábito" }).click();
  await expect(page.getByText("Hábito agregado: marcalo cada día").first()).toBeVisible();
  await expect(main.getByText("Rutina de la noche", { exact: true })).toBeVisible();
  await expect(main.getByRole("link", { name: "Estudiar inglés" })).toBeVisible();
  await check(page, "vida-habitos", info.project.name);

  // Ficha del hábito: racha, mapa de 12 semanas y marcar un día que te olvidaste
  await main.getByRole("link", { name: "Meditar 10 minutos" }).click();
  await expect(page.getByRole("heading", { name: "Meditar 10 minutos", level: 1 })).toBeVisible();
  await expect(main.getByRole("img", { name: /Últimas 12 semanas: lo hiciste 1 días/ })).toBeVisible();
  const ayer = d.yesterday_dmy;
  await main.getByRole("button", { name: `Marcar «Meditar 10 minutos» el ${ayer}` }).click();
  await expect(main.getByRole("button", { name: `Desmarcar «Meditar 10 minutos» el ${ayer}` })).toHaveAttribute("aria-pressed", "true");
  await page.waitForLoadState("networkidle");
  await page.reload();
  await expect(main.getByRole("img", { name: /Últimas 12 semanas: lo hiciste 2 días/ })).toBeVisible();
  await check(page, "vida-habito", info.project.name);

  // Metas: con número, anotar avance
  await page.goto("/vida/metas");
  await expect(main.getByText("Poné tu primera meta")).toBeVisible();
  await main.getByRole("button", { name: "Nueva meta" }).first().click();
  const goal = page.getByRole("dialog", { name: "Nueva meta" });
  await goal.getByLabel("¿Qué querés lograr?").fill("Ahorrar para el viaje");
  await goal.getByLabel("Área").selectOption("money");
  await goal.getByLabel("Objetivo").fill("1000");
  await goal.getByLabel("Unidad").fill("US$");
  await goal.getByRole("button", { name: "Agregar meta" }).click();
  await expect(page.getByText("Meta agregada").first()).toBeVisible();
  await main.getByLabel("Valor de hoy (US$)").fill("250");
  await main.getByRole("button", { name: "Anotar" }).click();
  await expect(page.getByText("Avance anotado").first()).toBeVisible();
  await expect(main.getByText(/250 US\$ de 1\.000 US\$ · 25 %/)).toBeVisible();
  await check(page, "vida-metas", info.project.name);

  // Personas: cumpleaños mañana y a quién llamar
  await page.goto("/vida/personas");
  await main.getByRole("button", { name: "Agregar persona" }).first().click();
  const person = page.getByRole("dialog", { name: "Agregar una persona" });
  await person.getByLabel("Nombre").fill("Sofi");
  await person.getByLabel("Vínculo").selectOption("family");
  await person.getByLabel("Cumpleaños (opcional)").fill(`${d.tomorrow_dm}/1990`);
  await person.getByLabel("¿Cada cuánto querés hablar?").selectOption("7");
  await person.getByRole("button", { name: "Agregar" }).click();
  await expect(page.getByText("Persona agregada").first()).toBeVisible();
  await expect(main.getByText(/Cumple mañana · \d+ años/)).toBeVisible();
  await expect(main.getByText("Para llamar", { exact: true })).toBeVisible();
  await main.getByRole("button", { name: "Hablamos hoy" }).click();
  await expect(page.getByText("Anotado: hablaste con Sofi").first()).toBeVisible();
  await expect(main.getByText("Para llamar", { exact: true })).toBeHidden();
  await check(page, "vida-personas", info.project.name);

  // Papeles: pasaporte desde los sugeridos y renovarlo
  await page.goto("/vida/papeles");
  await main.getByRole("button", { name: "Pasaporte" }).click();
  const paper = page.getByRole("dialog", { name: "Agregar: Pasaporte" });
  await paper.getByLabel("Vence el").fill(d.in30);
  await paper.getByRole("button", { name: "Agregar" }).click();
  await expect(page.getByText("Papel agregado: te avisamos antes").first()).toBeVisible();
  await expect(main.getByText("En 30 días")).toBeVisible();
  await check(page, "vida-papeles", info.project.name);
  await main.getByRole("button", { name: "Lo renové" }).click();
  const renew = page.getByRole("dialog", { name: "Renovaste: Pasaporte" });
  await renew.getByLabel("Nueva fecha de vencimiento").fill(d.in10y);
  await renew.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByText("Listo: quedó la nueva fecha").first()).toBeVisible();
  await expect(main.getByText(/En 3650 días/)).toBeVisible();

  // Presupuesto: tope a una categoría con gasto → aviso al 90 %
  const catId = await seedExpense(d.ws, d.today);
  await page.goto("/vida/presupuesto");
  await main.getByRole("button", { name: "Ponerle tope a un gasto" }).first().click();
  const budget = page.getByRole("dialog", { name: "Ponerle tope a un gasto" });
  await budget.getByLabel("Categoría de gasto").selectOption(catId);
  await budget.getByLabel("Tope por mes").fill("10000");
  await budget.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByText("Tope guardado").first()).toBeVisible();
  await expect(main.getByRole("progressbar", { name: /: 90 % del tope/ })).toBeVisible();
  await expect(main.getByText(/Te quedan \$\s?1\.000/).first()).toBeVisible();
  await check(page, "vida-presupuesto", info.project.name);

  // Rueda de la vida del mes y resumen completo
  await page.goto("/vida");
  await main.getByRole("button", { name: "Puntuar este mes" }).click();
  const wheel = page.getByRole("dialog", { name: "¿Cómo estás en cada área?" });
  const scores: [string, string][] = [
    ["Salud y cuerpo", "7"],
    ["Mente y ánimo", "6"],
    ["Plata", "5"],
    ["Trabajo", "8"],
    ["Vínculos", "7"],
    ["Aprender", "4"],
    ["Casa", "6"],
    ["Disfrutar", "5"],
  ];
  for (const [l, v] of scores) await wheel.getByRole("combobox", { name: new RegExp(`^${l}`) }).selectOption(v);
  await wheel.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByText("Rueda guardada").first()).toBeVisible();
  await expect(main.getByRole("img", { name: /^Rueda de la vida: Salud y cuerpo 7/ })).toBeVisible();
  await expect(main.getByText("Lo más flojo:")).toBeVisible();
  await expect(main.getByText("Sofi").first()).toBeVisible();
  await expect(main.getByText("Pasaporte")).toBeHidden(); // vence en 10 años: no está «por vencer»
  await check(page, "vida-resumen", info.project.name);

  // Hoy: bloque Vida con los hábitos y el cumpleaños de mañana
  await page.goto("/hoy");
  const block = main.locator("section[aria-label='vida']");
  await expect(block.getByRole("link", { name: "Estudiar inglés" })).toBeVisible();
  await expect(block.getByText("Sofi")).toBeVisible();
  await expect(block.getByText("mañana")).toBeVisible();

  // Calendario: el cumpleaños aparece
  await page.goto(`/calendario?vista=dia&fecha=${d.tomorrow}`);
  await expect(main.getByText("Cumple Sofi").first()).toBeVisible();
});
