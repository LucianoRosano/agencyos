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

const AR = "ALUA BBAR BMA BYMA CEPU COME CRES CVH EDN GGAL IRSA LOMA METR PAMP SUPV TECO2 TGNO4 TGSU2 TRAN TXAR VALO YPFD".split(" ");
const US =
  "AAPL MSFT NVDA GOOGL AMZN META TSLA MELI AMD NFLX KO WMT JPM BRK-B V XOM VIST JNJ PFE DIS BABA PBR VALE GLOB MSTR SPY QQQ DIA IWM EWZ GLD XLK XLF XLE XLV XLY XLP XLI XLB XLU XLRE XLC".split(
    " ",
  );
const hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 9973, 7);

/**
 * Mercado de PRUEBA (solo en la base e2e, que se recrea en cada corrida): ~16 meses de cierres con tendencias distintas
 * para el panel líder, las acciones de EE. UU., los sectores, VIX, Bitcoin y Ether; dólar CCL y MEP; miedo y codicia
 * cripto; inflación. Y una cartera chica (Coca-Cola, un CEDEAR de Microsoft y Galicia) con operaciones e historial.
 */
async function seed() {
  const [{ today } = { today: "" }] = await q<{ today: string }>(
    "select to_char((now() at time zone 'America/Argentina/Buenos_Aires')::date, 'YYYY-MM-DD') as today",
  );
  const rows = [
    ...AR.map((s) => [`ar:${s}`, 3000 + (hash(s) % 50) * 100, 0.0009 + ((hash(s) % 9) - 4) * 0.0004]),
    ...US.map((s) => [`us:${s}`, s === "SPY" ? 480 : 50 + (hash(s) % 40) * 10, ((hash(s) % 11) - 4) * 0.00035]),
    ["idx:VIX", 17, 0],
    ["idx:TNX", 4.2, 0],
    ["cg:BTC", 60000, 0.0006],
    ["cg:ETH", 3000, -0.0004],
  ] as [string, number, number][];
  const values = rows.map((_, i) => `($${i * 5 + 2}, $${i * 5 + 3}::float, $${i * 5 + 4}::float, $${i * 5 + 5}::float, $${i * 5 + 6}::float)`).join(",");
  const params = rows.flatMap(([sym, base, drift]) => [sym, base, drift, 9 + (hash(sym) % 40), (hash(sym) % 628) / 100]);
  await q(
    `insert into market_bar (symbol, day, close)
     select s.sym, d::date, round((s.base * exp(s.drift * (480 - ($1::date - d::date)) + 0.05 * sin((480 - ($1::date - d::date)) / s.per + s.ph) + 0.012 * sin(($1::date - d::date) * 1.7 + s.ph) + 0.008 * cos(($1::date - d::date) * 2.9)))::numeric, 4)
     from generate_series($1::date - 480, $1::date, interval '1 day') d, (values ${values}) s(sym, base, drift, per, ph)
     where extract(isodow from d) < 6 or s.sym like 'cg:%'
     on conflict (symbol, day) do update set close = excluded.close`,
    [today, ...params],
  );
  await q(
    `insert into fx_rate (day, source, buy, sell)
     select d::date, s.source, round((s.base * (1 - 0.0007 * ($1::date - d::date)))::numeric, 2), round((s.base * (1 - 0.0007 * ($1::date - d::date)))::numeric, 2)
     from generate_series($1::date - 480, $1::date, interval '1 day') d, (values ('contadoconliqui', 1220), ('bolsa', 1200)) s(source, base)
     on conflict (day, source) do update set buy = excluded.buy, sell = excluded.sell`,
    [today],
  );
  await q(
    `insert into econ_series (series, day, value)
     select 'fng_cripto', d::date, round((45 + 30 * sin(($1::date - d::date) / 20.0))::numeric, 0)
     from generate_series($1::date - 400, $1::date, interval '1 day') d
     on conflict (series, day) do update set value = excluded.value`,
    [today],
  );
  await q(
    `insert into econ_series (series, day, value) values ('cripto_cap_mm', $1, 3100), ('btc_dominancia', $1, 57.5)
     on conflict (series, day) do update set value = excluded.value`,
    [today],
  );
  await q(
    `insert into econ_series (series, day, value)
     select 'inflacion', (date_trunc('month', m) + interval '1 month - 1 day')::date, 2.5
     from generate_series('2017-01-01'::date, ($1::date - interval '1 month'), interval '1 month') m
     on conflict (series, day) do update set value = excluded.value`,
    [today],
  );

  const [ws] = await q<{ id: string }>("select id from workspace order by created_at limit 1");
  await q("delete from invest_asset where workspace_id = $1 and name like '%(mercado e2e)'", [ws?.id]);
  const assets: [string, string, string, string, string, number, string | null][] = [
    ["stock_us", "KO", "Coca-Cola (mercado e2e)", "USD", "usa", 60, "Dividendos que crecen"],
    ["cedear", "MSFT", "Microsoft (mercado e2e)", "ARS", "byma", 18000, null],
    ["stock_ar", "GGAL", "Galicia (mercado e2e)", "ARS", "byma", 4500, null],
  ];
  for (const [kind, symbol, name, currency, source, base, thesis] of assets) {
    const [a] = await q<{ id: string }>(
      `insert into invest_asset (id, workspace_id, kind, symbol, name, currency, price_source, price_key, last_price, last_price_at, thesis_md, broker)
       values (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $3, $7, now(), $8, 'IOL') returning id`,
      [ws?.id, kind, symbol, name, currency, source, base * 1.25, thesis],
    );
    await q(
      `insert into invest_price (id, workspace_id, asset_id, day, price, source)
       select gen_random_uuid(), $1, $2, d::date, round(($3 * (1 + 0.25 * (400 - ($4::date - d::date)) / 400.0) * (1 + 0.03 * sin(($4::date - d::date) / 9.0) + 0.01 * sin(($4::date - d::date) * 1.9)))::numeric, 4), 'historial'
       from generate_series($4::date - 400, $4::date, interval '1 day') d where extract(isodow from d) < 6
       on conflict do nothing`,
      [ws?.id, a?.id, base, today],
    );
    await q(
      `insert into invest_tx (id, workspace_id, asset_id, kind, date, quantity, price)
       values (gen_random_uuid(), $1, $2, 'buy', $3::date - 380, $4, $5), (gen_random_uuid(), $1, $2, 'buy', $3::date - 150, $4, $6)`,
      [ws?.id, a?.id, today, currency === "USD" ? 20 : 15, base, base * 1.1],
    );
  }
  await q(
    `insert into invest_tx (id, workspace_id, asset_id, kind, date, amount)
     select gen_random_uuid(), workspace_id, id, 'dividend', $2::date - 40, 9.2 from invest_asset where workspace_id = $1 and symbol = 'KO' and name like '%(mercado e2e)'`,
    [ws?.id, today],
  );
}

async function check(page: import("@playwright/test").Page, name: string, project: string) {
  await settleAnimations(page);
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await shot(page, name, project);
}

test("mercado: termómetro, indicador de acciones, ficha, análisis de la cartera y simulador @visual", async ({ page }, info) => {
  test.setTimeout(240_000);
  await login(page);
  await seed();
  const main = page.locator("main");

  // Mercado: termómetros, referencias y el indicador (con lo tuyo marcado)
  await page.goto("/inversiones/mercado");
  await expect(page.getByRole("heading", { name: "Mercado", level: 1 })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Termómetro: ¿miedo o codicia?" })).toBeVisible();
  await expect(main.getByText("EE. UU. (S&P 500)", { exact: true })).toBeVisible();
  await expect(main.getByRole("img", { name: /^Miedo y codicia cripto: \d+ de 100/ })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Indicador de acciones" })).toBeVisible();
  await main.getByRole("group", { name: "Filtrar el indicador" }).getByRole("link", { name: "Lo mío", exact: true }).click();
  await expect(page).toHaveURL(/m=mio/);
  await expect(main.getByText("Lo tenés").filter({ visible: true }).first()).toBeVisible();
  await main.getByRole("group", { name: "Ordenar por" }).getByRole("link", { name: "1 año", exact: true }).click();
  await expect(page).toHaveURL(/o=ano/);
  await check(page, "mercado", info.project.name);

  // Ficha del indicador: el porqué del puntaje, medias y contra el mercado
  await main.locator('a[href="/inversiones/mercado/us%3AKO"]:visible').first().click();
  await expect(page.getByRole("heading", { name: "KO · Coca-Cola", level: 1 })).toBeVisible();
  await expect(main.getByText("Por qué tiene este puntaje", { exact: true })).toBeVisible();
  await expect(main.getByText("Precio del último año con sus medias", { exact: true })).toBeVisible();
  await expect(main.getByRole("link", { name: "Lo tenés (KO)" })).toBeVisible();
  await check(page, "mercado-ficha", info.project.name);

  // Análisis: rendimiento real, contra el mercado, en pesos, salud, riesgo y exposición
  await page.goto("/inversiones/analisis");
  await expect(page.getByRole("heading", { name: "Análisis", level: 1 })).toBeVisible();
  await expect(main.getByText("Tu cartera contra el mercado (base 100)", { exact: true })).toBeVisible();
  await expect(main.getByText(/^Chequeo de salud: \d+ de 100/)).toBeVisible();
  await expect(main.getByText("¿Le ganaste a la inflación y al dólar?", { exact: true })).toBeVisible();
  await main.getByRole("group", { name: "Período" }).getByRole("link", { name: "Desde el inicio", exact: true }).click();
  await expect(page).toHaveURL(/p=todo/);
  await expect(main.getByText("Mes a mes", { exact: true })).toBeVisible();
  await check(page, "inversiones-analisis", info.project.name);

  // Simulador: meta y probabilidad de llegar
  await page.goto("/inversiones/simulador");
  await expect(page.getByRole("heading", { name: "Simulador", level: 1 })).toBeVisible();
  await main.getByLabel("Tu meta (US$, opcional)").fill("100.000");
  await main.getByLabel("Durante (años)").fill("15");
  await main.getByRole("button", { name: "Calcular" }).click();
  await expect(page).toHaveURL(/obj=100\.000/);
  await expect(main.getByText(/La chance de llegar a tu meta de US\$\s?100\.000 es de \d+ %/)).toBeVisible();
  await expect(main.getByText("Tu meta: US$ 100.000")).toBeVisible();
  await check(page, "inversiones-simulador", info.project.name);

  // Informe PDF del mercado y la cartera (con datos)
  const pdf = await page.request.get("/informes/mercado/pdf");
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect((await pdf.body()).byteLength).toBeGreaterThan(20_000);
});
