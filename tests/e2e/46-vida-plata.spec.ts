import { expect, test } from "@playwright/test";
import pg from "pg";
import { expectAccessible, expectNoHorizontalScroll, login, settleAnimations, shot } from "./helpers";

const E2E_DB = process.env.E2E_DATABASE_URL ?? "postgres://agencyos:agencyos@127.0.0.1:5432/agencyos_e2e";
const TAG = "(e2e plata)";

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
 * Plata de cero y 3 meses completos en el libro Personal: entran $ 1.000.000 y salen $ 600.000 por mes,
 * con una caja que arrancó en $ 2.000.000. Datos SOLO de test.
 */
async function reset() {
  const [ws] = await q<{ id: string }>("select id from workspace order by created_at limit 1");
  const id = ws?.id as string;
  for (const t of ["savings_move", "savings_goal", "life_asset", "planned_purchase"]) await q(`delete from ${t} where workspace_id = $1`, [id]);
  await q("delete from transaction where workspace_id = $1 and description = $2", [id, TAG]);
  await q("delete from money_account where workspace_id = $1 and name = $2", [id, `Caja personal ${TAG}`]);
  const [ledger] = await q<{ id: string }>(
    "select l.id from ledger l join space s on s.id = l.space_id where l.workspace_id = $1 and s.kind = 'personal' and l.deleted_at is null limit 1",
    [id],
  );
  const [acc] = await q<{ id: string }>(
    `insert into money_account (id, workspace_id, ledger_id, name, kind, currency, opening_balance, opening_date)
     values (gen_random_uuid(), $1, $2, $3, 'cash', 'ARS', 2000000, (date_trunc('month', now()) - interval '4 months')::date) returning id`,
    [id, ledger?.id, `Caja personal ${TAG}`],
  );
  for (const k of [1, 2, 3])
    for (const [kind, amount] of [
      ["income", 1000000],
      ["expense", 600000],
    ] as const)
      await q(
        `insert into transaction (id, workspace_id, ledger_id, account_id, kind, date, amount, currency, description)
         values (gen_random_uuid(), $1, $2, $3, $4, (date_trunc('month', now()) - make_interval(months => $5) + interval '4 days')::date, $6, 'ARS', $7)`,
        [id, ledger?.id, acc?.id, kind, k, amount, TAG],
      );
  const [d] = await q<{ in1y: string }>("select to_char((now() at time zone 'America/Argentina/Buenos_Aires')::date + 365, 'YYYY-MM-DD') as in1y");
  return d?.in1y as string;
}

async function check(page: import("@playwright/test").Page, name: string, project: string) {
  await settleAnimations(page);
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await shot(page, name, project);
}

test("vida: plata personal con ¿me lo puedo permitir?, objetivo de ahorro, compra pensada, patrimonio y simulador @visual", async ({ page }, info) => {
  test.setTimeout(180_000);
  await login(page);
  const in1y = await reset();
  const main = page.locator("main");

  await page.goto("/vida/plata");
  await expect(page.getByRole("heading", { name: "Plata", level: 1 })).toBeVisible();
  await expect(main.getByText("¿Para qué querés juntar plata?")).toBeVisible();
  await expect(main.getByText("Falta tu libro Personal en Finanzas")).toHaveCount(0);

  // Por mes: sale de los 3 meses completos del libro Personal
  await expect(main.getByText("Promedio de 3 meses completos del libro Personal.")).toBeVisible();

  // ¿Me lo puedo permitir? — al contado, con margen; algo grande queda ajustado
  await main.getByLabel("Precio").fill("500000");
  await main.getByRole("button", { name: "Calcular" }).click();
  await expect(main.getByText("Sí, con margen")).toBeVisible();
  await expect(main.getByText(/te quedan \$ 400\.000 libres/)).toBeVisible();
  await main.getByLabel("Precio").fill("2000000");
  await main.getByRole("button", { name: "Calcular" }).click();
  await expect(main.getByText("Se puede, pero queda ajustado")).toBeVisible();

  // Objetivo de ahorro con un aporte a mano
  await main.getByRole("button", { name: "Objetivo" }).first().click();
  const sv = page.getByRole("dialog", { name: "Nuevo objetivo de ahorro" });
  await sv.getByLabel("¿Para qué?").fill("Fondo de emergencia");
  await sv.getByRole("textbox", { name: "Cuánto *" }).fill("1800000");
  await sv.getByLabel("Para cuándo (opcional)").fill(in1y);
  await sv.getByRole("button", { name: "Crear" }).click();
  await expect(sv).toHaveCount(0);
  await expect(main.getByText("Fondo de emergencia", { exact: true })).toBeVisible();
  await main.getByLabel("Sumar a «Fondo de emergencia»").fill("300000");
  await main.getByRole("button", { name: "Sumar", exact: true }).click();
  await expect(main.getByText(/\$ 300\.000 de \$ 1\.800\.000/)).toBeVisible();

  // Compra pensada: espera sugerida, alternativa más barata y decisión (no registra ningún gasto)
  await main.getByRole("button", { name: "Compra" }).first().click();
  const pu = page.getByRole("dialog", { name: "Algo que querés comprar" });
  await pu.getByLabel("¿Qué?").fill("Notebook");
  await pu.getByLabel("Precio").fill("1500000");
  await pu.getByLabel("¿Cuánto la necesitás?").selectOption("3");
  await pu.getByLabel("Alternativas (opcional)").fill("Usada — 900000");
  await pu.getByRole("button", { name: "Anotar" }).click();
  await expect(pu).toHaveCount(0);
  await expect(main.getByText(/Esperá \d+ días más/)).toBeVisible();
  await expect(main.getByText(/ahorrás \$ 600\.000/)).toBeVisible();

  // Patrimonio: un bien fuera de las cuentas
  await main.getByRole("button", { name: "Bien o deuda" }).click();
  const as = page.getByRole("dialog", { name: "Bien o deuda" });
  await as.getByLabel("Nombre").fill("Auto");
  await as.getByLabel("Tipo").selectOption("vehicle");
  await as.getByLabel("Valor").fill("8000000");
  await as.getByRole("button", { name: "Guardar" }).click();
  await expect(as).toHaveCount(0);
  await expect(main.getByText("Auto", { exact: true })).toBeVisible();
  await expect(main.getByText(/bienes \$ 8\.000\.000/)).toBeVisible();

  // Simulador
  await expect(main.getByText("En 24 meses")).toBeVisible();
  await main.getByLabel("Quiero llegar a (opcional)").fill("10.000.000");
  await expect(main.getByText(/Llegás a \$ 10\.000\.000 en \d+ meses\./)).toBeVisible();

  await check(page, "vida-plata", info.project.name);

  // Decidir la compra: queda anotada, sin tocar Finanzas
  await main.getByRole("button", { name: "No la compro" }).click();
  await expect(main.getByText(/Notebook · \$ 1\.500\.000 · Descartada/)).toBeVisible();
  const [tx] = await q<{ n: string }>("select count(*)::text as n from transaction where description ilike '%notebook%'");
  expect(tx?.n).toBe("0");
});
