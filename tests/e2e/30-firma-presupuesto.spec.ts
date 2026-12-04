import { createHash, randomBytes } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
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

/** Presupuesto enviado con enlace público vigente (como si Luciano lo hubiera compartido). */
async function seedSentQuote(tag: string) {
  const [u] = await q<{ workspace_id: string }>(
    "select m.workspace_id from \"user\" u join membership m on m.user_id = u.id where u.email = $1 and m.role = 'owner' limit 1",
    [OWNER.email],
  );
  if (!u) throw new Error("sin dueño");
  const ws = u.workspace_id;
  const token = randomBytes(32).toString("base64url");
  const number = `P-FIRMA-${tag}-${randomBytes(2).toString("hex")}`;
  const [c] = await q<{ id: string }>("insert into client (id, workspace_id, name, status) values (gen_random_uuid(), $1, $2, 'prospect') returning id", [
    ws,
    `Estudio Norte ${tag}`,
  ]);
  const [qt] = await q<{ id: string }>(
    `insert into quote (id, workspace_id, number, client_id, title, status, sent_at, public_token_hash, public_expires_at)
     values (gen_random_uuid(), $1, $2, $3, 'Rediseño de marca', 'sent', now(), $4, now() + interval '7 days') returning id`,
    [ws, number, c?.id, createHash("sha256").update(token).digest("hex")],
  );
  const [v] = await q<{ id: string }>(
    `insert into quote_version (id, workspace_id, quote_id, version, currency, issue_date, valid_until, scope_md, subtotal, total, locked_at)
     values (gen_random_uuid(), $1, $2, 1, 'ARS', current_date, current_date + 15, 'Logo, paleta y manual de marca.', 300000, 300000, now()) returning id`,
    [ws, qt?.id],
  );
  await q(
    `insert into quote_item (id, workspace_id, quote_version_id, description, quantity, unit_price, line_total, sort)
     values (gen_random_uuid(), $1, $2, 'Rediseño de marca completo', 1, 300000, 300000, 0)`,
    [ws, v?.id],
  );
  await q("update quote set current_version_id = $1 where id = $2", [v?.id, qt?.id]);
  return { token, number, quoteId: qt?.id ?? "" };
}

/** Firma con el mouse: una curva y un trazo cruzado (como una firma real). */
async function drawSignature(page: Page) {
  const pad = page.getByTestId("signature-pad");
  await pad.scrollIntoViewIfNeeded();
  const box = await pad.boundingBox();
  if (!box) throw new Error("sin lienzo");
  const at = (fx: number, fy: number) => [box.x + box.width * fx, box.y + box.height * fy] as const;
  const strokes = [
    [
      [0.12, 0.62],
      [0.2, 0.3],
      [0.28, 0.7],
      [0.38, 0.35],
      [0.48, 0.68],
      [0.58, 0.4],
      [0.7, 0.6],
    ],
    [
      [0.3, 0.52],
      [0.82, 0.48],
    ],
  ];
  for (const s of strokes) {
    const [x0, y0] = at(s[0]?.[0] ?? 0, s[0]?.[1] ?? 0);
    await page.mouse.move(x0, y0);
    await page.mouse.down();
    for (const p of s.slice(1)) {
      const [x, y] = at(p[0] ?? 0, p[1] ?? 0);
      await page.mouse.move(x, y, { steps: 8 });
    }
    await page.mouse.up();
  }
}

test("presupuesto: el cliente firma y acepta desde el enlace; constancia en la ficha y en el PDF @visual", async ({ page }, info) => {
  test.setTimeout(120_000);
  const tag = info.project.name.replace(/[^a-z]/gi, "");
  await login(page); // asegura que exista el dueño (y su espacio) antes de cargar el presupuesto
  const { token, number, quoteId } = await seedSentQuote(tag);
  // Sin sesión (como el cliente), conservando el tema del proyecto
  const keep = (await page.context().cookies()).filter((c) => c.name === "ag-theme");
  await page.context().clearCookies();
  await page.context().addCookies(keep);

  // Cliente (sin sesión): ve el presupuesto, firma y acepta
  await page.goto(`/p/${token}`);
  await expect(page.getByText(`Presupuesto ${number}`, { exact: false })).toBeVisible();
  const pad = page.getByTestId("signature-pad");
  await expect(pad).toBeVisible();
  await page.getByLabel("Tu nombre y apellido").fill("Marta Gómez");
  // El lienzo responde recién con la página hidratada: se reintenta hasta que la firma queda
  await expect(async () => {
    if ((await pad.getAttribute("data-signed")) !== "true") await drawSignature(page);
    await expect(pad).toHaveAttribute("data-signed", "true", { timeout: 1500 });
  }).toPass({ timeout: 15_000 });
  await page.getByRole("checkbox").check();
  await settleAnimations(page);
  await expectNoHorizontalScroll(page);
  // El documento va en un iframe con sandbox="" (sin scripts): axe no puede entrar; se revisa la página
  await expectAccessible(page, { exclude: ["iframe[sandbox]"] });
  await shot(page, "presupuesto-firmar", info.project.name);

  // «Borrar» limpia y se vuelve a firmar
  await page.getByRole("button", { name: "Borrar" }).click();
  await expect(pad).toHaveAttribute("data-signed", "false");
  await drawSignature(page);
  await expect(pad).toHaveAttribute("data-signed", "true");
  await page.getByRole("button", { name: "Aceptar presupuesto" }).click();
  await expect(page.getByRole("status")).toContainText("quedó aceptado y firmado");

  // Al volver: la constancia con la firma, y el documento ya la incluye
  await page.reload();
  const acc = page.getByTestId("quote-acceptance");
  await expect(acc).toContainText("Marta Gómez");
  await expect(acc.getByTestId("signature-view")).toBeVisible();
  await expect(page.frameLocator(`iframe[title="Presupuesto ${number}"]`).getByText("Aceptado electrónicamente")).toBeVisible();
  const pdf = await page.request.get(`/p/${token}/pdf`);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toContain("application/pdf");
  expect(pdf.headers()["content-disposition"]).toContain(`${number}-aceptado.pdf`);
  await settleAnimations(page);
  await expectNoHorizontalScroll(page);
  await shot(page, "presupuesto-aceptado-cliente", info.project.name);

  // Luciano: la ficha muestra quién, cuándo, desde dónde y que el documento no cambió
  await login(page);
  await page.goto(`/presupuestos/${quoteId}`);
  const card = page.getByTestId("quote-acceptance");
  await expect(card).toContainText("Marta Gómez");
  await expect(card).toContainText("v1");
  await expect(card.getByTestId("acceptance-intact")).toContainText("coincide con lo aceptado");
  await expect(card.getByTestId("signature-view")).toBeVisible();
  const internal = await page.request.get(`/api/presupuestos/${quoteId}/pdf`);
  expect(internal.status()).toBe(200);
  expect(internal.headers()["content-disposition"]).toContain("-aceptado.pdf");
  await settleAnimations(page);
  await expectNoHorizontalScroll(page);
  await expectAccessible(page, { exclude: ["iframe"] });
  await shot(page, "presupuesto-aceptado", info.project.name);
});
