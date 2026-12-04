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

/** Cliente activo con contacto principal (WhatsApp y email) y un cobro pendiente. */
async function seedClient(tag: string) {
  const [ws] = await q<{ workspace_id: string }>(
    "select m.workspace_id from \"user\" u join membership m on m.user_id = u.id where u.email = $1 and m.role = 'owner' limit 1",
    [OWNER.email],
  );
  const w = ws?.workspace_id;
  if (!w) throw new Error("sin workspace");
  const [c] = await q<{ id: string }>("insert into client (id, workspace_id, name, status) values (gen_random_uuid(), $1, $2, 'active') returning id", [
    w,
    `Panadería respuestas ${tag}`,
  ]);
  const [ct] = await q<{ id: string }>(
    "insert into contact (id, workspace_id, name, email, whatsapp) values (gen_random_uuid(), $1, 'Marta Gómez', 'marta@laespiga.com.ar', '11 5555-1234') returning id",
    [w],
  );
  await q("insert into client_contact (id, workspace_id, client_id, contact_id, is_primary) values (gen_random_uuid(), $1, $2, $3, true)", [w, c?.id, ct?.id]);
  await q(
    "insert into receivable (id, workspace_id, client_id, concept, amount, currency, due_date) values (gen_random_uuid(), $1, $2, 'Anticipo', 85000, 'ARS', (now() at time zone 'America/Argentina/Buenos_Aires')::date - 5)",
    [w, c?.id],
  );
  return c?.id as string;
}

test("respuestas rápidas: crear con variables, usar desde la ficha (se completa y queda en Conversaciones), borrar con deshacer @visual", async ({
  page,
  context,
}, info) => {
  test.setTimeout(120_000);
  const tag = info.project.name.replace(/[^a-z]/gi, "");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await login(page);
  const clientId = await seedClient(tag);

  // Lista con las respuestas iniciales
  await page.goto("/crm/respuestas");
  await expect(page.getByRole("heading", { name: "Respuestas rápidas", level: 1 })).toBeVisible();
  await expect(page.getByTestId("reply-item").filter({ hasText: "Recordatorio de pago" })).toBeVisible();

  // Crear una con una variable insertada con el botón
  const title = `Turno ${tag}`;
  await page.getByRole("button", { name: "Nueva respuesta" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Nueva respuesta rápida" });
  await dialog.getByLabel("Título").fill(title);
  await dialog.getByLabel("Canal").selectOption("whatsapp");
  await dialog.getByLabel("Texto").fill("Hola ");
  await dialog.getByRole("button", { name: "{{nombre}}" }).click();
  await dialog.getByLabel("Texto").press("End");
  await dialog.getByLabel("Texto").pressSequentially(", ¿te viene bien el jueves?");
  await expect(dialog.getByLabel("Texto")).toHaveValue("Hola {{nombre}}, ¿te viene bien el jueves?");
  await dialog.getByRole("button", { name: "Crear respuesta" }).click();
  await expect(page.getByText("Respuesta creada").first()).toBeVisible();
  const item = page.getByTestId("reply-item").filter({ hasText: title });
  await expect(item).toContainText("WhatsApp");
  await expect(item).toContainText("{{nombre}}");
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await settleAnimations(page);
  await shot(page, "crm-respuestas", info.project.name);

  // Usarla desde la ficha: se completa con el contacto y el saldo
  await page.goto(`/crm/clientes/${clientId}`);
  await page.getByRole("button", { name: "Respuesta rápida" }).click();
  const sheet = page.getByRole("dialog", { name: "Respuesta rápida" });
  await sheet.getByRole("button", { name: /Recordatorio de pago/ }).click();
  const text = sheet.getByLabel(/Texto \(podés retocarlo/);
  await expect(text).toHaveValue(/^Hola Marta, ¿cómo va\? Te escribo por el saldo pendiente de \$\s?85\.000/);
  await expect(sheet.getByRole("link", { name: "Abrir WhatsApp" })).toHaveAttribute("href", /^https:\/\/wa\.me\/5491155551234\?text=Hola%20Marta/);
  await expect(sheet.getByRole("link", { name: "Abrir email" })).toHaveAttribute("href", /^mailto:marta@laespiga\.com\.ar\?subject=Recordatorio%20de%20pago/);
  await text.fill("Hola Marta, te paso el saldo pendiente. ¡Gracias!");
  await expectAccessible(page);
  await settleAnimations(page);
  await shot(page, "crm-respuesta-enviar", info.project.name);
  await sheet.getByRole("button", { name: "Copiar" }).click();
  await expect(page.getByText("Mensaje registrado en Conversaciones").first()).toBeVisible();
  await expect(sheet).toBeHidden();

  // Quedó en Conversaciones y la respuesta sube en la lista
  await page.goto(`/crm/clientes/${clientId}/interacciones`);
  await expect(page.getByText("Hola Marta, te paso el saldo pendiente. ¡Gracias!").first()).toBeVisible();
  await page.goto("/crm/respuestas");
  await expect(page.getByTestId("reply-item").filter({ hasText: "Recordatorio de pago" })).toContainText(/usada \d+ (vez|veces)/);

  // Borrar con confirmación y deshacer
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: `Eliminar «${title}»` }).click();
  await expect(page.getByText("Respuesta en la papelera").first()).toBeVisible();
  await page.getByRole("button", { name: "Deshacer" }).first().click();
  await expect(page.getByTestId("reply-item").filter({ hasText: title })).toBeVisible();
});
