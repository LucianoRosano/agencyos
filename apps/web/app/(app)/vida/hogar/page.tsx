import { formatDate, formatMoney } from "@agencyos/core";
import {
  DIY_KIND_LABEL,
  DIY_STATUS_LABEL,
  type DiyKind,
  type DiyStatus,
  HOME_ITEM_KIND_LABEL,
  type HomeItemKind,
  REPAIR_STATUS_LABEL,
} from "@agencyos/core/home";
import { homeOverview } from "@agencyos/modules/life/home";
import { Badge, BlockCard, EmptyState } from "@agencyos/ui";
import { CalendarClock, Hammer, Package, Wrench } from "lucide-react";
import Link from "next/link";
import { DiySheet, ItemActions, ItemSheet, MaintenanceActions, MaintenanceSheet, RepairActions, RepairSheet } from "@/components/life/home-forms";
import { LifeHeader, lifeCtx } from "@/components/life/server";

export const metadata = { title: "Hogar" };

const DESCRIPTION = "Lo que tenés en casa con sus garantías, los mantenimientos que se repiten, lo que hay que arreglar y tus proyectos propios.";
const WARRANTY_TONE = { none: "neutral", active: "success", expiring: "warning", expired: "neutral" } as const;
const DUE_TONE = { overdue: "danger", soon: "warning", ok: "neutral", none: "neutral" } as const;
const REPAIR_TONE = { open: "warning", waiting: "info", done: "success" } as const;
const DIY_TONE = { idea: "neutral", planning: "info", building: "accent", paused: "neutral", done: "success" } as const;

export default async function HogarPage() {
  const ctx = await lifeCtx();
  const o = await homeOverview(ctx);
  const items = o.items.map((i) => ({ value: i.id, label: i.name }));
  const skills = o.skills.map((s) => ({ value: s.id, label: s.title }));
  const repairsOpen = o.repairs.filter((r) => r.status !== "done");
  const repairsDone = o.repairs.filter((r) => r.status === "done").slice(0, 5);
  const active = o.projects.filter((p) => p.status !== "done");
  const finished = o.projects.filter((p) => p.status === "done");
  const empty = !o.items.length && !o.maintenance.length && !o.repairs.length && !o.projects.length;

  return (
    <div className="mx-auto max-w-5xl">
      <LifeHeader active="hogar" title="Hogar" description={DESCRIPTION} actions={<DiySheet skills={skills} />} />

      {empty ? (
        <EmptyState
          icon={<Package />}
          title="Tu casa, ordenada"
          description="Anotá la heladera con su garantía, el service del aire cada 12 meses o ese proyecto de electrónica que tenés en la cabeza. Te aviso cuando algo vence o toca."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <ItemSheet />
              <MaintenanceSheet items={items} />
              <DiySheet skills={skills} />
            </div>
          }
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="flex min-w-0 flex-col gap-5">
            <BlockCard icon={<Hammer />} title="Proyectos propios">
              {active.length ? (
                <ul className="flex flex-col divide-y divide-border">
                  {active.map((p) => (
                    <li key={p.id} className="py-2.5 first:pt-0 last:pb-0">
                      <Link href={`/vida/hogar/${p.id}`} className="flex min-h-11 flex-col gap-1 hover:underline">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="text-[15px] text-text">{p.title}</span>
                          <Badge tone={DIY_TONE[p.status as DiyStatus]}>{DIY_STATUS_LABEL[p.status as DiyStatus]}</Badge>
                          {p.openProblems ? (
                            <Badge tone="warning">{p.openProblems === 1 ? "1 problema abierto" : `${p.openProblems} problemas abiertos`}</Badge>
                          ) : null}
                        </span>
                        <span className="text-[12px] text-text-faint">
                          {[
                            DIY_KIND_LABEL[p.kind as DiyKind],
                            p.components.length ? `${p.components.length - p.budgetInfo.missingCount} de ${p.components.length} componentes` : null,
                            p.budgetInfo.missingCost ? `faltan ${formatMoney(String(p.budgetInfo.missingCost), p.currency as "ARS")}` : null,
                            p.budgetInfo.over ? `${formatMoney(String(p.budgetInfo.over), p.currency as "ARS")} arriba del presupuesto` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[14px] text-text-muted">Sin proyectos en marcha. Arrancá uno con «Proyecto».</p>
              )}
              {finished.length ? (
                <p className="mt-3 text-[12px] text-text-faint">
                  Terminados:{" "}
                  {finished.map((p, i) => (
                    <span key={p.id}>
                      {i ? ", " : ""}
                      <Link href={`/vida/hogar/${p.id}`} className="underline">
                        {p.title}
                      </Link>
                    </span>
                  ))}
                </p>
              ) : null}
            </BlockCard>

            <BlockCard icon={<Package />} title="Inventario y garantías" action={<ItemSheet />}>
              {o.items.length ? (
                <ul className="flex flex-col divide-y divide-border">
                  {o.items.map((i) => (
                    <li key={i.id} className="flex items-center gap-2 py-2 first:pt-0 last:pb-0">
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-[14px] text-text">{i.name}</span>
                          {i.warranty.status !== "none" ? <Badge tone={WARRANTY_TONE[i.warranty.status]}>{i.warranty.text}</Badge> : null}
                        </p>
                        <p className="truncate text-[12px] text-text-faint">
                          {[
                            HOME_ITEM_KIND_LABEL[i.kind as HomeItemKind],
                            i.room,
                            [i.brand, i.model].filter(Boolean).join(" "),
                            i.purchasedOn ? `comprado el ${formatDate(i.purchasedOn)}` : null,
                            i.price ? formatMoney(i.price, i.currency as "ARS") : null,
                            i.invoiceRef ? `factura: ${i.invoiceRef}` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </div>
                      <ItemActions item={i} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[14px] text-text-muted">Anotá lo que vale la pena: con la fecha de la garantía te aviso dos meses antes de que venza.</p>
              )}
            </BlockCard>
          </div>

          <div className="flex min-w-0 flex-col gap-5">
            <BlockCard icon={<CalendarClock />} title="Mantenimiento" action={<MaintenanceSheet items={items} />}>
              {o.maintenance.length ? (
                <ul className="flex flex-col divide-y divide-border">
                  {o.maintenance.map((m) => (
                    <li key={m.id} className="flex flex-col gap-2 py-2 first:pt-0 last:pb-0">
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-2">
                          <span className="text-[14px] text-text">{m.title}</span>
                          <Badge tone={DUE_TONE[m.due.status]}>{m.due.text}</Badge>
                        </p>
                        <p className="text-[12px] text-text-faint">
                          {[
                            m.itemName,
                            `cada ${m.everyMonths} ${m.everyMonths === 1 ? "mes" : "meses"}`,
                            `próxima ${formatDate(m.nextDue)}`,
                            m.lastDone ? `última ${formatDate(m.lastDone)}` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </div>
                      <MaintenanceActions
                        m={{ id: m.id, title: m.title, itemId: m.itemId, everyMonths: m.everyMonths, nextDue: m.nextDue, note: m.note }}
                        items={items}
                      />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[14px] text-text-muted">Filtros, services, limpiezas: anotalos una vez y la próxima fecha se calcula sola.</p>
              )}
            </BlockCard>

            <BlockCard icon={<Wrench />} title="Para arreglar" action={<RepairSheet items={items} />}>
              {repairsOpen.length ? (
                <ul className="flex flex-col divide-y divide-border">
                  {repairsOpen.map((r) => (
                    <li key={r.id} className="flex flex-col gap-2 py-2 first:pt-0 last:pb-0">
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-2">
                          <span className="text-[14px] text-text">{r.title}</span>
                          <Badge tone={REPAIR_TONE[r.status as "open"]}>{REPAIR_STATUS_LABEL[r.status as "open"]}</Badge>
                        </p>
                        <p className="text-[12px] text-text-faint">
                          {[r.itemName, r.who, r.cost ? formatMoney(r.cost, r.currency as "ARS") : null, `desde el ${formatDate(r.openedOn)}`]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </div>
                      <RepairActions r={r} items={items} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[14px] text-text-muted">Nada roto. Bien.</p>
              )}
              {repairsDone.length ? (
                <p className="mt-3 text-[12px] text-text-faint">
                  Arreglado hace poco: {repairsDone.map((r) => r.title).join(", ")}
                  {o.repairCostYear ? ` · en reparaciones este año: ${formatMoney(String(o.repairCostYear), "ARS")}` : ""}
                </p>
              ) : null}
            </BlockCard>
          </div>
        </div>
      )}
    </div>
  );
}
