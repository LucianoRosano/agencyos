import { ALERT_LABEL, type AlertKind } from "@agencyos/core/trading/alerts";
import { TF_LABEL, type TfKey } from "@agencyos/core/trading/candles";
import { alertsView, instrumentsFor } from "@agencyos/modules/trading/queries";
import { Badge, BlockCard, EmptyState } from "@agencyos/ui";
import { Bell, BellRing, History } from "lucide-react";
import Link from "next/link";
import { AlertForm } from "@/components/trading/alert-form";
import { terminalHref } from "@/components/trading/bits";
import { fmtAt } from "@/components/trading/fmt";
import { TradingHeader } from "@/components/trading/header";
import { tradingCtx } from "@/components/trading/server";
import { ToggleAlertButton, TrashButton } from "@/components/trading/trading-buttons";

export const metadata = { title: "Alertas de trading" };

const paramText = (p: Record<string, unknown>) =>
  Object.entries(p)
    .map(([k, v]) => `${{ level: "nivel", fast: "rápida", slow: "lenta", n: "períodos", pct: "percentil", mult: "veces", dir: "dirección" }[k] ?? k} ${v}`)
    .join(" · ");

export default async function AlertsPage() {
  const ctx = await tradingCtx();
  const [d, metas] = await Promise.all([alertsView(ctx), instrumentsFor(ctx)]);
  const label = new Map(metas.map((m) => [m.key, m.label]));
  const byId = new Map(d.alerts.map((a) => [a.id, a]));
  return (
    <div className="mx-auto max-w-[1400px]">
      <TradingHeader
        active="alertas"
        title="Alertas"
        description="Condiciones sobre la última vela cerrada de cada activo. El servidor las revisa cada 5 minutos (cuando está desplegado) y avisan con una notificación interna. Se pueden crear también desde el gráfico."
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <BlockCard icon={<Bell />} title="Nueva alerta">
          <AlertForm instruments={metas.map((m) => ({ key: m.key, label: m.label, group: m.group, tfs: m.tfs, hasVolume: m.hasVolume }))} />
        </BlockCard>

        <BlockCard icon={<BellRing />} title={`Tus alertas (${d.alerts.length})`}>
          {d.alerts.length ? (
            <ul className="flex flex-col divide-y divide-border">
              {d.alerts.map((a) => (
                <li key={a.id} className="flex flex-col gap-1 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={terminalHref(a.instrument, a.tf)} className="font-medium text-text hover:underline">
                      {label.get(a.instrument) ?? a.instrument}
                    </Link>
                    <span className="text-[13px] text-text-muted">{TF_LABEL[a.tf as TfKey] ?? a.tf}</span>
                    {a.active ? <Badge tone="success">Activa</Badge> : <Badge tone="neutral">Pausada</Badge>}
                    <span className="ml-auto flex items-center gap-1">
                      <ToggleAlertButton id={a.id} active={a.active} />
                      <TrashButton type="trading_alert" id={a.id} what="la alerta" compact />
                    </span>
                  </div>
                  <p className="text-sm text-text">{ALERT_LABEL[a.kind as AlertKind] ?? a.kind}</p>
                  <p className="text-[12px] text-text-muted">
                    {paramText(a.params)}
                    {Object.keys(a.params).length ? " · " : ""}espera {a.cooldownMin} min · última revisión{" "}
                    {a.lastCheckedAt ? fmtAt(a.lastCheckedAt) : "todavía no"}
                    {a.lastTriggeredAt ? ` · último aviso ${fmtAt(a.lastTriggeredAt)}` : ""}
                  </p>
                  {a.note ? <p className="text-[13px] text-text-muted">«{a.note}»</p> : null}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState compact icon={<BellRing />} title="No tenés alertas" description="Creá la primera con el formulario o desde el gráfico del terminal." />
          )}
        </BlockCard>

        <BlockCard icon={<History />} title="Últimos avisos" className="lg:col-span-2">
          {d.hits.length ? (
            <ul className="flex flex-col divide-y divide-border text-[13px]">
              {d.hits.map((h) => {
                const a = byId.get(h.alertId);
                return (
                  <li key={h.id} className="flex flex-col py-2">
                    <span className="text-text">
                      {a ? `${label.get(a.instrument) ?? a.instrument}: ` : ""}
                      {h.message}
                    </span>
                    <span className="text-[12px] text-text-muted">
                      {fmtAt(h.at)}
                      {h.barTs ? ` · vela de ${fmtAt(h.barTs)}` : ""}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-text-muted">Todavía no saltó ninguna alerta.</p>
          )}
        </BlockCard>
      </div>
    </div>
  );
}
