import { type Ctx, validation } from "@agencyos/core";
import { type Candle, qualityIssues, resample, TF_LABEL, TF_MS, type TfKey, tfApproxMs } from "@agencyos/core/trading/candles";
import { CATALOG_BY_KEY, type CatalogItem, MACRO_SERIES, sourceTfFor, tfsFor } from "@agencyos/core/trading/catalog";
import { FX_PAIRS } from "@agencyos/core/trading/instruments";
import { schema } from "@agencyos/db";
import { and, asc, desc, eq, gte, isNull, lte, sql } from "drizzle-orm";
import { getDb } from "../shared/db";
import {
  classifyNews,
  crossRate,
  fetchBinanceKlines,
  fetchCot,
  fetchEcbRates,
  fetchFeed,
  fetchFredSeries,
  NEWS_FEEDS,
  ProviderError,
  providersDisabled,
} from "./providers";

/**
 * Capa de datos de trading: una sola puerta para pedir velas de cualquier activo (con su procedencia), traer lo nuevo
 * del proveedor cuando hace falta y controlar la calidad. Todos los módulos (terminal, mapa, estrategias, replay) usan esto.
 */

export type SeriesRow = typeof schema.tradingSeries.$inferSelect;

export type InstrumentMeta = {
  key: string;
  label: string;
  provider: CatalogItem["provider"];
  kind: CatalogItem["kind"];
  priceType: CatalogItem["priceType"];
  delay: string;
  quote: string;
  decimals: number;
  hasVolume: boolean;
  hasBuyVolume: boolean;
  hasRange: boolean;
  tfs: TfKey[];
  license: string;
  group: string;
  /** Serie importada: el id y el workspace. */
  seriesId?: string;
  /** Contrato o raíz de futuro declarado al importar (para el valor del punto). */
  contract?: string | null;
};

export type CandlesResult = {
  meta: InstrumentMeta;
  tf: TfKey;
  sourceTf: TfKey;
  candles: Candle[];
  /** Desde qué vela la última está en formación (no cerrada). */
  formingFrom: number | null;
  fetchedAt: string | null;
  lastTs: number | null;
  /** El último pedido al proveedor falló (se muestran los datos guardados). */
  error: string | null;
  /** Hace más de 3 velas que no hay datos nuevos (solo activos que operan todo el día). */
  stale: boolean;
  quality: Record<string, unknown> | null;
};

const scopeKey = (workspaceId: string | null) => workspaceId ?? "pub";
export const seriesKey = (workspaceId: string | null, provider: string, symbol: string, tf: TfKey) => `${scopeKey(workspaceId)}|${provider}|${symbol}|${tf}`;

/** Metadatos de un activo del catálogo o de una serie importada del workspace. */
export async function instrumentMeta(key: string, workspaceId: string | null): Promise<InstrumentMeta | null> {
  const item = CATALOG_BY_KEY.get(key);
  if (item) return { ...item, tfs: tfsFor(item) };
  if (key.startsWith("csv:") && workspaceId) {
    const id = key.slice(4);
    if (!/^[0-9a-f-]{36}$/.test(id)) return null;
    const [s] = await getDb()
      .select()
      .from(schema.tradingSeries)
      .where(and(eq(schema.tradingSeries.id, id), eq(schema.tradingSeries.workspaceId, workspaceId), isNull(schema.tradingSeries.deletedAt)));
    if (!s) return null;
    return csvMeta(s);
  }
  return null;
}

export function csvMeta(s: SeriesRow): InstrumentMeta {
  const tf = s.tf as TfKey;
  const q = s.quality as { hasVolume?: boolean; hasBuyVolume?: boolean } | null;
  return {
    key: `csv:${s.id}`,
    label: s.label,
    provider: "csv",
    kind: s.kind as InstrumentMeta["kind"],
    priceType: s.priceType as InstrumentMeta["priceType"],
    delay: "Lo que importaste (no se actualiza solo)",
    quote: "",
    decimals: 5,
    hasVolume: q?.hasVolume ?? false,
    hasBuyVolume: q?.hasBuyVolume ?? false,
    hasRange: true,
    tfs: tfsFor({ nativeTfs: [tf] }),
    license: "Archivo propio. Respetá la licencia de quien te dio los datos.",
    group: "Importados",
    seriesId: s.id,
    contract: s.contract,
  };
}

async function findSeries(key: string) {
  const [s] = await getDb().select().from(schema.tradingSeries).where(eq(schema.tradingSeries.key, key));
  return s ?? null;
}

async function ensurePublicSeries(item: CatalogItem, tf: TfKey): Promise<SeriesRow> {
  const key = seriesKey(null, item.provider, item.symbol, tf);
  const found = await findSeries(key);
  if (found) return found;
  await getDb()
    .insert(schema.tradingSeries)
    .values({
      workspaceId: null,
      key,
      provider: item.provider,
      symbol: item.symbol,
      tf,
      kind: item.kind,
      priceType: item.priceType,
      label: item.label,
      delay: item.delay,
    })
    .onConflictDoNothing();
  return (await findSeries(key)) as SeriesRow;
}

/** Guarda velas (pisa las que ya estaban: la última puede haber cambiado si estaba en formación). */
export async function upsertBars(seriesId: string, candles: Candle[]) {
  const db = getDb();
  for (let i = 0; i < candles.length; i += 1000) {
    const chunk = candles.slice(i, i + 1000);
    await db
      .insert(schema.tradingBar)
      .values(chunk.map((c) => ({ seriesId, ts: new Date(c.t), o: c.o, h: c.h, l: c.l, c: c.c, v: c.v, bv: c.bv ?? null })))
      .onConflictDoUpdate({
        target: [schema.tradingBar.seriesId, schema.tradingBar.ts],
        set: { o: sql`excluded.o`, h: sql`excluded.h`, l: sql`excluded.l`, c: sql`excluded.c`, v: sql`excluded.v`, bv: sql`excluded.bv` },
      });
  }
}

/** Recalcula cantidad, primera y última vela de una serie. */
export async function refreshSeriesStats(seriesId: string, patch: Partial<typeof schema.tradingSeries.$inferInsert> = {}) {
  const [st] = await getDb()
    .select({ n: sql<number>`count(*)::int`, first: sql<Date | null>`min(${schema.tradingBar.ts})`, last: sql<Date | null>`max(${schema.tradingBar.ts})` })
    .from(schema.tradingBar)
    .where(eq(schema.tradingBar.seriesId, seriesId));
  await getDb()
    .update(schema.tradingSeries)
    .set({ barCount: st?.n ?? 0, firstTs: st?.first ? new Date(st.first) : null, lastTs: st?.last ? new Date(st.last) : null, ...patch })
    .where(eq(schema.tradingSeries.id, seriesId));
}

const toCandle = (r: typeof schema.tradingBar.$inferSelect): Candle => ({ t: r.ts.getTime(), o: r.o, h: r.h, l: r.l, c: r.c, v: r.v, bv: r.bv });

/** Lee velas guardadas (las últimas `limit` hasta `until`, en orden). */
export async function readBars(seriesId: string, opts: { limit?: number; until?: number; from?: number } = {}): Promise<Candle[]> {
  const conds = [eq(schema.tradingBar.seriesId, seriesId)];
  if (opts.until != null) conds.push(lte(schema.tradingBar.ts, new Date(opts.until)));
  if (opts.from != null) conds.push(gte(schema.tradingBar.ts, new Date(opts.from)));
  if (opts.from != null && opts.limit == null) {
    const rows = await getDb()
      .select()
      .from(schema.tradingBar)
      .where(and(...conds))
      .orderBy(asc(schema.tradingBar.ts))
      .limit(200_000);
    return rows.map(toCandle);
  }
  const rows = await getDb()
    .select()
    .from(schema.tradingBar)
    .where(and(...conds))
    .orderBy(desc(schema.tradingBar.ts))
    .limit(opts.limit ?? 5000);
  return rows.reverse().map(toCandle);
}

// --- Sincronización con proveedores ---

const MIN_REFRESH_MS = 20_000;

/** Trae de Binance lo que falta (incremental). La primera vez trae las últimas `initial` velas (hasta 5000). */
export async function syncBinance(series: SeriesRow, opts: { initial?: number; force?: boolean } = {}, fetchImpl: typeof fetch = fetch) {
  const tf = series.tf as TfKey;
  const now = Date.now();
  if (!opts.force && series.fetchedAt && now - series.fetchedAt.getTime() < Math.min(MIN_REFRESH_MS, tfApproxMs(tf))) return { added: 0, skipped: true };
  try {
    let added = 0;
    if (series.lastTs) {
      let start = series.lastTs.getTime();
      for (let page = 0; page < 10; page++) {
        const { candles } = await fetchBinanceKlines(series.symbol, tf, { startTime: start, limit: 1000 }, fetchImpl);
        if (!candles.length) break;
        await upsertBars(series.id, candles);
        added += candles.length;
        const last = candles[candles.length - 1] as Candle;
        if (candles.length < 1000 || last.t <= start) break;
        start = last.t;
      }
    } else {
      const want = Math.min(opts.initial ?? 1500, 5000);
      let end: number | undefined;
      const all: Candle[] = [];
      while (all.length < want) {
        const { candles } = await fetchBinanceKlines(series.symbol, tf, { endTime: end, limit: Math.min(1000, want - all.length) }, fetchImpl);
        if (!candles.length) break;
        all.unshift(...candles);
        end = (candles[0] as Candle).t - 1;
        if (candles.length < 1000) break;
      }
      await upsertBars(series.id, all);
      added = all.length;
    }
    await refreshSeriesStats(series.id, { fetchedAt: new Date(), lastError: null });
    return { added, skipped: false };
  } catch (e) {
    await getDb()
      .update(schema.tradingSeries)
      .set({ lastError: (e as Error).message.slice(0, 300), fetchedAt: new Date() })
      .where(eq(schema.tradingSeries.id, series.id));
    if (e instanceof ProviderError) return { added: 0, skipped: false, error: e.message };
    throw e;
  }
}

/** Trae más historia hacia atrás (para pruebas largas). Hasta `pages` × 1000 velas por llamada. */
export async function backfillBinance(series: SeriesRow, pages = 5, fetchImpl: typeof fetch = fetch) {
  let end = series.firstTs ? series.firstTs.getTime() - 1 : undefined;
  let added = 0;
  for (let p = 0; p < pages; p++) {
    const { candles } = await fetchBinanceKlines(series.symbol, series.tf as TfKey, { endTime: end, limit: 1000 }, fetchImpl);
    if (!candles.length) break;
    await upsertBars(series.id, candles);
    added += candles.length;
    end = (candles[0] as Candle).t - 1;
    if (candles.length < 1000) break;
  }
  await refreshSeriesStats(series.id, { lastError: null });
  return added;
}

/** Tipos de referencia del BCE para los 20 pares (velas diarias con apertura = máximo = mínimo = cierre). */
export async function syncEcb(opts: { from?: string; force?: boolean } = {}, fetchImpl: typeof fetch = fetch) {
  const items = FX_PAIRS.map((p) => CATALOG_BY_KEY.get(`frankfurter:${p.symbol}`) as CatalogItem);
  const series = await Promise.all(items.map((it) => ensurePublicSeries(it, "1D")));
  const newest = series.reduce<number | null>((m, s) => (s.lastTs ? Math.max(m ?? 0, s.lastTs.getTime()) : m), null);
  const recent = series[0]?.fetchedAt && Date.now() - series[0].fetchedAt.getTime() < 3 * 3600_000;
  if (!opts.force && recent && newest) return { added: 0, skipped: true };
  const from = opts.from ?? (newest ? new Date(newest - 7 * 86_400_000).toISOString().slice(0, 10) : "2016-01-01");
  try {
    const rates = await fetchEcbRates(from, null, fetchImpl);
    let added = 0;
    for (const [i, p] of FX_PAIRS.entries()) {
      const s = series[i] as SeriesRow;
      const candles: Candle[] = [...rates.entries()].map(([day, r]) => {
        const v = crossRate(r, p.base, p.quote);
        return { t: Date.parse(`${day}T00:00:00Z`), o: v, h: v, l: v, c: v, v: null };
      });
      await upsertBars(s.id, candles);
      added += candles.length;
      await refreshSeriesStats(s.id, { fetchedAt: new Date(), lastError: null });
    }
    return { added, skipped: false };
  } catch (e) {
    const msg = (e as Error).message.slice(0, 300);
    for (const s of series) await getDb().update(schema.tradingSeries).set({ lastError: msg, fetchedAt: new Date() }).where(eq(schema.tradingSeries.id, s.id));
    if (e instanceof ProviderError) return { added: 0, skipped: false, error: msg };
    throw e;
  }
}

/** Series diarias de FRED que se muestran como gráfico (índices, tasas, energía). */
export async function syncFredChart(item: CatalogItem, opts: { force?: boolean } = {}, fetchImpl: typeof fetch = fetch) {
  const s = await ensurePublicSeries(item, "1D");
  if (!opts.force && s.fetchedAt && Date.now() - s.fetchedAt.getTime() < 6 * 3600_000) return { added: 0, skipped: true };
  try {
    const from = s.lastTs ? new Date(s.lastTs.getTime() - 14 * 86_400_000).toISOString().slice(0, 10) : "2010-01-01";
    const pts = await fetchFredSeries(item.symbol, from, fetchImpl);
    await upsertBars(
      s.id,
      pts.map((p) => ({ t: Date.parse(`${p.day}T00:00:00Z`), o: p.value, h: p.value, l: p.value, c: p.value, v: null })),
    );
    await refreshSeriesStats(s.id, { fetchedAt: new Date(), lastError: null });
    return { added: pts.length, skipped: false };
  } catch (e) {
    await getDb()
      .update(schema.tradingSeries)
      .set({ lastError: (e as Error).message.slice(0, 300), fetchedAt: new Date() })
      .where(eq(schema.tradingSeries.id, s.id));
    if (e instanceof ProviderError) return { added: 0, skipped: false, error: (e as Error).message };
    throw e;
  }
}

/** Datos macro de FRED (IPC, desempleo, NFP, tasas). */
export async function syncMacro(fetchImpl: typeof fetch = fetch) {
  const out: Record<string, number | string> = {};
  for (const m of MACRO_SERIES) {
    try {
      const pts = await fetchFredSeries(m.code, "2015-01-01", fetchImpl);
      for (let i = 0; i < pts.length; i += 1000) {
        await getDb()
          .insert(schema.tradingMacro)
          .values(pts.slice(i, i + 1000).map((p) => ({ seriesCode: m.code, day: p.day, value: p.value })))
          .onConflictDoUpdate({
            target: [schema.tradingMacro.seriesCode, schema.tradingMacro.day],
            set: { value: sql`excluded.value`, fetchedAt: sql`now()` },
          });
      }
      out[m.code] = pts.length;
    } catch (e) {
      if (!(e instanceof ProviderError)) throw e;
      out[m.code] = e.message;
    }
  }
  return out;
}

/** Códigos COT (CFTC, Legacy futuros) verificados en el informe. */
export const COT_MARKETS: { code: string; label: string; root: string }[] = [
  { code: "13874A", label: "E-mini S&P 500", root: "ES" },
  { code: "209742", label: "Nasdaq-100 (E-mini)", root: "NQ" },
  { code: "124603", label: "Dow Jones ($5)", root: "YM" },
  { code: "239742", label: "Russell 2000 (E-mini)", root: "RTY" },
  { code: "067651", label: "Petróleo WTI", root: "CL" },
  { code: "023651", label: "Gas natural", root: "NG" },
  { code: "088691", label: "Oro", root: "GC" },
  { code: "084691", label: "Plata", root: "SI" },
  { code: "002602", label: "Maíz", root: "ZC" },
  { code: "005602", label: "Soja", root: "ZS" },
  { code: "001602", label: "Trigo", root: "ZW" },
  { code: "043602", label: "Bono a 10 años", root: "ZN" },
  { code: "020601", label: "Bono a 30 años", root: "ZB" },
  { code: "099741", label: "Euro", root: "6E" },
  { code: "097741", label: "Yen", root: "6J" },
  { code: "096742", label: "Libra", root: "6B" },
  { code: "092741", label: "Franco suizo", root: "6S" },
  { code: "090741", label: "Dólar canadiense", root: "6C" },
  { code: "232741", label: "Dólar australiano", root: "6A" },
  { code: "112741", label: "Dólar neozelandés", root: "6N" },
  { code: "098662", label: "Índice del dólar (ICE)", root: "DX" },
  { code: "133741", label: "Bitcoin (CME)", root: "BTC" },
];

export async function syncCot(fetchImpl: typeof fetch = fetch) {
  const [last] = await getDb()
    .select({ d: sql<string | null>`max(${schema.tradingCot.reportDate})` })
    .from(schema.tradingCot);
  const from = last?.d ? new Date(Date.parse(`${last.d}T00:00:00Z`) - 21 * 86_400_000).toISOString().slice(0, 10) : "2018-01-01";
  try {
    const rows = await fetchCot(
      COT_MARKETS.map((m) => m.code),
      from,
      fetchImpl,
    );
    for (let i = 0; i < rows.length; i += 500) {
      await getDb()
        .insert(schema.tradingCot)
        .values(rows.slice(i, i + 500))
        .onConflictDoUpdate({
          target: [schema.tradingCot.code, schema.tradingCot.reportDate],
          set: {
            openInterest: sql`excluded.open_interest`,
            commLong: sql`excluded.comm_long`,
            commShort: sql`excluded.comm_short`,
            noncommLong: sql`excluded.noncomm_long`,
            noncommShort: sql`excluded.noncomm_short`,
            nonreptLong: sql`excluded.nonrept_long`,
            nonreptShort: sql`excluded.nonrept_short`,
            fetchedAt: sql`now()`,
          },
        });
    }
    return { rows: rows.length };
  } catch (e) {
    if (e instanceof ProviderError) return { rows: 0, error: e.message };
    throw e;
  }
}

export async function syncNews(fetchImpl: typeof fetch = fetch) {
  const out: Record<string, number | string> = {};
  for (const f of NEWS_FEEDS) {
    try {
      const items = await fetchFeed(f.url(), fetchImpl);
      if (items.length) {
        await getDb()
          .insert(schema.tradingNews)
          .values(
            items.map((it) => ({
              source: f.source,
              guid: it.guid,
              title: it.title,
              url: it.url,
              publishedAt: it.publishedAt,
              category: classifyNews(it.title),
            })),
          )
          .onConflictDoNothing();
      }
      out[f.source] = items.length;
    } catch (e) {
      if (!(e instanceof ProviderError)) throw e;
      out[f.source] = e.message;
    }
  }
  return out;
}

// --- Lectura única para todos los módulos ---

function freshnessLimit(meta: InstrumentMeta, tf: TfKey) {
  return meta.provider === "binance" ? 3 * tfApproxMs(tf) : null;
}

/**
 * Velas de un activo en la temporalidad pedida: arma desde la resolución real (sin inventar), trae lo nuevo del
 * proveedor si hace falta (`refresh`) y devuelve la procedencia. `until` corta en ese instante (para el repaso del pasado).
 */
export async function loadCandles(
  key: string,
  tf: TfKey,
  opts: { workspaceId: string | null; limit?: number; until?: number; from?: number; refresh?: boolean },
  fetchImpl: typeof fetch = fetch,
): Promise<CandlesResult> {
  const meta = await instrumentMeta(key, opts.workspaceId);
  if (!meta) throw validation("Ese activo no existe o no es tuyo.");
  const item = CATALOG_BY_KEY.get(key);
  const nativeTfs = item ? item.nativeTfs : ([meta.tfs[0]] as TfKey[]);
  const src = sourceTfFor({ nativeTfs }, tf);
  if (!src) throw validation(`${meta.label} no tiene datos de ${TF_LABEL[tf]}: la resolución real no alcanza y no se inventan velas.`);
  let series: SeriesRow | null;
  if (item) {
    series = await ensurePublicSeries(item, src);
    if (opts.refresh !== false && !providersDisabled()) {
      if (item.provider === "binance") await syncBinance(series, { initial: 1500 }, fetchImpl);
      else if (item.provider === "frankfurter") await syncEcb({}, fetchImpl);
      else if (item.provider === "fred") await syncFredChart(item, {}, fetchImpl);
      series = await findSeries(series.key);
    }
  } else {
    const [s] = await getDb()
      .select()
      .from(schema.tradingSeries)
      .where(eq(schema.tradingSeries.id, meta.seriesId as string));
    series = s ?? null;
  }
  if (!series) throw validation("No hay datos de ese activo.");
  const ratio = tf === src ? 1 : Math.max(1, Math.round(tfApproxMs(tf) / (TF_MS[src] ?? tfApproxMs(src))));
  const want = Math.min((opts.limit ?? 1500) * ratio + ratio, 200_000);
  const raw = await readBars(series.id, { limit: opts.from != null ? undefined : want, until: opts.until, from: opts.from });
  const candles = tf === src ? raw : resample(raw, src, tf);
  const now = Date.now();
  const last = candles[candles.length - 1];
  const tfMs = TF_MS[tf] ?? tfApproxMs(tf);
  // La última vela está en formación si su período todavía no terminó (y no estamos mirando el pasado).
  const formingFrom = opts.until == null && last && last.t + tfMs > now && meta.provider === "binance" ? last.t : null;
  const lim = freshnessLimit(meta, src);
  return {
    meta,
    tf,
    sourceTf: src,
    candles: opts.limit && candles.length > opts.limit ? candles.slice(-opts.limit) : candles,
    formingFrom,
    fetchedAt: series.fetchedAt?.toISOString() ?? null,
    lastTs: series.lastTs?.getTime() ?? null,
    error: series.lastError,
    stale: lim != null && series.lastTs != null && opts.until == null ? now - series.lastTs.getTime() > lim : false,
    quality: series.quality ?? null,
  };
}

/** Velas cerradas solamente (para pruebas, alertas y estadísticas: la vela en formación no cuenta). */
export const closedCandles = (r: Pick<CandlesResult, "candles" | "formingFrom">) =>
  r.formingFrom == null ? r.candles : r.candles.filter((c) => c.t < (r.formingFrom as number));

// --- Calidad ---

export async function checkSeriesQuality(series: SeriesRow) {
  const candles = await readBars(series.id, { limit: 20_000 });
  const continuous = series.provider === "binance";
  const issues = qualityIssues(candles, series.tf as TfKey, { continuous });
  const counts: Record<string, number> = {};
  for (const i of issues) counts[i.kind] = (counts[i.kind] ?? 0) + 1;
  const hasVolume = candles.some((c) => c.v != null && c.v > 0);
  const hasBuyVolume = candles.some((c) => c.bv != null);
  const quality = { checkedAt: new Date().toISOString(), bars: candles.length, counts, sample: issues.slice(-20), hasVolume, hasBuyVolume, continuous };
  await getDb().update(schema.tradingSeries).set({ quality }).where(eq(schema.tradingSeries.id, series.id));
  return quality;
}

/** Series visibles para el workspace: públicas + importadas propias. */
export async function listSeries(ctx: Pick<Ctx, "workspaceId">) {
  return getDb()
    .select()
    .from(schema.tradingSeries)
    .where(
      and(
        isNull(schema.tradingSeries.deletedAt),
        sql`(${schema.tradingSeries.workspaceId} is null or ${schema.tradingSeries.workspaceId} = ${ctx.workspaceId})`,
      ),
    )
    .orderBy(asc(schema.tradingSeries.label), asc(schema.tradingSeries.tf));
}
