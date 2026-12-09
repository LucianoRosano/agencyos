import { MARKET_STATE_LABEL } from "@agencyos/core/trading/sessions";
import { futuresView } from "@agencyos/modules/trading/queries";
import { Badge, BlockCard, Sparkline } from "@agencyos/ui";
import { CalendarClock, FileSpreadsheet, Layers, Users } from "lucide-react";
import Link from "next/link";
import { terminalHref } from "@/components/trading/bits";
import { fmtCompact, fmtNum } from "@/components/trading/fmt";
import { TradingHeader } from "@/components/trading/header";
import { tradingCtx } from "@/components/trading/server";

export const metadata = { title: "Futuros" };

const ddmmyyyy = (s: string | null) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "—");

export default async function FuturesPage() {
  const ctx = await tradingCtx();
  const d = await futuresView(ctx);
  const sectors = [...new Set(d.specs.map((s) => s.spec.sector))];
  const soon = d.specs.filter((s) => s.front.rollIn <= 10).sort((a, b) => a.front.rollIn - b.front.rollIn);
  const cotWithData = d.cot.filter((c) => c.last);
  return (
    <div className="mx-auto max-w-[1400px]">
      <TradingHeader
        active="futuros"
        title="Futuros"
        description="Especificaciones de cada contrato, vencimientos, cuándo pasar al siguiente y posicionamiento oficial de la CFTC. Sin datos de precios de CME: su licencia es paga."
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <BlockCard icon={<CalendarClock />} title="Vencimientos y rollover cercanos">
          {soon.length ? (
            <ul className="flex flex-col divide-y divide-border">
              {soon.map(({ spec, front }) => (
                <li key={spec.root} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                  <span className="flex-1 font-medium text-text">
                    {spec.root} · {spec.name}
                  </span>
                  <Badge tone={front.rollIn <= 3 ? "warning" : "neutral"}>
                    {front.rollIn <= 0 ? "Pasar hoy" : `Pasar en ${front.rollIn} día${front.rollIn === 1 ? "" : "s"}`}
                  </Badge>
                  <span className="w-full text-[12px] text-text-muted">
                    De {front.front.code} a {front.next.code} · rollover sugerido {ddmmyyyy(front.front.rollDate)} · último día{" "}
                    {ddmmyyyy(front.front.lastTrade)}
                    {front.front.firstNotice ? ` · primer aviso ${ddmmyyyy(front.front.firstNotice)}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-text-muted">Ningún contrato de la lista pasa al siguiente en los próximos 10 días.</p>
          )}
          <p className="mt-3 text-[12px] text-text-muted">
            El día sugerido sale del calendario (días antes del vencimiento o del primer aviso). Con volumen por contrato se detecta el día real en que el
            siguiente pasa a ser el más líquido; eso requiere importar las series de cada contrato.
          </p>
        </BlockCard>

        <BlockCard icon={<Layers />} title="Series continuas: cómo se arman">
          <ul className="flex flex-col gap-2 text-sm text-text">
            <li>
              <span className="font-medium">Contrato individual</span> (p. ej. ESZ6): precios reales de ese vencimiento. Es lo único que se opera.
            </li>
            <li>
              <span className="font-medium">Continua sin ajustar</span>: pega contratos uno detrás de otro. Tiene saltos en cada cambio que no son movimientos
              reales.
            </li>
            <li>
              <span className="font-medium">Continua ajustada hacia atrás</span>: corrige el pasado por la diferencia en cada cambio. Sirve para backtests, pero
              los precios viejos no son los que existieron.
            </li>
          </ul>
          <p className="mt-3 text-[12px] text-text-muted">
            Las pruebas de estrategias sobre futuros avisan qué tipo de serie usan. Importá series de futuros en{" "}
            <Link href="/trading/datos" className="underline">
              Datos
            </Link>{" "}
            indicando el contrato.
          </p>
          {d.imported.length ? (
            <ul className="mt-3 flex flex-col gap-1 text-sm">
              {d.imported.map((s) => (
                <li key={s.id}>
                  <Link href={terminalHref(`csv:${s.id}`, s.tf)} className="text-text hover:underline">
                    {s.label} ({s.tf})
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
        </BlockCard>

        <BlockCard icon={<FileSpreadsheet />} title="Especificaciones de contratos" className="lg:col-span-2">
          {sectors.map((sec) => (
            <section key={sec} className="mb-4 last:mb-0">
              <h3 className="mb-1 font-mono text-[11px] uppercase tracking-[0.12em] text-text-muted">{sec}</h3>
              <ul className="grid gap-x-6 md:grid-cols-2">
                {d.specs
                  .filter((s) => s.spec.sector === sec)
                  .map(({ spec, front, next, state }) => (
                    <li key={spec.root} className="border-b border-border">
                      <details>
                        <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-2 py-2">
                          <span className="font-mono text-sm font-medium text-text">{spec.root}</span>
                          <span className="min-w-0 flex-1 truncate text-sm text-text">{spec.name}</span>
                          <Badge tone={state === "abierto" ? "success" : "neutral"}>{MARKET_STATE_LABEL[state]}</Badge>
                        </summary>
                        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 pb-3 text-[13px]">
                          <dt className="text-text-muted">Bolsa</dt>
                          <dd className="text-text">{spec.exchange}</dd>
                          <dt className="text-text-muted">Contrato</dt>
                          <dd className="text-text">{spec.size}</dd>
                          <dt className="text-text-muted">Cotiza en</dt>
                          <dd className="text-text">{spec.quote}</dd>
                          <dt className="text-text-muted">Tick</dt>
                          <dd className="font-mono text-text">
                            {spec.tick} = USD {fmtNum(spec.tickValue)}
                          </dd>
                          <dt className="text-text-muted">Valor del punto</dt>
                          <dd className="font-mono text-text">USD {fmtNum(spec.pointValue)}</dd>
                          <dt className="text-text-muted">Meses</dt>
                          <dd className="font-mono text-text">{spec.months.join(" ")}</dd>
                          <dt className="text-text-muted">Liquidación</dt>
                          <dd className="text-text">{spec.settlement}</dd>
                          <dt className="text-text-muted">Horario</dt>
                          <dd className="text-text">{spec.hours}</dd>
                          <dt className="text-text-muted">Frente</dt>
                          <dd className="text-text">
                            {front.front.code} · último día {ddmmyyyy(front.front.lastTrade)}
                            {front.front.firstNotice ? ` · primer aviso ${ddmmyyyy(front.front.firstNotice)}` : ""} · rollover {ddmmyyyy(front.front.rollDate)}
                          </dd>
                          <dt className="text-text-muted">Siguientes</dt>
                          <dd className="text-text">{next.map((c) => `${c.code} (${ddmmyyyy(c.lastTrade)})`).join(" · ")}</dd>
                          {spec.sibling ? (
                            <>
                              <dt className="text-text-muted">Hermano</dt>
                              <dd className="text-text">{spec.sibling}</dd>
                            </>
                          ) : null}
                          <dt className="text-text-muted">Márgenes</dt>
                          <dd className="text-text-muted">Sin fuente confiable conectada: los fija la bolsa y los cambia seguido. Consultá CME o tu bróker.</dd>
                        </dl>
                      </details>
                    </li>
                  ))}
              </ul>
            </section>
          ))}
          <p className="mt-2 text-[12px] text-text-muted">
            Especificaciones tomadas de las fichas oficiales de CME Group. Fechas de vencimiento calculadas con las reglas de cada contrato, sin feriados de la
            bolsa: verificalas antes de operar.
          </p>
        </BlockCard>

        <BlockCard icon={<Users />} title="Posicionamiento (COT de la CFTC)" className="lg:col-span-2">
          {cotWithData.length ? (
            <ul className="grid gap-x-6 md:grid-cols-2 xl:grid-cols-3">
              {cotWithData.map((c) => (
                <li key={c.code} className="flex flex-col gap-1 border-b border-border py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="flex-1 text-sm font-medium text-text">
                      {c.root} · {c.label}
                    </span>
                    {c.index != null ? <Badge tone={c.index >= 90 || c.index <= 10 ? "warning" : "neutral"}>Índice COT {fmtNum(c.index, 0)}</Badge> : null}
                  </div>
                  <Sparkline values={c.history.map((h) => h.spec)} />
                  <p className="text-[12px] text-text-muted">
                    Neto especuladores {fmtCompact(c.last?.spec)} ({c.change != null ? `${c.change > 0 ? "+" : ""}${fmtCompact(c.change)} en la semana` : "—"})
                    · comerciales {fmtCompact(c.last?.comm)} · pequeños {fmtCompact(c.last?.small)} · interés abierto {fmtCompact(c.last?.oi)} · reporte del{" "}
                    {ddmmyyyy(c.last?.date ?? null)}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-text-muted">
              Todavía no se descargó el COT. El proceso semanal lo trae de la CFTC (datos oficiales y gratuitos, publicados los viernes con posiciones del
              martes).
            </p>
          )}
          <p className="mt-3 text-[12px] text-text-muted">
            Datos oficiales (reporte Legacy, solo futuros). El índice COT (0 a 100) es un dato derivado: ubica el neto especulativo dentro de su rango de 3
            años. Un extremo no anticipa por sí solo un giro del precio.
          </p>
        </BlockCard>
      </div>
    </div>
  );
}
