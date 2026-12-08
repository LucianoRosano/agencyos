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

/** Salud de cero y 27 noches anotadas: 6 h las 3 semanas anteriores y 7,5 h esta. Datos SOLO de test. */
async function reset() {
  const [ws] = await q<{ id: string }>("select id from workspace order by created_at limit 1");
  const id = ws?.id as string;
  for (const t of ["health_log", "health_target", "health_checkup"]) await q(`delete from ${t} where workspace_id = $1`, [id]);
  await q(
    `insert into health_log (id, workspace_id, day, kind, value, quality)
     select gen_random_uuid(), $1, d::date, 'sleep', case when d > now() - interval '7 days' then 7.5 else 6 end, 3
     from generate_series((now() at time zone 'America/Argentina/Buenos_Aires')::date - 27, (now() at time zone 'America/Argentina/Buenos_Aires')::date - 1, interval '1 day') d`,
    [id],
  );
  const [d] = await q<{ in10: string; yesterday: string }>(
    `select to_char(x + 10, 'YYYY-MM-DD') as in10, to_char(x - 1, 'YYYY-MM-DD') as yesterday from (select (now() at time zone 'America/Argentina/Buenos_Aires')::date as x) t`,
  );
  return d as { in10: string; yesterday: string };
}

async function check(page: import("@playwright/test").Page, name: string, project: string) {
  await settleAnimations(page);
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await shot(page, name, project);
}

test("vida: salud con registro del día, tendencias, objetivos, entrenamientos, controles e importación @visual", async ({ page }, info) => {
  test.setTimeout(180_000);
  await login(page);
  const { in10, yesterday } = await reset();
  const main = page.locator("main");

  await page.goto("/vida/salud");
  await expect(page.getByRole("heading", { name: "Salud", level: 1 })).toBeVisible();
  await expect(main.getByText(/no es un diagnóstico ni reemplaza a un profesional/)).toBeVisible();
  // Tendencia del sueño con los datos sembrados
  await expect(main.getByText(/subiendo · antes 6 h/)).toBeVisible();

  // Anotar el día
  await main.getByLabel("Horas de sueño").fill("7,5");
  await main.getByLabel("¿Cómo dormiste?").selectOption("4");
  await main.getByLabel("Pasos").fill("7.000");
  await main.getByLabel("Agua (litros)").fill("1,5");
  await main.getByRole("button", { name: "Guardar el día" }).click();
  await expect(page.getByText("Anotado", { exact: true })).toBeVisible();
  await expect(main.getByLabel("Pasos")).toHaveValue("7000");

  // Objetivos propios
  await main.getByRole("button", { name: "Objetivos" }).click();
  const tg = page.getByRole("dialog", { name: "Tus objetivos" });
  await tg.getByLabel("Horas de sueño por noche").fill("8");
  await tg.getByLabel("Entrenamientos por semana").fill("3");
  await tg.getByRole("button", { name: "Guardar" }).click();
  await expect(tg).toHaveCount(0);
  await expect(main.getByText("Horas de sueño por noche")).toBeVisible();
  await expect(main.getByText("Recomendación general").first()).toBeVisible();

  // Entrenamiento
  await main.getByRole("button", { name: "Entrenamiento" }).first().click();
  const wk = page.getByRole("dialog", { name: "Entrenamiento" });
  await wk.getByLabel("Qué hiciste").selectOption("Correr");
  await wk.getByLabel("Minutos").fill("35");
  await wk.getByLabel("Distancia en km (opcional)").fill("5");
  await wk.getByRole("button", { name: "Anotar" }).click();
  await expect(wk).toHaveCount(0);
  await expect(main.getByText(/35 min · 5 km/)).toBeVisible();

  // Control que se repite: al ir, se agenda el próximo
  await main.getByRole("button", { name: "Turno" }).click();
  const ck = page.getByRole("dialog", { name: "Turno o control" });
  await ck.getByLabel("¿Qué?").fill("Control clínico");
  await ck.getByLabel("Tipo").selectOption("checkup");
  await ck.getByLabel("Fecha (opcional)").fill(in10);
  await ck.getByLabel("Se repite cada (meses, opcional)").fill("12");
  await ck.getByRole("button", { name: "Guardar" }).click();
  await expect(ck).toHaveCount(0);
  await main.getByRole("button", { name: "Fui" }).click();
  await expect(page.getByText("Hecho · agendé el próximo")).toBeVisible();
  await expect(main.getByText(/Últimos hechos: Control clínico/)).toBeVisible();
  await expect(main.getByText(/Control · el \d{2}\/\d{2}\/\d{4} · cada 12 meses/)).toBeVisible();

  // Importar un CSV (dos veces: no duplica)
  const csv = `fecha,tipo,valor,minutos,calidad,detalle\n${yesterday},pasos,9000,,,\n${yesterday},entrenamiento,,30,,Bici\n`;
  for (const expected of ["2 datos nuevos.", "0 datos nuevos · 2 ya estaban."]) {
    await main.getByRole("button", { name: "Importar" }).click();
    const im = page.getByRole("dialog", { name: "Importar datos" });
    await im.locator('input[type="file"]').setInputFiles({ name: "salud.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
    await expect(im.getByText(expected)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(im).toHaveCount(0);
  }
  await expect(main.getByText(/importado/).first()).toBeVisible();

  await check(page, "vida-salud", info.project.name);
});
