import { assertCan, type Ctx, normalizeArNumber, notFound, todayAR, validation } from "@agencyos/core";
import { recordEvent } from "@agencyos/core/events";
import { describeRules, nameOf, normalizeRules, type Rules, rulesProblem, type Style, TEMPLATES, todaySignal } from "@agencyos/core/strategy";
import { type RiskLevel, type Robustness, robustness, SEARCH_TRIALS, searchStrategies, TEST_SEED } from "@agencyos/core/strategy-lab";
import { schema } from "@agencyos/db";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, scoped } from "../shared/db";
import { defaultCostPct, ensureLongHistory, type LoadedSeries, loadStrategySeries, normalizeSymbol, peersOf, SYMBOL_RE } from "./data";

/** Mínimo de ruedas para probar algo (≈ 2 años). */
export const MIN_BARS = 480;

// --- Resúmenes que se guardan ---

export type StrategySnapshot = {
  score: number | null;
  verdict: Robustness["verdict"] | null;
  from: string;
  to: string;
  years: number;
  totalReturn: number;
  cagr: number;
  maxDrawdown: number;
  sharpe: number | null;
  trades: number;
  winRate: number | null;
  profitFactor: number | null;
  exposure: number;
  buyHold: { totalReturn: number; cagr: number; maxDrawdown: number };
};

export function snapshotOf(rob: Robustness): StrategySnapshot {
  const m = rob.full;
  return {
    score: rob.score,
    verdict: rob.verdict,
    from: m.from,
    to: m.to,
    years: m.years,
    totalReturn: m.totalReturn,
    cagr: m.cagr,
    maxDrawdown: m.maxDrawdown,
    sharpe: m.sharpe,
    trades: m.trades,
    winRate: m.winRate,
    profitFactor: m.profitFactor,
    exposure: m.exposure,
    buyHold: m.buyHold,
  };
}

export type SignalSnapshot = ReturnType<typeof todaySignal>;

// --- Entradas ---

const costField = z.preprocess(
  normalizeArNumber,
  z.coerce.number({ message: "Poné un número" }).min(0, "No puede ser negativo").max(5, "Hasta 5 % por operación"),
);
const symbolField = z
  .string({ message: "Elegí un activo" })
  .trim()
  .min(1, "Elegí un activo")
  .transform(normalizeSymbol)
  .refine((s) => SYMBOL_RE.test(s), "Ese símbolo no es válido (por ejemplo: GGAL, AAPL o SPY)");
const unitField = z.enum(["USD", "ARS"]).default("USD");

export const searchInput = z.object({
  symbol: symbolField,
  unit: unitField,
  style: z.enum(["tendencia", "rebote", "ruptura", "cualquiera"], { message: "Elegí un estilo" }),
  risk: z.enum(["baja", "media", "alta"], { message: "Elegí cuánto riesgo" }),
  maxConds: z.coerce.number().int().min(1).max(3).default(2),
  costPct: costField.optional(),
});

const rulesField = z.preprocess(
  (v) => {
    if (typeof v !== "string") return v;
    try {
      return JSON.parse(v);
    } catch {
      return null;
    }
  },
  z.custom<Rules>((v) => rulesProblem(v) === null, { message: "Las reglas no son válidas" }),
);

export const strategyInput = z.object({
  name: z
    .string()
    .trim()
    .max(80, "Máximo 80 caracteres")
    .optional()
    .transform((v) => v || null),
  symbol: symbolField,
  unit: unitField,
  costPct: costField.optional(),
  rules: rulesField,
  origin: z.enum(["busqueda", "plantilla", "manual"]).default("manual"),
  notesMd: z
    .string()
    .trim()
    .max(4000)
    .optional()
    .transform((v) => v || null),
  following: z.preprocess((v) => v === true || v === "on" || v === "true", z.boolean()).default(false),
});

/** Revisa reglas escritas a mano y devuelve el problema en castellano (para el armado). */
export function rulesError(raw: unknown): string | null {
  return rulesProblem(raw);
}

// --- Probar ---

async function loadFor(key: string, unit: "USD" | "ARS", fetchImpl?: typeof fetch): Promise<LoadedSeries> {
  await ensureLongHistory(key, { fetchImpl });
  const l = await loadStrategySeries(key, unit);
  if (l.s.c.length < MIN_BARS)
    throw validation(
      l.s.c.length
        ? `Hay pocos datos de este activo (${l.s.c.length} ruedas). Hacen falta al menos 2 años para probar algo en serio.`
        : "No hay precios de este activo. Revisá el símbolo o probá más tarde (los precios se bajan de fuentes públicas).",
      { symbol: "Sin historia suficiente" },
    );
  return l;
}

/** Prueba unas reglas sobre un activo con todas las pruebas de robustez (no guarda nada). */
export async function testRules(
  ctx: Ctx,
  input: { symbol: string; unit: "USD" | "ARS"; rules: Rules; costPct: number; trials?: number },
  opts: { fetchImpl?: typeof fetch; seed?: number } = {},
) {
  assertCan(ctx, "read", "investment");
  const problem = rulesProblem(input.rules);
  if (problem) throw validation(problem);
  const l = await loadFor(input.symbol, input.unit, opts.fetchImpl);
  const others = await peersOf(input.symbol, l.unit);
  const rules = normalizeRules(input.rules);
  const rob = robustness(l.s, rules, { cost: input.costPct / 100, seed: opts.seed ?? TEST_SEED, others, trials: input.trials });
  return { series: l, rules, robustness: rob, today: todaySignal(l.s, rules, input.costPct / 100) };
}

// --- Buscar ---

export async function runSearch(ctx: Ctx, raw: unknown, opts: { fetchImpl?: typeof fetch; seed?: number } = {}) {
  assertCan(ctx, "create", "investment");
  const v = searchInput.parse(raw);
  const costPct = v.costPct ?? defaultCostPct(v.symbol);
  const l = await loadFor(v.symbol, v.unit, opts.fetchImpl);
  const others = await peersOf(v.symbol, l.unit);
  const seed = opts.seed ?? Math.floor(Math.random() * 2 ** 31);
  const res = searchStrategies(l.s, {
    style: v.style as Style | "cualquiera",
    risk: v.risk as RiskLevel,
    maxConds: v.maxConds,
    cost: costPct / 100,
    seed,
    keep: SEARCH_TRIALS,
    others,
  });
  const results = res.results.map((c) => ({
    name: nameOf(c.rules),
    style: c.style,
    rules: c.rules,
    words: describeRules(c.rules),
    snapshot: snapshotOf(c.robustness),
    is: { cagr: c.robustness.is.cagr, maxDrawdown: c.robustness.is.maxDrawdown, trades: c.robustness.is.trades },
    oos: c.robustness.oos ? { cagr: c.robustness.oos.cagr, totalReturn: c.robustness.oos.totalReturn, maxDrawdown: c.robustness.oos.maxDrawdown } : null,
    tests: c.robustness.tests.map((t) => ({ key: t.key, label: t.label, status: t.status, text: t.text })),
    warnings: c.robustness.warnings,
  }));
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.strategySearch)
      .values({
        workspaceId: ctx.workspaceId,
        createdBy: ctx.userId,
        symbol: v.symbol,
        unit: l.unit,
        options: { style: v.style, risk: v.risk, maxConds: v.maxConds, costPct, seed },
        results,
        evaluated: res.evaluated,
        durationMs: res.ms,
        fromDay: l.s.days[0] ?? null,
        toDay: l.s.days.at(-1) ?? null,
        splitDay: res.isEndDay,
      })
      .returning();
    if (!row) throw new Error("No se pudo guardar la búsqueda");
    await recordEvent(t, ctx, {
      type: "estrategia.busqueda",
      entityType: "strategy_search",
      entityId: row.id,
      summary: `Buscó estrategias para ${v.symbol.replace(/^(ar|us|cg):/, "")}: ${results.length} candidatas de ${res.evaluated} probadas`,
    });
    return row;
  });
}

export type SearchResult = {
  name: string;
  style: string;
  rules: Rules;
  words: ReturnType<typeof describeRules>;
  snapshot: StrategySnapshot;
  is: { cagr: number; maxDrawdown: number; trades: number };
  oos: { cagr: number; totalReturn: number; maxDrawdown: number } | null;
  tests: { key: string; label: string; status: string; text: string }[];
  warnings: string[];
};

// --- Guardar, cambiar, seguir ---

/** Una estrategia que salió de una búsqueda conserva la exigencia extra (se eligió entre varias). */
export const trialsFor = (origin: string) => (origin === "busqueda" ? SEARCH_TRIALS : 1);

async function insertStrategy(
  ctx: Ctx,
  v: {
    name: string | null;
    symbol: string;
    unit: "USD" | "ARS";
    costPct: number;
    rules: Rules;
    origin: "busqueda" | "plantilla" | "manual";
    notesMd: string | null;
    following: boolean;
  },
  opts: { fetchImpl?: typeof fetch },
) {
  const tested = await testRules(ctx, { symbol: v.symbol, unit: v.unit, rules: v.rules, costPct: v.costPct, trials: trialsFor(v.origin) }, opts);
  const today = todayAR();
  return getDb().transaction(async (t) => {
    const [row] = await t
      .insert(schema.strategy)
      .values({
        workspaceId: ctx.workspaceId,
        createdBy: ctx.userId,
        name: v.name ?? nameOf(v.rules),
        symbol: v.symbol,
        unit: tested.series.unit,
        costPct: v.costPct.toFixed(3),
        rules: tested.rules as unknown as Record<string, unknown>,
        origin: v.origin,
        notesMd: v.notesMd,
        following: v.following,
        followSince: v.following ? today : null,
        snapshot: snapshotOf(tested.robustness) as unknown as Record<string, unknown>,
        testedAt: new Date(),
        lastSignal: tested.today as unknown as Record<string, unknown>,
        lastSignalDay: tested.today.day,
      })
      .returning();
    if (!row) throw new Error("No se pudo guardar");
    await recordEvent(t, ctx, {
      type: "estrategia.creada",
      entityType: "strategy",
      entityId: row.id,
      summary: `Guardó la estrategia «${row.name}» (${v.symbol.replace(/^(ar|us|cg):/, "")})`,
    });
    return row;
  });
}

export async function saveStrategy(ctx: Ctx, raw: unknown, opts: { fetchImpl?: typeof fetch } = {}) {
  assertCan(ctx, "create", "investment");
  const v = strategyInput.parse(raw);
  return insertStrategy(ctx, { ...v, costPct: v.costPct ?? defaultCostPct(v.symbol) }, opts);
}

/** Guarda una de las candidatas de una búsqueda (por su posición). */
export async function saveFromSearch(ctx: Ctx, raw: unknown, opts: { fetchImpl?: typeof fetch } = {}) {
  assertCan(ctx, "create", "investment");
  const v = z
    .object({
      searchId: z.string().uuid("Búsqueda inválida"),
      index: z.coerce.number().int().min(0).max(20),
      following: z.preprocess((x) => x === true || x === "on" || x === "true", z.boolean()).default(false),
    })
    .parse(raw);
  const [s] = await getDb()
    .select()
    .from(schema.strategySearch)
    .where(and(scoped(schema.strategySearch, ctx), eq(schema.strategySearch.id, v.searchId)));
  if (!s) throw notFound("Búsqueda");
  const r = (s.results as unknown as SearchResult[])[v.index];
  if (!r) throw notFound("Estrategia");
  const opt = s.options as { costPct?: number };
  return insertStrategy(
    ctx,
    {
      name: r.name,
      symbol: s.symbol,
      unit: s.unit === "ARS" ? "ARS" : "USD",
      costPct: Number(opt.costPct ?? defaultCostPct(s.symbol)),
      rules: r.rules,
      origin: "busqueda",
      notesMd: null,
      following: v.following,
    },
    opts,
  );
}

/** Guarda una plantilla clásica sobre un activo. */
export async function saveTemplate(ctx: Ctx, raw: unknown, opts: { fetchImpl?: typeof fetch } = {}) {
  assertCan(ctx, "create", "investment");
  const v = z.object({ template: z.string(), symbol: symbolField, unit: unitField, costPct: costField.optional() }).parse(raw);
  const tpl = TEMPLATES.find((t) => t.key === v.template);
  if (!tpl) throw notFound("Plantilla");
  return insertStrategy(
    ctx,
    {
      name: tpl.name,
      symbol: v.symbol,
      unit: v.unit,
      costPct: v.costPct ?? defaultCostPct(v.symbol),
      rules: tpl.rules,
      origin: "plantilla",
      notesMd: null,
      following: false,
    },
    opts,
  );
}

async function getOwn(ctx: Ctx, id: string) {
  const [row] = await getDb()
    .select()
    .from(schema.strategy)
    .where(and(scoped(schema.strategy, ctx), eq(schema.strategy.id, id)));
  if (!row) throw notFound("Estrategia");
  return row;
}

export const strategyUpdateInput = z.object({
  name: z.string().trim().min(1, "Poné un nombre").max(80, "Máximo 80 caracteres"),
  notesMd: z
    .string()
    .trim()
    .max(4000)
    .optional()
    .transform((v) => v || null),
  costPct: costField,
});

/** Cambia nombre, notas o costo (si cambia el costo, se vuelve a probar). */
export async function updateStrategy(ctx: Ctx, id: string, raw: unknown, opts: { fetchImpl?: typeof fetch } = {}) {
  assertCan(ctx, "update", "investment");
  const v = strategyUpdateInput.parse(raw);
  const cur = await getOwn(ctx, id);
  const costChanged = Math.abs(Number(cur.costPct) - v.costPct) > 1e-9;
  const retest = costChanged
    ? await testRules(
        ctx,
        {
          symbol: cur.symbol,
          unit: cur.unit === "ARS" ? "ARS" : "USD",
          rules: cur.rules as unknown as Rules,
          costPct: v.costPct,
          trials: trialsFor(cur.origin),
        },
        opts,
      )
    : null;
  return getDb().transaction(async (t) => {
    const [row] = await t
      .update(schema.strategy)
      .set({
        name: v.name,
        notesMd: v.notesMd,
        costPct: v.costPct.toFixed(3),
        ...(retest
          ? {
              snapshot: snapshotOf(retest.robustness) as unknown as Record<string, unknown>,
              testedAt: new Date(),
              lastSignal: retest.today as unknown as Record<string, unknown>,
            }
          : {}),
      })
      .where(and(scoped(schema.strategy, ctx), eq(schema.strategy.id, id)))
      .returning();
    if (!row) throw notFound("Estrategia");
    await recordEvent(t, ctx, { type: "estrategia.actualizada", entityType: "strategy", entityId: id, summary: `Cambió la estrategia «${row.name}»` });
    return row;
  });
}

/** Seguir (o dejar de seguir): el worker mira cada día qué dice y te avisa cuando hay que comprar o vender. */
export async function setFollowing(ctx: Ctx, id: string, following: boolean) {
  assertCan(ctx, "update", "investment");
  const cur = await getOwn(ctx, id);
  return getDb().transaction(async (t) => {
    const [row] = await t
      .update(schema.strategy)
      .set({ following, followSince: following ? (cur.following ? cur.followSince : todayAR()) : null })
      .where(and(scoped(schema.strategy, ctx), eq(schema.strategy.id, id)))
      .returning();
    if (!row) throw notFound("Estrategia");
    await recordEvent(t, ctx, {
      type: following ? "estrategia.seguida" : "estrategia.dejada",
      entityType: "strategy",
      entityId: id,
      summary: following ? `Empezó a seguir «${row.name}»` : `Dejó de seguir «${row.name}»`,
    });
    return row;
  });
}

/** Vuelve a probar con los datos de hoy (nota, métricas y qué dice hoy). */
export async function retestStrategy(ctx: Ctx, id: string, opts: { fetchImpl?: typeof fetch } = {}) {
  assertCan(ctx, "update", "investment");
  const cur = await getOwn(ctx, id);
  const r = await testRules(
    ctx,
    {
      symbol: cur.symbol,
      unit: cur.unit === "ARS" ? "ARS" : "USD",
      rules: cur.rules as unknown as Rules,
      costPct: Number(cur.costPct),
      trials: trialsFor(cur.origin),
    },
    opts,
  );
  return getDb().transaction(async (t) => {
    const [row] = await t
      .update(schema.strategy)
      .set({
        snapshot: snapshotOf(r.robustness) as unknown as Record<string, unknown>,
        testedAt: new Date(),
        lastSignal: r.today as unknown as Record<string, unknown>,
        lastSignalDay: r.today.day,
      })
      .where(and(scoped(schema.strategy, ctx), eq(schema.strategy.id, id)))
      .returning();
    if (!row) throw notFound("Estrategia");
    await recordEvent(t, ctx, { type: "estrategia.probada", entityType: "strategy", entityId: id, summary: `Volvió a probar «${row.name}»` });
    return row;
  });
}
