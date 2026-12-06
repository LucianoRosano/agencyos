import { type Currency, formatDate, formatMoney, todayAR } from "@agencyos/core";
import { monthMetrics, monthName, VENTURE_KIND_LABEL, VENTURE_STATUS_LABEL } from "@agencyos/core/ventures";
import { getVenture, shopOptions } from "@agencyos/modules/ventures/queries";
import { VENTURE_KINDS, VENTURE_STATUSES } from "@agencyos/modules/ventures/service";
import { Badge, BarPairs, BlockCard, Card, EmptyState, SectionLabel } from "@agencyos/ui";
import { ArrowLeft, CalendarRange, ClipboardCheck, PackageSearch, ShoppingCart, Swords, TriangleAlert, Truck, Users } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { centralCtx, Stat } from "@/components/central/server";
import { ContactSheet, MonthSheet, PriceSheet, TrashRowButton, VentureMenu, ViabilityForm, WooActions, WooConnectSheet } from "@/components/ventures/forms";

export const metadata = { title: "Negocio" };

const ACCENT = "#0E9F6E";
const pct = (n: number | null | undefined) => (n === null || n === undefined ? "—" : `${n > 0 ? "+" : ""}${Math.round(n)} %`);

export default async function NegocioPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const ctx = await centralCtx();
  const today = todayAR();
  const [d, shops] = await Promise.all([getVenture(ctx, id, today), shopOptions(ctx)]);
  if (!d) notFound();
  const v = d.venture;
  const cur = v.currency as Currency;
  const m = (n: number | null | undefined) => (n === null || n === undefined ? "—" : formatMoney(n, cur, { decimals: false }));
  const s = d.summary;
  const kinds = VENTURE_KINDS.map((k) => ({ value: k, label: VENTURE_KIND_LABEL[k] ?? k }));
  const statuses = VENTURE_STATUSES.map((x) => ({ value: x, label: VENTURE_STATUS_LABEL[x] ?? x }));
  const contactOpts = d.contacts.map((c) => ({ value: c.id, label: c.name, kind: c.kind }));
  const months = [...d.months].sort((a, b) => b.month.localeCompare(a.month));
  const last12 = s.series.slice(-12);

  return (
    <div className="mx-auto max-w-6xl">
      <Link href="/negocios" className="mb-3 inline-flex min-h-11 items-center gap-1.5 text-[13px] text-text-muted hover:text-text">
        <ArrowLeft className="size-4" aria-hidden />
        Mis negocios
      </Link>
      <header className="mb-5 flex flex-col gap-2 border-l-[3px] pl-4" style={{ borderColor: ACCENT }}>
        <SectionLabel>
          {VENTURE_KIND_LABEL[v.kind] ?? v.kind} · {VENTURE_STATUS_LABEL[v.status] ?? v.status}
        </SectionLabel>
        <h1 className="text-[24px] font-semibold leading-tight md:text-[28px]">{v.name}</h1>
        {v.description ? <p className="text-[14px] text-text-muted">{v.description}</p> : null}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
          {v.website ? (
            <a href={v.website} target="_blank" rel="noopener noreferrer" className="text-accent underline underline-offset-2">
              {v.website.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}
            </a>
          ) : null}
          {d.shop ? (
            <Link href="/comercios" className="text-accent underline underline-offset-2">
              Comercio: {d.shop.name}
            </Link>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <MonthSheet ventureId={v.id} defaultMonth={today.slice(0, 7)} />
          <VentureMenu
            venture={{
              id: v.id,
              name: v.name,
              kind: v.kind,
              status: v.status,
              description: v.description,
              website: v.website,
              currency: v.currency,
              shopId: v.shopId,
            }}
            kinds={kinds}
            statuses={statuses}
            shops={shops.map((x) => ({ value: x.id, label: x.name }))}
          />
        </div>
      </header>

      <div className="flex flex-col gap-5">
        {s.last ? (
          <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
            <Stat title={`Ventas de ${monthName(s.last.month)}`} hint={`${pct(s.vsPrev)} vs mes anterior`}>
              {m(s.last.sales)}
            </Stat>
            <Stat title="Resultado del mes" hint={s.last.netMargin !== null ? `Margen neto ${Math.round(s.last.netMargin)} %` : undefined}>
              <span className={s.last.net < 0 ? "text-danger" : ""}>{m(s.last.net)}</span>
            </Stat>
            <Stat title="Margen bruto" hint={s.last.avgTicket !== null ? `Ticket promedio ${m(s.last.avgTicket)}` : undefined}>
              {s.last.grossMargin === null ? "—" : `${Math.round(s.last.grossMargin)} %`}
            </Stat>
            <Stat title="Últimos 12 meses" hint={s.vsYearAgo !== null ? `${pct(s.vsYearAgo)} vs mismo mes del año pasado` : `Resultado ${m(s.net12)}`}>
              {m(s.sales12)}
            </Stat>
          </div>
        ) : null}

        {s.problems.length ? (
          <Card className="flex flex-col gap-2 border-warning/40 p-4 md:p-5">
            <SectionLabel icon={<TriangleAlert />}>Para mirar</SectionLabel>
            <ul className="flex list-disc flex-col gap-1 pl-5 text-[14px]">
              {s.problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </Card>
        ) : null}

        <BlockCard icon={<CalendarRange />} title="Mes a mes">
          {months.length ? (
            <div className="flex flex-col gap-4">
              {last12.length > 1 ? (
                <BarPairs
                  data={last12.map((x) => ({ label: x.month.slice(5), a: x.sales, b: Math.max(0, x.sales - x.net) }))}
                  labels={["Ventas", "Costos y gastos"]}
                />
              ) : null}
              <div className="hidden md:block">
                <table className="w-full text-[13px]">
                  <thead>
                    <tr className="border-b border-border text-left text-[12px] text-text-muted">
                      <th className="py-2 font-medium">Mes</th>
                      <th className="py-2 text-right font-medium">Ventas</th>
                      <th className="py-2 text-right font-medium">Costo</th>
                      <th className="py-2 text-right font-medium">Gastos</th>
                      <th className="py-2 text-right font-medium">Resultado</th>
                      <th className="py-2 text-right font-medium">Margen</th>
                      <th className="py-2 text-right font-medium">Pedidos</th>
                      <th className="py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {months.slice(0, 24).map((row) => {
                      const mm = monthMetrics({
                        month: row.month,
                        sales: Number(row.sales),
                        cogs: Number(row.cogs),
                        expenses: Number(row.expenses),
                        orders: row.orders,
                      });
                      return (
                        <tr key={row.month} className="border-b border-border/60">
                          <td className="py-2">
                            {monthName(row.month)}
                            {row.source === "woo" ? <span className="ml-1.5 text-[11px] text-text-faint">Woo</span> : null}
                          </td>
                          <td className="py-2 text-right tabular-nums">{m(mm.sales)}</td>
                          <td className="py-2 text-right tabular-nums">{m(Number(row.cogs))}</td>
                          <td className="py-2 text-right tabular-nums">{m(Number(row.expenses))}</td>
                          <td className={`py-2 text-right tabular-nums ${mm.net < 0 ? "text-danger" : ""}`}>{m(mm.net)}</td>
                          <td className="py-2 text-right tabular-nums">{mm.netMargin === null ? "—" : `${Math.round(mm.netMargin)} %`}</td>
                          <td className="py-2 text-right tabular-nums">{row.orders ?? "—"}</td>
                          <td className="py-2 text-right">
                            <MonthSheet
                              ventureId={v.id}
                              defaultMonth={today.slice(0, 7)}
                              month={{
                                month: row.month,
                                sales: row.sales,
                                cogs: row.cogs,
                                expenses: row.expenses,
                                orders: row.orders,
                                newCustomers: row.newCustomers,
                                notes: row.notes,
                              }}
                              trigger={
                                <button
                                  type="button"
                                  className="min-h-9 px-2 text-[12px] text-accent hover:underline"
                                  aria-label={`Corregir ${monthName(row.month)}`}
                                >
                                  Corregir
                                </button>
                              }
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <ul className="flex flex-col divide-y divide-border md:hidden">
                {months.slice(0, 12).map((row) => {
                  const mm = monthMetrics({
                    month: row.month,
                    sales: Number(row.sales),
                    cogs: Number(row.cogs),
                    expenses: Number(row.expenses),
                    orders: row.orders,
                  });
                  return (
                    <li key={row.month} className="flex items-center justify-between gap-3 py-2.5">
                      <span>
                        <span className="block text-[14px] font-medium">{monthName(row.month)}</span>
                        <span className="text-[12px] text-text-muted">
                          Ventas {m(mm.sales)} · <span className={mm.net < 0 ? "text-danger" : ""}>resultado {m(mm.net)}</span>
                        </span>
                      </span>
                      <MonthSheet
                        ventureId={v.id}
                        defaultMonth={today.slice(0, 7)}
                        month={{
                          month: row.month,
                          sales: row.sales,
                          cogs: row.cogs,
                          expenses: row.expenses,
                          orders: row.orders,
                          newCustomers: row.newCustomers,
                          notes: row.notes,
                        }}
                        trigger={
                          <button type="button" className="min-h-11 px-2 text-[13px] text-accent" aria-label={`Corregir ${monthName(row.month)}`}>
                            Corregir
                          </button>
                        }
                      />
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : (
            <EmptyState
              compact
              icon={<CalendarRange />}
              title="Sin meses cargados"
              description="Cargá ventas, costo de lo vendido y gastos de cada mes (o conectá WooCommerce para traer las ventas solas)."
              action={<MonthSheet ventureId={v.id} defaultMonth={today.slice(0, 7)} />}
            />
          )}
        </BlockCard>

        <BlockCard icon={<ShoppingCart />} title="WooCommerce">
          {v.wooIntegrationId ? (
            <div className="flex flex-col gap-4">
              <p className="text-[13px] text-text-muted">
                {v.wooUrl} · {v.wooSyncedAt ? `actualizado ${formatDate(v.wooSyncedAt.toISOString().slice(0, 10))}` : "todavía sin sincronizar"}
                {d.woo ? ` · ${d.woo.orders} pedidos, ${d.woo.products} productos` : ""}
              </p>
              {v.wooError ? <p className="text-[13px] text-danger">Último error: {v.wooError}</p> : null}
              <WooActions ventureId={v.id} />
              {d.woo ? (
                <div className="grid gap-4 md:grid-cols-2 [&>*]:min-w-0">
                  <div className="flex flex-col gap-2">
                    <SectionLabel>Más vendidos (30 días)</SectionLabel>
                    {d.woo.top.length ? (
                      <ul className="flex flex-col divide-y divide-border text-[13px]">
                        {d.woo.top.map((p) => (
                          <li key={p.name} className="flex justify-between gap-3 py-1.5">
                            <span className="min-w-0 truncate">{p.name}</span>
                            <span className="shrink-0 tabular-nums text-text-muted">
                              {p.units} u · {m(p.revenue)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-[13px] text-text-faint">Sin ventas en el período.</p>
                    )}
                  </div>
                  <div className="flex flex-col gap-2">
                    <SectionLabel>Stock bajo o agotado</SectionLabel>
                    {d.woo.lowStock.length ? (
                      <ul className="flex flex-col divide-y divide-border text-[13px]">
                        {d.woo.lowStock.map((p) => (
                          <li key={p.name} className="flex justify-between gap-3 py-1.5">
                            <span className="min-w-0 truncate">{p.name}</span>
                            <span className={`shrink-0 ${p.out ? "text-danger" : "text-warning"}`}>{p.out ? "Agotado" : `Quedan ${p.stock}`}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-[13px] text-text-faint">Todo con stock.</p>
                    )}
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <EmptyState
              compact
              icon={<ShoppingCart />}
              title="Sin tienda conectada"
              description="Si el negocio vende con WooCommerce, conectalo con una clave de solo lectura: trae las ventas por mes, los más vendidos y el stock bajo todos los días."
              action={<WooConnectSheet ventureId={v.id} />}
            />
          )}
        </BlockCard>

        <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
          <BlockCard icon={<Swords />} title="Competencia" action={<ContactSheet ventureId={v.id} kind="competitor" />}>
            {d.gaps.length ? (
              <ul className="flex flex-col divide-y divide-border">
                {d.gaps.map((g) => (
                  <li key={g.product} className="flex flex-col gap-1 py-2.5 text-[13px]">
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-medium">{g.product}</span>
                      {g.position === "caro" ? (
                        <Badge tone="warning">Más caro ({pct(g.gapPct)})</Badge>
                      ) : g.position === "barato" ? (
                        <Badge tone="info">Más barato ({pct(g.gapPct)})</Badge>
                      ) : g.position === "en_linea" ? (
                        <Badge tone="success">En línea</Badge>
                      ) : (
                        <Badge tone="neutral">Falta tu precio</Badge>
                      )}
                    </span>
                    <span className="text-text-muted">
                      Vos {m(g.ourPrice)} · {g.competitors.map((c) => `${c.name} ${m(c.price)}`).join(" · ")}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-text-muted">
                {d.competitors.length ? "Relevá precios de tus competidores para compararte." : "Agregá a quién mirás y relevá sus precios."}
              </p>
            )}
          </BlockCard>
          <BlockCard icon={<Truck />} title="Proveedores" action={<ContactSheet ventureId={v.id} kind="supplier" />}>
            {d.best.length ? (
              <ul className="flex flex-col divide-y divide-border">
                {d.best.map((b) => (
                  <li key={b.product} className="flex flex-col gap-1 py-2.5 text-[13px]">
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-medium">{b.product}</span>
                      {b.savingPct !== null && b.savingPct >= 3 ? <Badge tone="success">Ahorrás {Math.round(b.savingPct)} %</Badge> : null}
                    </span>
                    <span className="text-text-muted">{b.quotes.map((q) => `${q.name} ${m(q.price)}`).join(" · ")}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-text-muted">
                {d.suppliers.length ? "Relevá lo que cobra cada proveedor por el mismo producto." : "Agregá a quién le comprás y relevá sus precios."}
              </p>
            )}
          </BlockCard>
        </div>

        <BlockCard
          icon={<PackageSearch />}
          title="Contactos y precios"
          action={contactOpts.length ? <PriceSheet ventureId={v.id} contacts={contactOpts} /> : null}
        >
          {d.contacts.length ? (
            <div className="grid gap-4 md:grid-cols-2 [&>*]:min-w-0">
              <ul className="flex flex-col divide-y divide-border">
                {d.contacts.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-2 py-1.5 text-[13px]">
                    <span className="min-w-0">
                      <span className="font-medium">{c.name}</span>{" "}
                      <span className="text-text-muted">
                        · {c.kind === "competitor" ? "competidor" : "proveedor"}
                        {c.rating ? ` · ${c.rating}/5` : ""}
                        {c.leadDays !== null ? ` · ${c.leadDays} días` : ""}
                      </span>
                    </span>
                    <TrashRowButton kind="contact" id={c.id} label={c.name} />
                  </li>
                ))}
              </ul>
              <ul className="flex flex-col divide-y divide-border">
                {d.prices.slice(0, 20).map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-2 py-1.5 text-[13px]">
                    <span className="min-w-0">
                      {p.product}{" "}
                      <span className="text-text-muted">
                        · {p.contactName} {m(p.price)} · {formatDate(p.checkedOn)}
                      </span>
                    </span>
                    <TrashRowButton kind="price" id={p.id} label={`${p.product} en ${p.contactName}`} />
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-[13px] text-text-muted">Cuando agregues competidores o proveedores, acá relevás sus precios.</p>
          )}
        </BlockCard>

        <BlockCard icon={<ClipboardCheck />} title="Estudio de viabilidad">
          {d.viability.score !== null ? (
            <p className="mb-3 text-[14px]">
              Viabilidad <strong>{d.viability.score}/100</strong> ({d.viability.level})
              {d.viability.weakest.length ? ` · puntos débiles: ${d.viability.weakest.join(", ").toLowerCase()}` : ""}
              {d.viability.strongest.length ? ` · fuertes: ${d.viability.strongest.join(", ").toLowerCase()}` : ""}.
            </p>
          ) : (
            <p className="mb-3 text-[13px] text-text-muted">
              Respondé al menos 4 puntos (1 = desfavorable, 5 = favorable) para ver el puntaje. Sirve sobre todo para ideas.
            </p>
          )}
          <ViabilityForm ventureId={v.id} values={v.viability} />
        </BlockCard>

        {d.team.length ? (
          <BlockCard icon={<Users />} title="Equipo de la Central para este negocio">
            <ul className="flex flex-wrap gap-2">
              {d.team.map((a) => (
                <li key={a.key}>
                  <Link
                    href={`/central/agentes/${a.key}`}
                    className="inline-flex min-h-9 items-center rounded-full border border-border px-3 text-[13px] hover:border-accent/50"
                  >
                    {a.name}
                  </Link>
                </li>
              ))}
            </ul>
          </BlockCard>
        ) : null}
      </div>
    </div>
  );
}
