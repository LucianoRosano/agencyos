import { addDays, assertCan, type Ctx, formatDate, formatPct, formatPrice, LP, label, notFound, type ReportDoc, todayAR } from "@agencyos/core";
import { COMMITTEE_VERDICT_LABEL, type CommitteeInput, type CommitteeReport, MEMBER_LABEL, runCommittee, VOTE_LABEL } from "@agencyos/core/committee";
import { recordEvent } from "@agencyos/core/events";
import { schema } from "@agencyos/db";
import { and, desc, eq } from "drizzle-orm";
import { marketOverview } from "../market/queries";
import { loadFxSeries } from "../market/series";
import { getDb, scoped } from "../shared/db";
import { reportBrand } from "../shared/report";
import { fetchCoinFacts } from "./market-data";
import { getPlanning } from "./planning";
import { getPortfolio } from "./queries";
import { studyAsset } from "./study";

/**
 * Comité de inversión (docs/20 §4): junta el estudio del activo, el mercado, tu cartera y tus reglas, y le pide su voto
 * a seis miradas (core/committee). Guarda el informe para comparar después. Nunca compra ni vende.
 */

const AR_KINDS = new Set(["stock_ar", "bond"]);

export async function convokeCommittee(ctx: Ctx, raw: unknown, opts: { fetchImpl?: typeof fetch; today?: string; save?: boolean } = {}) {
  assertCan(ctx, "read", "investment");
  const today = opts.today ?? todayAR();
  const view = await studyAsset(ctx, raw, { fetchImpl: opts.fetchImpl, today });
  const { asset, study, series } = view;
  const [pf, planning, overview, coin, fx] = await Promise.all([
    getPortfolio(ctx, { today }),
    getPlanning(ctx),
    marketOverview(ctx, { today }).catch(() => null),
    asset.kind === "crypto" && asset.priceKey ? fetchCoinFacts(asset.priceKey, opts.fetchImpl ?? fetch).catch(() => null) : Promise.resolve(null),
    asset.currency === "ARS" ? loadFxSeries("bolsa", addDays(today, -45)).catch(() => []) : Promise.resolve([]),
  ]);

  const market = asset.kind === "crypto" ? "cripto" : AR_KINDS.has(asset.kind) ? "ar" : "us";
  const thermo = (() => {
    if (!overview) return null;
    if (market === "cripto")
      return overview.thermo.crypto ? { score: overview.thermo.crypto.value, reading: overview.thermo.crypto.label, market: "cripto" } : null;
    const t = market === "ar" ? overview.thermo.ar : overview.thermo.us;
    return { score: t.score, reading: t.reading, market: market === "ar" ? "Argentina" : "Wall Street" };
  })();
  const refKey = market === "cripto" ? "cg:BTC" : market === "ar" ? (overview?.cclOk ? "panel:usd" : "panel:ars") : "us:SPY";
  const ref = overview?.refs.find((r) => r?.key === refKey) ?? null;

  let mep30: number | null = null;
  if (fx.length > 20) {
    const last = fx.at(-1);
    const base = fx.find((b) => b.day >= addDays(last?.day ?? today, -30));
    if (last && base && base.close > 0) mep30 = last.close / base.close - 1;
  }

  const holding = pf.holdings.find((h) => h.id === asset.id);
  const kindRow = pf.allocation.find((r) => r.key === asset.kind);
  const support = study.levels.find((l) => l.key === "support")?.value ?? null;
  const input: CommitteeInput = {
    symbol: asset.symbol,
    name: asset.name,
    kind: asset.kind,
    currency: asset.currency,
    last: study.last,
    closes: series.map((p) => p.close),
    mood: study.mood.level,
    technical: { happening: study.happening, pros: study.pros, cons: study.cons },
    crypto: coin
      ? {
          rank: coin.rank,
          athDrawdown: coin.athChangePct === null ? null : coin.athChangePct / 100,
          supplyRatio: coin.circulating && coin.maxSupply ? coin.circulating / coin.maxSupply : null,
        }
      : null,
    thermo,
    benchTrend: ref ? { label: ref.label, d90: ref.m3 } : null,
    mep30,
    portfolio: {
      totalUsd: pf.totals.valueUsd,
      weight: holding?.weight ?? null,
      kindWeight: kindRow && pf.totals.valueUsd > 0 ? kindRow.pct : null,
      kindTarget: kindRow?.target ?? null,
      holdings: pf.holdings.length,
    },
    rules: { riskPct: planning.riskPct, maxPositionPct: planning.maxPositionPct },
    support,
  };
  const report = runCommittee(input);
  const extra = {
    kind: asset.kind,
    currency: asset.currency,
    assetId: asset.id,
    priceSource: view.source.label,
    from: study.from,
    to: study.to,
    missingSources: view.missing,
    offline: view.offline,
  };

  if (opts.save === false) return { id: null as string | null, report, extra, today };
  assertCan(ctx, "create", "investment");
  const row = await getDb().transaction(async (t) => {
    const [r] = await t
      .insert(schema.investCommittee)
      .values({
        workspaceId: ctx.workspaceId,
        symbol: asset.symbol,
        name: asset.name,
        verdict: report.verdict,
        score: report.score,
        report: { ...report, extra } as unknown as Record<string, unknown>,
      })
      .returning();
    if (!r) throw new Error("No se pudo guardar el informe del comité");
    await recordEvent(t, ctx, {
      type: "comite.reunion",
      entityType: "invest_committee",
      entityId: r.id,
      summary: `Comité sobre ${asset.symbol}: ${COMMITTEE_VERDICT_LABEL[report.verdict].toLowerCase()} (${report.score}/100)`,
    });
    return r;
  });
  return { id: row.id, report, extra, today };
}

export type CommitteeExtra = Awaited<ReturnType<typeof convokeCommittee>>["extra"];
export type StoredCommittee = { id: string; createdAt: Date; report: CommitteeReport & { extra?: CommitteeExtra } };

export async function listCommittees(ctx: Ctx, opts: { symbol?: string; limit?: number } = {}) {
  assertCan(ctx, "read", "investment");
  const C = schema.investCommittee;
  return getDb()
    .select({ id: C.id, symbol: C.symbol, name: C.name, verdict: C.verdict, score: C.score, createdAt: C.createdAt })
    .from(C)
    .where(and(scoped(C, ctx), opts.symbol ? eq(C.symbol, opts.symbol.toUpperCase()) : undefined))
    .orderBy(desc(C.createdAt))
    .limit(opts.limit ?? 30);
}

export async function getCommittee(ctx: Ctx, id: string): Promise<StoredCommittee | null> {
  assertCan(ctx, "read", "investment");
  const [r] = await getDb()
    .select()
    .from(schema.investCommittee)
    .where(and(eq(schema.investCommittee.id, id), scoped(schema.investCommittee, ctx)));
  if (!r) return null;
  return { id: r.id, createdAt: r.createdAt, report: r.report as unknown as StoredCommittee["report"] };
}

/** Informe para imprimir de una reunión guardada. */
export async function committeeReportDoc(ctx: Ctx, id: string): Promise<ReportDoc> {
  const c = await getCommittee(ctx, id);
  if (!c) throw notFound("El informe del comité");
  const r = c.report;
  const cur = r.extra?.currency ?? "USD";
  const brand = await reportBrand(ctx);
  const day = c.createdAt.toISOString().slice(0, 10);
  const sections: ReportDoc["sections"] = [
    { title: "Tesis", blocks: [{ type: "note", text: r.thesis }] },
    {
      title: "Votos del comité",
      blocks: [
        {
          type: "table",
          columns: [{ label: "Miembro" }, { label: "Voto" }, { label: "Peso", align: "r" }, { label: "Qué miró" }],
          rows: r.members.map((m) => [MEMBER_LABEL[m.key], VOTE_LABEL[m.vote], m.vote === "sin_datos" ? "—" : `${m.confidence}`, m.summary]),
        },
      ],
    },
  ];
  if (r.disagreements.length) sections.push({ title: "Desacuerdos", blocks: [{ type: "list", items: r.disagreements.map((d) => ({ title: d.text })) }] });
  sections.push({
    title: "A favor y en contra",
    blocks: [
      { type: "subtitle", text: "A favor" },
      { type: "checklist", items: r.favor.map((t) => ({ title: t })), empty: "Nada destacable a favor." },
      { type: "subtitle", text: "En contra" },
      { type: "checklist", items: r.against.map((t) => ({ title: t })), empty: "Nada destacable en contra." },
    ],
  });
  if (r.risks.length) sections.push({ title: "Riesgos", blocks: [{ type: "list", items: r.risks.map((t) => ({ title: t })) }] });
  if (r.scenarios.length)
    sections.push({
      title: "Escenarios a 12 meses",
      blocks: [
        {
          type: "table",
          columns: [{ label: "Escenario" }, { label: "Variación", align: "r" }, { label: "Cómo leerlo" }],
          rows: r.scenarios.map((s) => [s.label, formatPct(s.pct * 100, { sign: true }), s.text]),
        },
        { type: "note", text: "Salen solo de cuánto se movió en el pasado: no son una predicción del precio." },
      ],
    });
  if (r.sizing) sections.push({ title: "Tamaño con tus reglas", blocks: [{ type: "note", text: r.sizing.text }] });
  if (r.missing.length) sections.push({ title: "Información que falta", blocks: [{ type: "list", items: r.missing.map((t) => ({ title: t })) }] });
  sections.push({ title: "Conclusión", blocks: [{ type: "note", text: r.conclusion }] });
  sections.push({ title: "Mis notas", blocks: [{ type: "lines", count: 8 }] });
  return {
    brand,
    eyebrow: `Comité de inversión${r.extra?.kind ? ` · ${label(LP.investKind, r.extra.kind)}` : ""}`,
    title: r.name && r.name.toUpperCase() !== r.symbol ? `${r.symbol} · ${r.name}` : r.symbol,
    subtitle: r.extra?.from && r.extra.to ? `Datos del ${formatDate(r.extra.from)} al ${formatDate(r.extra.to)} · ${r.extra.priceSource}` : undefined,
    generatedOn: day,
    facts: [
      { k: "Veredicto", v: COMMITTEE_VERDICT_LABEL[r.verdict], big: true },
      { k: "Puntaje", v: `${r.score}/100`, hl: true },
      ...(r.sizing?.stop ? [{ k: "Stop de referencia", v: formatPrice(String(r.sizing.stop), cur) }] : []),
    ],
    sections,
    closing: "El comité ordena datos públicos y tus reglas; puede tener demoras o errores. No es una recomendación de inversión y ningún agente opera por vos.",
    short: `Comité ${r.symbol}`,
  };
}

export const committeeFileName = (symbol: string, day: string) => `comite-${symbol.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${day}.pdf`;
