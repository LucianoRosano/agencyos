import { expect, test } from "@playwright/test";
import pg from "pg";
import { expectAccessible, expectNoHorizontalScroll, login, OWNER, settleAnimations, shot } from "./helpers";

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
 * Un cliente comprometido (no hablan hace 70 días, debe hace 40, puso 3/10, proyecto bloqueado y atrasado, sitio caído)
 * y uno sano (charla de hace 2 días), como quedarían después de meses de uso.
 */
async function seed(tag: string) {
  const [ws] = await q<{ workspace_id: string }>(
    "select m.workspace_id from \"user\" u join membership m on m.user_id = u.id where u.email = $1 and m.role = 'owner' limit 1",
    [OWNER.email],
  );
  const w = ws?.workspace_id;
  if (!w) throw new Error("sin workspace");
  const [space] = await q<{ id: string }>("select id from space where workspace_id = $1 and deleted_at is null order by created_at limit 1", [w]);
  const [sick] = await q<{ id: string }>(
    "insert into client (id, workspace_id, name, status, created_at) values (gen_random_uuid(), $1, $2, 'active', now() - interval '200 days') returning id",
    [w, `Panadería ${tag}`],
  );
  const [fine] = await q<{ id: string }>(
    "insert into client (id, workspace_id, name, status, created_at) values (gen_random_uuid(), $1, $2, 'active', now() - interval '200 days') returning id",
    [w, `Estudio sano ${tag}`],
  );
  const sid = sick?.id as string;
  await q(
    `insert into interaction (id, workspace_id, client_id, kind, occurred_at, summary_md) values
      (gen_random_uuid(), $1, $2, 'call', now() - interval '70 days', 'Charla de seguimiento'),
      (gen_random_uuid(), $1, $3, 'whatsapp', now() - interval '2 days', 'Todo bien')`,
    [w, sid, fine?.id],
  );
  await q(
    "insert into receivable (id, workspace_id, client_id, concept, amount, currency, due_date, status) values (gen_random_uuid(), $1, $2, 'Abono mensual', 85000, 'ARS', (now() at time zone 'America/Argentina/Buenos_Aires')::date - 40, 'overdue')",
    [w, sid],
  );
  const [proj] = await q<{ id: string }>(
    "insert into project (id, workspace_id, space_id, client_id, name, status, target_date) values (gen_random_uuid(), $1, $2, $3, $4, 'blocked', (now() at time zone 'America/Argentina/Buenos_Aires')::date - 10) returning id",
    [w, space?.id, sid, `Tienda ${tag}`],
  );
  await q("insert into client_feedback (id, workspace_id, project_id, client_id, user_id, score) values (gen_random_uuid(), $1, $2, $3, 'portal-e2e', 3)", [
    w,
    proj?.id,
    sid,
  ]);
  const [site] = await q<{ id: string }>(
    "insert into site (id, workspace_id, client_id, name, monitor_enabled) values (gen_random_uuid(), $1, $2, $3, true) returning id",
    [w, sid, `panaderia-${tag}.com.ar`],
  );
  await q("insert into site_environment (id, workspace_id, site_id, kind, url, last_status) values (gen_random_uuid(), $1, $2, 'prod', $3, 'down')", [
    w,
    site?.id,
    `https://panaderia-${tag}.com.ar`,
  ]);
  return { sick: sid, fine: fine?.id as string };
}

test("salud de clientes: lista con «Necesitan atención», ficha con motivos y acciones, bloque en Negocio @visual", async ({ page }, info) => {
  test.setTimeout(120_000);
  const tag = info.project.name.replace(/[^a-z]/gi, "");
  await login(page);
  const ids = await seed(tag);

  // Lista: el filtro deja solo a los que necesitan atención (el sano no aparece)
  await page.goto("/crm/clientes");
  await page.getByRole("link", { name: /Necesitan atención/ }).click();
  await expect(page).toHaveURL(/salud=atencion/);
  const visible = info.project.name.startsWith("mobile") ? page.locator("ul.md\\:hidden") : page.locator("table");
  await expect(visible.getByText(`Panadería ${tag}`)).toBeVisible();
  await expect(visible.getByText(`Estudio sano ${tag}`)).toHaveCount(0);
  await expect(visible.getByText("En riesgo · 0").first()).toBeVisible();
  await expectNoHorizontalScroll(page);
  await settleAnimations(page);
  await shot(page, "crm-clientes-salud", info.project.name);

  // Ficha: puntaje, motivos con acción sugerida
  await page.goto(`/crm/clientes/${ids.sick}`);
  const card = page.getByTestId("client-health");
  await expect(card).toContainText("0");
  await expect(card.getByRole("progressbar", { name: /Salud del cliente: 0 de 100 \(En riesgo\)/ })).toBeVisible();
  for (const t of ["Hace 70 días que no hablan", "Puso 3/10 en la encuesta", `«Tienda ${tag}» está bloqueado`, `panaderia-${tag}.com.ar está caído`])
    await expect(card).toContainText(t);
  await expect(card).toContainText(/Debe \$\s?85\.000 vencido hace 40 días/);
  await expect(card.getByRole("link", { name: "Mandale un recordatorio de pago" })).toHaveAttribute("href", `/crm/clientes/${ids.sick}/dinero?responder=pago`);
  await expect(card.getByRole("link", { name: "Revisalo ahora" })).toHaveAttribute("href", /\/sitios\/[0-9a-f-]{36}$/);
  if (info.project.name.startsWith("mobile")) {
    // En el celular, un resumen arriba lleva a la tarjeta
    await expect(page.getByRole("link", { name: /En riesgo · 0/ }).first()).toHaveAttribute("href", "#salud");
  }
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await settleAnimations(page);
  await shot(page, "crm-cliente-salud", info.project.name);

  // El cliente sano: 100, sin alertas
  await page.goto(`/crm/clientes/${ids.fine}`);
  await expect(page.getByTestId("client-health")).toContainText("Sin alertas");
  await expect(page.getByTestId("client-health")).toContainText("Hablaron hace 2 días");

  // «Mandale un recordatorio de pago» abre la respuesta rápida ya elegida y completa con el saldo
  await page.goto(`/crm/clientes/${ids.sick}/dinero?responder=pago`);
  const sheet = page.getByRole("dialog", { name: "Respuesta rápida" });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByLabel(/Texto \(podés retocarlo/)).toHaveValue(/saldo pendiente de \$\s?85\.000/);
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`/crm/clientes/${ids.sick}/dinero$`));

  // Negocio: conteo por nivel y los que necesitan atención
  await page.goto("/negocio");
  const block = page.getByTestId("health-overview");
  await expect(block.getByRole("link", { name: `Panadería ${tag}` })).toBeVisible();
  await expect(block).toContainText("En riesgo:");
  await expectNoHorizontalScroll(page);
});
