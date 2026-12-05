/**
 * Informes para imprimir: cada uno arma un `ReportDoc` con datos reales (nada de ejemplo) y la ruta lo pasa a PDF.
 * Lecturas solamente; cada informe verifica su permiso (catálogo) y filtra por workspace.
 */
import {
  addDays,
  addMoney,
  buyChannels,
  type Ctx,
  type Currency,
  can,
  cardSavings,
  diffDays,
  dowName,
  endOfMonth,
  FX_IMPACTS,
  FX_PLAYBOOK,
  forbidden,
  formatDate,
  formatMoney,
  formatPct,
  formatQty,
  L,
  LIFE_AREAS,
  LP,
  label,
  monthName,
  notFound,
  type ReportBlock,
  type ReportDoc,
  type ReportSection,
  SECTOR_LABEL,
  SIGNAL_LABEL,
  THERMO_LABEL,
  todayAR,
  wheelSummary,
} from "@agencyos/core";
import { schema } from "@agencyos/db";
import { and, asc, eq, gte, inArray, isNull, lte, ne, sql } from "drizzle-orm";
import { getMonthGoals } from "../business/goals";
import { getCalendarItems } from "../calendar/queries";
import { evalLearning, listEvals } from "../decide/service";
import { fxExposure, fxOverview } from "../fx/queries";
import { getPortfolio, getYearReport } from "../invest/queries";
import { budgetMonth, lifeOverview } from "../life/queries";
import { marketOverview, portfolioAnalysis } from "../market/queries";
import { isRepoScope, SCOPE_LABEL } from "../repos/standard";
import { getDb, scoped } from "../shared/db";
import { reportBrand } from "../shared/report";
import { type Period, type ReportKey, reportDef } from "./catalog";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
type Built = { title: string; eyebrow: string; subtitle?: string; facts?: ReportDoc["facts"]; sections: ReportSection[]; closing?: string };

const MAX_ROWS = 400;
const money = (v: string | number | null | undefined, c: string) => formatMoney(String(v ?? "0"), (c === "USD" ? "USD" : "ARS") as Currency);
const hours = (min: number) => `${(min / 60).toLocaleString("es-AR", { maximumFractionDigits: 1 })} h`;
const usd = (n: number) => formatMoney(n.toFixed(2), "USD");
const tooMany = (n: number) => (n > MAX_ROWS ? `Se muestran los primeros ${MAX_ROWS} de ${n}. Achicá el período para ver todo.` : undefined);

/** Totales por moneda: «$ 1.000 · US$ 50». */
function byCurrency(rows: { amount: string; currency: string }[]) {
  const m = new Map<string, string>();
  for (const r of rows) m.set(r.currency, addMoney(m.get(r.currency) ?? "0", r.amount));
  return m;
}
const currencyText = (m: Map<string, string>) => (m.size ? [...m.entries()].map(([c, v]) => money(v, c)).join(" · ") : "$ 0");

/** Suma agrupada por nombre en una moneda, de mayor a menor (para barras). */
function groupSum(rows: { name: string; amount: string; currency: string }[], currency: string) {
  const m = new Map<string, string>();
  for (const r of rows) if (r.currency === currency) m.set(r.name, addMoney(m.get(r.name) ?? "0", r.amount));
  return [...m.entries()].map(([name, total]) => ({ name, total })).sort((a, b) => Number(b.total) - Number(a.total));
}

function barsBlocks(rows: { name: string; amount: string; currency: string }[], empty: string): ReportBlock[] {
  const currencies = [...new Set(rows.map((r) => r.currency))].sort();
  if (!currencies.length) return [{ type: "table", columns: [{ label: "" }], rows: [], empty }];
  return currencies.flatMap((c) => {
    const g = groupSum(rows, c).slice(0, 15);
    return [
      ...(currencies.length > 1 ? [{ type: "subtitle", text: c === "USD" ? "En dólares" : "En pesos" } as ReportBlock] : []),
      { type: "bars", rows: g.map((x) => ({ label: x.name, value: Number(x.total), display: money(x.total, c) })) } as ReportBlock,
    ];
  });
}

// --- Dinero ---

async function txsIn(ctx: Ctx, kind: "income" | "expense", p: Period) {
  const t = schema.transaction;
  const rows = await getDb()
    .select({
      date: t.date,
      amount: t.amount,
      currency: t.currency,
      description: t.description,
      counterpart: t.counterpart,
      category: schema.category.name,
      client: schema.client.name,
      project: schema.project.name,
    })
    .from(t)
    .leftJoin(schema.category, eq(schema.category.id, t.categoryId))
    .leftJoin(schema.client, eq(schema.client.id, t.clientId))
    .leftJoin(schema.project, eq(schema.project.id, t.projectId))
    .where(and(scoped(t, ctx), eq(t.kind, kind), gte(t.date, p.from), lte(t.date, p.to)))
    .orderBy(asc(t.date), asc(t.id));
  return rows;
}

async function ventas(ctx: Ctx, p: Period): Promise<Built> {
  const rows = await txsIn(ctx, "income", p);
  const tot = byCurrency(rows);
  const today = todayAR();
  const r = schema.receivable;
  const pending = await getDb()
    .select({ concept: r.concept, amount: r.amount, paid: r.paidAmount, currency: r.currency, due: r.dueDate, client: schema.client.name })
    .from(r)
    .leftJoin(schema.client, eq(schema.client.id, r.clientId))
    .where(and(scoped(r, ctx), inArray(r.status, ["pending", "partial", "overdue"])))
    .orderBy(sql`${r.dueDate} asc nulls last`);
  const owed = pending.map((x) => ({ ...x, left: addMoney(x.amount, `-${x.paid}`) }));
  const overdue = owed.filter((x) => x.due && x.due < today);
  return {
    title: "Ventas y cobros",
    eyebrow: "Informe de ventas",
    subtitle: p.label,
    facts: [
      { k: "Cobrado", v: currencyText(tot), hl: true },
      { k: "Cobros", v: String(rows.length) },
      { k: "Por cobrar", v: currencyText(byCurrency(owed.map((o) => ({ amount: o.left, currency: o.currency })))) },
      { k: "Vencido", v: currencyText(byCurrency(overdue.map((o) => ({ amount: o.left, currency: o.currency })))) },
    ],
    sections: [
      {
        title: "Por cliente",
        blocks: barsBlocks(
          rows.map((x) => ({ name: x.client ?? x.counterpart ?? "Sin cliente", amount: x.amount, currency: x.currency })),
          "Sin cobros en el período.",
        ),
      },
      {
        title: "Por categoría",
        blocks: barsBlocks(
          rows.map((x) => ({ name: x.category ?? "Sin categoría", amount: x.amount, currency: x.currency })),
          "Sin cobros en el período.",
        ),
      },
      {
        title: "Detalle de cobros",
        blocks: [
          {
            type: "table",
            columns: [{ label: "Fecha", width: "70px" }, { label: "Concepto" }, { label: "Cliente" }, { label: "Monto", align: "r" }],
            rows: rows
              .slice(0, MAX_ROWS)
              .map((x) => [formatDate(x.date), x.description ?? x.category ?? "—", x.client ?? x.counterpart ?? "—", money(x.amount, x.currency)]),
            total: rows.length ? ["", "Total", "", currencyText(tot)] : undefined,
            empty: "No registraste cobros en el período.",
            note: tooMany(rows.length),
          },
        ],
      },
      {
        title: "Lo que falta cobrar",
        blocks: [
          {
            type: "table",
            columns: [{ label: "Vence", width: "70px" }, { label: "Concepto" }, { label: "Cliente" }, { label: "Falta", align: "r" }],
            rows: owed.map((x) => [
              x.due ? formatDate(x.due) : "Sin fecha",
              `${x.concept}${x.due && x.due < today ? " (vencido)" : ""}`,
              x.client ?? "—",
              money(x.left, x.currency),
            ]),
            highlight: owed.map((x, i) => (x.due && x.due < today ? i : -1)).filter((i) => i >= 0),
            empty: "No hay cobros pendientes.",
          },
        ],
      },
    ],
    closing: "Montos en la moneda de cada cobro (no se convierten). El detalle completo también está en Finanzas → Movimientos (Excel).",
  };
}

async function compras(ctx: Ctx, p: Period): Promise<Built> {
  const rows = await txsIn(ctx, "expense", p);
  const tot = byCurrency(rows);
  const today = todayAR();
  const pa = schema.payable;
  const pending = await getDb()
    .select({ concept: pa.concept, counterpart: pa.counterpart, amount: pa.amount, paid: pa.paidAmount, currency: pa.currency, due: pa.dueDate })
    .from(pa)
    .where(and(scoped(pa, ctx), inArray(pa.status, ["pending", "partial", "overdue"])))
    .orderBy(sql`${pa.dueDate} asc nulls last`);
  const owe = pending.map((x) => ({ ...x, left: addMoney(x.amount, `-${x.paid}`) }));
  const s = schema.subscription;
  const subs = await getDb()
    .select({ vendor: s.vendor, amount: s.amount, currency: s.currency, frequency: s.frequency, intervalCount: s.intervalCount, nextDue: s.nextDue })
    .from(s)
    .where(and(scoped(s, ctx), eq(s.status, "active")))
    .orderBy(asc(s.nextDue));
  const monthly = (x: (typeof subs)[number]) => {
    const n = Number(x.amount) / Math.max(1, x.intervalCount);
    return x.frequency === "weekly" ? (n * 52) / 12 : x.frequency === "yearly" ? n / 12 : n;
  };
  const subMonthly = byCurrency(subs.map((x) => ({ amount: monthly(x).toFixed(2), currency: x.currency })));
  return {
    title: "Compras y gastos",
    eyebrow: "Informe de gastos",
    subtitle: p.label,
    facts: [
      { k: "Gastado", v: currencyText(tot), hl: true },
      { k: "Gastos", v: String(rows.length) },
      { k: "Por pagar", v: currencyText(byCurrency(owe.map((o) => ({ amount: o.left, currency: o.currency })))) },
      { k: "Suscripciones por mes", v: currencyText(subMonthly) },
    ],
    sections: [
      {
        title: "Por categoría",
        blocks: barsBlocks(
          rows.map((x) => ({ name: x.category ?? "Sin categoría", amount: x.amount, currency: x.currency })),
          "Sin gastos en el período.",
        ),
      },
      {
        title: "Por proveedor",
        blocks: barsBlocks(
          rows.map((x) => ({ name: x.counterpart ?? x.description ?? "Sin proveedor", amount: x.amount, currency: x.currency })),
          "Sin gastos en el período.",
        ),
      },
      {
        title: "Detalle de gastos",
        blocks: [
          {
            type: "table",
            columns: [{ label: "Fecha", width: "70px" }, { label: "Concepto" }, { label: "Categoría" }, { label: "Monto", align: "r" }],
            rows: rows
              .slice(0, MAX_ROWS)
              .map((x) => [formatDate(x.date), x.description ?? x.counterpart ?? "—", x.category ?? "—", money(x.amount, x.currency)]),
            total: rows.length ? ["", "Total", "", currencyText(tot)] : undefined,
            empty: "No registraste gastos en el período.",
            note: tooMany(rows.length),
          },
        ],
      },
      {
        title: "Cuentas por pagar",
        blocks: [
          {
            type: "table",
            columns: [{ label: "Vence", width: "70px" }, { label: "Concepto" }, { label: "A quién" }, { label: "Falta", align: "r" }],
            rows: owe.map((x) => [
              x.due ? formatDate(x.due) : "Sin fecha",
              `${x.concept}${x.due && x.due < today ? " (vencido)" : ""}`,
              x.counterpart,
              money(x.left, x.currency),
            ]),
            empty: "No hay pagos pendientes.",
          },
        ],
      },
      {
        title: "Suscripciones activas",
        blocks: [
          {
            type: "table",
            columns: [
              { label: "Servicio" },
              { label: "Frecuencia" },
              { label: "Próximo pago" },
              { label: "Monto", align: "r" },
              { label: "Por mes", align: "r" },
            ],
            rows: subs.map((x) => [
              x.vendor,
              label(L.frequency, x.frequency),
              formatDate(x.nextDue),
              money(x.amount, x.currency),
              money(monthly(x).toFixed(2), x.currency),
            ]),
            empty: "No tenés suscripciones activas.",
          },
        ],
      },
    ],
    closing: "Montos en la moneda de cada gasto (no se convierten).",
  };
}

async function presupuestos(ctx: Ctx, p: Period): Promise<Built> {
  const q = schema.quote;
  const v = schema.quoteVersion;
  const rows = await getDb()
    .select({
      number: q.number,
      title: q.title,
      status: q.status,
      client: schema.client.name,
      total: v.total,
      currency: v.currency,
      issueDate: v.issueDate,
      validUntil: v.validUntil,
    })
    .from(q)
    .leftJoin(v, eq(v.id, q.currentVersionId))
    .leftJoin(schema.client, eq(schema.client.id, q.clientId))
    .where(
      and(
        scoped(q, ctx),
        gte(sql`(${q.createdAt} at time zone 'America/Argentina/Buenos_Aires')::date`, p.from),
        lte(sql`(${q.createdAt} at time zone 'America/Argentina/Buenos_Aires')::date`, p.to),
      ),
    )
    .orderBy(asc(q.number));
  const count = (s: string[]) => rows.filter((r) => s.includes(r.status)).length;
  const decided = count(["accepted", "rejected"]);
  const accepted = rows.filter((r) => r.status === "accepted");
  return {
    title: "Presupuestos",
    eyebrow: "Informe de presupuestos",
    subtitle: p.label,
    facts: [
      { k: "Hechos", v: String(rows.length) },
      { k: "Aceptados", v: String(accepted.length), hl: true },
      { k: "Tasa de cierre", v: decided ? formatPct((accepted.length / decided) * 100, { decimals: 0 }) : "—" },
      { k: "Aceptado", v: currencyText(byCurrency(accepted.map((r) => ({ amount: r.total ?? "0", currency: r.currency ?? "ARS" })))) },
    ],
    sections: [
      {
        title: "Por estado",
        blocks: [
          {
            type: "table",
            columns: [{ label: "Estado" }, { label: "Cantidad", align: "r" }, { label: "Monto", align: "r" }],
            rows: Object.keys(L.quoteStatus)
              .map((s) => {
                const rs = rows.filter((r) => r.status === s);
                return rs.length
                  ? [
                      label(L.quoteStatus, s),
                      String(rs.length),
                      currencyText(byCurrency(rs.map((r) => ({ amount: r.total ?? "0", currency: r.currency ?? "ARS" })))),
                    ]
                  : null;
              })
              .filter((x): x is string[] => !!x),
            empty: "No hiciste presupuestos en el período.",
          },
        ],
      },
      {
        title: "Detalle",
        blocks: [
          {
            type: "table",
            columns: [{ label: "N.º", width: "60px" }, { label: "Título" }, { label: "Cliente" }, { label: "Estado" }, { label: "Total", align: "r" }],
            rows: rows.map((r) => [r.number, r.title, r.client ?? "—", label(L.quoteStatus, r.status), r.total ? money(r.total, r.currency ?? "ARS") : "—"]),
            empty: "No hiciste presupuestos en el período.",
          },
        ],
      },
    ],
    closing: "Tasa de cierre = aceptados sobre aceptados + rechazados del período.",
  };
}

async function inversiones(ctx: Ctx): Promise<Built> {
  const today = todayAR();
  const [p, y] = await Promise.all([getPortfolio(ctx, { today }), getYearReport(ctx, today.slice(0, 4))]);
  return {
    title: "Inversiones",
    eyebrow: "Informe de cartera · USD",
    subtitle: `Al ${formatDate(today)}`,
    facts: [
      { k: "Valor total", v: usd(p.totals.valueUsd), hl: true },
      { k: "Invertido", v: usd(p.totals.costUsd) },
      {
        k: "Ganancia sin vender",
        v: `${usd(p.totals.unrealizedUsd)}${p.totals.unrealizedPct === null ? "" : ` (${formatPct(p.totals.unrealizedPct, { sign: true })})`}`,
      },
      { k: `Realizado + rentas ${y.year}`, v: usd(p.totals.realizedYearUsd + p.totals.incomeYearUsd) },
    ],
    sections: [
      {
        title: "Lo que tenés",
        blocks: [
          {
            type: "table",
            columns: [
              { label: "Activo" },
              { label: "Tipo" },
              { label: "Cantidad", align: "r" },
              { label: "Valor", align: "r" },
              { label: "Resultado", align: "r" },
              { label: "Peso", align: "r" },
            ],
            rows: p.holdings.map((h) => [
              `${h.symbol}${h.name ? ` · ${h.name}` : ""}`,
              label(LP.investKind, h.kind),
              formatQty(h.position.quantity),
              h.position.marketValue === null ? "Sin precio" : money(h.position.marketValue, h.currency),
              h.position.unrealized === null ? "—" : `${money(h.position.unrealized, h.currency)} (${formatPct(h.position.unrealizedPct, { sign: true })})`,
              formatPct(h.weight),
            ]),
            empty: "Todavía no cargaste activos.",
            note: p.totals.unpriced.length ? `Sin precio (no suman al total): ${p.totals.unpriced.join(", ")}.` : undefined,
          },
        ],
      },
      {
        title: "Distribución",
        blocks: [
          {
            type: "table",
            columns: [
              { label: "Tipo" },
              { label: "Valor", align: "r" },
              { label: "Actual", align: "r" },
              { label: "Objetivo", align: "r" },
              { label: "Para llegar", align: "r" },
            ],
            rows: p.allocation.map((a) => [
              label(LP.investKind, a.key),
              usd(a.value),
              formatPct(a.pct),
              a.target === null ? "—" : formatPct(a.target),
              a.move === null ? "—" : `${a.move >= 0 ? "Comprar" : "Vender"} ${usd(Math.abs(a.move))}`,
            ]),
            empty: "Sin datos.",
          },
        ],
      },
      {
        title: `Resultado del año ${y.year}`,
        blocks: [
          {
            type: "table",
            columns: [
              { label: "Activo" },
              { label: "Ganancia realizada", align: "r" },
              { label: "Rentas", align: "r" },
              { label: "Valor al 31/12", align: "r" },
            ],
            rows: y.rows.map((r) => [
              r.symbol,
              money(r.realized, r.currency),
              money(r.income, r.currency),
              r.valueEnd === null ? "—" : money(r.valueEnd, r.currency),
            ]),
            empty: "Sin operaciones este año.",
          },
        ],
      },
      ...(p.alerts.length
        ? [{ title: "Para mirar", blocks: [{ type: "checklist", items: p.alerts.map((a) => ({ title: `${a.symbol}: ${a.text}` })) } as ReportBlock] }]
        : []),
    ],
    closing: "Valores con el último precio cargado o automático; los activos en pesos se pasan a dólares con el MEP del día. No es asesoramiento financiero.",
  };
}

// --- Vida ---

async function vida(ctx: Ctx): Promise<Built> {
  const today = todayAR();
  const [o, b] = await Promise.all([lifeOverview(ctx, today), can(ctx, "read", "finance") ? budgetMonth(ctx, today) : Promise.resolve(null)]);
  const mes = `${cap(monthName(Number(today.slice(5, 7))))} ${today.slice(0, 4)}`;
  const active = o.habits.filter((h) => !h.paused);
  const rates = active.map((h) => h.stats.rate30).filter((r): r is number => r !== null);
  const avgRate = rates.length ? rates.reduce((s, r) => s + r, 0) / rates.length : null;
  const late = o.activeGoals.filter((g) => g.progress.onTrack === false).length;
  const wheel = o.thisMonthCheck ? wheelSummary(o.thisMonthCheck.scores) : null;
  const pct = (n: number | null) => (n === null ? "—" : `${Math.round(n * 100)} %`);
  const streak = (n: number, unit: string) => `${n} ${n === 1 ? unit.replace(/s$/, "") : unit}`;
  return {
    title: "Mi vida",
    eyebrow: "Informe personal",
    subtitle: `${mes} · al ${formatDate(today)}`,
    facts: [
      { k: "Hábitos de hoy", v: o.dueToday.length ? `${o.doneToday} de ${o.dueToday.length}` : "—", hl: true },
      { k: "Cumplimiento (30 días)", v: pct(avgRate) },
      { k: "Metas en curso", v: o.activeGoals.length ? `${o.activeGoals.length}${late ? ` (${late} atrasada${late === 1 ? "" : "s"})` : ""}` : "—" },
      { k: "Rueda del mes", v: wheel?.avg !== null && wheel ? `${wheel.avg.toFixed(1)} / 10` : "Sin puntuar" },
    ],
    sections: [
      {
        title: "Hábitos",
        blocks: [
          {
            type: "table",
            columns: [
              { label: "Hábito" },
              { label: "Cada cuánto" },
              { label: "Racha", align: "r" },
              { label: "Mejor", align: "r" },
              { label: "30 días", align: "r" },
            ],
            rows: o.habits.map((h) => [
              `${h.name}${h.paused ? " (en pausa)" : ""}`,
              h.scheduleText,
              streak(h.stats.streak, h.stats.unit),
              streak(h.stats.best, h.stats.unit),
              pct(h.stats.rate30),
            ]),
            empty: "Todavía no cargaste hábitos.",
          },
        ],
      },
      {
        title: "Metas",
        blocks: [
          {
            type: "table",
            columns: [{ label: "Meta" }, { label: "Área" }, { label: "Avance" }, { label: "Fecha", width: "70px" }, { label: "Estado" }],
            rows: o.goals.map((g) => [
              g.title,
              label(LP.lifeArea, g.area),
              `${g.progress.text}${g.progress.pct === null ? "" : ` · ${pct(g.progress.pct)}`}`,
              g.dueDate ? formatDate(g.dueDate) : "—",
              g.status === "active" ? (g.progress.onTrack === false ? "Atrasada" : g.progress.onTrack ? "Al día" : "En curso") : label(LP.goalStatus, g.status),
            ]),
            empty: "Sin metas cargadas.",
          },
        ],
      },
      {
        title: `Rueda de la vida · ${mes}`,
        blocks: o.thisMonthCheck
          ? [
              {
                type: "bars",
                max: 10,
                rows: LIFE_AREAS.map((a) => {
                  const v = o.thisMonthCheck?.scores[a] ?? 0;
                  return { label: LP.lifeArea[a], value: v, display: `${v} / 10` };
                }),
              },
              ...(wheel?.lowest.length && wheel.lowest.length < LIFE_AREAS.length
                ? [{ type: "note", text: `Lo más flojo este mes: ${wheel.lowest.map((a) => label(LP.lifeArea, a)).join(", ")}.` } as ReportBlock]
                : []),
              ...(o.thisMonthCheck.note ? [{ type: "text", md: `«${o.thisMonthCheck.note}»` } as ReportBlock] : []),
            ]
          : [{ type: "note", text: "Este mes todavía no puntuaste la rueda (Vida → Resumen)." }],
      },
      {
        title: "Tu gente",
        blocks: [
          {
            type: "list",
            items: o.birthdaysSoon.map((p) => ({
              title: `${p.name}${p.birthday?.turning ? ` · cumple ${p.birthday.turning}` : ""}`,
              meta: p.birthday ? (p.birthday.inDays === 0 ? "Hoy" : `${formatDate(p.birthday.date)} (en ${p.birthday.inDays} días)`) : undefined,
              body: p.giftIdeas ? `Ideas de regalo: ${p.giftIdeas}` : undefined,
            })),
            empty: "Nadie cumple en los próximos 30 días.",
          },
          ...(o.contactsDue.length ? [{ type: "note", text: `Para llamar: ${o.contactsDue.map((p) => p.name).join(", ")}.` } as ReportBlock] : []),
        ],
      },
      {
        title: "Papeles por vencer (60 días)",
        blocks: [
          {
            type: "table",
            columns: [{ label: "Qué" }, { label: "Tipo" }, { label: "Vence", width: "70px" }, { label: "Falta", align: "r" }],
            rows: o.papersSoon.map((r) => {
              const n = diffDays(r.dueDate, today);
              return [r.title, label(L.reminderKind, r.kind), formatDate(r.dueDate), n < 0 ? `Vencido hace ${-n} días` : n === 0 ? "Hoy" : `${n} días`];
            }),
            empty: "Nada vence en los próximos 60 días.",
          },
        ],
      },
      ...(b?.rows.length
        ? [
            {
              title: `Presupuesto · ${mes}`,
              blocks: [
                {
                  type: "table",
                  columns: [
                    { label: "Categoría" },
                    { label: "Gastado", align: "r" },
                    { label: "Tope", align: "r" },
                    { label: "Uso", align: "r" },
                    { label: "Cómo va" },
                  ],
                  rows: b.rows.map((r) => [r.category, money(r.spent, r.currency), money(r.amount, r.currency), pct(r.status.pct), r.status.text]),
                } as ReportBlock,
              ],
            },
          ]
        : []),
      {
        title: "Tu revisión del mes",
        pageBreak: false,
        blocks: [
          { type: "lines", label: "Qué salió bien", count: 3 },
          { type: "lines", label: "Qué quiero cambiar el mes que viene", count: 3 },
          { type: "lines", label: "Un hábito o una meta chica para el área más floja", count: 2 },
        ],
      },
    ],
    closing: "Informe personal: solo lo ve el dueño del espacio.",
  };
}

// --- Clientes y trabajo ---

async function clientes(ctx: Ctx): Promise<Built> {
  const c = schema.client;
  const rows = await getDb()
    .select({ id: c.id, name: c.name, status: c.status, industry: c.industry, city: c.city, last: c.lastActivityAt })
    .from(c)
    .where(scoped(c, ctx))
    .orderBy(asc(c.name));
  const r = schema.receivable;
  const owed = await getDb()
    .select({ clientId: r.clientId, amount: r.amount, paid: r.paidAmount, currency: r.currency })
    .from(r)
    .where(and(scoped(r, ctx), inArray(r.status, ["pending", "partial", "overdue"])));
  const owedBy = new Map<string, { amount: string; currency: string }[]>();
  for (const o of owed) owedBy.set(o.clientId, [...(owedBy.get(o.clientId) ?? []), { amount: addMoney(o.amount, `-${o.paid}`), currency: o.currency }]);
  const statuses = ["active", "prospect", "paused", "finished"] as const;
  return {
    title: "Clientes",
    eyebrow: "Informe de clientes",
    subtitle: `Al ${formatDate(todayAR())}`,
    facts: statuses.map((s) => ({ k: label(L.clientStatus, s), v: String(rows.filter((x) => x.status === s).length), hl: s === "active" })),
    sections: statuses.map((s) => ({
      title: label(L.clientStatus, s),
      blocks: [
        {
          type: "table",
          columns: [{ label: "Cliente" }, { label: "Rubro" }, { label: "Última actividad" }, { label: "Te debe", align: "r" }],
          rows: rows
            .filter((x) => x.status === s)
            .map((x) => [
              x.name,
              [x.industry, x.city].filter(Boolean).join(" · ") || "—",
              x.last ? formatDate(x.last) : "—",
              owedBy.has(x.id) ? currencyText(byCurrency(owedBy.get(x.id) ?? [])) : "—",
            ]),
          empty: "Ninguno.",
        },
      ],
    })),
  };
}

async function proyectos(ctx: Ctx, p: Period): Promise<Built> {
  const pr = schema.project;
  const rows = await getDb()
    .select({
      id: pr.id,
      name: pr.name,
      status: pr.status,
      progress: pr.progress,
      target: pr.targetDate,
      next: pr.nextAction,
      delivered: pr.deliveredDate,
      client: schema.client.name,
      last: pr.lastActivityAt,
    })
    .from(pr)
    .leftJoin(schema.client, eq(schema.client.id, pr.clientId))
    .where(scoped(pr, ctx, { withArchived: true }))
    .orderBy(asc(pr.priority), sql`${pr.targetDate} asc nulls last`);
  const b = schema.blocker;
  const blockers = await getDb()
    .select({ projectId: b.projectId, waitingFor: b.waitingFor, revisitOn: b.revisitOn })
    .from(b)
    .where(and(scoped(b, ctx), isNull(b.resolvedAt)));
  const blockedBy = new Map<string, string[]>();
  for (const x of blockers) blockedBy.set(x.projectId, [...(blockedBy.get(x.projectId) ?? []), x.waitingFor]);
  const today = todayAR();
  const live = rows.filter((r) => ["in_progress", "planning", "blocked", "paused"].includes(r.status));
  const late = live.filter((r) => r.target && r.target < today);
  const done = rows.filter((r) => r.delivered && r.delivered >= p.from && r.delivered <= p.to);
  return {
    title: "Proyectos",
    eyebrow: "Informe de proyectos",
    subtitle: p.label,
    facts: [
      { k: "En curso", v: String(live.filter((r) => r.status === "in_progress").length), hl: true },
      { k: "Bloqueados", v: String(live.filter((r) => r.status === "blocked" || blockedBy.has(r.id)).length) },
      { k: "Atrasados", v: String(late.length) },
      { k: "Entregados en el período", v: String(done.length) },
    ],
    sections: [
      {
        title: "En marcha",
        blocks: [
          {
            type: "list",
            items: live.map((r) => ({
              title: r.name,
              mark: label(L.projectStatus, r.status),
              meta: [
                r.client,
                `${r.progress} % hecho`,
                r.target ? `objetivo ${formatDate(r.target)}${r.target < today ? " (atrasado)" : ""}` : "sin fecha objetivo",
              ]
                .filter(Boolean)
                .join(" · "),
              body: [r.next ? `**Próximo paso:** ${r.next}` : null, blockedBy.has(r.id) ? `**Esperando:** ${(blockedBy.get(r.id) ?? []).join("; ")}` : null]
                .filter(Boolean)
                .join("\n\n"),
            })),
            empty: "No hay proyectos en marcha.",
          },
        ],
      },
      {
        title: "Entregados en el período",
        blocks: [
          {
            type: "table",
            columns: [{ label: "Proyecto" }, { label: "Cliente" }, { label: "Entregado", align: "r" }],
            rows: done.map((r) => [r.name, r.client ?? "—", formatDate(r.delivered)]),
            empty: "No entregaste proyectos en el período.",
          },
        ],
      },
      {
        title: "Ideas",
        blocks: [
          {
            type: "checklist",
            items: rows.filter((r) => r.status === "idea").map((r) => ({ title: r.name, meta: r.client ?? undefined })),
            empty: "Sin ideas anotadas.",
          },
        ],
      },
    ],
  };
}

async function tareas(ctx: Ctx, p: Period): Promise<Built> {
  const t = schema.task;
  const today = todayAR();
  const weekEnd = addDays(today, 7);
  const open = await getDb()
    .select({ title: t.title, due: t.dueDate, time: t.dueTime, priority: t.priority, status: t.status, project: schema.project.name })
    .from(t)
    .leftJoin(schema.project, eq(schema.project.id, t.projectId))
    .where(and(scoped(t, ctx), inArray(t.status, ["todo", "doing", "waiting"])))
    .orderBy(sql`${t.dueDate} asc nulls last`, asc(t.priority), asc(t.sort))
    .limit(MAX_ROWS);
  const doneRows = await getDb()
    .select({ title: t.title, completedAt: t.completedAt, project: schema.project.name })
    .from(t)
    .leftJoin(schema.project, eq(schema.project.id, t.projectId))
    .where(
      and(
        scoped(t, ctx),
        eq(t.status, "done"),
        gte(sql`(${t.completedAt} at time zone 'America/Argentina/Buenos_Aires')::date`, p.from),
        lte(sql`(${t.completedAt} at time zone 'America/Argentina/Buenos_Aires')::date`, p.to),
      ),
    )
    .orderBy(asc(t.completedAt))
    .limit(MAX_ROWS);
  const meta = (x: (typeof open)[number]) =>
    [
      x.project,
      x.priority <= 2 ? `P${x.priority}` : null,
      x.status === "waiting" ? "esperando" : x.status === "doing" ? "en curso" : null,
      x.due ? formatDate(x.due) : null,
      x.time,
    ]
      .filter(Boolean)
      .join(" · ") || undefined;
  const groups: [string, typeof open][] = [
    ["Vencidas", open.filter((x) => x.due && x.due < today)],
    ["Hoy", open.filter((x) => x.due === today)],
    ["Próximos 7 días", open.filter((x) => x.due && x.due > today && x.due <= weekEnd)],
    ["Más adelante", open.filter((x) => x.due && x.due > weekEnd)],
    ["Sin fecha", open.filter((x) => !x.due)],
  ];
  return {
    title: "Tareas",
    eyebrow: "Lista de tareas",
    subtitle: `Abiertas al ${formatDate(today)} · terminadas: ${p.label}`,
    facts: [
      { k: "Abiertas", v: String(open.length) },
      { k: "Vencidas", v: String(groups[0]?.[1].length ?? 0), hl: true },
      { k: "Para hoy", v: String(groups[1]?.[1].length ?? 0) },
      { k: "Terminadas en el período", v: String(doneRows.length) },
    ],
    sections: [
      ...groups
        .filter(([, rows]) => rows.length)
        .map(([title, rows]) => ({ title, blocks: [{ type: "checklist", items: rows.map((x) => ({ title: x.title, meta: meta(x) })) } as ReportBlock] })),
      ...(open.length ? [] : [{ title: "Abiertas", blocks: [{ type: "checklist", items: [], empty: "No tenés tareas abiertas." } as ReportBlock] }]),
      {
        title: "Terminadas en el período",
        blocks: [
          {
            type: "checklist",
            items: doneRows.map((x) => ({
              title: x.title,
              done: true,
              meta: [x.project, x.completedAt ? formatDate(x.completedAt) : null].filter(Boolean).join(" · "),
            })),
            empty: "No terminaste tareas en el período.",
          },
        ],
      },
      { title: "Para agregar a mano", blocks: [{ type: "lines", count: 8 }] },
    ],
  };
}

async function agenda(ctx: Ctx, p: Period): Promise<Built> {
  const items = await getCalendarItems(ctx, { from: p.from, to: p.to });
  const days: string[] = [];
  for (let d = p.from; d <= p.to; d = addDays(d, 1)) days.push(d);
  const SRC: Record<string, string> = {
    task: "Tarea",
    phase: "Etapa",
    deliverable: "Entrega",
    assessment: "Facultad",
    receivable: "Cobro",
    payable: "Pago",
    subscription: "Suscripción",
    reminder: "Vencimiento",
    asset: "Técnico",
    crm: "Cliente",
  };
  return {
    title: "Agenda de la semana",
    eyebrow: "Agenda",
    subtitle: p.label,
    facts: [
      { k: "Cosas en la semana", v: String(items.length), hl: true },
      { k: "Tareas", v: String(items.filter((i) => i.source === "task").length) },
      { k: "Cobros y pagos", v: String(items.filter((i) => i.source === "receivable" || i.source === "payable" || i.source === "subscription").length) },
      { k: "Vencimientos", v: String(items.filter((i) => i.source === "reminder" || i.source === "asset").length) },
    ],
    sections: days.map((d) => {
      const list = items.filter((i) => i.date === d).sort((a, b) => (a.time ?? "99").localeCompare(b.time ?? "99"));
      const name = dowName(d);
      return {
        title: `${name.charAt(0).toUpperCase()}${name.slice(1)} ${formatDate(d)}`,
        blocks: [
          ...(list.length
            ? [
                {
                  type: "checklist",
                  items: list.map((i) => ({ title: i.title, meta: [SRC[i.source] ?? "", i.time, i.subtitle].filter(Boolean).join(" · ") })),
                } as ReportBlock,
              ]
            : [{ type: "note", text: "Nada agendado." } as ReportBlock]),
          { type: "lines", count: 3 },
        ],
      };
    }),
  };
}

async function tiempo(ctx: Ctx, p: Period): Promise<Built> {
  const te = schema.timeEntry;
  const rows = await getDb()
    .select({ date: te.date, minutes: te.minutes, note: te.note, billable: te.billable, project: schema.project.name, client: schema.client.name })
    .from(te)
    .leftJoin(schema.project, eq(schema.project.id, te.projectId))
    .leftJoin(schema.client, eq(schema.client.id, schema.project.clientId))
    .where(and(scoped(te, ctx), gte(te.date, p.from), lte(te.date, p.to)))
    .orderBy(asc(te.date));
  const total = rows.reduce((s, r) => s + r.minutes, 0);
  const billable = rows.filter((r) => r.billable).reduce((s, r) => s + r.minutes, 0);
  const byProject = new Map<string, number>();
  for (const r of rows) {
    const k = r.project ? `${r.project}${r.client ? ` · ${r.client}` : ""}` : "Sin proyecto";
    byProject.set(k, (byProject.get(k) ?? 0) + r.minutes);
  }
  const bars = [...byProject.entries()].sort((a, b) => b[1] - a[1]);
  const daysWorked = new Set(rows.map((r) => r.date)).size;
  return {
    title: "Horas trabajadas",
    eyebrow: "Informe de tiempo",
    subtitle: p.label,
    facts: [
      { k: "Total", v: hours(total), hl: true },
      { k: "Facturables", v: hours(billable) },
      { k: "Días con horas", v: String(daysWorked) },
      { k: "Promedio por día", v: daysWorked ? hours(total / daysWorked) : "—" },
    ],
    sections: [
      {
        title: "Por proyecto",
        blocks: [{ type: "bars", rows: bars.map(([k, m]) => ({ label: k, value: m, display: hours(m) })), empty: "No registraste horas en el período." }],
      },
      {
        title: "Detalle",
        blocks: [
          {
            type: "table",
            columns: [{ label: "Fecha", width: "70px" }, { label: "Proyecto" }, { label: "Nota" }, { label: "Horas", align: "r" }],
            rows: rows.slice(0, MAX_ROWS).map((r) => [formatDate(r.date), r.project ?? "—", r.note ?? "", hours(r.minutes)]),
            total: rows.length ? ["", "Total", "", hours(total)] : undefined,
            empty: "No registraste horas en el período.",
            note: tooMany(rows.length),
          },
        ],
      },
    ],
  };
}

async function repositorios(ctx: Ctx): Promise<Built> {
  const r = schema.repository;
  const rows = await getDb()
    .select({
      name: r.fullName,
      description: r.description,
      scope: r.scope,
      health: r.healthScore,
      pushedAt: r.pushedAt,
      archived: r.archived,
      private: r.private,
      language: r.language,
      client: schema.client.name,
      project: schema.project.name,
    })
    .from(r)
    .leftJoin(schema.client, eq(schema.client.id, r.clientId))
    .leftJoin(schema.project, eq(schema.project.id, r.projectId))
    .where(scoped(r, ctx))
    .orderBy(sql`${r.pushedAt} desc nulls last`);
  const active = rows.filter((x) => !x.archived);
  const low = active.filter((x) => x.health !== null && x.health < 60);
  return {
    title: "Repositorios",
    eyebrow: "Informe de repositorios",
    subtitle: `Al ${formatDate(todayAR())}`,
    facts: [
      { k: "Activos", v: String(active.length), hl: true },
      { k: "Archivados", v: String(rows.length - active.length) },
      { k: "Con salud baja", v: String(low.length) },
      { k: "Privados", v: String(rows.filter((x) => x.private).length) },
    ],
    sections: [
      {
        title: "Activos",
        blocks: [
          {
            type: "table",
            columns: [{ label: "Repositorio" }, { label: "Tipo" }, { label: "De" }, { label: "Último cambio" }, { label: "Salud", align: "r" }],
            rows: active.map((x) => [
              x.name,
              isRepoScope(x.scope) ? SCOPE_LABEL[x.scope] : "Sin tipo",
              x.client ?? x.project ?? "—",
              x.pushedAt ? formatDate(x.pushedAt) : "—",
              x.health === null ? "—" : `${x.health}/100`,
            ]),
            empty: "No hay repositorios sincronizados. Conectá GitHub en Repositorios.",
          },
        ],
      },
      ...(low.length
        ? [{ title: "Para mejorar", blocks: [{ type: "checklist", items: low.map((x) => ({ title: x.name, meta: `salud ${x.health}/100` })) } as ReportBlock] }]
        : []),
    ],
  };
}

// --- Pensar ---

async function objetivos(ctx: Ctx): Promise<Built> {
  const today = todayAR();
  const year = today.slice(0, 4);
  const now = await getMonthGoals(ctx, { today });
  const mg = schema.monthGoal;
  const months = await getDb()
    .select({ month: mg.month })
    .from(mg)
    .where(and(scoped(mg, ctx), gte(mg.month, `${year}-01`), lte(mg.month, `${year}-12`), ne(mg.month, now.month)))
    .orderBy(asc(mg.month));
  const past = await Promise.all(months.filter((m) => m.month < now.month).map((m) => getMonthGoals(ctx, { today: endOfMonth(`${m.month}-01`) })));
  const name = (m: string) => `${cap(monthName(Number(m.slice(5, 7))))} ${m.slice(0, 4)}`;
  const goalRows = (g: Awaited<ReturnType<typeof getMonthGoals>>) =>
    g.items.map((i) => [i.label, i.targetText, i.actualText, `${Math.round(i.pct)} %`, label(L.goalStatus, i.status)]);
  const cols = [
    { label: "Meta" },
    { label: "Objetivo", align: "r" as const },
    { label: "Logrado", align: "r" as const },
    { label: "Avance", align: "r" as const },
    { label: "Estado" },
  ];
  return {
    title: "Metas y objetivos",
    eyebrow: "Metas",
    subtitle: `${name(now.month)} · ${now.pace.left} días hábiles por delante`,
    facts: now.items.slice(0, 4).map((i) => ({ k: i.label, v: `${Math.round(i.pct)} %`, hl: i.status === "done" || i.status === "ahead" })),
    sections: [
      {
        title: `Este mes · ${name(now.month)}`,
        blocks: [
          { type: "table", columns: cols, rows: goalRows(now), empty: "No cargaste metas para este mes. Se cargan en Negocio → Metas del mes." },
          ...(now.items.length
            ? [{ type: "list", items: now.items.filter((i) => i.missingText).map((i) => ({ title: i.label, meta: i.missingText })) } as ReportBlock]
            : []),
          { type: "note", text: `Ritmo esperado a hoy: ${Math.round(now.pace.expectedPct)} % del mes (días hábiles, con feriados).` },
        ],
      },
      ...past.map((g) => ({
        title: name(g.month),
        blocks: [{ type: "table", columns: cols, rows: goalRows(g), empty: "Sin metas cargadas." } as ReportBlock],
      })),
      { title: "Lo que me propongo", blocks: [{ type: "lines", label: "Metas y compromisos para el mes que viene", count: 8 }] },
    ],
  };
}

async function conviene(ctx: Ctx): Promise<Built> {
  const [rows, learning] = await Promise.all([listEvals(ctx), evalLearning(ctx)]);
  return {
    title: "Decisiones",
    eyebrow: "¿Conviene? · todas las evaluaciones",
    subtitle: `Al ${formatDate(todayAR())}`,
    facts: [
      { k: "Evaluadas", v: String(rows.length) },
      { k: "Sin decidir", v: String(rows.filter((r) => r.choice === "pending").length), hl: true },
      { k: "Revisadas", v: String(learning.reviewed) },
      { k: "Salieron mejor", v: String(learning.better) },
    ],
    sections: [
      {
        title: "Evaluaciones",
        blocks: [
          {
            type: "list",
            items: rows.map((r) => ({
              title: r.title,
              mark: r.result.verdict.title,
              meta: [
                label(LP.decisionKindShort, r.kind),
                label(LP.decisionChoice, r.choice),
                r.outcome ? label(LP.decisionOutcome, r.outcome) : null,
                formatDate(r.updatedAt),
              ]
                .filter(Boolean)
                .join(" · "),
              body: r.result.verdict.reasons.slice(0, 2).join(" "),
            })),
            empty: "Todavía no evaluaste nada en ¿Conviene?.",
          },
        ],
      },
      {
        title: "Lo que aprendí",
        blocks: [
          {
            type: "list",
            items: learning.lessons.map((l) => ({ title: l.title, mark: label(LP.decisionOutcome, l.outcome), body: l.learned })),
            empty: "Cuando revises cómo salieron tus decisiones, los aprendizajes aparecen acá.",
          },
        ],
      },
    ],
    closing: "Estimaciones con los números cargados: no es asesoramiento financiero.",
  };
}

async function notas(ctx: Ctx, p: Period): Promise<Built> {
  const n = schema.note;
  const rows = await getDb()
    .select({ title: n.title, folder: n.folderPath, body: n.bodyMd, updatedAt: n.updatedAt, isDaily: n.isDaily, words: n.wordCount })
    .from(n)
    .where(
      and(
        scoped(n, ctx),
        gte(sql`(${n.updatedAt} at time zone 'America/Argentina/Buenos_Aires')::date`, p.from),
        lte(sql`(${n.updatedAt} at time zone 'America/Argentina/Buenos_Aires')::date`, p.to),
      ),
    )
    .orderBy(asc(sql`coalesce(${n.folderPath}, '')`), asc(n.title))
    .limit(120);
  const folders = [...new Set(rows.map((r) => r.folder || "Sin carpeta"))];
  return {
    title: "Notas y anotaciones",
    eyebrow: "Notas",
    subtitle: p.label,
    facts: [
      { k: "Notas", v: String(rows.length), hl: true },
      { k: "Carpetas", v: String(folders.length) },
      { k: "Diarias", v: String(rows.filter((r) => r.isDaily).length) },
      { k: "Palabras", v: rows.reduce((s, r) => s + r.words, 0).toLocaleString("es-AR") },
    ],
    sections: folders.length
      ? folders.map((f, i) => ({
          title: f,
          pageBreak: i > 0,
          blocks: rows
            .filter((r) => (r.folder || "Sin carpeta") === f)
            .flatMap((r) => [
              { type: "subtitle", text: `${r.title} · ${formatDate(r.updatedAt)}` } as ReportBlock,
              r.body.trim() ? ({ type: "text", md: r.body.slice(0, 20_000) } as ReportBlock) : ({ type: "note", text: "Nota vacía." } as ReportBlock),
            ]),
        }))
      : [{ title: "Notas", blocks: [{ type: "note", text: "No escribiste ni cambiaste notas en el período." }] }],
    closing: rows.length >= 120 ? "Se incluyen hasta 120 notas: achicá el período para imprimir el resto." : undefined,
  };
}

async function facultad(ctx: Ctx): Promise<Built> {
  const c = schema.course;
  const a = schema.assessment;
  const today = todayAR();
  const courses = await getDb().select().from(c).where(scoped(c, ctx)).orderBy(asc(c.name));
  const assess = courses.length
    ? await getDb()
        .select()
        .from(a)
        .where(
          and(
            scoped(a, ctx),
            inArray(
              a.courseId,
              courses.map((x) => x.id),
            ),
          ),
        )
        .orderBy(asc(a.date))
    : [];
  const nameOf = new Map(courses.map((x) => [x.id, x.name]));
  const upcoming = assess.filter((x) => x.date >= today);
  const graded = assess.filter((x) => x.grade !== null);
  const avg = graded.length ? graded.reduce((s, x) => s + Number(x.grade), 0) / graded.length : null;
  return {
    title: "Facultad",
    eyebrow: "Facultad",
    subtitle: `Al ${formatDate(today)}`,
    facts: [
      { k: "Cursando", v: String(courses.filter((x) => x.status === "cursando").length), hl: true },
      { k: "Aprobadas", v: String(courses.filter((x) => x.status === "aprobada").length) },
      { k: "Próximas evaluaciones", v: String(upcoming.length) },
      { k: "Promedio de notas", v: avg === null ? "—" : avg.toLocaleString("es-AR", { maximumFractionDigits: 2 }) },
    ],
    sections: [
      {
        title: "Próximas evaluaciones",
        blocks: [
          {
            type: "list",
            items: upcoming.map((x) => ({
              title: `${nameOf.get(x.courseId) ?? "Materia"} · ${label(L.assessmentKind, x.kind)}${x.title ? `: ${x.title}` : ""}`,
              mark: formatDate(x.date),
              meta: [x.time, x.targetGrade ? `objetivo ${Number(x.targetGrade)}` : null].filter(Boolean).join(" · ") || undefined,
              body: x.topicsMd ?? undefined,
            })),
            empty: "No hay evaluaciones cargadas por delante.",
          },
        ],
      },
      {
        title: "Materias",
        blocks: [
          {
            type: "table",
            columns: [{ label: "Materia" }, { label: "Cuatrimestre" }, { label: "Estado" }, { label: "Nota final", align: "r" }],
            rows: courses.map((x) => [x.name, x.term ?? "—", label(L.courseStatus, x.status), x.finalGrade ? String(Number(x.finalGrade)) : "—"]),
            empty: "No cargaste materias.",
          },
        ],
      },
      {
        title: "Notas de evaluaciones",
        blocks: [
          {
            type: "table",
            columns: [{ label: "Fecha", width: "70px" }, { label: "Materia" }, { label: "Evaluación" }, { label: "Nota", align: "r" }],
            rows: graded.map((x) => [
              formatDate(x.date),
              nameOf.get(x.courseId) ?? "—",
              `${label(L.assessmentKind, x.kind)}${x.title ? ` · ${x.title}` : ""}`,
              String(Number(x.grade)),
            ]),
            empty: "Todavía no cargaste notas.",
          },
        ],
      },
    ],
  };
}

// --- Divisas ---

async function divisas(ctx: Ctx): Promise<Built> {
  const today = todayAR();
  const [o, ex] = await Promise.all([fxOverview(ctx, today), fxExposure(ctx, today)]);
  const ars = (v: number | null | undefined, digits = 2) =>
    v === null || v === undefined ? "—" : `$ ${v.toLocaleString("es-AR", { minimumFractionDigits: 0, maximumFractionDigits: digits })}`;
  const pc = (v: number | null | undefined, sign = true) =>
    v === null || v === undefined ? "—" : `${sign && v > 0 ? "+" : ""}${v.toLocaleString("es-AR", { maximumFractionDigits: 1 })} %`;
  if (o.empty)
    return {
      title: "Dólar y monedas",
      eyebrow: "Informe de divisas",
      subtitle: `Al ${formatDate(today)}`,
      sections: [{ title: "Cotizaciones", blocks: [{ type: "note", text: "Todavía no hay cotizaciones: se traen solas varias veces por día." }] }],
    };
  const pick = (k: string) => o.cards.find((c) => c.key === k);
  const buy = buyChannels(o.quotes, 1000);
  const card = cardSavings(o.quotes, 100);
  const top = (dir: "up" | "down") =>
    [...FX_IMPACTS]
      .sort((a, b) => b.sensitivity - a.sensitivity)
      .slice(0, 12)
      .map((i) => {
        const e = dir === "up" ? i.up : i.down;
        return { title: i.title, mark: e.effect === "good" ? "+" : e.effect === "bad" ? "−" : "±", body: e.text };
      });
  const sc = (p: number) => ex.scenarios.find((s) => s.pct === p);
  return {
    title: "Dólar y monedas",
    eyebrow: "Informe de divisas",
    subtitle: `Cotizaciones del ${formatDate(o.updatedAt ?? today)}`,
    facts: [
      { k: "Oficial", v: ars(pick("oficial")?.sell) },
      { k: "MEP", v: ars(pick("bolsa")?.sell), hl: true },
      { k: "Blue", v: ars(pick("blue")?.sell) },
      { k: "Tarjeta", v: ars(pick("tarjeta")?.sell) },
    ],
    sections: [
      {
        title: "Todos los dólares",
        blocks: [
          {
            type: "table",
            columns: [
              { label: "Dólar" },
              { label: "Compra", align: "r" },
              { label: "Venta", align: "r" },
              { label: "Día", align: "r" },
              { label: "30 días", align: "r" },
              { label: "1 año", align: "r" },
              { label: "Brecha", align: "r" },
            ],
            rows: o.cards.map((c) => [
              c.name,
              ars(c.buy),
              ars(c.sell),
              pc(c.changes.d1),
              pc(c.changes.d30),
              pc(c.changes.d365),
              c.key === "oficial" ? "—" : pc(c.gap),
            ]),
          },
          ...(o.others.length
            ? [
                {
                  type: "table",
                  columns: [{ label: "Otras monedas (bancos)" }, { label: "Compra", align: "r" }, { label: "Venta", align: "r" }],
                  rows: o.others.map((x) => [x.name, ars(x.buy), ars(x.sell)]),
                } as ReportBlock,
              ]
            : []),
        ],
      },
      {
        title: "Indicadores",
        blocks: [
          {
            type: "facts",
            items: [
              { k: "Inflación del mes", v: pc(o.indicators.lastInflation?.value ?? null, false) },
              { k: "Inflación 12 meses", v: pc(o.indicators.inflation12, false) },
              { k: "Riesgo país", v: o.indicators.risk ? `${Math.round(o.indicators.risk.value)} pb` : "—" },
              { k: "Plazo fijo (TNA)", v: pc(o.indicators.tna?.value ?? null, false) },
            ],
          },
          ...(o.real
            ? [
                {
                  type: "note",
                  text: `Llevado a pesos de hoy, el oficial estuvo más barato que ahora en el ${o.real.percentile} % de los meses desde ${o.real.since.slice(0, 4)}.`,
                } as ReportBlock,
              ]
            : []),
        ],
      },
      { title: "Qué está pasando", blocks: [{ type: "list", items: o.insights.map((i) => ({ title: i.title, body: i.body })), empty: "Sin novedades." }] },
      {
        title: "Qué conviene hoy",
        blocks: [
          { type: "list", items: o.advice.map((a) => ({ title: a.title, body: a.points.map((x) => `- ${x}`).join("\n") })) },
          ...(buy.channels.length
            ? [
                {
                  type: "table",
                  columns: [{ label: "Comprar US$ 1.000" }, { label: "Precio", align: "r" }, { label: "Pesos", align: "r" }, { label: "Legal" }],
                  rows: buy.channels.map((c) => [c.name, ars(c.price), ars(c.pesos, 0), c.legal ? "Sí" : "No"]),
                  highlight: buy.best ? [buy.channels.findIndex((c) => c.key === buy.best?.key)] : undefined,
                } as ReportBlock,
              ]
            : []),
          ...(card
            ? [
                {
                  type: "note",
                  text: `Un gasto de US$ 100 con tarjeta: pagarlo con dólares propios (${card.via}) te ahorra ${ars(card.savings, 0)}.`,
                } as ReportBlock,
              ]
            : []),
        ],
      },
      {
        title: "Cómo te afecta a vos",
        blocks: ex.has
          ? [
              {
                type: "table",
                columns: [{ label: "Si el dólar…" }, { label: "Tus dólares valen", align: "r" }, { label: "Efecto por mes", align: "r" }],
                rows: [20, 10, -10, -20].map((p) => {
                  const s = sc(p);
                  return [`${p > 0 ? "sube" : "baja"} ${Math.abs(p)} %`, s ? ars(s.wealthArs, 0) : "—", s ? ars(s.monthlyArs, 0) : "—"];
                }),
              },
            ]
          : [{ type: "note", text: "No tenés cuentas, inversiones, cobros ni gastos en dólares cargados: el dólar te afecta por los precios (ver abajo)." }],
      },
      {
        title: "Si el dólar sube",
        pageBreak: true,
        blocks: [
          { type: "list", items: top("up") },
          { type: "note", text: FX_PLAYBOOK.sube.points.join(" ") },
        ],
      },
      {
        title: "Si el dólar baja",
        blocks: [
          { type: "list", items: top("down") },
          { type: "note", text: FX_PLAYBOOK.baja.points.join(" ") },
        ],
      },
    ],
    closing: "Información general con datos públicos (DolarAPI, argentinadatos y Banco Central Europeo). No es una recomendación de inversión.",
  };
}

/** Mercado y tu cartera: termómetros, referencias, el indicador de acciones y el análisis de la cartera. */
async function mercado(ctx: Ctx): Promise<Built> {
  const today = todayAR();
  const [o, a] = await Promise.all([marketOverview(ctx, { today }), portfolioAnalysis(ctx, { period: "1a", today })]);
  const pc = (f: number | null | undefined, d = 1) =>
    f === null || f === undefined || !Number.isFinite(f) ? "—" : `${f > 0 ? "+" : ""}${(f * 100).toLocaleString("es-AR", { maximumFractionDigits: d })} %`;
  const num = (v: number | null | undefined, unit: string) => {
    if (v === null || v === undefined || !Number.isFinite(v)) return "—";
    const n = v.toLocaleString("es-AR", { maximumFractionDigits: Math.abs(v) >= 10_000 ? 0 : 2, minimumFractionDigits: Math.abs(v) >= 10_000 ? 0 : 2 });
    return unit === "USD" || unit === "USD CCL" ? `US$ ${n}` : unit === "ARS" ? `$ ${n}` : unit === "%" ? `${n} %` : `${n} pts`;
  };
  const score = (s: number | null) => (s === null ? "—" : String(Math.round(s)));
  const closing =
    "Datos públicos y gratuitos: data912, Yahoo Finance, CoinGecko y alternative.me. El indicador y el termómetro son análisis técnico: miran el precio pasado y no son una recomendación de compra o venta.";
  if (o.empty)
    return {
      title: "Mercado y tu cartera",
      eyebrow: "Informe de mercado",
      subtitle: `Al ${formatDate(today)}`,
      sections: [
        {
          title: "Mercado",
          blocks: [{ type: "note", text: "Todavía no hay datos del mercado: se traen solos cada mañana y cada media hora en horario de bolsa." }],
        },
      ],
      closing,
    };
  const withData = o.rows.filter((r) => r.signal.score !== null && r.market !== "otro");
  const ranked = [...withData].sort((x, y) => (y.signal.score ?? 0) - (x.signal.score ?? 0));
  const sigRow = (r: (typeof o.rows)[number]) => [
    `${r.ticker} · ${r.name}${r.mine === "tengo" ? " (lo tenés)" : r.mine === "sigo" ? " (lo seguís)" : ""}`,
    `${SIGNAL_LABEL[r.signal.level]} ${score(r.signal.score)}`,
    num(r.signal.price, r.unit),
    pc(r.signal.m1),
    pc(r.signal.y1),
    r.signal.rsi === null ? "—" : String(Math.round(r.signal.rsi)),
  ];
  const sigCols = [
    { label: "Acción" },
    { label: "Señal" },
    { label: "Precio", align: "r" as const },
    { label: "1 mes", align: "r" as const },
    { label: "1 año", align: "r" as const },
    { label: "RSI", align: "r" as const },
  ];
  const mine = o.rows.filter((r) => r.mine);
  const cr = o.thermo.crypto;
  const thermoV = (t: { score: number | null; level: keyof typeof THERMO_LABEL } | null) =>
    !t || t.score === null ? "—" : `${Math.round(t.score)} · ${THERMO_LABEL[t.level]}`;
  const crV = thermoV(cr ? { score: cr.value, level: cr.level } : null);
  const crReading = cr ? `Miedo y codicia cripto (alternative.me): ${Math.round(cr.value)} de 100, ${cr.label.toLowerCase()}.` : "Sin datos.";
  const sections: ReportSection[] = [
    {
      title: "Termómetro: ¿miedo o codicia?",
      blocks: [
        {
          type: "facts",
          items: [
            { k: "Argentina", v: thermoV(o.thermo.ar) },
            { k: "EE. UU.", v: thermoV(o.thermo.us) },
            { k: "Cripto", v: crV },
          ],
        },
        {
          type: "list",
          items: [
            { title: "Argentina (panel líder)", body: o.thermo.ar.reading },
            { title: "EE. UU. (S&P 500)", body: o.thermo.us.reading },
            { title: "Cripto", body: crReading },
          ],
        },
      ],
    },
    {
      title: "Referencias",
      blocks: [
        {
          type: "table",
          columns: [
            { label: "Referencia" },
            { label: "Último", align: "r" },
            { label: "Día", align: "r" },
            { label: "1 mes", align: "r" },
            { label: "En el año", align: "r" },
            { label: "1 año", align: "r" },
          ],
          rows: o.refs.map((r) => [r.label, num(r.price, r.unit), pc(r.d1), pc(r.m1), pc(r.ytd), pc(r.y1)]),
        },
        ...(o.sectorsUs.length
          ? [
              {
                type: "bars",
                rows: [...o.sectorsUs]
                  .sort((x, y) => (y.perf?.m3 ?? 0) - (x.perf?.m3 ?? 0))
                  .map((s) => ({ label: `${s.name} (3 meses)`, value: Math.abs(s.perf?.m3 ?? 0), display: pc(s.perf?.m3) })),
              } as ReportBlock,
            ]
          : []),
      ],
    },
    {
      title: "Indicador de acciones",
      pageBreak: true,
      blocks: [
        {
          type: "facts",
          items: [
            { k: "Con datos", v: String(o.breadth.total) },
            { k: "Alcistas", v: String(o.breadth.up), hl: true },
            { k: "Neutrales", v: String(o.breadth.neutral) },
            { k: "Bajistas", v: String(o.breadth.down) },
          ],
        },
        { type: "subtitle", text: "Las más fuertes" },
        { type: "table", columns: sigCols, rows: ranked.slice(0, 12).map(sigRow), empty: "Sin datos." },
        { type: "subtitle", text: "Las más débiles" },
        { type: "table", columns: sigCols, rows: ranked.slice(-8).reverse().map(sigRow), empty: "Sin datos." },
        {
          type: "note",
          text: "Puntaje de 0 a 100 que suma tendencia (medias de 50 y 200 días), impulso (1, 3 y 6 meses), fuerza contra su mercado, RSI y distancia al máximo del año. Las argentinas se miden en dólares (contado con liqui).",
        },
      ],
    },
    {
      title: "Lo tuyo en el indicador",
      blocks: [
        {
          type: "list",
          items: mine.map((r) => ({
            title: `${r.ticker} · ${r.name}`,
            meta: `${r.mine === "tengo" ? "Lo tenés" : "Lo seguís"} · ${SECTOR_LABEL[r.sector]} · ${SIGNAL_LABEL[r.signal.level]} ${score(r.signal.score)}`,
            body: r.signal.summary,
          })),
          empty: "No tenés activos ni seguimientos que tengan precio de mercado.",
        },
      ],
    },
  ];
  if (!a.empty) {
    const r1 = a.risk1y;
    sections.push(
      {
        title: "Tu cartera en el último año",
        pageBreak: true,
        blocks: [
          {
            type: "facts",
            items: [
              { k: "Valor", v: usd(a.valueUsd), hl: true },
              { k: "Rendimiento (en US$)", v: pc(a.ret) },
              ...a.vsBenches.map((b) => ({ k: b.label, v: pc(b.ret) })),
            ],
          },
          {
            type: "facts",
            items: [
              { k: "En pesos", v: pc(a.ars.ret) },
              { k: "Inflación", v: pc(a.ars.inflation) },
              { k: "Dólar MEP", v: pc(a.ars.mep) },
              { k: "Volatilidad", v: pc(r1.vol, 0).replace("+", "") },
              { k: "Peor caída", v: pc(r1.maxDrawdown) },
              { k: "Sharpe", v: r1.sharpe === null ? "—" : r1.sharpe.toLocaleString("es-AR", { maximumFractionDigits: 2 }) },
            ],
          },
          {
            type: "table",
            columns: [{ label: "Posición" }, { label: "Peso", align: "r" }, { label: "Valor", align: "r" }],
            rows: a.holdings.slice(0, 20).map((h) => [h.symbol, `${h.weight.toLocaleString("es-AR", { maximumFractionDigits: 1 })} %`, usd(h.valueUsd)]),
          },
        ],
      },
      {
        title: `Chequeo de salud: ${a.health.score} de 100 (${a.health.label.toLowerCase()})`,
        blocks: [
          {
            type: "list",
            items: a.health.findings.map((f) => ({ title: f.title, mark: f.tone === "good" ? "✓" : f.tone === "warn" ? "!" : "✗", body: f.text })),
            empty: "Sin observaciones.",
          },
          {
            type: "bars",
            rows: a.exposure.moneda.map((x) => ({ label: x.key, value: x.pct, display: `${x.pct.toLocaleString("es-AR", { maximumFractionDigits: 0 })} %` })),
          },
        ],
      },
      ...(a.dividends.estimates.length || a.dividends.received.length
        ? [
            {
              title: "Dividendos",
              blocks: [
                {
                  type: "facts",
                  items: [
                    { k: "Cobrados (12 meses)", v: usd(a.dividends.receivedUsd) },
                    { k: "Estimado por año", v: usd(a.dividends.estimatedUsd), hl: true },
                  ],
                },
                {
                  type: "table",
                  columns: [{ label: "Acción" }, { label: "Rinde", align: "r" }, { label: "Por año", align: "r" }, { label: "Próximo (estimado)" }],
                  rows: a.dividends.estimates.map((e) => [
                    e.symbol,
                    `${e.yieldPct.toLocaleString("es-AR", { maximumFractionDigits: 1 })} %`,
                    usd(e.annualUsd),
                    e.next ? formatDate(e.next) : "—",
                  ]),
                  empty: "Sin estimaciones.",
                },
              ],
            } as ReportSection,
          ]
        : []),
    );
  }
  return {
    title: "Mercado y tu cartera",
    eyebrow: "Informe de mercado",
    subtitle: `Datos al ${formatDate(o.dataDay ?? today)}`,
    facts: [
      { k: "Argentina", v: thermoV(o.thermo.ar) },
      { k: "EE. UU.", v: thermoV(o.thermo.us) },
      { k: "Cripto", v: crV },
      { k: "Alcistas", v: `${o.breadth.up} de ${o.breadth.total}`, hl: true },
    ],
    sections,
    closing,
  };
}

const BUILDERS: Record<ReportKey, (ctx: Ctx, p: Period) => Promise<Built>> = {
  ventas,
  compras,
  presupuestos,
  inversiones: (ctx) => inversiones(ctx),
  vida: (ctx) => vida(ctx),
  divisas: (ctx) => divisas(ctx),
  mercado: (ctx) => mercado(ctx),
  clientes: (ctx) => clientes(ctx),
  proyectos,
  tareas,
  agenda,
  tiempo,
  repositorios: (ctx) => repositorios(ctx),
  objetivos: (ctx) => objetivos(ctx),
  conviene: (ctx) => conviene(ctx),
  notas,
  facultad: (ctx) => facultad(ctx),
};

/** Arma el informe pedido (verifica permiso). */
export async function buildReport(ctx: Ctx, key: string, period: Period): Promise<ReportDoc> {
  const def = reportDef(key);
  if (!def) throw notFound("Informe");
  if (!def.allowed(ctx)) throw forbidden("No tenés permiso para este informe");
  const [brand, b] = await Promise.all([reportBrand(ctx), BUILDERS[def.key](ctx, period)]);
  return { brand, generatedOn: todayAR(), short: `${b.title}${b.subtitle ? ` · ${b.subtitle}` : ""}`, ...b };
}
