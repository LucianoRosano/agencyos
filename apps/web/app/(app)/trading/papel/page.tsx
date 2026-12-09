import { instrumentsFor, paperView } from "@agencyos/modules/trading/queries";
import { getSettings } from "@agencyos/modules/trading/service";
import { Badge, BlockCard, EmptyState } from "@agencyos/ui";
import { ClipboardList, History, PlusCircle, Send, Wallet } from "lucide-react";
import Link from "next/link";
import { Money, SIDE_LABEL_SHORT, Stat, terminalHref } from "@/components/trading/bits";
import { fmtAt, fmtNum } from "@/components/trading/fmt";
import { TradingHeader } from "@/components/trading/header";
import { BracketsForm, CancelOrderButton, ClosePositionButton, CreateAccountForm, OrderTicket, ProcessAccountButton } from "@/components/trading/paper";
import { tradingCtx } from "@/components/trading/server";

export const metadata = { title: "Trading en papel" };

const TYPE_LABEL: Record<string, string> = { market: "a mercado", limit: "límite", stop: "stop" };

export default async function PaperPage() {
  const ctx = await tradingCtx();
  const [d, metas, settings] = await Promise.all([paperView(ctx), instrumentsFor(ctx), getSettings(ctx)]);
  const label = new Map(metas.map((m) => [m.key, m.label]));
  const instruments = metas.map((m) => ({ key: m.key, label: m.label, group: m.group, tradable: m.provider !== "fred" }));
  const pending = d.orders.filter((o) => o.status === "pendiente");
  const recent = d.orders.filter((o) => o.status !== "pendiente").slice(0, 12);
  return (
    <div className="mx-auto max-w-[1400px]">
      <TradingHeader
        active="papel"
        title="Trading en papel"
        description="Operaciones simuladas con precios reales y dinero ficticio, con spread, comisiones y deslizamiento. Las órdenes pendientes, stops y objetivos se revisan al abrir esta pantalla y cada 5 minutos en el servidor. Nunca se mezclan con operaciones reales."
      />
      {settings.mode === "analysis" ? (
        <p className="mb-4 rounded-[var(--radius-card)] border border-border bg-surface-2 p-3 text-sm text-text-muted">
          Estás en modo análisis: no se aceptan órdenes. Cambialo en el{" "}
          <Link href="/trading/riesgo" className="underline">
            Centro de riesgo
          </Link>
          .
        </p>
      ) : null}
      {settings.killSwitch ? (
        <p className="mb-4 rounded-[var(--radius-card)] border border-danger/30 bg-danger-soft p-3 text-sm text-danger">
          El freno de emergencia está activado: no se aceptan órdenes nuevas.
        </p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        {d.accounts.length ? (
          <BlockCard icon={<Send />} title="Nueva orden simulada">
            <OrderTicket accounts={d.accounts.map((a) => ({ id: a.id, name: a.name }))} instruments={instruments} />
          </BlockCard>
        ) : null}

        <BlockCard icon={<Wallet />} title="Cuentas de papel">
          {d.accounts.length ? (
            <ul className="mb-4 flex flex-col gap-4">
              {d.accounts.map((a) => (
                <li key={a.id} className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-text">{a.name}</span>
                    <Badge tone="neutral">Simulada · {a.currency}</Badge>
                    <span className="ml-auto">
                      <ProcessAccountButton id={a.id} />
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <Stat label="Capital inicial" value={fmtNum(Number(a.initialCapital))} />
                    <Stat label="Saldo" value={fmtNum(a.state?.balance ?? Number(a.initialCapital))} />
                    <Stat label="Realizado" value={<Money v={a.state?.realized ?? 0} />} />
                    <Stat label="Abiertas" value={fmtNum(a.state?.openPositions ?? 0, 0)} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              compact
              icon={<Wallet />}
              title="Todavía no tenés cuentas de papel"
              description="Creá una con el capital ficticio y los costos que quieras simular."
            />
          )}
          <details className="rounded-[var(--radius-control)] border border-border p-3" open={!d.accounts.length}>
            <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium text-text">
              <PlusCircle className="size-4" /> Nueva cuenta de papel
            </summary>
            <div className="mt-3">
              <CreateAccountForm />
            </div>
          </details>
        </BlockCard>

        <BlockCard icon={<ClipboardList />} title={`Posiciones abiertas (${d.open.length})`} className="lg:col-span-2">
          {d.open.length ? (
            <ul className="flex flex-col divide-y divide-border">
              {d.open.map((t) => (
                <li key={t.id} className="flex flex-col gap-1.5 py-3">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <Link href={terminalHref(t.instrument)} className="font-medium text-text hover:underline">
                      {label.get(t.instrument) ?? t.instrument}
                    </Link>
                    <Badge tone={t.side === "long" ? "success" : "danger"}>{SIDE_LABEL_SHORT[t.side]}</Badge>
                    <span className="text-[13px] text-text-muted">
                      {fmtNum(t.qty, 2)} @ {fmtNum(t.entry, 5)} · stop {fmtNum(t.stop, 5)} · objetivo {fmtNum(t.target, 5)}
                    </span>
                    <span className="ml-auto flex items-center gap-2">
                      <Money v={t.upnl} />
                      <ClosePositionButton id={t.id} />
                    </span>
                  </div>
                  <span className="text-[12px] text-text-muted">
                    Abierta {fmtAt(t.openedAt)} · último precio {fmtNum(t.mark, 5)} ({fmtAt(t.markAt)}) · riesgo{" "}
                    {fmtNum(t.riskAmount == null ? null : Number(t.riskAmount))}
                  </span>
                  <BracketsForm id={t.id} stop={t.stop} target={t.target} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-text-muted">No hay posiciones simuladas abiertas.</p>
          )}
        </BlockCard>

        <BlockCard icon={<ClipboardList />} title={`Órdenes pendientes (${pending.length})`}>
          {pending.length ? (
            <ul className="flex flex-col divide-y divide-border text-[13px]">
              {pending.map((o) => (
                <li key={o.id} className="flex flex-wrap items-center gap-2 py-2">
                  <span className="flex-1">
                    {SIDE_LABEL_SHORT[o.side]} {fmtNum(o.qty, 2)} {label.get(o.instrument) ?? o.instrument} {TYPE_LABEL[o.type] ?? o.type} a{" "}
                    {fmtNum(o.price, 5)}
                  </span>
                  <CancelOrderButton id={o.id} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-text-muted">Sin órdenes pendientes.</p>
          )}
        </BlockCard>

        <BlockCard icon={<History />} title="Órdenes recientes">
          {recent.length ? (
            <ul className="flex flex-col divide-y divide-border text-[13px]">
              {recent.map((o) => (
                <li key={o.id} className="flex flex-col py-2">
                  <span>
                    {SIDE_LABEL_SHORT[o.side]} {fmtNum(o.qty, 2)} {label.get(o.instrument) ?? o.instrument} {TYPE_LABEL[o.type] ?? o.type} ·{" "}
                    <span className={o.status === "rechazada" ? "text-danger" : "text-text"}>{o.status}</span>
                  </span>
                  <span className="text-[12px] text-text-muted">
                    {fmtAt(o.createdAt)}
                    {o.rejectReason ? ` · ${o.rejectReason}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-text-muted">Todavía no enviaste órdenes.</p>
          )}
          <p className="mt-3 text-[12px] text-text-muted">
            Las operaciones cerradas van al{" "}
            <Link href="/trading/diario?f=paper" className="underline">
              Diario
            </Link>
            , con su motivo y estadísticas.
          </p>
        </BlockCard>
      </div>
    </div>
  );
}
