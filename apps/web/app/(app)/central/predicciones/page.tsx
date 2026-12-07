import { formatMoney } from "@agencyos/core";
import { FORECAST_METHOD_LABEL } from "@agencyos/core/forecast";
import {
  FORECAST_SUBJECT_LABEL,
  FORECAST_SUBJECTS,
  type ForecastSubject,
  forecastAccuracy,
  forecastOverview,
  forecastVenture,
  stockForecast,
} from "@agencyos/modules/forecast/service";
import { BlockCard, Button, Card, EmptyState } from "@agencyos/ui";
import { ArrowLeft, Boxes, ChartSpline, Crosshair, TrendingUp } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ForecastChart } from "@/components/central/forecast-chart";
import { SaveForecastButton } from "@/components/central/forecast-forms";
import { CentralHeader, centralCtx, Stat } from "@/components/central/server";
import { SelectField } from "@/components/fields";

export const metadata = { title: "Predicciones" };

const UUID = /^[0-9a-f-]{36}$/i;
const monthLabel = (m: string | undefined) =>
  m ? new Date(`${m}-01T12:00:00`).toLocaleDateString("es-AR", { month: "short", year: "numeric", timeZone: "America/Argentina/Buenos_Aires" }) : "—";

export default async function PrediccionesPage({ searchParams }: { searchParams: Promise<{ negocio?: string; tema?: string; meses?: string }> }) {
  const sp = await searchParams;
  const ctx = await centralCtx();
  if (sp.negocio && UUID.test(sp.negocio)) return <VentureForecastView ventureId={sp.negocio} subjectRaw={sp.tema} monthsRaw={sp.meses} />;
  const overview = await forecastOverview(ctx);
  return (
    <div className="mx-auto max-w-5xl">
      <CentralHeader
        active="predicciones"
        title="Predicciones"
        description="Cuánto vas a vender si nada cambia, con un rango probable y no un número mágico. Usa solo los meses que cargaste en Negocios y mide cuánto acierta."
      />
      {overview.length ? (
        <ul className="grid gap-3 md:grid-cols-2 [&>*]:min-w-0">
          {overview.map((v) => (
            <li key={v.id}>
              <Card className="p-0">
                <Link href={`/central/predicciones?negocio=${v.id}`} className="flex flex-col gap-1.5 rounded-[inherit] p-4 hover:bg-surface-2 md:p-5">
                  <span className="font-medium">{v.name}</span>
                  {v.next ? (
                    <>
                      <span className="text-[13px] text-text-muted">Ventas estimadas de {monthLabel(v.next.period)}</span>
                      <span className="text-[20px] font-semibold tabular-nums">{formatMoney(String(Math.round(v.next.value ?? 0)), v.currency)}</span>
                      <span className="text-[12px] text-text-muted tabular-nums">
                        Rango probable (80 %): {formatMoney(String(Math.round(v.next.lo80 ?? 0)), v.currency)} a{" "}
                        {formatMoney(String(Math.round(v.next.hi80 ?? 0)), v.currency)}
                      </span>
                    </>
                  ) : (
                    <span className="text-[13px] text-text-muted">{v.reason}</span>
                  )}
                  <span className="text-[12px] text-text-faint">
                    {v.months} {v.months === 1 ? "mes cerrado seguido" : "meses cerrados seguidos"}
                    {v.anomalies ? ` · ${v.anomalies} ${v.anomalies === 1 ? "mes raro" : "meses raros"}` : ""}
                  </span>
                </Link>
              </Card>
            </li>
          ))}
        </ul>
      ) : (
        <Card>
          <EmptyState
            icon={<ChartSpline />}
            title="Sin negocios para pronosticar"
            description="Las predicciones salen de los meses que cargás en cada negocio (hacen falta al menos 4 seguidos)."
            action={
              <Link href="/negocios" className="text-accent underline underline-offset-2">
                Ir a Negocios
              </Link>
            }
          />
        </Card>
      )}
    </div>
  );
}

async function VentureForecastView({ ventureId, subjectRaw, monthsRaw }: { ventureId: string; subjectRaw?: string; monthsRaw?: string }) {
  const ctx = await centralCtx();
  const subject: ForecastSubject = (FORECAST_SUBJECTS as readonly string[]).includes(subjectRaw ?? "") ? (subjectRaw as ForecastSubject) : "venture_sales";
  const horizon = Math.max(1, Math.min(6, Number(monthsRaw) || 3));
  const f = await forecastVenture(ctx, ventureId, subject, { horizon }).catch(() => null);
  if (!f) notFound();
  const [acc, stock] = await Promise.all([forecastAccuracy(ctx, ventureId, subject), stockForecast(ctx, ventureId)]);
  const c = f.venture.currency;
  const m = (n: number) => formatMoney(String(Math.round(n)), c);
  const r = f.result;
  const points = r.ok ? r.points.map((p, i) => ({ ...p, period: f.periods[i] ?? "" })) : [];
  return (
    <div className="mx-auto max-w-5xl">
      <CentralHeader
        active="predicciones"
        title={`Predicciones · ${f.venture.name}`}
        description="Estimación si nada cambia, con rangos. Solo con meses reales cerrados."
      />
      <Link href="/central/predicciones" className="mb-4 inline-flex min-h-11 items-center gap-1.5 text-[13px] text-text-muted hover:text-text">
        <ArrowLeft className="size-4" aria-hidden />
        Todos los negocios
      </Link>
      <div className="flex flex-col gap-5">
        <form action="/central/predicciones" className="flex flex-col gap-3 md:flex-row md:items-end">
          <input type="hidden" name="negocio" value={ventureId} />
          <SelectField
            label="Qué estimar"
            name="tema"
            defaultValue={subject}
            options={FORECAST_SUBJECTS.map((s) => ({ value: s, label: FORECAST_SUBJECT_LABEL[s] }))}
            className="md:w-56"
          />
          <SelectField
            label="Meses hacia adelante"
            name="meses"
            defaultValue={String(horizon)}
            options={[1, 2, 3, 4, 5, 6].map((n) => ({ value: String(n), label: String(n) }))}
            className="md:w-44"
          />
          <Button type="submit" variant="secondary">
            Ver
          </Button>
        </form>

        {f.warnings.length ? (
          <Card className="border-warning/40 p-4 text-[13px] md:p-5">
            <ul className="flex list-disc flex-col gap-1 pl-5">
              {f.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </Card>
        ) : null}

        {r.ok ? (
          <>
            <BlockCard
              icon={<TrendingUp />}
              title={`${FORECAST_SUBJECT_LABEL[subject]}: real y estimado`}
              action={<SaveForecastButton ventureId={ventureId} subject={subject} horizon={horizon} />}
            >
              <ForecastChart
                history={f.history}
                points={points}
                label={`${FORECAST_SUBJECT_LABEL[subject]} de ${f.venture.name}: ${f.history.length} meses reales y ${points.length} estimados con rango`}
              />
              <ul className="mt-4 flex flex-col divide-y divide-border text-[13px]">
                {points.map((p) => (
                  <li key={p.period} className="flex flex-col gap-0.5 py-2 md:flex-row md:items-center md:justify-between">
                    <span className="font-medium">{monthLabel(p.period)}</span>
                    <span className="tabular-nums">
                      {m(p.value)}
                      <span className="block text-[12px] text-text-muted md:inline md:ml-2">
                        80 %: {m(p.lo80)} a {m(p.hi80)} · 95 %: {m(p.lo95)} a {m(p.hi95)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-[12px] text-text-faint">
                Método: {FORECAST_METHOD_LABEL[r.method]}, elegido porque fue el que menos se equivocó al probarlo con tus meses anteriores. Con {r.n} meses
                reales. Ocho de cada diez veces el valor real debería caer en el rango del 80 %.
              </p>
            </BlockCard>
            <BlockCard icon={<Crosshair />} title="Cómo se eligió el método">
              <ul className="flex flex-col gap-1.5 text-[13px]">
                {r.backtest.map((b) => (
                  <li key={b.method} className="flex flex-col md:flex-row md:justify-between md:gap-3">
                    <span className={b.method === r.method ? "font-medium" : "text-text-muted"}>
                      {FORECAST_METHOD_LABEL[b.method]}
                      {b.method === r.method ? " (elegido)" : ""}
                    </span>
                    <span className="tabular-nums text-text-muted">
                      error medio {m(b.mae)}
                      {b.mape !== null ? ` · ${b.mape.toLocaleString("es-AR", { maximumFractionDigits: 1 })} %` : ""} · {b.n} pruebas
                    </span>
                  </li>
                ))}
              </ul>
            </BlockCard>
          </>
        ) : (
          <Card>
            <EmptyState
              icon={<ChartSpline />}
              title="Todavía no se puede estimar"
              description={r.reason}
              action={
                <Link href={`/negocios/${ventureId}`} className="text-accent underline underline-offset-2">
                  Cargar meses en el negocio
                </Link>
              }
            />
          </Card>
        )}

        {f.anomalies.length ? (
          <BlockCard icon={<Crosshair />} title="Meses fuera de lo normal">
            <ul className="flex flex-col gap-1 text-[13px]">
              {f.anomalies.map((a) => (
                <li key={a.month}>
                  {monthLabel(a.month)}: {m(a.value)} ({a.direction === "alto" ? "mucho más alto" : "mucho más bajo"} que lo habitual). Revisá si fue algo
                  puntual o un error de carga.
                </li>
              ))}
            </ul>
          </BlockCard>
        ) : null}

        <BlockCard icon={<Crosshair />} title="¿Cuánto acertó?">
          {acc.stats ? (
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 [&>*]:min-w-0">
                <Stat title="Meses comparados">{acc.stats.n}</Stat>
                <Stat title="Error medio">{m(acc.stats.mae)}</Stat>
                <Stat title="Dentro del rango 80 %" hint="Lo esperable: cerca de 80 %">
                  {acc.stats.coverage80 === null ? "—" : `${Math.round(acc.stats.coverage80)} %`}
                </Stat>
              </div>
              <ul className="flex flex-col divide-y divide-border text-[13px]">
                {acc.compared.map((x) => (
                  <li key={x.period} className="flex flex-col py-2 md:flex-row md:justify-between md:gap-3">
                    <span>{monthLabel(x.period)}</span>
                    <span className="tabular-nums">
                      Estimado {m(x.pred)} · Real {m(x.actual)}{" "}
                      <span className={x.inside ? "text-success" : "text-warning"}>{x.inside ? "dentro del rango" : "fuera del rango"}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-[13px] text-text-muted">
              {acc.runs.length
                ? "Hay pronósticos guardados: cuando cargues esos meses, acá vas a ver el error real."
                : "Todavía no hay pronósticos guardados para comparar. Se guardan solos el 2 de cada mes, o tocá «Guardar para medir la precisión»."}
            </p>
          )}
        </BlockCard>

        <BlockCard icon={<Boxes />} title="Reposición de stock">
          {!stock.linked ? (
            <p className="text-[13px] text-text-muted">
              Para estimar cuándo reponer, vinculá el comercio de este negocio en{" "}
              <Link href={`/negocios/${ventureId}`} className="text-accent underline underline-offset-2">
                la ficha del negocio
              </Link>
              .
            </p>
          ) : stock.items.length ? (
            <div className="flex flex-col gap-3">
              <p className="text-[12px] text-text-muted">
                Con las ventas reales de los últimos {stock.days} días. Demora de reposición: {stock.leadTimeDays} días
                {stock.leadFromSuppliers ? " (promedio de tus proveedores)" : " (supuesto: cargá la demora de tus proveedores en el negocio)"}, más 7 de margen.
              </p>
              <ul className="flex flex-col divide-y divide-border text-[13px]">
                {stock.items.map((it) => (
                  <li key={it.id} className="flex flex-col gap-0.5 py-2 md:flex-row md:items-center md:justify-between md:gap-3">
                    <span className="min-w-0">
                      <span className="font-medium">{it.name}</span>
                      <span className="block text-[12px] text-text-muted">
                        Stock {it.stock} · vende {it.avgDaily.toLocaleString("es-AR", { maximumFractionDigits: 1 })} por día ·{" "}
                        {it.daysOfCover === null ? "sin ventas en el período" : `alcanza ${Math.floor(it.daysOfCover)} días`}
                      </span>
                    </span>
                    <span className={`shrink-0 tabular-nums ${it.reorderNow ? "text-warning" : "text-text-muted"}`}>
                      {it.reorderNow ? `Reponer ahora: ${it.suggestedQty}` : it.suggestedQty ? `Próximo pedido: ${it.suggestedQty}` : "Sin pedido"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-[13px] text-text-muted">Sin ventas en el comercio en los últimos {stock.days} días ni productos bajo el mínimo.</p>
          )}
        </BlockCard>
      </div>
    </div>
  );
}
