import { type Currency, diffDays, formatDate, formatMoney } from "@agencyos/core";
import { ASSET_KIND_LABEL, type AssetKind, isLiability, PURCHASE_STATUS_LABEL } from "@agencyos/core/lifemoney";
import { moneyOverview } from "@agencyos/modules/life/money";
import { listGoals } from "@agencyos/modules/life/queries";
import { Badge, BlockCard, Button, Card, EmptyState, Progress } from "@agencyos/ui";
import { CalendarClock, ChartLine, Landmark, PiggyBank, Scale, ShoppingBag, TriangleAlert, Wallet } from "lucide-react";
import Link from "next/link";
import {
  AffordForm,
  AlternativeForm,
  AssetActions,
  AssetSheet,
  PurchaseActions,
  PurchaseSheet,
  RemoveAlternative,
  SavingsMenu,
  SavingsMoveForm,
  SavingsSheet,
  SavingsSimulator,
} from "@/components/life/money-forms";
import { LifeHeader, lifeCtx } from "@/components/life/server";

export const metadata = { title: "Plata" };

const DESCRIPTION = "Tu plata personal, separada de la de tus negocios: ahorro, patrimonio, compras pensadas y si te podés dar un gusto.";
const m = (n: number, c: string = "ARS") => formatMoney(Math.round(n), c as Currency, { decimals: false });
const PACE = {
  done: { tone: "success", text: "Llegaste" },
  ontrack: { tone: "success", text: "Vas a tiempo" },
  behind: { tone: "warning", text: "Vas atrasado" },
  late: { tone: "danger", text: "Se pasó la fecha" },
  nodate: { tone: "neutral", text: "Sin fecha" },
} as const;

export default async function PlataPage() {
  const ctx = await lifeCtx();
  const [o, goals] = await Promise.all([moneyOverview(ctx), listGoals(ctx)]);
  const goalOpts = goals.filter((g) => g.status === "active").map((g) => ({ value: g.id, label: g.title }));
  const accountOpts = o.accounts.map((a) => ({ value: a.id, label: `${a.name} (${a.currency})` }));
  const activeSavings = o.savings.filter((s) => s.status === "active");
  const closedSavings = o.savings.filter((s) => s.status !== "active");
  const thinking = o.purchases.filter((p) => p.status === "thinking");
  const decided = o.purchases.filter((p) => p.status !== "thinking").slice(0, 6);
  const ars = o.stats.ARS;
  const free = ars.monthsOfData ? ars.avgIncome - ars.avgExpense : null;
  const cashArs = o.worth.ARS.cash;
  const savingMonthly = activeSavings.filter((s) => s.currency === "ARS").reduce((s, g) => s + Number(g.monthly ?? 0), 0);

  return (
    <div className="mx-auto max-w-5xl">
      <LifeHeader active="plata" title="Plata" description={DESCRIPTION} actions={<SavingsSheet accounts={accountOpts} goals={goalOpts} />} />

      {!o.hasLedger ? (
        <Card className="mb-5 flex flex-col gap-3 p-4 md:flex-row md:items-center md:p-5">
          <Wallet className="size-6 shrink-0 text-text-muted" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="font-medium text-text">Falta tu libro Personal en Finanzas</p>
            <p className="text-[14px] text-text-muted">
              Para saber cuánto gastás, cuánto te sobra y si te podés dar un gusto, cargá tus cuentas y movimientos en un libro llamado «Personal». Los
              objetivos, el patrimonio y las compras pensadas funcionan igual.
            </p>
          </div>
          <Button asChild variant="secondary">
            <Link href="/finanzas">Ir a Finanzas</Link>
          </Button>
        </Card>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <BlockCard icon={<Scale />} title="¿Me lo puedo permitir?">
            <AffordForm />
          </BlockCard>

          <BlockCard icon={<PiggyBank />} title={`Objetivos de ahorro (${activeSavings.length})`}>
            {activeSavings.length ? (
              <ul className="flex flex-col divide-y divide-border">
                {activeSavings.map((s) => {
                  const pace = PACE[s.pace.status];
                  return (
                    <li key={s.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                      <div className="flex items-start gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium text-text">{s.title}</span>
                            <Badge tone={pace.tone}>{pace.text}</Badge>
                          </div>
                          <p className="font-mono text-[12px] text-text-faint">
                            {m(s.saved, s.currency)} de {m(Number(s.target), s.currency)}
                            {s.dueDate ? ` · para el ${formatDate(s.dueDate)}` : ""}
                            {s.pace.perMonth ? ` · ${m(s.pace.perMonth, s.currency)} por mes` : ""}
                          </p>
                        </div>
                        <SavingsMenu
                          goal={{
                            id: s.id,
                            title: s.title,
                            target: s.target,
                            currency: s.currency,
                            monthly: s.monthly,
                            dueDate: s.dueDate,
                            accountId: s.accountId,
                            goalId: s.goalId,
                          }}
                          status={s.status}
                          accounts={accountOpts}
                          goals={goalOpts}
                        />
                      </div>
                      <Progress value={s.pace.pct} label={`Ahorrado para ${s.title}`} />
                      {s.accountId ? (
                        <p className="text-[13px] text-text-muted">Lo ahorrado es el saldo de su cuenta en Finanzas.</p>
                      ) : (
                        <SavingsMoveForm id={s.id} title={s.title} />
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState
                compact
                icon={<PiggyBank />}
                title="¿Para qué querés juntar plata?"
                description="Un fondo de emergencia, un viaje, un cambio de compu. Te digo cuánto apartar por mes y si vas a tiempo."
                action={<SavingsSheet accounts={accountOpts} goals={goalOpts} />}
              />
            )}
            {closedSavings.length ? (
              <p className="mt-3 text-[13px] text-text-muted">
                Cerrados: {closedSavings.map((s) => `${s.title} (${s.status === "done" ? "logrado" : "soltado"})`).join(", ")}
              </p>
            ) : null}
          </BlockCard>

          <BlockCard icon={<ShoppingBag />} title={`Compras pensadas (${thinking.length})`} action={thinking.length ? <PurchaseSheet /> : undefined}>
            {thinking.length ? (
              <ul className="flex flex-col divide-y divide-border">
                {thinking.map((p) => {
                  const wait = p.waitUntil && p.waitUntil > o.today ? diffDays(p.waitUntil, o.today) : 0;
                  return (
                    <li key={p.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-text">{p.title}</span>
                        <span className="font-mono text-[13px] text-text-muted">{m(Number(p.price), p.currency)}</span>
                        {wait ? (
                          <Badge tone="info">
                            Esperá {wait} {wait === 1 ? "día" : "días"} más
                          </Badge>
                        ) : (
                          <Badge tone="success">Ya pasó la espera</Badge>
                        )}
                      </div>
                      {p.alternatives.length ? (
                        <ul className="flex flex-col gap-0.5 text-[14px] text-text-muted">
                          {p.alternatives.map((a) => (
                            <li key={a.id} className="flex items-center gap-2">
                              <span className="min-w-0 flex-1">
                                o {a.title}
                                {a.price ? ` · ${m(Number(a.price), p.currency)}` : ""}
                                {a.price && Number(a.price) < Number(p.price) ? ` (ahorrás ${m(Number(p.price) - Number(a.price), p.currency)})` : ""}
                              </span>
                              <RemoveAlternative id={p.id} altId={a.id} title={a.title} />
                            </li>
                          ))}
                        </ul>
                      ) : null}
                      <details className="text-[14px]">
                        <summary className="min-h-11 cursor-pointer py-2 text-text-muted">Sumar una alternativa</summary>
                        <AlternativeForm id={p.id} />
                      </details>
                      <PurchaseActions id={p.id} title={p.title} status={p.status} />
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState
                compact
                icon={<ShoppingBag />}
                title="Antes de comprar, anotalo"
                description="Si no es urgente te sugiero unos días de espera según lo que te sobra por mes, y podés comparar alternativas. Nada se compra solo."
                action={<PurchaseSheet />}
              />
            )}
            {decided.length ? (
              <ul className="mt-3 flex flex-col gap-1 border-t border-border pt-3">
                {decided.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center gap-2 text-[13px] text-text-muted">
                    <span className="min-w-0 flex-1">
                      {p.title} · {m(Number(p.price), p.currency)} · {PURCHASE_STATUS_LABEL[p.status as keyof typeof PURCHASE_STATUS_LABEL]}
                    </span>
                    <PurchaseActions id={p.id} title={p.title} status={p.status} />
                  </li>
                ))}
              </ul>
            ) : null}
          </BlockCard>

          <BlockCard icon={<ChartLine />} title="¿Cómo crecería mi ahorro?">
            <SavingsSimulator start={Math.max(0, cashArs)} monthly={savingMonthly || Math.max(0, free ?? 0)} />
          </BlockCard>
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <BlockCard icon={<Landmark />} title="Patrimonio" action={<AssetSheet />}>
            <div className="grid grid-cols-2 gap-3">
              {(["ARS", "USD"] as const).map((c) => {
                const w = o.worth[c];
                return (
                  <div key={c} className="flex flex-col gap-0.5">
                    <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-text-muted">{c === "ARS" ? "En pesos" : "En dólares"}</span>
                    <span className="text-[20px] font-medium tabular-nums text-text">{m(w.total, c)}</span>
                    <span className="text-[12px] text-text-faint">
                      {[
                        w.cash ? `cuentas ${m(w.cash, c)}` : null,
                        w.owned ? `bienes ${m(w.owned, c)}` : null,
                        w.invest ? `inversiones ${m(w.invest, c)}` : null,
                        w.owed ? `deudas −${m(w.owed, c)}` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ") || "sin datos"}
                    </span>
                  </div>
                );
              })}
            </div>
            {o.worth.investCount ? <p className="mt-2 text-[12px] text-text-faint">Las inversiones salen de tu cartera, valuadas en dólares.</p> : null}
            {o.assets.length ? (
              <ul className="mt-3 flex flex-col divide-y divide-border border-t border-border">
                {o.assets.map((a) => (
                  <li key={a.id} className="flex min-h-12 items-center gap-2 py-1.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px] text-text">{a.name}</p>
                      <p className="text-[12px] text-text-faint">
                        {ASSET_KIND_LABEL[a.kind as AssetKind] ?? a.kind} · al {formatDate(a.valuedOn)}
                      </p>
                    </div>
                    <span className={`shrink-0 font-mono text-[13px] ${isLiability(a.kind) ? "text-danger" : "text-text"}`}>
                      {isLiability(a.kind) ? "−" : ""}
                      {m(Number(a.value), a.currency)}
                    </span>
                    <AssetActions asset={{ id: a.id, name: a.name, kind: a.kind, value: a.value, currency: a.currency, valuedOn: a.valuedOn, note: a.note }} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-[13px] text-text-muted">Sumá tu casa, tu auto o una deuda para ver tu patrimonio completo.</p>
            )}
          </BlockCard>

          {o.hasLedger ? (
            <BlockCard icon={<Wallet />} title="Por mes">
              {ars.monthsOfData ? (
                <dl className="grid grid-cols-3 gap-2 text-[14px]">
                  <div>
                    <dt className="text-[12px] text-text-muted">Entra</dt>
                    <dd className="font-mono tabular-nums">{m(ars.avgIncome)}</dd>
                  </div>
                  <div>
                    <dt className="text-[12px] text-text-muted">Sale</dt>
                    <dd className="font-mono tabular-nums">{m(ars.avgExpense)}</dd>
                  </div>
                  <div>
                    <dt className="text-[12px] text-text-muted">Sobra</dt>
                    <dd className={`font-mono tabular-nums ${free !== null && free < 0 ? "text-danger" : ""}`}>{m(free ?? 0)}</dd>
                  </div>
                </dl>
              ) : (
                <p className="text-[14px] text-text-muted">Todavía no hay un mes completo de movimientos en pesos.</p>
              )}
              {ars.monthsOfData ? (
                <p className="mt-2 text-[12px] text-text-faint">
                  Promedio de {ars.monthsOfData} {ars.monthsOfData === 1 ? "mes completo" : "meses completos"} del libro Personal.{" "}
                  <Link href="/vida/presupuesto" className="underline">
                    Presupuesto
                  </Link>
                </p>
              ) : null}
            </BlockCard>
          ) : null}

          {o.upcoming.length ? (
            <BlockCard icon={<CalendarClock />} title="Próximos 30 días">
              <ul className="flex flex-col gap-1.5">
                {o.upcoming.slice(0, 8).map((u) => (
                  <li key={`${u.concept}-${u.due}`} className="flex items-center gap-2 text-[14px]">
                    <span className="min-w-0 flex-1 truncate">{u.concept}</span>
                    <span className="shrink-0 font-mono text-[12px] text-text-faint">{u.due ? formatDate(u.due) : "mensual"}</span>
                    <span className="shrink-0 font-mono text-[13px]">{m(u.amount, u.currency)}</span>
                  </li>
                ))}
              </ul>
            </BlockCard>
          ) : null}

          {o.unusual.single.length || o.unusual.categories.length ? (
            <BlockCard icon={<TriangleAlert />} title="Fuera de lo común">
              <ul className="flex flex-col gap-2 text-[14px]">
                {o.unusual.categories.map((c) => (
                  <li key={c.categoryId}>
                    <p className="text-text">
                      {c.category}: {m(c.thisMonth)} este mes
                    </p>
                    <p className="text-text-muted">
                      Solés gastar {m(c.avg)}; vas {c.ratio.toLocaleString("es-AR", { maximumFractionDigits: 1 })} veces eso.
                    </p>
                  </li>
                ))}
                {o.unusual.single.map((e) => (
                  <li key={e.id}>
                    <p className="text-text">
                      {e.description || e.category} · {m(e.amount)} · {formatDate(e.date)}
                    </p>
                    <p className="text-text-muted">
                      {e.reason} (lo normal ronda {m(e.typical)}).
                    </p>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-[12px] text-text-faint">Comparado con tu propia historia de gastos en pesos. No es un error: es para que lo mires.</p>
            </BlockCard>
          ) : null}
        </div>
      </div>
    </div>
  );
}
