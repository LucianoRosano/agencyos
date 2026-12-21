import { expect, test } from "@playwright/test";
import pg from "pg";
import { clickAndWaitForAction, expectAccessible, expectNoHorizontalScroll, login, settleAnimations, shot } from "./helpers";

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

/** Plan de vida de cero + dos tareas SOLO de prueba: una vencida (P2) y una pospuesta 3 veces. */
async function seed() {
  const [ws] = await q<{ id: string }>("select id from workspace order by created_at limit 1");
  const id = ws?.id as string;
  for (const t of ["life_event", "day_plan", "week_plan"]) await q(`delete from ${t} where workspace_id = $1`, [id]);
  await q("delete from user_preference where key in ('life_prefs', 'life_feedback')");
  await q("delete from task where workspace_id = $1 and title in ('Pagar el monotributo', 'Ordenar el placard')", [id]);
  const [space] = await q<{ id: string }>("select id from space where workspace_id = $1 and kind = 'personal' order by created_at limit 1", [id]);
  const [d] = await q<{ today: string; yesterday: string; in3: string }>(
    `select to_char(d, 'YYYY-MM-DD') as today, to_char(d - 1, 'YYYY-MM-DD') as yesterday, to_char(d + 3, 'YYYY-MM-DD') as in3
     from (select (now() at time zone 'America/Argentina/Buenos_Aires')::date as d) x`,
  );
  await q(
    `insert into task (id, workspace_id, space_id, title, status, priority, due_date, postpone_count) values
     (gen_random_uuid(), $1, $2, 'Pagar el monotributo', 'todo', 2, $3, 0),
     (gen_random_uuid(), $1, $2, 'Ordenar el placard', 'todo', 3, $4, 3)`,
    [id, space?.id, d?.yesterday, d?.in3],
  );
  return d as NonNullable<typeof d>;
}

async function check(page: import("@playwright/test").Page, name: string, project: string) {
  await settleAnimations(page);
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await shot(page, name, project);
}

test("vida: Mi día con prioridades sugeridas, choques y cierre; semana, agenda y ajustes @visual", async ({ page }, info) => {
  test.setTimeout(240_000);
  await login(page);
  const d = await seed();
  const main = page.locator("main");

  // Desde el resumen de Vida se llega a planear el día
  await page.goto("/vida/dia");
  await expect(page.getByRole("heading", { name: "Mi día", level: 1 })).toBeVisible();

  // Sugerencia con motivo: la tarea vencida; se suma con un toque
  await expect(main.getByText(/Venció ayer · Prioridad alta \(P2\)/).first()).toBeVisible();
  await main.getByRole("button", { name: "Sumar «Pagar el monotributo» a las prioridades" }).click();
  await expect(page.getByText("Sumada a tus prioridades").first()).toBeVisible();
  await expect(main.getByRole("button", { name: "Marcar «Pagar el monotributo» como hecha" })).toBeVisible();

  // Una prioridad propia
  await main.getByLabel("Agregar una prioridad").fill("Caminar 30 minutos");
  await main.getByRole("button", { name: "Agregar la prioridad" }).click();
  await expect(page.getByText("Prioridad agregada").first()).toBeVisible();
  await expect(main.getByText("Prioridades (2 de 3)")).toBeVisible();

  // Compromiso + bloque que se pisan → aviso de choque
  await main.getByRole("button", { name: "Agendar" }).first().click();
  const ev = page.getByRole("dialog", { name: "Nuevo compromiso" });
  await ev.getByLabel("Qué es").fill("Turno con el dentista");
  await ev.getByLabel("Desde (opcional)").fill("10:00");
  await ev.getByLabel("Hasta (opcional)").fill("11:00");
  await ev.getByLabel("Tipo").selectOption("health");
  await ev.getByRole("button", { name: "Agendar" }).click();
  await expect(page.getByText("Agendado").first()).toBeVisible();
  await expect(ev).toBeHidden();
  await main.getByRole("button", { name: "Reservar tiempo" }).click();
  const bl = page.getByRole("dialog", { name: "Reservar un bloque" });
  await bl.getByLabel("Para qué").fill("Estudiar Álgebra");
  await bl.getByLabel("Desde").fill("10:30");
  await bl.getByLabel("Hasta").fill("12:00");
  await bl.getByLabel("Tipo").selectOption("study");
  await bl.getByRole("button", { name: "Reservar" }).click();
  await expect(page.getByText("Bloque reservado").first()).toBeVisible();
  await expect(bl).toBeHidden();
  await expect(main.getByRole("alert").filter({ hasText: "se pisan 30 min" })).toBeVisible();
  await expect(main.getByText("Choca").first()).toBeVisible();

  // Lo que venís pateando, con consejo concreto
  await expect(main.getByText("Lo venís pateando")).toBeVisible();
  await expect(main.getByText(/Pospuesta 3 veces/)).toBeVisible();

  // Marcar hecha la prioridad marca la tarea real
  await clickAndWaitForAction(page, main.getByRole("button", { name: "Marcar «Pagar el monotributo» como hecha" }));
  await expect(main.getByRole("button", { name: "Marcar «Pagar el monotributo» como pendiente" })).toHaveAttribute("aria-pressed", "true");
  const [task] = await q<{ status: string }>("select status from task where title = 'Pagar el monotributo'");
  expect(task?.status).toBe("done");
  await check(page, "vida-dia", info.project.name);

  // Cerrar el día
  await main.getByRole("button", { name: "Cerrar el día" }).click();
  const close = page.getByRole("dialog", { name: "Cerrar el día" });
  await close.getByLabel("¿Cómo fue el día?").selectOption("4");
  await close.getByLabel("Una línea (opcional)").fill("Buen ritmo");
  await close.getByRole("button", { name: "Cerrar el día" }).click();
  await expect(page.getByText("Día cerrado").first()).toBeVisible();
  await expect(main.getByText("Día cerrado: lo calificaste 4/5 — «Buen ritmo».")).toBeVisible();

  // Semana: carga por día, las 3 grandes y la revisión
  await page.goto("/vida/semana");
  await expect(page.getByRole("heading", { name: "Semana", level: 1 })).toBeVisible();
  await expect(main.getByText(/^Carga por día/)).toBeVisible();
  await main.getByLabel("Algo grande para esta semana").fill("Entregar el TP de Bases de datos");
  await main.getByRole("button", { name: "Agregar a las 3 grandes" }).click();
  await expect(page.getByText("Agregado").first()).toBeVisible();
  await main.getByRole("button", { name: "Marcar «Entregar el TP de Bases de datos» como cumplido" }).click();
  await expect(main.getByRole("button", { name: "Marcar «Entregar el TP de Bases de datos» como pendiente" })).toHaveAttribute("aria-pressed", "true");
  await main.getByLabel("¿Qué salió bien?").fill("Llegué con el TP sin trasnochar");
  await main.getByLabel("Energía de la semana").selectOption("4");
  await main.getByRole("button", { name: "Guardar la revisión" }).click();
  await expect(page.getByText("Revisión guardada").first()).toBeVisible();
  await expect(main.getByLabel("Energía de la semana")).toHaveValue("4");
  await check(page, "vida-semana", info.project.name);

  // Agenda: lo de hoy, uno que se repite y mandar a la papelera con deshacer
  await page.goto("/vida/agenda");
  await expect(page.getByRole("heading", { name: "Agenda", level: 1 })).toBeVisible();
  await expect(main.getByText("Turno con el dentista")).toBeVisible();
  await main.getByRole("button", { name: "Agendar" }).first().click();
  const rec = page.getByRole("dialog", { name: "Nuevo compromiso" });
  await rec.getByLabel("Qué es").fill("Fútbol con amigos");
  await rec.getByLabel("Día").fill(d.in3);
  await rec.getByLabel("Desde (opcional)").fill("20:00");
  await rec.getByLabel("Tipo").selectOption("leisure");
  await rec.getByLabel("¿Se repite?").selectOption("weekly");
  await rec.getByRole("button", { name: "Agendar" }).click();
  await expect(page.getByText("Agendado").first()).toBeVisible();
  await expect(rec).toBeHidden();
  await expect(main.getByText("Lo que se repite")).toBeVisible();
  await expect(main.getByText("Fútbol con amigos").first()).toBeVisible();
  expect(await main.getByText("Fútbol con amigos").count()).toBeGreaterThanOrEqual(4);
  page.once("dialog", (dl) => dl.accept());
  await main.getByRole("button", { name: "Mandar «Turno con el dentista» a la papelera" }).click();
  await expect(page.getByText("En la papelera").first()).toBeVisible();
  await expect(main.getByText("Turno con el dentista")).toBeHidden();
  await check(page, "vida-agenda", info.project.name);

  // Ajustes: lo aprendido de tus respuestas y cambiar cuántas prioridades
  await page.goto("/vida/ajustes");
  await expect(page.getByRole("heading", { name: "Ajustes de Vida", level: 1 })).toBeVisible();
  await expect(main.getByText("1 sumadas · 0 descartadas").first()).toBeVisible();
  await main.getByLabel("Prioridades por día").selectOption("2");
  await main.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(page.getByText("Ajustes guardados").first()).toBeVisible();
  await expect(main.getByLabel("Prioridades por día")).toHaveValue("2");
  await check(page, "vida-ajustes", info.project.name);

  // El tope nuevo se refleja en Mi día
  await page.goto(`/vida/dia?dia=${d.today}`);
  await expect(main.getByText("Prioridades (2 de 2)")).toBeVisible();
});
