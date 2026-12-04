import { type Currency, can, formatMoney, monthName, todayAR } from "@agencyos/core";
import { budgetMonth, expenseCategories } from "@agencyos/modules/life/queries";
import { Badge, BlockCard, Button, Card, EmptyState, Progress } from "@agencyos/ui";
import { PiggyBank, Plus, Wallet } from "lucide-react";
import Link from "next/link";
import { BudgetDelete } from "@/components/life/budget-actions";
import { BudgetSheet } from "@/components/life/budget-form";
import { LifeHeader, lifeCtx } from "@/components/life/server";

export const metadata = { title: "Presupuesto" };

const TONE = { ok: "success", warning: "warning", danger: "danger" } as const;

/** «Te quedan $X · a este ritmo terminás en $Y». */
function detail(st: { left: number; projected: number; text: string }, currency: string) {
  const m = (n: number) => formatMoney(Math.round(n), currency as Currency, { decimals: false });
  const left = st.left >= 0 ? `Te quedan ${m(st.left)}` : `Te pasaste ${m(-st.left)}`;
  return `${st.text} ${left} · a este ritmo terminás el mes en ${m(st.projected)}.`;
}

export default async function PresupuestoPage() {
  const ctx = await lifeCtx();
  const today = todayAR();
  const monthTitle = `${monthName(Number(today.slice(5, 7)))} ${today.slice(0, 4)}`;

  if (!can(ctx, "read", "finance")) {
    return (
      <div className="mx-auto max-w-4xl">
        <LifeHeader active="presupuesto" title="Presupuesto" />
        <Card>
          <EmptyState icon={<Wallet />} title="Necesitás acceso a Finanzas" description="El presupuesto usa los gastos que cargás en Finanzas." />
        </Card>
      </div>
    );
  }

  const [data, cats] = await Promise.all([budgetMonth(ctx, today), expenseCategories(ctx)]);
  const catOpts = cats.map((c) => ({ id: c.id, name: c.name, ledger: c.ledger }));

  if (!cats.length) {
    return (
      <div className="mx-auto max-w-4xl">
        <LifeHeader active="presupuesto" title="Presupuesto" description={`Tus topes de gasto de ${monthTitle}.`} />
        <Card>
          <EmptyState
            icon={<Wallet />}
            title="Primero, tus categorías de gasto"
            description="El presupuesto se arma sobre las categorías de gasto de Finanzas (Súper, Alquiler, Salidas…). Creá un libro personal con sus categorías y volvé."
            action={
              <Button asChild>
                <Link href="/finanzas">Ir a Finanzas</Link>
              </Button>
            }
          />
        </Card>
      </div>
    );
  }

  const over = data.rows.filter((r) => r.status.tone === "danger").length;

  return (
    <div className="mx-auto max-w-4xl">
      <LifeHeader
        active="presupuesto"
        title="Presupuesto"
        description={
          data.rows.length
            ? `${monthTitle}: ${data.rows.length} tope${data.rows.length === 1 ? "" : "s"}${over ? ` · ${over} pasado${over === 1 ? "" : "s"} o por pasarse` : " · vas bien"}. Cuenta lo que cargás en Finanzas.`
            : `Ponele un tope por mes a lo que más gastás y mirá cómo vas día a día.`
        }
        actions={<BudgetSheet categories={catOpts} />}
      />

      {data.totals.length ? (
        <div className="mb-5 grid gap-3 md:grid-cols-2">
          {data.totals.map((t) => (
            <Card key={t.currency} className="flex flex-col gap-2 p-4">
              <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-text-muted">
                Total con tope · {t.currency === "USD" ? "dólares" : "pesos"}
              </span>
              <span className="font-mono text-[22px] font-semibold tabular-nums">
                {formatMoney(t.spent, t.currency as Currency, { decimals: false })}
                <span className="text-[14px] font-normal text-text-muted"> de {formatMoney(t.amount, t.currency as Currency, { decimals: false })}</span>
              </span>
              <Progress value={t.status.pct * 100} tone={TONE[t.status.tone]} label={`Total gastado: ${Math.round(t.status.pct * 100)} %`} />
              <span className="text-[13px] text-text-muted">{detail(t.status, t.currency)}</span>
            </Card>
          ))}
        </div>
      ) : null}

      <div className="flex flex-col gap-5">
        {data.rows.length ? (
          <BlockCard icon={<PiggyBank />} title={`Topes de ${monthTitle}`}>
            <ul className="flex flex-col divide-y divide-border">
              {data.rows.map((r) => (
                <li key={r.id} className="flex flex-col gap-2 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="truncate text-[15px] font-medium">{r.category}</span>
                      {r.status.tone !== "ok" ? <Badge tone={TONE[r.status.tone]}>{r.status.pct >= 1 ? "Pasado" : "Ojo"}</Badge> : null}
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="font-mono text-[14px] tabular-nums">
                        {formatMoney(r.spent, r.currency as Currency, { decimals: false })}
                        <span className="text-text-muted"> / {formatMoney(r.amount, r.currency as Currency, { decimals: false })}</span>
                      </span>
                      <BudgetSheet
                        categories={catOpts}
                        categoryId={r.categoryId}
                        amount={String(r.amount)}
                        currency={r.currency}
                        trigger={
                          <Button variant="ghost" size="sm" aria-label={`Cambiar el tope de ${r.category}`}>
                            Cambiar
                          </Button>
                        }
                      />
                      <BudgetDelete id={r.id} category={r.category} />
                    </span>
                  </div>
                  <Progress value={r.status.pct * 100} tone={TONE[r.status.tone]} label={`${r.category}: ${Math.round(r.status.pct * 100)} % del tope`} />
                  <span className="text-[13px] text-text-muted">
                    {detail(r.status, r.currency)}
                    {r.ledger ? ` · ${r.ledger}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          </BlockCard>
        ) : (
          <Card>
            <EmptyState
              icon={<PiggyBank />}
              title="Sin topes todavía"
              description="Elegí 3 o 4 categorías donde se te va la plata y ponele un número por mes. Te avisamos al llegar al 80 % y si te pasás."
              action={<BudgetSheet categories={catOpts} />}
            />
          </Card>
        )}

        {data.unbudgeted.length ? (
          <BlockCard icon={<Plus />} title="Gastos de este mes sin tope">
            <ul className="flex flex-col divide-y divide-border">
              {data.unbudgeted.map((u) => (
                <li key={`${u.categoryId}:${u.currency}`} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0 truncate text-[14px]">{u.category}</span>
                  <span className="flex items-center gap-2">
                    <span className="font-mono text-[14px] tabular-nums text-text-muted">
                      {formatMoney(u.spent, u.currency as Currency, { decimals: false })}
                    </span>
                    <BudgetSheet
                      categories={catOpts}
                      categoryId={u.categoryId}
                      currency={u.currency}
                      trigger={
                        <Button variant="ghost" size="sm" aria-label={`Ponerle tope a ${u.category}`}>
                          Ponerle tope
                        </Button>
                      }
                    />
                  </span>
                </li>
              ))}
            </ul>
          </BlockCard>
        ) : null}
      </div>
    </div>
  );
}
