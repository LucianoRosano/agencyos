import {
  analyzeStudy,
  assertCan,
  type Ctx,
  type DailyPoint,
  formatDate,
  formatPct,
  formatPrice,
  INVEST_KINDS,
  type InvestKind,
  LP,
  label,
  type NewsItem,
  notFound,
  type ReportDoc,
  type StudyResult,
  todayAR,
  validation,
} from "@agencyos/core";
import { schema } from "@agencyos/db";
import { and, asc, eq, gte, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, scoped } from "../shared/db";
import { reportBrand } from "../shared/report";
import { fetchCoinFacts, fetchHistory, fetchNews, fetchUsdHistory } from "./market-data";
import { defaultPriceSource, resolveCoinId } from "./prices";
import { getPortfolio } from "./queries";

/**
 * Estudiar un activo (lo tengas o no): historial, comparación con el mercado, efecto del dólar, noticias y, para cripto,
 * tamaño y máximo histórico; todo explicado en castellano por `analyzeStudy` (core). Solo lectura: no guarda nada.
 */

const STUDY_KINDS = ["crypto", "cedear", "stock_ar", "stock_us", "etf", "bond"] as const satisfies readonly InvestKind[];
export type StudyKind = (typeof STUDY_KINDS)[number];
export const STUDYABLE_KINDS: readonly InvestKind[] = STUDY_KINDS;

const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

export const studyInput = z
  .object({
    activo: z.preprocess(blank, z.string().uuid().optional()),
    tipo: z.preprocess(blank, z.enum(INVEST_KINDS).optional()),
    simbolo: z.preprocess(
      (v) => (typeof v === "string" ? v.trim().toUpperCase() || undefined : v),
      z
        .string()
        .max(20, "Hasta 20 caracteres")
        .regex(/^[A-Z0-9.-]+$/, "Solo letras, números, punto o guion (por ejemplo BTC, AAPL, GGAL, AL30)")
        .optional(),
    ),
    moneda: z.preprocess(blank, z.enum(["ARS", "USD"]).optional()),
  })
  .refine((v) => v.activo || (v.tipo && v.simbolo), { message: "Elegí un activo o escribí el tipo y el símbolo" });

/** Moneda en la que se estudia cada tipo si no se indica. */
export const defaultStudyCurrency = (kind: InvestKind): "ARS" | "USD" => (["cedear", "stock_ar", "bond"].includes(kind) ? "ARS" : "USD");

const SOURCE_LABEL: Record<string, string> = {
  coingecko: "CoinGecko",
  byma: "data912 (mercado argentino, con demora)",
  usa: "data912 (mercado de EE. UU., con demora)",
  manual: "tus precios cargados a mano",
  stored: "los precios guardados en AGENCYOS",
};

export type StudyView = {
  asset: {
    id: string | null;
    kind: InvestKind;
    symbol: string;
    name: string | null;
    currency: string;
    owned: boolean;
    watch: boolean;
    priceSource: string;
    priceKey: string | null;
  };
  study: StudyResult;
  series: DailyPoint[];
  news: NewsItem[];
  source: { label: string; url: string | null };
  benchLabel: string | null;
  /** Fuentes que no respondieron (para avisar sin cortar el estudio). */
  missing: string[];
  offline: boolean;
  today: string;
};

export async function studyAsset(ctx: Ctx, raw: unknown, opts: { fetchImpl?: typeof fetch; today?: string } = {}): Promise<StudyView> {
  assertCan(ctx, "read", "investment");
  const parsed = studyInput.safeParse(raw);
  if (!parsed.success) throw validation(parsed.error.issues[0]?.message ?? "Datos inválidos");
  const input = parsed.data;
  const f = opts.fetchImpl ?? fetch;
  const today = opts.today ?? todayAR();
  const db = getDb();

  // 1. ¿Es uno tuyo? (por id, o por tipo + símbolo + moneda)
  let row: typeof schema.investAsset.$inferSelect | undefined;
  if (input.activo) {
    [row] = await db
      .select()
      .from(schema.investAsset)
      .where(and(scoped(schema.investAsset, ctx), eq(schema.investAsset.id, input.activo)));
    if (!row) throw notFound("El activo");
  } else {
    const currency = input.moneda ?? defaultStudyCurrency(input.tipo as InvestKind);
    [row] = await db
      .select()
      .from(schema.investAsset)
      .where(
        and(
          scoped(schema.investAsset, ctx),
          eq(schema.investAsset.kind, input.tipo as string),
          sql`upper(${schema.investAsset.symbol}) = ${input.simbolo}`,
          eq(schema.investAsset.currency, currency),
        ),
      );
  }
  const kind = (row?.kind ?? input.tipo) as InvestKind;
  const symbol = (row?.symbol ?? input.simbolo ?? "").toUpperCase();
  const currency = row?.currency ?? input.moneda ?? defaultStudyCurrency(kind);
  const priceSource = row?.priceSource ?? defaultPriceSource(kind, currency);
  const priceKey = row?.priceKey ?? (priceSource === "coingecko" ? await resolveCoinId(symbol, f) : priceSource === "manual" ? null : symbol);

  // 2. Mercado de referencia y, para CEDEARs, la acción original
  let benchReq: { label: string; a: Parameters<typeof fetchHistory>[0] } | null = null;
  let underReq: { label: string; a: Parameters<typeof fetchHistory>[0] } | null = null;
  if (kind === "crypto") {
    if (symbol !== "BTC") benchReq = { label: "Bitcoin", a: { kind, priceSource: "coingecko", priceKey: "bitcoin", currency } };
    else if (currency === "USD") benchReq = { label: "el Nasdaq 100 (QQQ)", a: { kind: "etf", priceSource: "usa", priceKey: "QQQ", currency: "USD" } };
  } else if (priceSource === "usa") {
    benchReq =
      symbol === "SPY"
        ? { label: "el Nasdaq 100 (QQQ)", a: { kind: "etf", priceSource: "usa", priceKey: "QQQ", currency: "USD" } }
        : { label: "el S&P 500 (SPY)", a: { kind: "etf", priceSource: "usa", priceKey: "SPY", currency: "USD" } };
  } else if (priceSource === "byma" && (kind === "cedear" || kind === "etf" || kind === "stock_us")) {
    benchReq =
      symbol === "SPY"
        ? { label: "el Nasdaq 100 (CEDEAR QQQ)", a: { kind: "cedear", priceSource: "byma", priceKey: "QQQ", currency: "ARS" } }
        : { label: "el S&P 500 (CEDEAR SPY)", a: { kind: "cedear", priceSource: "byma", priceKey: "SPY", currency: "ARS" } };
    underReq = { label: symbol, a: { kind: "stock_us", priceSource: "usa", priceKey: priceKey ?? symbol, currency: "USD" } };
  }

  const coinPromise = kind === "crypto" && priceKey ? fetchCoinFacts(priceKey, f) : Promise.resolve(null);
  const [history, benchSeries, underSeries, usd, coin] = await Promise.all([
    fetchHistory({ kind, priceSource, priceKey, currency }, f),
    benchReq ? fetchHistory(benchReq.a, f) : Promise.resolve(null),
    underReq ? fetchHistory(underReq.a, f) : Promise.resolve(null),
    currency === "ARS" ? fetchUsdHistory("bolsa", f) : Promise.resolve(null),
    coinPromise,
  ]);

  // 3. Noticias (castellano y, si hay pocas, inglés)
  const name = row?.name ?? coin?.name ?? null;
  const subject = name && name.toUpperCase() !== symbol ? `"${name}"` : symbol;
  const esQuery = kind === "crypto" ? `${subject} cripto` : kind === "bond" ? `bono ${symbol}` : kind === "etf" ? `${subject} ETF` : `${subject} acciones`;
  const enQuery = kind === "crypto" ? `${subject} crypto` : kind === "bond" ? "" : `${subject} stock`;
  const newsEs = (await fetchNews(esQuery, "es", f)) ?? null;
  const newsEn = (newsEs?.length ?? 0) < 5 && enQuery && kind !== "stock_ar" ? await fetchNews(enQuery, "en", f) : null;
  const news = [...(newsEs ?? []), ...(newsEn ?? [])].sort((a, b) => (b.day ?? "").localeCompare(a.day ?? ""));

  // 4. Si la fuente no respondió (o el precio es manual), usar los precios guardados del activo
  let series = history ?? [];
  let usedSource = priceSource;
  if (series.length < 2 && row) {
    const stored = await db
      .select({ day: schema.investPrice.day, price: schema.investPrice.price })
      .from(schema.investPrice)
      .where(
        and(
          eq(schema.investPrice.assetId, row.id),
          eq(schema.investPrice.workspaceId, ctx.workspaceId),
          gte(schema.investPrice.day, sql`(${today}::date - 420)`),
        ),
      )
      .orderBy(asc(schema.investPrice.day));
    series = stored.map((p) => ({ day: p.day, close: Number(p.price) }));
    usedSource = "stored";
  }

  // 5. Tu posición y tu plan (si lo tenés)
  let position: Parameters<typeof analyzeStudy>[0]["position"] = null;
  if (row) {
    const pf = await getPortfolio(ctx, { today });
    const v = [...pf.holdings, ...pf.watch, ...pf.closed].find((h) => h.id === row?.id);
    const n = (x: string | null | undefined) => (x === null || x === undefined ? null : Number(x));
    position = {
      quantity: Number(v?.position.quantity ?? 0),
      avgCost: n(v?.position.avgCost),
      targetPrice: n(row.targetPrice),
      stopPrice: n(row.stopPrice),
      buyBelow: n(row.buyBelow),
      watch: row.watch,
      thesis: row.thesisMd,
      weight: v?.weight ?? null,
    };
  }

  const study = analyzeStudy({
    kind,
    symbol,
    name,
    currency,
    series,
    bench: benchReq && benchSeries ? { label: benchReq.label, series: benchSeries } : null,
    underlying: underReq && underSeries ? { label: `${underReq.label}`, series: underSeries } : null,
    usd,
    position,
    coin,
    news,
  });

  const missing: string[] = [];
  const offline = process.env.INVEST_PRICES_DISABLED === "1";
  if (!offline) {
    if (priceSource !== "manual" && !history) missing.push(`precios (${SOURCE_LABEL[priceSource] ?? priceSource})`);
    if (benchReq && !benchSeries) missing.push(`comparación con ${benchReq.label}`);
    if (currency === "ARS" && !usd) missing.push("dólar MEP");
    if (!newsEs) missing.push("noticias");
  }

  return {
    asset: {
      id: row?.id ?? null,
      kind,
      symbol,
      name,
      currency,
      owned: !!row && !row.watch,
      watch: row?.watch ?? false,
      priceSource,
      priceKey,
    },
    study,
    series,
    news: news.slice(0, 12),
    source: {
      label: SOURCE_LABEL[usedSource] ?? usedSource,
      url: priceSource === "coingecko" && priceKey && usedSource !== "stored" ? `https://www.coingecko.com/es/monedas/${encodeURIComponent(priceKey)}` : null,
    },
    benchLabel: benchReq && benchSeries ? benchReq.label : null,
    missing,
    offline,
    today,
  };
}

/** Informe para imprimir del estudio. */
export async function studyReportDoc(ctx: Ctx, raw: unknown, opts: { fetchImpl?: typeof fetch } = {}): Promise<ReportDoc> {
  const v = await studyAsset(ctx, raw, opts);
  const brand = await reportBrand(ctx);
  const s = v.study;
  const cur = v.asset.currency;
  const title = v.asset.name && v.asset.name.toUpperCase() !== v.asset.symbol ? `${v.asset.symbol} · ${v.asset.name}` : v.asset.symbol;
  const sections: ReportDoc["sections"] = [
    { title: "En una frase", blocks: [{ type: "note", text: s.headline }] },
    { title: "Qué está pasando", blocks: [{ type: "list", items: s.happening.map((t) => ({ title: t })), empty: "Faltan datos para describir el momento." }] },
    {
      title: "Cuánto se movió",
      blocks: [
        {
          type: "table",
          columns: [{ label: "Período" }, { label: "Variación", align: "r" }],
          rows: s.changes.map((c) => [c.label, formatPct(c.pct === null ? null : c.pct * 100, { sign: true })]),
        },
      ],
    },
    { title: "Por qué se mueve", blocks: [{ type: "list", items: s.why.map((t) => ({ title: t })), empty: "No hay con qué comparar todavía." }] },
  ];
  if (s.moves.length)
    sections.push({
      title: "Días de movimientos grandes",
      blocks: [
        {
          type: "list",
          items: s.moves.map((m) => ({
            title: `${formatDate(m.day)}: ${formatPct(m.pct * 100, { sign: true })}`,
            meta: m.note,
            body: m.news.map((n) => `${n.title}${n.source ? ` (${n.source})` : ""}`).join(" · ") || undefined,
          })),
        },
      ],
    });
  sections.push({
    title: "Los números y qué significan",
    blocks: [
      {
        type: "table",
        columns: [{ label: "Indicador" }, { label: "Valor", align: "r" }, { label: "Qué significa" }],
        rows: s.facts.map((x) => [x.label, x.value, x.meaning]),
      },
    ],
  });
  sections.push({
    title: "A favor y en contra",
    blocks: [
      { type: "subtitle", text: "A favor" },
      { type: "checklist", items: s.pros.map((t) => ({ title: t })), empty: "Nada destacable a favor." },
      { type: "subtitle", text: "En contra" },
      { type: "checklist", items: s.cons.map((t) => ({ title: t })), empty: "Nada destacable en contra." },
    ],
  });
  if (s.levels.length)
    sections.push({
      title: "Precios para mirar",
      blocks: [
        {
          type: "table",
          columns: [{ label: "Nivel" }, { label: "Precio", align: "r" }, { label: "Por qué" }],
          rows: s.levels.map((l) => [l.label, formatPrice(String(l.value), cur), l.text]),
        },
      ],
    });
  sections.push({ title: "¿Qué conviene?", blocks: [{ type: "list", items: s.advice.map((a) => ({ title: a.title, body: a.text })) }] });
  if (s.position.length) sections.push({ title: "Tu posición y tu plan", blocks: [{ type: "list", items: s.position.map((t) => ({ title: t })) }] });
  if (v.news.length)
    sections.push({
      title: "Noticias recientes",
      blocks: [
        {
          type: "list",
          items: v.news.slice(0, 10).map((n) => ({ title: n.title, meta: [n.source, n.day ? formatDate(n.day) : null].filter(Boolean).join(" · ") })),
        },
      ],
    });
  sections.push({ title: "Para aprender", pageBreak: true, blocks: [{ type: "list", items: s.glossary.map((g) => ({ title: g.term, body: g.text })) }] });
  sections.push({ title: "Mis notas", blocks: [{ type: "lines", count: 10 }] });
  return {
    brand,
    eyebrow: `Estudio · ${label(LP.investKind, v.asset.kind)}`,
    title,
    subtitle: s.from && s.to ? `Datos del ${formatDate(s.from)} al ${formatDate(s.to)} · fuente: ${v.source.label}` : undefined,
    generatedOn: v.today,
    facts: [
      { k: "Precio", v: s.last === null ? "—" : formatPrice(String(s.last), cur), big: true },
      { k: "Momento", v: s.mood.label, hl: true },
      ...(s.changes.find((c) => c.key === "d30")?.pct != null
        ? [{ k: "30 días", v: formatPct((s.changes.find((c) => c.key === "d30")?.pct as number) * 100, { sign: true }) }]
        : []),
    ],
    sections,
    closing: "Este estudio explica los números con datos públicos y puede tener demoras o errores. No es una recomendación de inversión: la decisión es tuya.",
    short: `Estudio ${v.asset.symbol}`,
  };
}

export const studyFileName = (symbol: string, today: string) => `estudio-${symbol.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${today}.pdf`;
