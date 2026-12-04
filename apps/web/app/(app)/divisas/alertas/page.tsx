import { formatDate } from "@agencyos/core";
import { latestDollars, listFxAlerts } from "@agencyos/modules/fx/queries";
import { FX_LABEL_ALL } from "@agencyos/modules/fx/service";
import { Card, EmptyState } from "@agencyos/ui";
import { BellRing } from "lucide-react";
import { FxAlertDelete, FxAlertSheet } from "@/components/fx/alert-form";
import { ars, pct } from "@/components/fx/format";
import { FxFootnote, FxHeader, fxCtx } from "@/components/fx/server";

export const metadata = { title: "Alertas de divisas" };

function describe(a: { source: string; kind: string; threshold: string }) {
  const name = FX_LABEL_ALL[a.source] ?? a.source;
  const what = ["eur", "brl", "clp", "uyu"].includes(a.source) ? name : `Dólar ${name}`;
  const t = Number(a.threshold);
  if (a.kind === "above") return `${what} pasa ${ars(t)}`;
  if (a.kind === "below") return `${what} baja de ${ars(t)}`;
  if (a.kind === "move") return `${what} se mueve más de ${pct(t)} en el día`;
  return `Brecha del ${what.toLowerCase()} con el oficial pasa ${pct(t)}`;
}

export default async function AlertasPage() {
  const ctx = await fxCtx();
  const [alerts, d] = await Promise.all([listFxAlerts(ctx), latestDollars()]);
  const now = (s: string) => d.dollars.find((x) => x.key === s)?.sell ?? d.others.find((o) => o.code.toLowerCase() === s)?.sell ?? null;
  return (
    <div className="mx-auto max-w-3xl">
      <FxHeader
        active="alertas"
        title="Alertas"
        description="Te avisamos si un dólar pasa un precio, baja de otro, se mueve fuerte en el día o se abre la brecha. Son solo tuyas."
        actions={alerts.length ? <FxAlertSheet /> : null}
      />
      {alerts.length ? (
        <Card>
          <ul className="flex flex-col divide-y divide-border">
            {alerts.map((a) => {
              const text = describe(a);
              const v = now(a.source);
              return (
                <li key={a.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-[15px] font-medium">{text}</span>
                    <span className="text-[12px] text-text-muted">
                      {v !== null ? `Hoy: ${ars(v)}` : "Sin cotización todavía"}
                      {a.lastFiredDay ? ` · Sonó el ${formatDate(a.lastFiredDay)}` : " · Todavía no sonó"}
                      {a.note ? ` · ${a.note}` : ""}
                    </span>
                  </div>
                  <FxAlertDelete id={a.id} label={text} />
                </li>
              );
            })}
          </ul>
        </Card>
      ) : (
        <Card>
          <EmptyState
            icon={<BellRing />}
            title="Sin alertas"
            description="Por ejemplo: avisame si el blue pasa $ 1.700, si el MEP baja de $ 1.500 o si el oficial se mueve más de 3 % en un día. Además, te avisamos solos cuando un dólar se mueve 3 % o más."
            action={<FxAlertSheet />}
          />
        </Card>
      )}
      <FxFootnote />
    </div>
  );
}
