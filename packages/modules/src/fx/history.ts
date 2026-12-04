import { addDays, todayAR } from "@agencyos/core";
import { getDb, schema } from "@agencyos/db";
import { and, eq, gte, max, sql } from "drizzle-orm";
import { z } from "zod";
import { FX_SOURCES, type FxSource } from "./service";

/**
 * Historial para entender el dólar (gratis, sin cuenta, solo lectura):
 * - Cada dólar por día desde 2017: argentinadatos.com (cierre de cada día).
 * - Inflación mensual (INDEC), riesgo país y tasas de plazo fijo: argentinadatos.com.
 * - Monedas del mundo contra el dólar (euro, real, libra, yen…): Banco Central Europeo vía frankfurter.dev.
 * Se guarda en la base: la app funciona igual si una fuente no responde (muestra lo último que hay).
 */

const adBase = () => process.env.FX_HISTORY_URL ?? "https://api.argentinadatos.com";
const worldBase = () => process.env.FX_WORLD_URL ?? "https://api.frankfurter.dev";
const disabled = () => process.env.FX_DISABLED === "1";

/** Desde cuándo se guarda el historial de cada dólar (suficiente para comparar con años anteriores). */
export const FX_HISTORY_SINCE = "2017-01-01";
/** Monedas del mundo que se siguen (las que publica el Banco Central Europeo). */
export const WORLD_CURRENCIES = [
  "EUR",
  "BRL",
  "GBP",
  "JPY",
  "CHF",
  "CNY",
  "MXN",
  "CAD",
  "AUD",
  "NZD",
  "SEK",
  "NOK",
  "DKK",
  "PLN",
  "CZK",
  "HUF",
  "RON",
  "TRY",
  "ZAR",
  "INR",
  "KRW",
  "SGD",
  "HKD",
  "ILS",
  "THB",
  "MYR",
  "PHP",
  "IDR",
  "ISK",
] as const;

async function getJson(url: string, fetchImpl: typeof fetch, timeout = 25_000): Promise<unknown> {
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(timeout), headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`${new URL(url).host} respondió ${res.status}`);
  return res.json();
}

const dayRow = z.object({ fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), compra: z.number().nullable().optional(), venta: z.number().nullable().optional() });
const valueRow = z.object({ fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), valor: z.number() });

const chunks = <T>(arr: T[], n = 800) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));

/** Desde qué día vale la pena escribir: si ya hay historial, solo los últimos días (lo viejo no cambia). */
async function fxFrom(source: string) {
  const [r] = await getDb()
    .select({ last: max(schema.fxRate.day), n: sql<number>`count(*)::int` })
    .from(schema.fxRate)
    .where(eq(schema.fxRate.source, source));
  return r?.last && r.n > 200 ? addDays(r.last, -10) : FX_HISTORY_SINCE;
}

async function seriesFrom(series: string, since: string) {
  const [r] = await getDb()
    .select({ last: max(schema.econSeries.day), n: sql<number>`count(*)::int` })
    .from(schema.econSeries)
    .where(eq(schema.econSeries.series, series));
  return r?.last && r.n > 12 ? addDays(r.last, -45) : since;
}

async function upsertSeries(raw: { series: string; day: string; value: string }[]) {
  // Sin repetidos (una misma fila dos veces en un insert rompe el upsert).
  const rows = [...new Map(raw.map((r) => [`${r.series}|${r.day}`, r])).values()];
  for (const part of chunks(rows)) {
    if (!part.length) continue;
    await getDb()
      .insert(schema.econSeries)
      .values(part.map((r) => ({ ...r, fetchedAt: new Date() })))
      .onConflictDoUpdate({
        target: [schema.econSeries.series, schema.econSeries.day],
        set: { value: sql`excluded.value`, fetchedAt: sql`excluded.fetched_at` },
      });
  }
  return rows.length;
}

/** Cierre de cada dólar por día (los días anteriores a hoy; el de hoy lo trae DolarAPI durante el día). */
export async function backfillDollars(fetchImpl: typeof fetch = fetch) {
  const today = todayAR();
  let saved = 0;
  const failed: string[] = [];
  for (const source of FX_SOURCES) {
    try {
      const rows = z.array(dayRow).parse(await getJson(`${adBase()}/v1/cotizaciones/dolares/${source}`, fetchImpl));
      const from = await fxFrom(source);
      const values = rows
        .filter((r) => r.fecha >= from && r.fecha < today && (r.venta ?? r.compra ?? 0) > 0)
        .map((r) => ({
          day: r.fecha,
          source: source as FxSource,
          buy: r.compra ? r.compra.toFixed(4) : null,
          sell: r.venta ? r.venta.toFixed(4) : null,
          quotedAt: null,
          fetchedAt: new Date(),
        }));
      for (const part of chunks(values)) {
        await getDb()
          .insert(schema.fxRate)
          .values(part)
          .onConflictDoUpdate({ target: [schema.fxRate.day, schema.fxRate.source], set: { buy: sql`excluded.buy`, sell: sql`excluded.sell` } });
      }
      saved += values.length;
    } catch {
      failed.push(source);
    }
  }
  return { saved, failed };
}

/** Inflación mensual, riesgo país y la tasa de plazo fijo de hoy (mediana de los bancos que publican la tasa para clientes). */
export async function backfillEconomy(fetchImpl: typeof fetch = fetch) {
  const today = todayAR();
  let saved = 0;
  const failed: string[] = [];
  try {
    const rows = z.array(valueRow).parse(await getJson(`${adBase()}/v1/finanzas/indices/inflacion`, fetchImpl));
    const from = await seriesFrom("inflacion", "2015-01-01");
    saved += await upsertSeries(rows.filter((r) => r.fecha >= from).map((r) => ({ series: "inflacion", day: r.fecha, value: r.valor.toFixed(6) })));
  } catch {
    failed.push("inflacion");
  }
  try {
    const rows = z.array(valueRow).parse(await getJson(`${adBase()}/v1/finanzas/indices/riesgo-pais`, fetchImpl));
    const from = await seriesFrom("riesgo_pais", "2018-01-01");
    saved += await upsertSeries(rows.filter((r) => r.fecha >= from).map((r) => ({ series: "riesgo_pais", day: r.fecha, value: r.valor.toFixed(6) })));
  } catch {
    failed.push("riesgo_pais");
  }
  try {
    const rows = z
      .array(z.object({ entidad: z.string(), tnaClientes: z.number().nullable().optional() }).passthrough())
      .parse(await getJson(`${adBase()}/v1/finanzas/tasas/plazoFijo`, fetchImpl));
    const rates = rows
      .map((r) => r.tnaClientes ?? 0)
      .filter((v) => v > 0 && v < 3)
      .sort((a, b) => a - b);
    if (rates.length) {
      const mid = rates[Math.floor(rates.length / 2)] ?? 0;
      saved += await upsertSeries([{ series: "plazo_fijo", day: today, value: (mid * 100).toFixed(6) }]);
    }
  } catch {
    failed.push("plazo_fijo");
  }
  return { saved, failed };
}

const worldRates = z.object({ rates: z.record(z.string(), z.record(z.string(), z.number())) });
const worldLatest = z.object({ date: z.string(), rates: z.record(z.string(), z.number()) });

/** Monedas del mundo contra el dólar: el último año por día hábil (la primera vez) y después lo nuevo. */
export async function backfillWorld(fetchImpl: typeof fetch = fetch) {
  const today = todayAR();
  const symbols = WORLD_CURRENCIES.join(",");
  const [r] = await getDb()
    .select({ last: max(schema.econSeries.day) })
    .from(schema.econSeries)
    .where(and(eq(schema.econSeries.series, "usd:EUR"), gte(schema.econSeries.day, addDays(today, -400))));
  const from = r?.last ? addDays(r.last, -7) : addDays(today, -400);
  try {
    const body = worldRates.parse(await getJson(`${worldBase()}/v1/${from}..?base=USD&symbols=${symbols}`, fetchImpl));
    const rows = Object.entries(body.rates).flatMap(([day, rates]) =>
      Object.entries(rates)
        .filter(([, v]) => v > 0)
        .map(([code, v]) => ({ series: `usd:${code}`, day, value: v.toFixed(6) })),
    );
    return { saved: await upsertSeries(rows), failed: [] as string[] };
  } catch {
    // Si el historial falla, al menos el último valor.
    try {
      const body = worldLatest.parse(await getJson(`${worldBase()}/v1/latest?base=USD&symbols=${symbols}`, fetchImpl));
      const rows = Object.entries(body.rates)
        .filter(([, v]) => v > 0)
        .map(([code, v]) => ({ series: `usd:${code}`, day: body.date, value: v.toFixed(6) }));
      return { saved: await upsertSeries(rows), failed: ["historial"] };
    } catch {
      return { saved: 0, failed: ["mundo"] };
    }
  }
}

/** Todo junto (worker, una vez por día y al arrancar si falta historial). */
export async function refreshFxHistory(fetchImpl: typeof fetch = fetch) {
  if (disabled()) return { skipped: true };
  const dollars = await backfillDollars(fetchImpl);
  const economy = await backfillEconomy(fetchImpl);
  const world = await backfillWorld(fetchImpl);
  return { skipped: false, dollars, economy, world };
}
