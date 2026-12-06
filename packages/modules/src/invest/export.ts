import { assertCan, type Ctx, LP, label, todayAR } from "@agencyos/core";
import type { XCell, XSheet } from "../shared/xlsx";
import { journalTrades } from "./journal";
import { getPlanning } from "./planning";
import { getPortfolio, loadInvest } from "./queries";
import { incomeEvents } from "./retirement";
import { allSnapshots } from "./snapshots";

const n = (v: number | string | null | undefined, d = 2): XCell => {
  if (v === null || v === undefined || v === "") return null;
  const x = Number(v);
  return Number.isFinite(x) ? { n: x.toFixed(d) } : null;
};
const t = (v: string | null | undefined): XCell => (v ? v : null);

/** Excel de inversiones: cartera, operaciones con el diario, operaciones cerradas, fotos diarias, cobros y tus reglas. */
export async function investExport(ctx: Ctx, opts: { today?: string } = {}): Promise<{ baseName: string; sheets: XSheet[] }> {
  assertCan(ctx, "read", "investment");
  const today = opts.today ?? todayAR();
  const [p, { assets, byAsset }, trades, snaps, planning, income] = await Promise.all([
    getPortfolio(ctx, { today }),
    loadInvest(ctx),
    journalTrades(ctx),
    allSnapshots(ctx),
    getPlanning(ctx),
    incomeEvents(ctx, { since: "1900-01-01" }),
  ]);

  const cartera: XCell[][] = [
    [
      "Símbolo",
      "Nombre",
      "Tipo",
      "Moneda",
      "Broker",
      "Cantidad",
      "Precio promedio",
      "Último precio",
      "Valor",
      "Valor (US$)",
      "Peso (%)",
      "Ganancia no realizada",
      "Realizado",
      "Cobrado",
      "Comisiones",
    ],
    ...p.holdings.map((h) => [
      h.symbol,
      t(h.name),
      label(LP.investKind, h.kind),
      h.currency,
      t(h.broker),
      n(h.position.quantity, 8),
      n(h.position.avgCost, 4),
      n(h.lastPrice, 4),
      n(h.position.marketValue),
      n(h.valueUsd),
      n(h.weight),
      n(h.position.unrealized),
      n(h.position.realized),
      n(h.position.income),
      n(h.position.fees),
    ]),
  ];

  const symbolOf = new Map(assets.map((a) => [a.id, a]));
  const ops: XCell[][] = [
    [
      "Fecha",
      "Símbolo",
      "Moneda",
      "Tipo",
      "Cantidad",
      "Precio",
      "Comisión",
      "Monto",
      "Stop",
      "Objetivo",
      "Setup",
      "Cómo me sentía",
      "Errores",
      "Disciplina (1-5)",
      "Aprendizaje",
      "Nota",
    ],
  ];
  const txs = [...byAsset.values()].flat().sort((a, b) => a.date.localeCompare(b.date));
  for (const x of txs) {
    const a = symbolOf.get(x.assetId);
    if (!a) continue;
    ops.push([
      x.date,
      a.symbol,
      a.currency,
      label(LP.investTxKind, x.kind),
      n(x.quantity, 8),
      n(x.price, 4),
      n(x.fee),
      n(x.amount),
      n(x.plannedStop, 4),
      n(x.plannedTarget, 4),
      t(x.setup),
      x.emotion ? label(LP.journalEmotion, x.emotion) : null,
      x.mistakes.length ? x.mistakes.map((m) => label(LP.journalMistake, m)).join(", ") : null,
      x.discipline === null ? null : { n: String(x.discipline) },
      t(x.lesson),
      t(x.note),
    ]);
  }

  const diario: XCell[][] = [
    [
      "Entrada",
      "Salida",
      "Símbolo",
      "Moneda",
      "Cantidad",
      "Precio entrada",
      "Precio salida",
      "Resultado",
      "Resultado (US$)",
      "Rendimiento (%)",
      "Días",
      "R",
      "Setup",
      "Errores",
    ],
    ...trades.map((x) => [
      x.entryDate,
      x.exitDate,
      x.symbol,
      x.currency,
      n(x.quantity, 8),
      n(x.entryPrice, 4),
      n(x.exitPrice, 4),
      n(x.pnl),
      n(x.pnlUsd),
      n(x.returnPct * 100),
      n(x.days, 0),
      n(x.r),
      t(x.setup),
      x.mistakes.length ? x.mistakes.map((m) => label(LP.journalMistake, m)).join(", ") : null,
    ]),
  ];

  const fotos: XCell[][] = [
    ["Día", "Valor (US$)", "Costo (US$)", "Dólar MEP", "Posiciones"],
    ...snaps.map((s) => [
      s.day,
      n(s.valueUsd),
      n(s.costUsd),
      n(s.fxRate, 4),
      s.positions.map((x) => `${x.symbol} ${Number(x.quantity).toLocaleString("es-AR", { maximumFractionDigits: 8 })}`).join(" · "),
    ]),
  ];

  const cobros: XCell[][] = [["Fecha", "Símbolo", "Monto (US$)"], ...income.sort((a, b) => a.day.localeCompare(b.day)).map((e) => [e.day, e.symbol, n(e.usd)])];

  const plan: XCell[][] = [
    ["Regla", "Valor"],
    ["Arriesgar por operación (%)", n(planning.riskPct)],
    ["Tope por posición (%)", n(planning.maxPositionPct)],
    ["Gasto por mes (US$)", n(planning.monthlyExpenseUsd)],
    ["Sacar por año para vivir de rentas (%)", n(planning.withdrawalPct)],
    ["Años que tiene que durar", n(planning.horizonYears, 0)],
    ["Inflación en dólares (%)", n(planning.usdInflationPct)],
    ["Exportado", today],
    ["Valor de la cartera (US$)", n(p.totals.valueUsd)],
  ];

  return {
    baseName: `inversiones-${today}`,
    sheets: [
      { name: "Cartera", rows: cartera },
      { name: "Operaciones", rows: ops },
      { name: "Diario", rows: diario },
      { name: "Fotos diarias", rows: fotos },
      { name: "Cobros", rows: cobros },
      { name: "Plan", rows: plan },
    ],
  };
}
