import { expect, test } from "@playwright/test";
import { expectAccessible, expectNoHorizontalScroll, login, settleAnimations, shot } from "./helpers";

const KEYS = [
  "ventas",
  "compras",
  "presupuestos",
  "inversiones",
  "vida",
  "divisas",
  "mercado",
  "clientes",
  "proyectos",
  "tareas",
  "agenda",
  "tiempo",
  "repositorios",
  "objetivos",
  "conviene",
  "notas",
  "facultad",
];

test("informes: elegir período y bajar el PDF de cada área @visual", async ({ page }, info) => {
  test.setTimeout(240_000);
  await login(page);
  await page.goto("/informes");
  await expect(page.getByRole("heading", { name: "Informes", level: 1 })).toBeVisible();
  await page.getByRole("link", { name: "Este año" }).click();
  await expect(page).toHaveURL(/periodo=anio/);
  await expect(page.getByText(/Año \d{4}/).first()).toBeVisible();
  await settleAnimations(page);
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await shot(page, "informes", info.project.name);

  // Solo un proyecto descarga todos (los PDF no dependen del tema ni del tamaño de pantalla).
  if (info.project.name !== "desktop-1440-dark") return;
  for (const k of KEYS) {
    const res = await page.request.get(`/informes/${k}/pdf?periodo=anio`);
    expect(res.status(), k).toBe(200);
    expect(res.headers()["content-type"], k).toBe("application/pdf");
    expect(res.headers()["content-disposition"], k).toContain("attachment");
    expect((await res.body()).subarray(0, 4).toString(), k).toBe("%PDF");
  }
  const inline = await page.request.get("/informes/agenda/pdf?ver=1");
  expect(inline.headers()["content-disposition"]).toContain("inline");
  expect((await page.request.get("/informes/no-existe/pdf")).status()).toBe(404);
});
