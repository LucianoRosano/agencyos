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

/** Aprender de cero (en cada proyecto de Playwright se vuelve a empezar). */
async function reset() {
  const [ws] = await q<{ id: string }>("select id from workspace order by created_at limit 1");
  const id = ws?.id as string;
  for (const t of ["study_review", "study_mistake", "mock_exam", "study_card", "study_unit", "learn_skill"])
    await q(`delete from ${t} where workspace_id = $1`, [id]);
  await q("delete from course where workspace_id = $1 and name = 'Física I (e2e)'", [id]);
}

async function check(page: import("@playwright/test").Page, name: string, project: string) {
  await settleAnimations(page);
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await shot(page, name, project);
}

test("aprender: habilidad con plan y práctica; tarjetas con repaso espaciado, simulacro y errores que se repiten @visual", async ({ page }, info) => {
  test.setTimeout(240_000);
  await login(page);
  await reset();
  const main = page.locator("main");

  // Vacío: invita a crear una habilidad
  await page.goto("/vida/aprender");
  await expect(page.getByRole("heading", { name: "Aprender", level: 1 })).toBeVisible();
  await expect(main.getByText("¿Qué querés aprender?")).toBeVisible();
  await expect(main.getByText("Nada para repasar hoy")).toBeVisible();
  await main.getByRole("button", { name: "Nueva habilidad" }).first().click();
  const sk = page.getByRole("dialog", { name: "Nueva habilidad" });
  await sk.getByLabel("¿Qué querés aprender?").fill("Electrónica");
  await sk.getByLabel("Tu nivel hoy").selectOption("1");
  await sk.getByLabel("Hasta dónde querés llegar").selectOption("3");
  await sk.getByLabel("Plan (opcional)").fill("Ley de Ohm\nArmar un circuito con LED");
  await sk.getByRole("button", { name: "Crear" }).click();
  await expect(page).toHaveURL(/\/vida\/aprender\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "Electrónica", level: 1 })).toBeVisible();

  // Plan: tildar un paso
  await main.getByRole("checkbox", { name: "Ley de Ohm" }).check();
  await expect(main.getByText("Plan · 50 %")).toBeVisible();
  await expect(main.getByText("Hoy", { exact: true })).toBeVisible();

  // Práctica como tarea real
  await main.getByRole("button", { name: "Práctica" }).click();
  const pr = page.getByRole("dialog", { name: "Proyecto práctico" });
  await pr.getByLabel("¿Qué vas a hacer?").fill("Armar un semáforo con un Arduino");
  await pr.getByRole("button", { name: "Crear tarea" }).click();
  await expect(page.getByText("Práctica creada como tarea").first()).toBeVisible();
  await expect(main.getByText("Armar un semáforo con un Arduino")).toBeVisible();

  // Unidades y tarjetas
  await main.getByRole("button", { name: "Unidades" }).click();
  const un = page.getByRole("dialog", { name: "Sumar unidades" });
  await un.getByLabel("Unidades").fill("1. Circuitos\n2. Componentes");
  await un.getByRole("button", { name: "Sumar" }).click();
  await expect(un).toBeHidden();
  await expect(main.getByText("Circuitos", { exact: true })).toBeVisible();

  await main.getByRole("button", { name: "Tarjeta" }).click();
  const cd = page.getByRole("dialog", { name: "Nueva tarjeta" });
  const cards = [
    ["¿Qué dice la ley de Ohm?", "V = I × R"],
    ["¿Para qué sirve una resistencia en un LED?", "Limita la corriente"],
    ["¿Qué mide un multímetro en continuidad?", "Si hay conexión entre dos puntos"],
  ];
  for (const [front, back] of cards) {
    await cd.getByLabel("Unidad").selectOption({ label: "Circuitos" });
    await cd.getByLabel("Pregunta").fill(front as string);
    await cd.getByLabel("Respuesta").fill(back as string);
    await cd.getByRole("button", { name: "Crear y seguir" }).click();
    await expect(cd.getByLabel("Pregunta")).toHaveValue("");
  }
  await page.keyboard.press("Escape");
  await expect(cd).toBeHidden();
  await expect(main.getByRole("link", { name: "Repasar 3" })).toBeVisible();
  await check(page, "aprender-habilidad", info.project.name);

  // Repaso: mostrar, responder, deshacer y terminar
  await main.getByRole("link", { name: "Repasar 3" }).click();
  await expect(page.getByRole("heading", { name: "Repasar · Electrónica", level: 1 })).toBeVisible();
  await expect(main.getByText("1/3")).toBeVisible();
  await main.getByRole("button", { name: "Mostrar la respuesta" }).click();
  await expect(main.getByText("V = I × R")).toBeVisible();
  await check(page, "aprender-repaso", info.project.name);
  await main.getByRole("button", { name: /^Bien/ }).click();
  await expect(main.getByText("2/3")).toBeVisible();
  await main.getByRole("button", { name: "Deshacer la anterior" }).click();
  await expect(main.getByText("1/3")).toBeVisible();
  await main.getByRole("button", { name: /^Bien/ }).click();
  await main.getByRole("button", { name: "Mostrar la respuesta" }).click();
  await main.getByRole("button", { name: /^No me salió/ }).click();
  await main.getByRole("button", { name: "Mostrar la respuesta" }).click();
  await main.getByRole("button", { name: /^Fácil/ }).click();
  await expect(main.getByText("Repasaste 3 tarjetas: 2 bien y 1 para volver a ver mañana.")).toBeVisible();
  await main.getByRole("button", { name: "Listo" }).click();
  await expect(page.getByRole("heading", { name: "Electrónica", level: 1 })).toBeVisible();
  await expect(main.getByText("Al día: no hay nada para repasar hoy.")).toBeVisible();

  // Simulacro: 3 preguntas, una mal → anotar el error
  await main.getByRole("button", { name: "Simulacro" }).click();
  const ex = page.getByRole("dialog", { name: "Simulacro" });
  await ex.getByLabel("Preguntas").fill("3");
  await ex.getByRole("button", { name: "Empezar" }).click();
  await expect(page).toHaveURL(/\/vida\/aprender\/simulacros\//);
  for (const ok of [true, false, true]) {
    await main.getByRole("button", { name: "Ver la respuesta" }).click();
    await main.getByRole("button", { name: ok ? "La sabía" : "No la sabía", exact: true }).click();
  }
  await main.getByRole("button", { name: "Ver el resultado" }).click();
  await expect(main.getByText("67 %")).toBeVisible();
  await expect(main.getByText("2 de 3 respondidas bien")).toBeVisible();
  await check(page, "aprender-simulacro", info.project.name);
  await main.getByRole("button", { name: "Anotar por qué" }).click();
  const mk = page.getByRole("dialog", { name: "Anotar un error" });
  await mk.getByLabel("¿Por qué?").selectOption("memoria");
  await mk.getByRole("button", { name: "Anotar" }).click();
  await expect(page.getByText("Error anotado").first()).toBeVisible();
  await main.getByRole("link", { name: "Volver a Electrónica" }).click();

  // Segundo error con la misma causa en la misma unidad → se repite, con consejo
  await main.getByRole("button", { name: "Error", exact: true }).click();
  const mk2 = page.getByRole("dialog", { name: "Anotar un error" });
  await mk2.getByLabel("¿Qué te salió mal?").fill("Otra vez no me acordé la fórmula");
  await mk2.getByLabel("¿Por qué?").selectOption("memoria");
  await mk2.getByLabel("Unidad").selectOption({ label: "Circuitos" });
  await mk2.getByRole("button", { name: "Anotar" }).click();
  await expect(main.getByText("Se repite: Me lo olvidé ×2 en «Circuitos»")).toBeVisible();
  await expect(main.getByText("Pasalo a tarjetas: repasarlo seguido es lo que lo fija.").first()).toBeVisible();

  // Resumen: habilidad con nivel y errores que se repiten
  await page.goto("/vida/aprender");
  await expect(main.getByRole("link", { name: "Electrónica" })).toBeVisible();
  await expect(main.getByText("Me lo olvidé ×2 · Electrónica · Circuitos")).toBeVisible();
  await check(page, "aprender", info.project.name);

  // Facultad: la materia tiene su estudio
  await page.goto("/facultad");
  await main.getByRole("button", { name: "Nueva materia" }).first().click();
  const co = page.getByRole("dialog", { name: "Nueva materia" });
  await co.getByLabel("Nombre").fill("Física I (e2e)");
  await co.getByRole("button", { name: "Crear materia" }).click();
  await expect(page.getByRole("heading", { name: "Física I (e2e)", level: 1 })).toBeVisible();
  await expect(main.getByText("Estudiar", { exact: true })).toBeVisible();
  await expect(main.getByRole("button", { name: "Simulacro" })).toBeDisabled();
});
