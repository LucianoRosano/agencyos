import {
  addDays,
  assertCan,
  type BoardItem,
  type Ctx,
  CURRENCY_NAMES,
  can,
  carryView,
  changesOf,
  DOLLAR_INFO,
  DOLLAR_KEYS,
  type DollarKey,
  dollarVsInflation,
  type FxContext,
  type FxExposure,
  type FxPoint,
  fxAdvice,
  fxScenario,
  gapPct,
  hasExposure,
  impactTagsOf,
  KEY_CURRENCIES,
  pctChange,
  type Quote,
  realLevel,
  spreadPct,
  todayAR,
  valueAt,
  whatsHappening,
} from "@agencyos/core";
import { schema } from "@agencyos/db";
import { and, asc, desc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { getDb, scoped } from "../shared/db";
import { FX_OTHER } from "./service";

const R = schema.fxRate;
const E = schema.econSeries;
const n = (v: string | null | undefined) => (v === null || v === undefined || v === "" ? null : Number(v));

type RateRow = { day: string; source: string; buy: string | null; sell: string | null; quotedAt: Date | null; fetchedAt: Date };

/** Valor de referencia de una fila: venta (o compra si no hay venta). */
const rateValue = (r: { buy: string | null; sell: string | null }) => n(r.sell) ?? n(r.buy);

function pointsOf(rows: RateRow[]): FxPoint[] {
  return rows.map((r) => ({ day: r.day, value: rateValue(r) ?? 0 })).filter((p) => p.value > 0);
}

async function rateRows(sources: readonly string[], since: string, until?: string) {
  return (await getDb()
    .select({ day: R.day, source: R.source, buy: R.buy, sell: R.sell, quotedAt: R.quotedAt, fetchedAt: R.fetchedAt })
    .from(R)
    .where(and(inArray(R.source, [...sources]), gte(R.day, since), until ? lte(R.day, until) : undefined))
    .orderBy(asc(R.day))) as RateRow[];
}

/** Último valor de cada mes de un dólar (para compararlo con la inflación desde 2017). */
async function monthEnds(source: string): Promise<FxPoint[]> {
  const rows = await getDb().execute<{ day: string; v: string | null }>(sql`
    select distinct on (to_char(${R.day}, 'YYYY-MM')) ${R.day}::text as day, coalesce(${R.sell}, ${R.buy})::text as v
    from ${R} where ${R.source} = ${source}
    order by to_char(${R.day}, 'YYYY-MM'), ${R.day} desc`);
  return rows.rows.map((r) => ({ day: String(r.day).slice(0, 10), value: Number(r.v ?? 0) })).filter((p) => p.value > 0);
}

async function series(name: string, since = "2000-01-01"): Promise<FxPoint[]> {
  const rows = await getDb()
    .select({ day: E.day, value: E.value })
    .from(E)
    .where(and(eq(E.series, name), gte(E.day, since)))
    .orderBy(asc(E.day));
  return rows.map((r) => ({ day: r.day, value: Number(r.value) }));
}

async function lastOf(name: string) {
  const [r] = await getDb().select({ day: E.day, value: E.value }).from(E).where(eq(E.series, name)).orderBy(desc(E.day)).limit(1);
  return r ? { day: r.day, value: Number(r.value) } : null;
}

export type DollarCard = BoardItem & {
  name: string;
  slug: string;
  day: string | null;
  spread: number | null;
  spark: number[];
  quotedAt: Date | null;
};

/** Todo lo de la pantalla principal: cada dólar, otras monedas, indicadores, qué pasa y qué conviene. */
export async function fxOverview(ctx: Ctx, today = todayAR()) {
  assertCan(ctx, "read", "fx");
  const rows = await rateRows([...DOLLAR_KEYS, ...FX_OTHER], addDays(today, -420), today);
  const by = new Map<string, RateRow[]>();
  for (const r of rows) by.set(r.source, [...(by.get(r.source) ?? []), r]);

  const oficialRows = by.get("oficial") ?? [];
  const oficialPts = pointsOf(oficialRows);
  const cards: DollarCard[] = DOLLAR_KEYS.map((key) => {
    const list = by.get(key) ?? [];
    const pts = pointsOf(list);
    const last = list[list.length - 1] ?? null;
    const now = last ? rateValue(last) : null;
    const refDay = last?.day ?? today;
    const of = valueAt(oficialPts, refDay)?.value ?? null;
    const of30 = valueAt(oficialPts, addDays(refDay, -30))?.value ?? null;
    const v30 = valueAt(pts, addDays(refDay, -30))?.value ?? null;
    return {
      key,
      name: DOLLAR_INFO[key].name,
      slug: DOLLAR_INFO[key].slug,
      buy: n(last?.buy),
      sell: now,
      day: last?.day ?? null,
      quotedAt: last?.quotedAt ?? null,
      changes: changesOf(pts, now, refDay),
      gap: key === "oficial" ? null : gapPct(now, of),
      gap30: key === "oficial" ? null : gapPct(v30, of30),
      spread: spreadPct(n(last?.buy), n(last?.sell)),
      spark: pts.slice(-90).map((p) => p.value),
    };
  });

  const others = FX_OTHER.map((code) => {
    const list = by.get(code) ?? [];
    const last = list[list.length - 1] ?? null;
    const pts = pointsOf(list);
    const now = last ? rateValue(last) : null;
    return {
      code: code.toUpperCase(),
      name: CURRENCY_NAMES[code.toUpperCase()] ?? code.toUpperCase(),
      buy: n(last?.buy),
      sell: n(last?.sell),
      day: last?.day ?? null,
      d30: now ? pctChange(valueAt(pts, addDays(last?.day ?? today, -30))?.value, now) : null,
    };
  }).filter((o) => o.day);

  const [inflation, riskNow, riskSeries, tnaRow, oficialMonthly] = await Promise.all([
    series("inflacion", "2015-01-01"),
    lastOf("riesgo_pais"),
    series("riesgo_pais", addDays(today, -60)),
    lastOf("plazo_fijo"),
    monthEnds("oficial"),
  ]);
  const risk30 = riskNow ? (valueAt(riskSeries, addDays(riskNow.day, -30))?.value ?? null) : null;
  const card = (k: DollarKey) => cards.find((c) => c.key === k);
  const oficialNow = card("oficial")?.sell ?? null;
  const mep = card("bolsa");
  const refNow = mep?.sell ?? oficialNow;
  const ref30 = mep?.sell
    ? (valueAt(pointsOf(by.get("bolsa") ?? []), addDays(mep.day ?? today, -30))?.value ?? null)
    : (valueAt(oficialPts, addDays(today, -30))?.value ?? null);
  const lastInflation = inflation[inflation.length - 1] ?? null;
  const vsInflation = dollarVsInflation(oficialMonthly, inflation, 12);
  const real = oficialNow ? realLevel(oficialMonthly, inflation, oficialNow, today) : null;
  const context: FxContext = { today, board: cards, inflation, riskNow: riskNow?.value ?? null, risk30, tna: tnaRow?.value ?? null, vsInflation, real };
  const quotes: Quote[] = cards.map((c) => ({ key: c.key, buy: c.buy, sell: c.sell }));
  const carry = carryView(tnaRow?.value ?? null, refNow, ref30, lastInflation?.value ?? null);
  const updatedAt = rows.reduce<Date | null>((a, r) => {
    const t = r.quotedAt ?? r.fetchedAt;
    return r.day === (card("oficial")?.day ?? today) && t && (!a || t > a) ? t : a;
  }, null);
  const inflation12 = inflation.slice(-12);
  return {
    today,
    empty: cards.every((c) => c.sell === null),
    cards,
    others,
    quotes,
    updatedAt,
    indicators: {
      lastInflation,
      inflation12: inflation12.length === 12 ? (inflation12.reduce((a, m) => a * (1 + m.value / 100), 1) - 1) * 100 : null,
      inflationSeries: inflation.slice(-13),
      risk: riskNow,
      risk30,
      tna: tnaRow,
    },
    vsInflation,
    real,
    carry,
    insights: whatsHappening(context),
    advice: fxAdvice(context, quotes, carry),
  };
}
export type FxOverview = Awaited<ReturnType<typeof fxOverview>>;

export const RANGE_DAYS = { "1m": 30, "3m": 90, "1a": 365, "5a": 1825, todo: 365 * 10 } as const;
export type FxRange = keyof typeof RANGE_DAYS;
export const isRange = (r: string | undefined): r is FxRange => !!r && r in RANGE_DAYS;

/** Ficha de un dólar: historia, máximos y mínimos, brecha con el oficial y nivel real. */
export async function dollarDetail(ctx: Ctx, key: DollarKey, range: FxRange = "1a", today = todayAR()) {
  assertCan(ctx, "read", "fx");
  const days = RANGE_DAYS[range];
  const since = addDays(today, -Math.max(days, 400));
  const rows = await rateRows(key === "oficial" ? ["oficial"] : [key, "oficial"], since, today);
  const own = rows.filter((r) => r.source === key);
  const pts = pointsOf(own);
  const oficial = pointsOf(rows.filter((r) => r.source === "oficial"));
  const last = own[own.length - 1] ?? null;
  const now = last ? rateValue(last) : null;
  const all = pts.filter((p) => p.day >= addDays(today, -days));
  // Para períodos largos, un punto cada tantos días (el gráfico no necesita miles de puntos).
  const step = Math.max(1, Math.ceil(all.length / 400));
  const visible = step === 1 ? all : all.filter((_, i) => i % step === 0 || i === all.length - 1);
  const values = all.map((p) => p.value);
  const max = values.length ? Math.max(...values) : null;
  const min = values.length ? Math.min(...values) : null;
  const maxDay = all.find((p) => p.value === max)?.day ?? null;
  const minDay = all.find((p) => p.value === min)?.day ?? null;
  const gapLine =
    key === "oficial"
      ? []
      : visible.map((p) => {
          const o = valueAt(oficial, p.day)?.value ?? null;
          return o ? (p.value / o - 1) * 100 : null;
        });
  const [inflation, monthly] = await Promise.all([series("inflacion", "2015-01-01"), monthEnds(key)]);
  return {
    info: DOLLAR_INFO[key],
    now,
    buy: n(last?.buy),
    sell: n(last?.sell),
    day: last?.day ?? null,
    spread: spreadPct(n(last?.buy), n(last?.sell)),
    changes: changesOf(pts, now, last?.day ?? today),
    gap: key === "oficial" ? null : gapPct(now, valueAt(oficial, last?.day ?? today)?.value),
    points: visible,
    gapLine,
    max: max === null ? null : { value: max, day: maxDay },
    min: min === null ? null : { value: min, day: minDay },
    avg: values.length ? values.reduce((a, v) => a + v, 0) / values.length : null,
    range,
    vsInflation: dollarVsInflation(monthly, inflation, 12),
    real: now ? realLevel(monthly, inflation, now, today) : null,
    firstDay: monthly[0]?.day ?? null,
  };
}

/** Monedas del mundo en pesos (al oficial, al MEP y al tarjeta) y contra el dólar. */
export async function worldCurrencies(ctx: Ctx, today = todayAR()) {
  assertCan(ctx, "read", "fx");
  const rows = await getDb()
    .select({ series: E.series, day: E.day, value: E.value })
    .from(E)
    .where(and(sql`${E.series} like 'usd:%'`, gte(E.day, addDays(today, -400))))
    .orderBy(asc(E.day));
  const by = new Map<string, FxPoint[]>();
  for (const r of rows) {
    const code = r.series.slice(4);
    by.set(code, [...(by.get(code) ?? []), { day: r.day, value: Number(r.value) }]);
  }
  const ov = await latestDollars(today);
  const bank = new Map(ov.others.map((o) => [o.code, o]));
  const list = [...by.entries()].map(([code, pts]) => {
    const last = pts[pts.length - 1] as FxPoint;
    const u30 = valueAt(pts, addDays(last.day, -30))?.value ?? null;
    const u365 = valueAt(pts, addDays(last.day, -365))?.value ?? null;
    const per = (ars: number | null) => (ars ? ars / last.value : null);
    return {
      code,
      name: CURRENCY_NAMES[code] ?? code,
      perUsd: last.value,
      day: last.day,
      /** Cuánto se fortaleció (+) o debilitó (−) contra el dólar. */
      vsUsd30: u30 ? (u30 / last.value - 1) * 100 : null,
      vsUsd365: u365 ? (u365 / last.value - 1) * 100 : null,
      arsOficial: per(ov.oficial),
      arsMep: per(ov.mep),
      arsTarjeta: per(ov.tarjeta),
      bank: bank.get(code) ?? null,
      spark: pts.slice(-90).map((p) => 1 / p.value),
    };
  });
  // Peso chileno y uruguayo: solo cotización de bancos (no los publica el BCE).
  for (const o of ov.others)
    if (!by.has(o.code) && o.sell)
      list.push({
        code: o.code,
        name: o.name,
        perUsd: ov.oficial ? ov.oficial / o.sell : 0,
        day: o.day ?? today,
        vsUsd30: null,
        vsUsd365: null,
        arsOficial: o.sell,
        arsMep: ov.mep && ov.oficial ? (o.sell * ov.mep) / ov.oficial : null,
        arsTarjeta: ov.tarjeta && ov.oficial ? (o.sell * ov.tarjeta) / ov.oficial : null,
        bank: o,
        spark: [],
      });
  const rank = (c: string) => {
    const i = KEY_CURRENCIES.indexOf(c);
    return i === -1 ? 100 : i;
  };
  list.sort((a, b) => rank(a.code) - rank(b.code) || a.name.localeCompare(b.name, "es"));
  return { list, dollars: ov, empty: !list.length };
}
export type WorldCurrency = Awaited<ReturnType<typeof worldCurrencies>>["list"][number];

/** Precio en pesos de una moneda del mundo, día por día (al oficial). */
export async function currencyHistory(ctx: Ctx, code: string, days = 365, today = todayAR()) {
  assertCan(ctx, "read", "fx");
  const since = addDays(today, -days);
  const [units, oficial] = await Promise.all([series(`usd:${code.toUpperCase()}`, since), rateRows(["oficial"], addDays(since, -10), today)]);
  const of = pointsOf(oficial);
  return units
    .map((u) => {
      const o = valueAt(of, u.day)?.value;
      return o ? { day: u.day, value: o / u.value } : null;
    })
    .filter((p): p is FxPoint => p !== null);
}

/** Últimas cotizaciones (para la calculadora, Hoy y el MCP). */
export async function latestDollars(today = todayAR()) {
  const rows = await getDb()
    .selectDistinctOn([R.source], { source: R.source, day: R.day, buy: R.buy, sell: R.sell, quotedAt: R.quotedAt })
    .from(R)
    .where(and(inArray(R.source, [...DOLLAR_KEYS, ...FX_OTHER]), lte(R.day, today)))
    .orderBy(R.source, desc(R.day));
  const get = (k: string) => rows.find((r) => r.source === k);
  const sell = (k: string) => {
    const r = get(k);
    return r ? rateValue(r) : null;
  };
  return {
    dollars: DOLLAR_KEYS.map((k) => ({ key: k, name: DOLLAR_INFO[k].name, buy: n(get(k)?.buy), sell: n(get(k)?.sell), day: get(k)?.day ?? null })).filter(
      (d) => d.day,
    ),
    others: FX_OTHER.map((c) => ({
      code: c.toUpperCase(),
      name: CURRENCY_NAMES[c.toUpperCase()] ?? c,
      buy: n(get(c)?.buy),
      sell: n(get(c)?.sell),
      day: get(c)?.day ?? null,
    })).filter((o) => o.day),
    oficial: sell("oficial"),
    mep: sell("bolsa"),
    tarjeta: sell("tarjeta"),
  };
}

/**
 * Tu exposición al dólar con tus datos: cuentas en dólares, inversiones, cobros y pagos pendientes en dólares,
 * gastos e ingresos en dólares por mes. Solo lo que tu rol puede ver.
 */
export async function fxExposure(ctx: Ctx, today = todayAR()) {
  assertCan(ctx, "read", "fx");
  const db = getDb();
  const ov = await latestDollars(today);
  const rate = ov.mep ?? ov.oficial ?? 0;
  const e: FxExposure & { subsUsd: number } = {
    savingsUsd: 0,
    investUsd: 0,
    receivableUsd: 0,
    payableUsd: 0,
    monthlyCostsUsd: 0,
    monthlyIncomeUsd: 0,
    subsUsd: 0,
    rate,
    rateLabel: ov.mep ? "MEP" : "oficial",
  };
  const sources: string[] = [];
  if (can(ctx, "read", "finance")) {
    const T = schema.transaction;
    const { listAccounts } = await import("../finance/queries");
    e.savingsUsd = (await listAccounts(ctx)).filter((a) => a.currency === "USD").reduce((acc, a) => acc + Number(a.balance), 0);
    const since = addDays(today, -90);
    const flows = await db
      .select({ kind: T.kind, total: sql<string>`coalesce(sum(${T.amount}), 0)::text` })
      .from(T)
      .where(and(scoped(T, ctx), eq(T.currency, "USD"), inArray(T.kind, ["income", "expense"]), gte(T.date, since), lte(T.date, today)))
      .groupBy(T.kind);
    const avgIncome = Number(flows.find((f) => f.kind === "income")?.total ?? 0) / 3;
    const avgCosts = Number(flows.find((f) => f.kind === "expense")?.total ?? 0) / 3;
    const S = schema.subscription;
    const [subs] = await db
      .select({
        total: sql<string>`coalesce(sum(case ${S.frequency} when 'weekly' then ${S.amount} * 52 / 12 when 'yearly' then ${S.amount} / 12 else ${S.amount} end / greatest(${S.intervalCount}, 1)), 0)::text`,
      })
      .from(S)
      .where(and(scoped(S, ctx), eq(S.status, "active"), eq(S.currency, "USD")));
    e.subsUsd = Number(subs?.total ?? 0);
    const RT = schema.retainer;
    const [ret] = await db
      .select({ total: sql<string>`coalesce(sum(${RT.amount}), 0)::text` })
      .from(RT)
      .where(and(scoped(RT, ctx), eq(RT.status, "active"), eq(RT.currency, "USD")));
    e.monthlyCostsUsd = Math.max(avgCosts, e.subsUsd);
    e.monthlyIncomeUsd = Math.max(avgIncome, Number(ret?.total ?? 0));
    const open = (t: typeof schema.receivable | typeof schema.payable) =>
      db
        .select({ total: sql<string>`coalesce(sum(${t.amount} - ${t.paidAmount}), 0)::text` })
        .from(t)
        .where(and(eq(t.workspaceId, ctx.workspaceId), isNull(t.deletedAt), eq(t.currency, "USD"), inArray(t.status, ["pending", "partial", "overdue"])));
    const [[rec], [pay]] = await Promise.all([open(schema.receivable), open(schema.payable)]);
    e.receivableUsd = Number(rec?.total ?? 0);
    e.payableUsd = Number(pay?.total ?? 0);
    sources.push("finanzas");
  }
  if (can(ctx, "read", "investment")) {
    const { investSnapshot } = await import("../invest/queries");
    const snap = await investSnapshot(ctx).catch(() => null);
    e.investUsd = Number(snap?.valueUsd ?? 0) || 0;
    sources.push("inversiones");
  }
  const scenarios = [-20, -10, 10, 20].map((p) => fxScenario(e, p));
  return { exposure: e, has: hasExposure(e) && rate > 0, scenarios, tags: [...impactTagsOf(e)], sources };
}
export type FxExposureView = Awaited<ReturnType<typeof fxExposure>>;

/** Alertas de divisas de la persona. */
export async function listFxAlerts(ctx: Ctx) {
  assertCan(ctx, "read", "fx");
  return getDb()
    .select()
    .from(schema.fxAlert)
    .where(and(scoped(schema.fxAlert, ctx), eq(schema.fxAlert.userId, ctx.userId ?? "")))
    .orderBy(desc(schema.fxAlert.createdAt));
}
export type FxAlertRow = Awaited<ReturnType<typeof listFxAlerts>>[number];

/** Resumen corto para Hoy y el MCP. */
export async function fxSnapshot(ctx: Ctx, today = todayAR()) {
  assertCan(ctx, "read", "fx");
  const ov = await fxOverview(ctx, today);
  if (ov.empty) return null;
  const pick = (k: DollarKey) => ov.cards.find((c) => c.key === k);
  return {
    cards: (["oficial", "bolsa", "blue", "tarjeta"] as const).map((k) => pick(k)).filter((c): c is DollarCard => !!c && c.sell !== null),
    headline: ov.insights[0] ?? null,
    best: ov.advice[0]?.points[0] ?? null,
  };
}

/** Para Hoy: liviano (sin historial largo). Oficial, MEP, blue y tarjeta con la variación contra el día anterior. */
export async function fxToday(ctx: Ctx, today = todayAR()) {
  if (!can(ctx, "read", "fx")) return null;
  const keys = ["oficial", "bolsa", "blue", "tarjeta"] as const;
  const rows = await rateRows(keys, addDays(today, -10), today);
  const items = keys
    .map((k) => {
      const list = rows.filter((r) => r.source === k);
      const last = list[list.length - 1];
      if (!last) return null;
      const now = rateValue(last);
      const prev = list.length > 1 ? rateValue(list[list.length - 2] as RateRow) : null;
      return { key: k, name: DOLLAR_INFO[k].name, slug: DOLLAR_INFO[k].slug, sell: now, d1: pctChange(prev, now), day: last.day };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);
  if (!items.length) return null;
  const of = items.find((i) => i.key === "oficial")?.sell ?? null;
  const mep = items.find((i) => i.key === "bolsa")?.sell ?? null;
  return { items, gap: gapPct(mep, of), day: items[0]?.day ?? today };
}
export type FxToday = NonNullable<Awaited<ReturnType<typeof fxToday>>>;
