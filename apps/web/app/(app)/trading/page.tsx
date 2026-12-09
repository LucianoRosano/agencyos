import { TREND_LABEL, type TrendRegime, VOL_LABEL, type VolRegime } from "@agencyos/core/trading/regime";
import { commandCenter } from "@agencyos/modules/trading/queries";
import { Badge, BlockCard, Button, EmptyState } from "@agencyos/ui";
import { Activity, Bell, CalendarClock, Gauge, Globe2, LineChart, ListChecks, Newspaper, ShieldAlert, Wallet } from "lucide-react";
import Link from "next/link";
import { Money, QuoteTable, SIDE_LABEL_SHORT, terminalHref } from "@/components/trading/bits";
import { fmtAt, fmtNum } from "@/components/trading/fmt";
import { TradingHeader } from "@/components/trading/header";
import { tradingCtx } from "@/components/trading/server";

export const metadata = { title: "Trading" };

const hhmm = new Intl.DateTimeFormat("es-AR", { timeZone: "America/Argentina/Buenos_Aires", hour: "2-digit", minute: "2-digit", hour12: false });

export default async function TradingPanel() {
  const ctx = await tradingCtx();
  const d = await commandCenter(ctx);
  const s = d.risk.settings;
  return (
    <div className="mx-auto max-w-[1400px]">
      <TradingHeader
        active="panel"
        title="Trading"
        description="Análisis, práctica y simulación con datos reales identificados. No hay ejecución real: el sistema nunca manda órdenes a un broker."
        actions={
          <Button asChild size="sm">
            <Link href="/trading/terminal">
              <LineChart /> Abrir terminal
            </Link>
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2 text-[13px]">
        <Badge tone={s.mode === "analysis" ? "info" : "neutral"}>{s.mode === "analysis" ? "Modo análisis (sin operar)" : "Modo simulación"}</Badge>
        {s.killSwitch ? <Badge tone="danger">Freno de emergencia activado</Badge> : null}
        <Badge tone="neutral">Operación real: desactivada</Badge>
        <span className="text-text-muted">Actualizado {fmtAt(d.at)}</span>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <BlockCard icon={<Globe2 />} title="Mercados" className="xl:row-span-2">
          <QuoteTable
            quotes={d.market}
            empty={
              <EmptyState
                compact
                title="Sin cotizaciones todavía"
                description="Las series se traen solas cuando abrís un activo o corre la actualización diaria."
              />
            }
          />
        </BlockCard>

        <BlockCard icon={<CalendarClock />} title="Sesiones de Forex (hora de Argentina)">
          <ul className="flex flex-col gap-1.5 text-sm">
            {d.sessions.map((x) => (
              <li key={x.key} className="flex items-center justify-between gap-2">
                <span className="text-text">{x.label}</span>
                {x.open ? (
                  <span className="text-success">Abierta{x.closesAt ? ` · cierra ${hhmm.format(x.closesAt)}` : ""}</span>
                ) : (
                  <span className="text-text-muted">Cerrada{x.opensAt ? ` · abre ${hhmm.format(x.opensAt)}` : ""}</span>
                )}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[12px] text-text-muted">
            Horarios de cada plaza con su cambio de horario de verano.{" "}
            <Link href="/trading/forex" className="underline">
              Ver Forex
            </Link>
          </p>
        </BlockCard>

        <BlockCard
          icon={<ListChecks />}
          title="Mis listas"
          action={
            <Link href="/trading/listas" className="text-[13px] text-text-muted underline">
              Editar
            </Link>
          }
        >
          <QuoteTable
            quotes={d.watch}
            empty={
              <EmptyState
                compact
                title="No tenés listas"
                description="Armá tus listas de seguimiento para verlas acá."
                action={
                  <Button asChild size="sm" variant="secondary">
                    <Link href="/trading/listas">Crear una lista</Link>
                  </Button>
                }
              />
            }
          />
        </BlockCard>

        <BlockCard icon={<Wallet />} title="Posiciones simuladas abiertas">
          {d.paper.open.length ? (
            <ul className="flex flex-col divide-y divide-border text-sm">
              {d.paper.open.slice(0, 8).map((t) => (
                <li key={t.id} className="flex flex-wrap items-center gap-x-3 py-2">
                  <Link href={terminalHref(t.instrument)} className="flex-1 truncate font-medium hover:underline">
                    {t.instrument.split(":")[1]}
                  </Link>
                  <span className="text-text-muted">
                    {SIDE_LABEL_SHORT[t.side]} {fmtNum(t.qty, 2)} @ {fmtNum(t.entry, 5)}
                  </span>
                  <Money v={t.upnl} />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              compact
              title="Sin posiciones simuladas"
              description="Practicá con una cuenta de papel: dinero ficticio, precios reales."
              action={
                <Button asChild size="sm" variant="secondary">
                  <Link href="/trading/papel">Ir a Papel</Link>
                </Button>
              }
            />
          )}
        </BlockCard>

        <BlockCard
          icon={<ShieldAlert />}
          title="Riesgo"
          action={
            <Link href="/trading/riesgo" className="text-[13px] text-text-muted underline">
              Centro de riesgo
            </Link>
          }
        >
          {d.risk.accounts.length ? (
            <ul className="flex flex-col gap-3 text-sm">
              {d.risk.accounts.map((a) => (
                <li key={a.account.id} className="flex flex-col gap-0.5">
                  <span className="font-medium text-text">{a.account.name}</span>
                  <span className="text-text-muted">
                    Riesgo abierto {fmtNum(a.dash.totalRisk)} {a.account.currency} ({fmtNum(a.dash.totalRiskPct, 1)} %) · caída desde el máximo{" "}
                    {fmtNum(a.drawdownPct, 1)} %{a.dash.noStop ? ` · ${a.dash.noStop} sin stop` : ""}
                  </span>
                  <span className="text-text-muted">
                    Hoy <Money v={a.state?.pnlToday ?? 0} /> · semana <Money v={a.state?.pnlWeek ?? 0} />
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-text-muted">Todavía no hay cuentas simuladas. Los límites se configuran en el Centro de riesgo.</p>
          )}
          <p className="mt-3 text-[12px] text-text-muted">
            Límite por operación: {s.rules.maxRiskPerTradePct != null ? `${fmtNum(s.rules.maxRiskPerTradePct, 1)} %` : "sin límite"} · caída máxima:{" "}
            {s.rules.maxDrawdownPct != null ? `${fmtNum(s.rules.maxDrawdownPct, 0)} %` : "sin límite"}
          </p>
        </BlockCard>

        <BlockCard icon={<Activity />} title="Régimen de mercado (diario)">
          {d.regimes.length ? (
            <ul className="flex flex-col divide-y divide-border text-sm">
              {d.regimes.map((r) => (
                <li key={r.key} className="flex flex-wrap items-center gap-x-2 py-1.5">
                  <Link href={`/trading/regimen?k=${encodeURIComponent(r.key)}`} className="flex-1 truncate hover:underline">
                    {r.label}
                  </Link>
                  <span className="text-text">{TREND_LABEL[r.trend as TrendRegime] ?? r.trend}</span>
                  <span className="text-text-muted">· vol. {VOL_LABEL[r.vol as VolRegime] ?? r.vol}</span>
                  <span className="text-[11px] text-text-faint">
                    {r.agree}/{r.total} señales
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-text-muted">Sin series diarias guardadas todavía para clasificar.</p>
          )}
          <p className="mt-2 text-[12px] text-text-muted">Clasificación por reglas explicadas; no es un pronóstico.</p>
        </BlockCard>

        <BlockCard
          icon={<Bell />}
          title="Alertas"
          action={
            <Link href="/trading/alertas" className="text-[13px] text-text-muted underline">
              Ver todas
            </Link>
          }
        >
          <p className="mb-2 text-sm text-text">
            {d.alerts.active} activas de {d.alerts.total}
          </p>
          {d.alerts.hits.length ? (
            <ul className="flex flex-col gap-1.5 text-[13px]">
              {d.alerts.hits.slice(0, 6).map((h) => (
                <li key={h.id} className="text-text-muted">
                  <span className="text-text">{h.message}</span> · {fmtAt(h.at)}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] text-text-muted">Ninguna alerta se disparó todavía.</p>
          )}
        </BlockCard>

        <BlockCard
          icon={<Gauge />}
          title="Estrategias"
          action={
            <Link href="/trading/estrategias" className="text-[13px] text-text-muted underline">
              Laboratorio
            </Link>
          }
        >
          {d.strategies.length ? (
            <ul className="flex flex-col divide-y divide-border text-sm">
              {d.strategies.map((st) => {
                const m = (st.lastTest?.metrics ?? null) as { netProfit?: number; trades?: number; profitFactor?: number | null } | null;
                return (
                  <li key={st.id} className="flex flex-wrap items-center gap-x-2 py-1.5">
                    <Link href={`/trading/estrategias/${st.id}`} className="flex-1 truncate hover:underline">
                      {st.name}
                    </Link>
                    {m ? (
                      <span className="text-[12px] text-text-muted">
                        última prueba: <Money v={m.netProfit ?? null} /> · {m.trades ?? 0} op.
                      </span>
                    ) : (
                      <span className="text-[12px] text-text-faint">sin probar</span>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState
              compact
              title="Sin estrategias"
              description="Creá una desde una plantilla con reglas objetivas y probala con costos."
              action={
                <Button asChild size="sm" variant="secondary">
                  <Link href="/trading/estrategias">Crear estrategia</Link>
                </Button>
              }
            />
          )}
        </BlockCard>

        <BlockCard
          icon={<Newspaper />}
          title="Macro y noticias"
          action={
            <Link href="/trading/macro" className="text-[13px] text-text-muted underline">
              Ver más
            </Link>
          }
        >
          {d.macro.length ? (
            <ul className="mb-3 flex flex-col gap-1 text-[13px]">
              {d.macro.slice(0, 6).map((m) => (
                <li key={m.code} className="flex justify-between gap-2">
                  <span className="truncate text-text-muted">{m.label}</span>
                  <span className="font-mono tabular-nums text-text">
                    {fmtNum(m.last?.value ?? null, 2)} {m.unit}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          {d.news.length ? (
            <ul className="flex flex-col gap-1.5 text-[13px]">
              {d.news.slice(0, 5).map((n) => (
                <li key={n.id}>
                  {n.url ? (
                    <a href={n.url} target="_blank" rel="noopener noreferrer" className="text-text hover:underline">
                      {n.title}
                    </a>
                  ) : (
                    <span className="text-text">{n.title}</span>
                  )}
                  <span className="block text-[11px] text-text-muted">
                    {n.source} · {fmtAt(n.publishedAt)}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          {!d.macro.length && !d.news.length ? (
            <p className="text-sm text-text-muted">Todavía no se trajeron datos macro ni comunicados oficiales. Se actualizan con el proceso diario.</p>
          ) : null}
        </BlockCard>
      </div>
    </div>
  );
}
