import "server-only";
import { formatDate } from "@agencyos/core";
import { ACTION_LABEL, EXIT_LABEL, type Metrics, type TodayAction } from "@agencyos/core/strategy";
import { type Robustness, VERDICT_LABEL, VERDICT_TEXT } from "@agencyos/core/strategy-lab";
import type { analyzeRules } from "@agencyos/modules/strategy/queries";
import { Badge, BlockCard, Card, Gauge, PriceLine } from "@agencyos/ui";
import { AlertTriangle, CalendarRange, CheckCircle2, CircleSlash, Code2, FlaskConical, ListChecks, ScrollText, TrendingUp, XCircle } from "lucide-react";
import type { ReactNode } from "react";
import { Stat } from "@/components/invest/server";
import { Pct, pctF, priceOf, toneOf } from "@/components/market/ui";
import { CodeTabs } from "./code-tabs";

export type Analysis = Extract<Awaited<ReturnType<typeof analyzeRules>>, { ok: true }>;
type Verdict = Robustness["verdict"];

export const VERDICT_TONE: Record<Verdict, "success" | "info" | "warning" | "danger"> = {
  robusta: "success",
  prometedora: "info",
  fragil: "warning",
  suerte: "danger",
};
export const ACTION_TONE: Record<TodayAction, "success" | "danger" | "info" | "neutral"> = {
  comprar: "success",
  vender: "danger",
  mantener: "info",
  esperar: "neutral",
};

/** Nota de 0 a 100 con su veredicto en palabras (el color acompaña al texto). */
export function VerdictBadge({ verdict, score }: { verdict: Verdict | null | undefined; score: number | null | undefined }) {
  if (!verdict) return <Badge>Sin probar</Badge>;
  return (
    <Badge tone={VERDICT_TONE[verdict]}>
      {VERDICT_LABEL[verdict]}
      {score !== null && score !== undefined ? <span className="font-mono tabular-nums">· {score}</span> : null}
    </Badge>
  );
}

export function ActionBadge({ action }: { action: TodayAction }) {
  return <Badge tone={ACTION_TONE[action]}>{ACTION_LABEL[action]}</Badge>;
}

const TEST_ICON = {
  ok: <CheckCircle2 className="size-4 text-success" aria-hidden />,
  regular: <AlertTriangle className="size-4 text-warning" aria-hidden />,
  mal: <XCircle className="size-4 text-danger" aria-hidden />,
  sin_datos: <CircleSlash className="size-4 text-text-faint" aria-hidden />,
} as const;
const TEST_WORD = { ok: "Bien", regular: "Regular", mal: "Mal", sin_datos: "Sin datos" } as const;

/** Lista de pruebas de robustez con su resultado en palabras. */
export function TestList({ tests }: { tests: { key: string; label: string; status: string; text: string; points?: number; max?: number }[] }) {
  return (
    <ul className="flex flex-col divide-y divide-border">
      {tests.map((t) => {
        const st = (t.status in TEST_ICON ? t.status : "sin_datos") as keyof typeof TEST_ICON;
        return (
          <li key={t.key} className="flex gap-3 py-2.5">
            <span className="mt-0.5 shrink-0">{TEST_ICON[st]}</span>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-[14px] font-medium">
                <span>{t.label}</span>
                <span className="font-mono text-[12px] font-normal text-text-muted">
                  {TEST_WORD[st]}
                  {t.max ? ` · ${t.points ?? 0}/${t.max}` : ""}
                </span>
              </p>
              <p className="mt-0.5 text-[13px] leading-relaxed text-text-muted">{t.text}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function WordsBlock({ title, items, empty }: { title: string; items: string[]; empty?: string }) {
  return (
    <div>
      <p className="mb-1 text-[12px] font-medium text-text-muted">{title}</p>
      {items.length ? (
        <ul className="flex flex-col gap-1 text-[14px] leading-relaxed">
          {items.map((t) => (
            <li key={t} className="flex gap-2">
              <span aria-hidden className="text-text-faint">
                ·
              </span>
              <span>{t}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[14px] text-text-faint">{empty}</p>
      )}
    </div>
  );
}

/** Las reglas en palabras: cuándo compra (todas), cuándo vende (cualquiera) y el manejo del riesgo. */
export function RulesWords({ words }: { words: { entry: string[]; exit: string[]; risk: string[] } }) {
  return (
    <div className="flex flex-col gap-3">
      <WordsBlock title={words.entry.length > 1 ? "Compra cuando se cumplen todas:" : "Compra cuando:"} items={words.entry} />
      <WordsBlock
        title={words.exit.length > 1 ? "Vende cuando se cumple cualquiera:" : "Vende cuando:"}
        items={words.exit}
        empty="Sin regla de venta: sale por el riesgo."
      />
      {words.risk.length ? <WordsBlock title="Cuidado del riesgo:" items={words.risk} /> : null}
    </div>
  );
}

/** Qué dice con el último cierre. */
export function TodayCard({ today, unit, extra }: { today: Analysis["today"]; unit: string; extra?: ReactNode }) {
  const t = today;
  const text =
    t.action === "comprar"
      ? "Se cumplieron las condiciones para comprar con el último cierre: la estrategia compraría en la próxima rueda."
      : t.action === "vender"
        ? t.exitReason && t.exitReason !== "regla"
          ? `Salió por ${EXIT_LABEL[t.exitReason].toLowerCase()} con el último cierre.`
          : "Se cumplió una condición para vender con el último cierre: vendería en la próxima rueda."
        : t.action === "mantener"
          ? "Está comprada y no hay señal de venta: seguiría adentro."
          : "No está comprada y no hay señal de compra: esperaría.";
  return (
    <Card className="flex flex-col gap-3 p-4 md:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-mono text-[11px] uppercase tracking-[0.04em] text-text-muted">Qué dice hoy{t.day ? ` · cierre del ${formatDate(t.day)}` : ""}</p>
        {extra}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-[24px] font-semibold leading-none">{ACTION_LABEL[t.action]}</span>
        {t.price !== null ? <span className="font-mono text-[14px] tabular-nums text-text-muted">{priceOf(t.price, unit)}</span> : null}
      </div>
      <p className="text-[14px] leading-relaxed text-text-muted">{text}</p>
      {t.inPosition && t.entryDay ? (
        <p className="text-[13px] text-text-muted">
          Compró el {formatDate(t.entryDay)} a {priceOf(t.entryPrice, unit)}: va <Pct f={t.openReturn} label="desde la compra" />.
          {t.stopLevel ? ` El stop está en ${priceOf(t.stopLevel, unit)}.` : ""}
        </p>
      ) : null}
    </Card>
  );
}

/** Nota grande con el veredicto, lo que significa y por qué tiene techo. */
export function VerdictCard({ rob }: { rob: Pick<Robustness, "score" | "verdict" | "warnings"> }) {
  return (
    <Card className="flex flex-col items-center gap-4 p-4 md:flex-row md:items-start md:p-5">
      <Gauge value={rob.score} caption={VERDICT_LABEL[rob.verdict]} label="Confianza" className="w-48 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p className="font-mono text-[11px] uppercase tracking-[0.04em] text-text-muted">¿Es de confianza o fue suerte?</p>
        <p className="text-[15px] leading-relaxed">{VERDICT_TEXT[rob.verdict]}</p>
        {rob.warnings.length ? (
          <ul className="flex flex-col gap-1.5">
            {rob.warnings.map((w) => (
              <li key={w} className="flex gap-2 text-[13px] text-warning">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>{w}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </Card>
  );
}

export function MetricStats({ m }: { m: Metrics }) {
  const yrs = m.years.toLocaleString("es-AR", { maximumFractionDigits: 1 });
  return (
    <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
      <Stat title="Por año" hint={<>Comprar y quedarse: {pctF(m.buyHold.cagr)}</>}>
        <span className={toneOf(m.cagr)}>{pctF(m.cagr)}</span>
      </Stat>
      <Stat title="Peor caída" hint={<>Comprar y quedarse: {pctF(m.buyHold.maxDrawdown)}</>}>
        <span className={toneOf(m.maxDrawdown)}>{pctF(m.maxDrawdown)}</span>
      </Stat>
      <Stat title="Operaciones" hint={`En ${yrs} años · comprado ${Math.round(m.exposure * 100)} % del tiempo`}>
        {m.trades}
      </Stat>
      <Stat title="Ganadoras" hint={m.avgWin !== null && m.avgLoss !== null ? `Ganan ${pctF(m.avgWin)} · pierden ${pctF(m.avgLoss)}` : undefined}>
        {m.winRate === null ? "—" : `${Math.round(m.winRate * 100)} %`}
      </Stat>
    </div>
  );
}

/** Todo el análisis de unas reglas sobre un activo (para Probar y para la ficha). */
export function StrategyReport({ a, symbolLabel }: { a: Analysis; symbolLabel: string }) {
  const m = a.metrics;
  const rob = a.robustness;
  const money = a.unit === "ARS" ? "$" : "US$";
  const last = a.chart.at(-1);
  const trades = a.trades.slice(0, 40);
  return (
    <div className="flex flex-col gap-4">
      <VerdictCard rob={rob} />
      <MetricStats m={m} />

      <BlockCard icon={<TrendingUp />} title={`Si hubieras puesto ${money} 100 el ${formatDate(m.from)}`}>
        <PriceLine
          points={a.chart.map((p) => ({ day: p.day, value: p.strategy }))}
          lines={[{ label: "Comprar y quedarse", color: "var(--text-muted)", dashed: true, values: a.chart.map((p) => p.buyHold) }]}
          format={(v) => `${money} ${Math.round(v).toLocaleString("es-AR")}`}
          mainLabel="La estrategia"
          label={`Con la estrategia hoy tendrías ${money} ${Math.round(last?.strategy ?? 100)}; comprando y quedándote, ${money} ${Math.round(last?.buyHold ?? 100)}`}
        />
        <p className="mt-3 text-[13px] leading-relaxed text-text-muted">
          {symbolLabel}, en {a.unit === "ARS" ? "pesos" : "dólares"}, con costos de cada compra y venta. La línea de puntos es comprar el primer día y no tocar
          nada. La prueba con datos nuevos usa lo que pasó desde el {formatDate(rob.isEndDay)}.
        </p>
      </BlockCard>

      <div className="grid gap-4 lg:grid-cols-2">
        <BlockCard icon={<ListChecks />} title="Las pruebas">
          <TestList tests={rob.tests} />
        </BlockCard>
        <div className="flex flex-col gap-4">
          <BlockCard icon={<ScrollText />} title="Las reglas">
            <RulesWords words={a.words} />
          </BlockCard>
          {rob.others.length ? (
            <BlockCard icon={<FlaskConical />} title="En otros activos (mismas reglas)">
              <ul className="flex flex-col divide-y divide-border text-[13px]">
                {rob.others.map((o) => (
                  <li key={o.key} className="flex items-baseline justify-between gap-3 py-1.5">
                    <span className="font-medium">{o.label}</span>
                    <span className="flex gap-3">
                      <Pct f={o.totalReturn} label="la estrategia" />
                      <span className="text-text-faint">
                        vs <span className="font-mono tabular-nums">{pctF(o.buyHold)}</span>
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-[12px] text-text-faint">Rendimiento total con la estrategia vs comprar y quedarse, en el mismo período.</p>
            </BlockCard>
          ) : null}
        </div>
      </div>

      <BlockCard icon={<CalendarRange />} title="Año por año">
        <ul className="grid grid-cols-1 gap-x-6 text-[13px] sm:grid-cols-2 lg:grid-cols-3">
          {a.yearly.map((y) => (
            <li key={y.year} className="flex items-baseline justify-between gap-3 border-b border-border py-1.5">
              <span className="font-medium">{y.year}</span>
              <span className="flex gap-3">
                <Pct f={y.strategy} label="la estrategia" />
                <span className="w-20 text-right font-mono tabular-nums text-text-faint">
                  <span className="sr-only">comprar y quedarse </span>
                  {pctF(y.buyHold)}
                </span>
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[12px] text-text-faint">A la izquierda la estrategia; en gris, comprar y quedarse.</p>
      </BlockCard>

      <details className="group rounded-[var(--radius-card)] border border-border bg-surface p-4 md:p-5">
        <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-[13px] font-semibold">
          <ListChecks className="size-4 text-text-muted" aria-hidden /> Las {m.trades} operaciones
          {a.trades.length > trades.length ? ` (las últimas ${trades.length})` : ""}
        </summary>
        {trades.length ? (
          <ul className="mt-2 flex flex-col divide-y divide-border text-[13px]">
            {trades.map((t) => (
              <li key={`${t.entryDay}-${t.exitDay}`} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-1.5">
                <span>
                  {formatDate(t.entryDay)} → {t.reason === "abierta" ? "sigue" : formatDate(t.exitDay)}
                  <span className="ml-2 text-[12px] text-text-faint">
                    {t.bars} {t.bars === 1 ? "rueda" : "ruedas"} · {EXIT_LABEL[t.reason]}
                  </span>
                </span>
                <Pct f={t.ret} label="en la operación" />
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-[13px] text-text-muted">No operó en este período.</p>
        )}
      </details>

      <details className="rounded-[var(--radius-card)] border border-border bg-surface p-4 md:p-5">
        <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-[13px] font-semibold">
          <Code2 className="size-4 text-text-muted" aria-hidden /> Llevarla a TradingView o Python
        </summary>
        <CodeTabs pine={a.code.pine} python={a.code.python} />
      </details>
    </div>
  );
}

export function LabFootnote() {
  return (
    <p className="mt-6 text-[12px] leading-relaxed text-text-faint">
      Simulación con cierres diarios: solo compras (sin ventas en corto), todo el capital en cada operación, la señal se calcula al cierre y se opera al cierre
      de la rueda siguiente, con el costo que elegiste en cada compra y cada venta. No incluye impuestos ni dividendos. Es una regla probada con el pasado, no
      una recomendación: vos decidís. Precios: data912, Yahoo Finance y dólar contado con liqui de argentinadatos.
    </p>
  );
}
