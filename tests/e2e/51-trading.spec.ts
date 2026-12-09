import { expect, type Page, test } from "@playwright/test";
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

/**
 * Trading de cero con dos series de PRUEBA cargadas como «CSV importado» (paseo aleatorio determinístico):
 * EURUSD de 1 hora y un futuro ES diario. Nunca se muestran como datos de un proveedor real.
 */
async function reset() {
  const [ws] = await q<{ id: string }>("select id from workspace order by created_at limit 1");
  const id = ws?.id as string;
  for (const t of [
    "trading_alert_hit",
    "trading_alert",
    "trading_order",
    "trading_trade",
    "trading_replay",
    "trading_account",
    "trading_backtest",
    "trading_competition",
    "trading_strategy_version",
    "trading_strategy",
    "trading_drawing",
    "trading_layout",
    "trading_indicator_template",
    "trading_watch_item",
    "trading_watchlist",
    "trading_risk",
  ])
    await q(`delete from ${t} where workspace_id = $1`, [id]);
  await q("delete from trading_bar where series_id in (select id from trading_series where workspace_id = $1)", [id]);
  await q("delete from trading_series where workspace_id = $1", [id]);
  const mk = async (
    symbol: string,
    label: string,
    kind: string,
    tf: string,
    stepMs: number,
    n: number,
    start: number,
    vol: number,
    contract: string | null,
  ) => {
    const [s] = await q<{ id: string }>(
      `insert into trading_series (id, workspace_id, key, provider, symbol, tf, kind, price_type, label, contract, delay)
       values (gen_random_uuid(), $1::uuid, $7::text, 'csv', $2::text, $3::text, $4::text, 'mid', $5::text, $6::text, 'Importado') returning id`,
      [id, symbol, tf, kind, label, contract, `${id}|csv|${symbol}|${tf}`],
    );
    const sid = s?.id as string;
    // Paseo aleatorio con semilla fija (seno + ruido pseudoaleatorio) para que las capturas sean estables.
    await q(
      `insert into trading_bar (series_id, ts, o, h, l, c, v)
       select $1, to_timestamp(($2::bigint - ($3::bigint - g) * $4::bigint) / 1000.0),
              p, p + $5::float * (0.6 + abs(sin(g * 1.3))), p - $5::float * (0.6 + abs(cos(g * 0.7))), p + $5::float * sin(g * 0.37), 1000 + 500 * abs(sin(g * 0.11))
       from (select g, $6::float + $5::float * 12 * sin(g / 40.0) + $5::float * 4 * sin(g / 7.0) + $5::float * 0.02 * g as p from generate_series(1, $3::int) g) x`,
      [sid, start, n, stepMs, vol, kind === "forex" ? 1.08 : 5800],
    );
    await q(
      `update trading_series set bar_count = (select count(*) from trading_bar where series_id = $1),
         first_ts = (select min(ts) from trading_bar where series_id = $1), last_ts = (select max(ts) from trading_bar where series_id = $1), fetched_at = now()
       where id = $1`,
      [sid],
    );
    return sid;
  };
  const hour = 3_600_000;
  const lastHour = Math.floor(Date.now() / hour) * hour - 24 * hour;
  const lastDay = Date.UTC(2026, 10, 30);
  const fx = await mk("EURUSD", "EUR/USD (prueba)", "forex", "1h", hour, 1500, lastHour, 0.0009, null);
  const es = await mk("ES", "E-mini S&P 500 (prueba)", "future", "1D", 86_400_000, 700, lastDay, 8, "ESZ6");
  return { ws: id, fx, es };
}

async function check(page: Page, name: string, project: string) {
  await settleAnimations(page);
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await shot(page, name, project);
}

test("trading: terminal con velas importadas, indicadores, dibujos persistentes y espacios @visual", async ({ page }, info) => {
  test.setTimeout(240_000);
  await login(page);
  const { fx } = await reset();
  const main = page.locator("main");

  await page.goto(`/trading/terminal?k=csv:${fx}&tf=1h`);
  await expect(page.getByRole("heading", { name: "Terminal", level: 1 })).toBeVisible();
  const chart = main.getByRole("group", { name: /Gráfico de EUR\/USD \(prueba\) en 1 h:/ });
  await expect(chart).toBeVisible();
  await expect(chart.locator("canvas").first()).toBeVisible();
  // La procedencia siempre a la vista.
  await expect(main.getByText("Importado por vos (CSV)").first()).toBeVisible();
  // Una temporalidad que no se puede armar desde 1 hora aparece deshabilitada (no se inventan velas).
  await expect(main.locator("#tf-0 option[value='1m']")).toHaveAttribute("disabled", "");
  await expect(main.locator("#tf-0 option[value='4h']")).not.toHaveAttribute("disabled");

  // 4 horas armadas desde 1 hora
  await main.locator("#tf-0").selectOption("4h");
  await expect(main.getByText("armado desde velas de 1 h")).toBeVisible();

  // Dibujo: línea horizontal en el medio del gráfico, queda guardada
  await main.locator("#tool").selectOption("horizontal");
  const chart4h = main.getByRole("group", { name: /Gráfico de EUR\/USD \(prueba\) en 4 h:/ });
  await chart4h.scrollIntoViewIfNeeded();
  const box = await chart4h.boundingBox();
  if (!box) throw new Error("sin gráfico");
  await page.mouse.click(box.x + box.width * 0.4, box.y + box.height * 0.4);
  await expect.poll(async () => (await q("select count(*)::int as n from trading_drawing where kind = 'horizontal'"))[0]?.n).toBe(1);
  await check(page, "trading-terminal", info.project.name);

  // Al volver a abrir, el dibujo sigue
  await page.reload();
  await page.getByRole("tab", { name: "Dibujos" }).click();
  await expect(main.getByRole("button", { name: "Línea horizontal" })).toBeVisible();
});
