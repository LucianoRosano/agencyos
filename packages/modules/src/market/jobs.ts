import { addDays, type DailyPoint, type InvestKind, SIGNAL_LABEL, type SignalLevel, todayAR, US_POPULAR, US_SECTOR_ETFS } from "@agencyos/core";
import { schema } from "@agencyos/db";
import { and, count, desc, eq, inArray, isNull, lt, ne, sql } from "drizzle-orm";
import { ownerIds } from "../invest/alerts";
import { fetchHistory } from "../invest/market-data";
import { notify } from "../notifications/notify";
import { getDb } from "../shared/db";
import {
  disabled,
  fetchArBars,
  fetchCoinBars,
  fetchCryptoFng,
  fetchCryptoGlobal,
  fetchLivePanel,
  fetchUsBars,
  fetchYahooBars,
  fetchYahooQuotes,
  pool,
} from "./data";
import { AR_SYMBOLS, COINS, IDX, loadAssetPrices, loadBars, loadFxSeries, marketSymbolOf, signalsFor, US_ETF_SYMBOLS, US_STOCK_SYMBOLS } from "./series";

type Bar = DailyPoint;

const num = (n: number) => {
  const s = n.toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
  return s === "" ? "0" : s;
};

/** Guarda barras (pisa el cierre si ya estaba). */
export async function upsertBars(symbol: string, bars: Bar[]) {
  if (!bars.length) return 0;
  const db = getDb();
  for (let i = 0; i < bars.length; i += 500) {
    const chunk = bars.slice(i, i + 500);
    await db
      .insert(schema.marketBar)
      .values(chunk.map((b) => ({ symbol, day: b.day, close: num(b.close), volume: b.volume == null ? null : b.volume.toFixed(2) })))
      .onConflictDoUpdate({
        target: [schema.marketBar.symbol, schema.marketBar.day],
        set: { close: sql`excluded.close`, volume: sql`excluded.volume`, fetchedAt: sql`now()` },
      });
  }
  return bars.length;
}

async function upsertEcon(series: string, points: Bar[]) {
  if (!points.length) return;
  await getDb()
    .insert(schema.econSeries)
    .values(points.map((p) => ({ series, day: p.day, value: num(p.close) })))
    .onConflictDoUpdate({ target: [schema.econSeries.series, schema.econSeries.day], set: { value: sql`excluded.value`, fetchedAt: sql`now()` } });
}

/** Activos de todas las carteras (sin papelera) con el símbolo de mercado que los sigue. */
async function trackedAssets() {
  const rows = await getDb().select().from(schema.investAsset).where(isNull(schema.investAsset.deletedAt));
  return rows.map((a) => ({ a, symbol: marketSymbolOf(a) }));
}

/** Símbolos extra de las carteras (acciones que no están en el universo fijo), hasta 80. */
function extraSymbols(tracked: { symbol: string }[]) {
  const fixed = new Set([...AR_SYMBOLS, ...US_STOCK_SYMBOLS, ...US_ETF_SYMBOLS]);
  return [...new Set(tracked.map((t) => t.symbol).filter((s) => (s.startsWith("ar:") || s.startsWith("us:")) && !fixed.has(s)))].slice(0, 80);
}

/** Completa el historial de precios de los activos con pocos datos (para gráficos, análisis y el indicador). */
export async function backfillAssetHistory(opts: { fetchImpl?: typeof fetch; limit?: number } = {}) {
  if (disabled()) return { filled: 0, skipped: true };
  const db = getDb();
  const counts = await db
    .select({ id: schema.investAsset.id, n: count(schema.investPrice.id) })
    .from(schema.investAsset)
    .leftJoin(schema.investPrice, eq(schema.investPrice.assetId, schema.investAsset.id))
    .where(and(isNull(schema.investAsset.deletedAt), ne(schema.investAsset.priceSource, "manual")))
    .groupBy(schema.investAsset.id);
  const ids = counts
    .filter((c) => Number(c.n) < 60)
    .map((c) => c.id)
    .slice(0, opts.limit ?? 25);
  if (!ids.length) return { filled: 0, skipped: false };
  const assets = await db.select().from(schema.investAsset).where(inArray(schema.investAsset.id, ids));
  let filled = 0;
  for (const a of assets) {
    const hist = await fetchHistory({ ...a, kind: a.kind as InvestKind }, opts.fetchImpl ?? fetch).catch(() => null);
    if (!hist?.length) continue;
    for (let i = 0; i < hist.length; i += 500) {
      const chunk = hist.slice(i, i + 500);
      await db
        .insert(schema.investPrice)
        .values(chunk.map((p) => ({ workspaceId: a.workspaceId, assetId: a.id, day: p.day, price: num(p.close), source: "historial" })))
        .onConflictDoNothing();
    }
    filled++;
  }
  return { filled, skipped: false };
}

const trendGroup = (l: SignalLevel) => (l === "muy_alcista" || l === "alcista" ? 1 : l === "neutral" ? 0 : l === "sin_datos" ? null : -1);

/**
 * Calcula el indicador de todo el universo (y de los activos de cada cartera), lo guarda por día y avisa a cada dueño
 * cuando un activo que tiene o sigue cambia de tendencia (de alcista a neutral o bajista, o al revés).
 */
export async function storeSignalsAndNotify(opts: { today?: string } = {}) {
  const today = opts.today ?? todayAR();
  const since = addDays(today, -420);
  const db = getDb();
  const tracked = await trackedAssets();
  const universe = [...AR_SYMBOLS, ...US_STOCK_SYMBOLS, ...US_ETF_SYMBOLS, ...Object.keys(COINS), ...extraSymbols(tracked)];
  const assetOnly = tracked.filter((t) => t.symbol.startsWith("asset:"));
  const [bars, ccl] = await Promise.all([loadBars(universe, since), loadFxSeries("contadoconliqui", since)]);
  const extra = new Map<string, Bar[]>();
  const byWs = new Map<string, string[]>();
  for (const t of assetOnly) byWs.set(t.a.workspaceId, [...(byWs.get(t.a.workspaceId) ?? []), t.a.id]);
  for (const [ws, ids] of byWs) for (const [id, b] of await loadAssetPrices(ws, ids, since)) extra.set(`asset:${id}`, b);

  const symbols = [...universe, ...assetOnly.map((t) => t.symbol)];
  const signals = signalsFor(symbols, bars, ccl, extra);
  let stored = 0;
  for (const [symbol, s] of signals) {
    if (!s.day || s.score === null) continue;
    await db
      .insert(schema.marketSignal)
      .values({ symbol, day: s.day, score: s.score.toFixed(1), level: s.level })
      .onConflictDoUpdate({
        target: [schema.marketSignal.symbol, schema.marketSignal.day],
        set: { score: s.score.toFixed(1), level: s.level, fetchedAt: sql`now()` },
      });
    stored++;
  }

  // Avisos: cambio de tendencia en lo que cada uno tiene o sigue.
  let notified = 0;
  for (const { a, symbol } of tracked) {
    const now = signals.get(symbol);
    if (!now?.day || now.score === null) continue;
    const [prev] = await db
      .select()
      .from(schema.marketSignal)
      .where(and(eq(schema.marketSignal.symbol, symbol), lt(schema.marketSignal.day, now.day)))
      .orderBy(desc(schema.marketSignal.day))
      .limit(1);
    if (!prev) continue;
    const before = trendGroup(prev.level as SignalLevel);
    const after = trendGroup(now.level);
    if (before === null || after === null || before === after) continue;
    const users = await ownerIds(a.workspaceId);
    if (!users.length) continue;
    const up = after > before;
    notified += await notify({
      workspaceId: a.workspaceId,
      userIds: users,
      type: "inversion.senal",
      title: `${a.symbol}: el indicador pasó de ${SIGNAL_LABEL[prev.level as SignalLevel].toLowerCase()} a ${SIGNAL_LABEL[now.level].toLowerCase()}`,
      body: `${now.summary} Puntaje ${Math.round(now.score)} de 100 (antes ${Math.round(Number(prev.score ?? 0))}). ${
        up ? "Mejoró la tendencia: si estaba en tu lista, puede ser momento de estudiarlo." : "Se debilitó: buen momento para revisar tu idea."
      } Es análisis técnico, no una recomendación.`,
      url: `/inversiones/mercado/${encodeURIComponent(symbol)}`,
      dedupeKey: `inv:signal:${a.id}:${now.day}`,
      priority: up ? "low" : "normal",
    });
  }
  return { stored, notified };
}

/**
 * Job diario: historial de todo el universo (≈ 2 años), VIX y tasa a 10 años, Bitcoin y Ether, miedo y codicia cripto
 * y el tamaño del mercado cripto. Después completa el historial de los activos con pocos datos y calcula las señales.
 */
export async function refreshMarketHistory(opts: { fetchImpl?: typeof fetch; today?: string; days?: number } = {}) {
  if (disabled()) return { symbols: 0, bars: 0, errors: [] as string[], skipped: true };
  const f = opts.fetchImpl ?? fetch;
  const today = opts.today ?? todayAR();
  const since = addDays(today, -(opts.days ?? 760));
  const keep = (b: Bar[]) => b.filter((p) => p.day >= since && p.day <= today);
  const errors: string[] = [];
  const tracked = await trackedAssets();
  const tasks: { symbol: string; load: () => Promise<Bar[]> }[] = [
    ...[...AR_SYMBOLS, ...extraSymbols(tracked).filter((s) => s.startsWith("ar:"))].map((symbol) => ({
      symbol,
      load: () => fetchArBars(symbol.slice(3), f),
    })),
    ...[...US_STOCK_SYMBOLS, ...US_ETF_SYMBOLS, ...extraSymbols(tracked).filter((s) => s.startsWith("us:"))].map((symbol) => ({
      symbol,
      // Si data912 no lo tiene (por ejemplo Berkshire), se prueba con Yahoo.
      load: () => fetchUsBars(symbol.slice(3), f).catch(() => fetchYahooBars(symbol.slice(3), "2y", f)),
    })),
    { symbol: IDX.VIX, load: () => fetchYahooBars("^VIX", "2y", f) },
    { symbol: IDX.TNX, load: () => fetchYahooBars("^TNX", "2y", f) },
    ...Object.entries(COINS).map(([symbol, id]) => ({ symbol, load: () => fetchCoinBars(id, f) })),
  ];
  let bars = 0;
  let symbols = 0;
  await pool(tasks, 4, async (t) => {
    try {
      const b = keep(await t.load());
      if (b.length) {
        bars += await upsertBars(t.symbol, b);
        symbols++;
      }
    } catch (e) {
      errors.push(`${t.symbol}: ${(e as Error).message}`);
    }
  });
  try {
    await upsertEcon("fng_cripto", await fetchCryptoFng(400, f));
  } catch (e) {
    errors.push(`miedo y codicia cripto: ${(e as Error).message}`);
  }
  try {
    const g = await fetchCryptoGlobal(f);
    if (g.capUsd) await upsertEcon("cripto_cap_mm", [{ day: today, close: g.capUsd / 1e9 }]);
    if (g.btcDominance) await upsertEcon("btc_dominancia", [{ day: today, close: g.btcDominance }]);
  } catch (e) {
    errors.push(`mercado cripto: ${(e as Error).message}`);
  }
  const backfill = await backfillAssetHistory({ fetchImpl: f });
  const signals = await storeSignalsAndNotify({ today });
  return { symbols, bars, errors, backfill, signals, skipped: false };
}

/** Durante la rueda (lunes a viernes): el precio de hoy de cada símbolo del universo y de las carteras. */
export async function refreshMarketLive(opts: { fetchImpl?: typeof fetch; now?: Date } = {}) {
  if (disabled()) return { updated: 0, errors: [] as string[], skipped: true };
  const f = opts.fetchImpl ?? fetch;
  const day = todayAR(opts.now ?? new Date());
  const dow = new Date(`${day}T12:00:00Z`).getUTCDay();
  if (dow === 0 || dow === 6) return { updated: 0, errors: [] as string[], skipped: true };
  const errors: string[] = [];
  const tracked = await trackedAssets();
  const extras = extraSymbols(tracked);
  const ar = [...AR_SYMBOLS, ...extras.filter((s) => s.startsWith("ar:"))];
  const etfs = new Set([...US_POPULAR.filter((x) => x.sector === "broad" || x.symbol === "GLD").map((x) => x.symbol), ...US_SECTOR_ETFS.map((x) => x.symbol)]);
  const usStocks = [...US_STOCK_SYMBOLS, ...extras.filter((s) => s.startsWith("us:"))].filter((s) => !etfs.has(s.slice(3)));
  const rows: { symbol: string; close: number }[] = [];
  const grab = async (label: string, fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (e) {
      errors.push(`${label}: ${(e as Error).message}`);
    }
  };
  await grab("BYMA", async () => {
    const live = await fetchLivePanel("arg_stocks", f);
    for (const s of ar) {
      const p = live.get(s.slice(3));
      if (p) rows.push({ symbol: s, close: p });
    }
  });
  const missingUs: string[] = [];
  await grab("EE. UU.", async () => {
    const live = await fetchLivePanel("usa_stocks", f);
    for (const s of usStocks) {
      const p = live.get(s.slice(3).replace("-", "."));
      if (p) rows.push({ symbol: s, close: p });
      else missingUs.push(s.slice(3));
    }
  });
  await grab("ETFs", async () => {
    const want = [...etfs, ...missingUs, "^VIX", "^TNX"];
    const q = await fetchYahooQuotes(want, f);
    for (const [sym, p] of q) rows.push({ symbol: sym === "^VIX" ? IDX.VIX : sym === "^TNX" ? IDX.TNX : `us:${sym}`, close: p });
  });
  // Feriados y antes de la apertura: el precio «en vivo» es el cierre anterior; no se guarda como día nuevo.
  const prev = rows.length
    ? await getDb()
        .selectDistinctOn([schema.marketBar.symbol], { symbol: schema.marketBar.symbol, close: schema.marketBar.close })
        .from(schema.marketBar)
        .where(and(inArray(schema.marketBar.symbol, [...new Set(rows.map((r) => r.symbol))]), lt(schema.marketBar.day, day)))
        .orderBy(schema.marketBar.symbol, desc(schema.marketBar.day))
    : [];
  const last = new Map(prev.map((p) => [p.symbol, Number(p.close)]));
  let updated = 0;
  for (const r of rows) {
    const before = last.get(r.symbol);
    if (before !== undefined && Math.abs(before - r.close) < 1e-9) continue;
    await upsertBars(r.symbol, [{ day, close: r.close }]);
    updated++;
  }
  return { updated, errors, skipped: false };
}
