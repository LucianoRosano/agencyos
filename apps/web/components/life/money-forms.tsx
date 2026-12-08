"use client";

import { formatMoney } from "@agencyos/core";
import { type AffordResult, ASSET_KIND_LABEL, ASSET_KINDS, reachMonth, simulateSavings } from "@agencyos/core/lifemoney";
import { Badge, Button, Card, Menu, MenuItem, SectionLabel, Sheet, Sparkline } from "@agencyos/ui";
import { CircleCheck, CircleX, EllipsisVertical, Pencil, Plus, RotateCcw, ShoppingBag, Trash2, X } from "lucide-react";
import { type ReactNode, useState } from "react";
import {
  addAlternativeAction,
  addSavingsMoveAction,
  affordAction,
  createAssetAction,
  createPurchaseAction,
  createSavingsAction,
  deleteAssetAction,
  deletePurchaseAction,
  deleteSavingsAction,
  removeAlternativeAction,
  restoreAssetAction,
  restorePurchaseAction,
  restoreSavingsAction,
  savingsStatusAction,
  setPurchaseStatusAction,
  updateAssetAction,
  updateSavingsAction,
} from "@/app/(app)/vida/money-actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { SelectField, TextAreaField, TextField } from "@/components/fields";
import { useAction } from "@/components/use-action";
import { Trigger } from "./form-bits";

type Opt = { value: string; label: string };
const CURRENCIES: Opt[] = [
  { value: "ARS", label: "Pesos" },
  { value: "USD", label: "Dólares" },
];
const typedMoney = (v: string | null | undefined) => (v ? String(Number(v)).replace(".", ",") : "");
const confirmTrash = (what: string) => confirm(`¿Mandar ${what} a la papelera? Podés recuperarlo durante 30 días.`);

// ---------------------------------------------------------------- objetivos de ahorro

export type SavingsValues = {
  id: string;
  title: string;
  target: string;
  currency: string;
  monthly: string | null;
  dueDate: string | null;
  accountId: string | null;
  goalId: string | null;
};

export function SavingsSheet({ goal, accounts, goals, trigger }: { goal?: SavingsValues; accounts: Opt[]; goals: Opt[]; trigger?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title={goal ? "Editar el objetivo" : "Nuevo objetivo de ahorro"}
      description="Para qué juntás plata, cuánto y para cuándo. Te digo cuánto apartar por mes y si vas a tiempo."
      trigger={trigger ?? <Trigger icon={<Plus className="size-4" aria-hidden />}>Objetivo</Trigger>}
    >
      <ActionForm
        key={goal ? `${goal.currency}-${goal.accountId}-${goal.goalId}` : "new"}
        action={goal ? updateSavingsAction.bind(null, goal.id) : createSavingsAction}
        successMessage={goal ? "Guardado" : "Objetivo creado"}
        onSuccess={() => setOpen(false)}
      >
        <TextField
          label="¿Para qué?"
          name="title"
          id="savings-title"
          required
          maxLength={160}
          defaultValue={goal?.title ?? ""}
          placeholder="Ej.: Fondo de emergencia, vacaciones"
        />
        <div className="grid gap-3 md:grid-cols-2">
          <TextField
            label="Cuánto"
            name="target"
            id="savings-target"
            required
            inputMode="decimal"
            defaultValue={typedMoney(goal?.target)}
            placeholder="Ej.: 1.500.000"
          />
          <SelectField label="Moneda" name="currency" id="savings-currency" defaultValue={goal?.currency ?? "ARS"} options={CURRENCIES} />
          <TextField label="Para cuándo (opcional)" name="dueDate" id="savings-due" type="date" defaultValue={goal?.dueDate ?? ""} />
          <TextField
            label="Cuánto por mes (opcional)"
            name="monthly"
            id="savings-monthly"
            inputMode="decimal"
            defaultValue={typedMoney(goal?.monthly)}
            hint="Lo tengo en cuenta en «¿me lo puedo permitir?»."
          />
        </div>
        {accounts.length ? (
          <SelectField
            label="Seguir el saldo de una cuenta (opcional)"
            name="accountId"
            id="savings-account"
            defaultValue={goal?.accountId ?? ""}
            placeholder="No, lo anoto a mano"
            options={accounts}
            hint="Si la plata está en una cuenta aparte, lo ahorrado es su saldo en Finanzas."
          />
        ) : null}
        {goals.length ? (
          <SelectField
            label="Meta de Vida (opcional)"
            name="goalId"
            id="savings-goal"
            defaultValue={goal?.goalId ?? ""}
            placeholder="Ninguna"
            options={goals}
          />
        ) : null}
        <SubmitButton>{goal ? "Guardar" : "Crear"}</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

export function SavingsMoveForm({ id, title }: { id: string; title: string }) {
  const fid = `move-${id.slice(0, 8)}`;
  return (
    <ActionForm action={addSavingsMoveAction.bind(null, id)} successMessage="Anotado" resetOnSuccess className="flex-row items-end gap-2">
      <div className="min-w-0 flex-1">
        <TextField label={`Sumar a «${title}»`} name="amount" id={fid} inputMode="decimal" required placeholder="50.000 (si sacaste, -20.000)" />
      </div>
      <SubmitButton variant="secondary">Sumar</SubmitButton>
    </ActionForm>
  );
}

export function SavingsMenu({ goal, status, accounts, goals }: { goal: SavingsValues; status: string; accounts: Opt[]; goals: Opt[] }) {
  const { exec } = useAction();
  return (
    <div className="flex shrink-0 gap-1">
      <SavingsSheet
        goal={goal}
        accounts={accounts}
        goals={goals}
        trigger={
          <Button variant="ghost" size="sm" aria-label={`Editar «${goal.title}»`}>
            <Pencil className="size-4" aria-hidden />
          </Button>
        }
      />
      <Menu
        trigger={
          <Button variant="ghost" size="sm" aria-label={`Más acciones de «${goal.title}»`}>
            <EllipsisVertical className="size-4" aria-hidden />
          </Button>
        }
      >
        {status === "active" ? (
          <>
            <MenuItem
              icon={<CircleCheck />}
              onSelect={() => exec(() => savingsStatusAction(goal.id, "done"), { success: "¡Llegaste!", undo: () => savingsStatusAction(goal.id, "active") })}
            >
              Llegué
            </MenuItem>
            <MenuItem
              icon={<CircleX />}
              onSelect={() => exec(() => savingsStatusAction(goal.id, "dropped"), { success: "Soltado", undo: () => savingsStatusAction(goal.id, "active") })}
            >
              Soltarlo
            </MenuItem>
          </>
        ) : (
          <MenuItem icon={<RotateCcw />} onSelect={() => exec(() => savingsStatusAction(goal.id, "active"), { success: "De nuevo en marcha" })}>
            Retomar
          </MenuItem>
        )}
        <MenuItem
          icon={<Trash2 />}
          danger
          onSelect={() =>
            confirmTrash("este objetivo") && exec(() => deleteSavingsAction(goal.id), { success: "En la papelera", undo: () => restoreSavingsAction(goal.id) })
          }
        >
          Mandar a la papelera
        </MenuItem>
      </Menu>
    </div>
  );
}

// ---------------------------------------------------------------- patrimonio

export type AssetValues = { id: string; name: string; kind: string; value: string; currency: string; valuedOn: string; note: string | null };
const KINDS: Opt[] = ASSET_KINDS.map((k) => ({ value: k, label: ASSET_KIND_LABEL[k] }));

export function AssetSheet({ asset, trigger }: { asset?: AssetValues; trigger?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title={asset ? "Editar" : "Bien o deuda"}
      description="Lo que tenés fuera de tus cuentas (casa, auto, plata que te deben) o lo que debés. Con un valor aproximado alcanza."
      trigger={
        trigger ?? (
          <Trigger variant="secondary" icon={<Plus className="size-4" aria-hidden />}>
            Bien o deuda
          </Trigger>
        )
      }
    >
      <ActionForm
        key={asset ? `${asset.kind}-${asset.currency}` : "new"}
        action={asset ? updateAssetAction.bind(null, asset.id) : createAssetAction}
        successMessage="Guardado"
        onSuccess={() => setOpen(false)}
      >
        <TextField
          label="Nombre"
          name="name"
          id="asset-name"
          required
          maxLength={160}
          defaultValue={asset?.name ?? ""}
          placeholder="Ej.: Auto, Préstamo del banco"
        />
        <div className="grid gap-3 md:grid-cols-2">
          <SelectField label="Tipo" name="kind" id="asset-kind" defaultValue={asset?.kind ?? "property"} options={KINDS} />
          <TextField label="Valor" name="value" id="asset-value" required inputMode="decimal" defaultValue={typedMoney(asset?.value)} />
          <SelectField label="Moneda" name="currency" id="asset-currency" defaultValue={asset?.currency ?? "ARS"} options={CURRENCIES} />
          <TextField label="Valuado el" name="valuedOn" id="asset-date" type="date" defaultValue={asset?.valuedOn ?? ""} />
        </div>
        <TextAreaField label="Nota (opcional)" name="note" id="asset-note" rows={2} maxLength={1000} defaultValue={asset?.note ?? ""} />
        <SubmitButton>Guardar</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

export function AssetActions({ asset }: { asset: AssetValues }) {
  const { exec } = useAction();
  return (
    <div className="flex shrink-0 gap-1">
      <AssetSheet
        asset={asset}
        trigger={
          <Button variant="ghost" size="sm" aria-label={`Editar «${asset.name}»`}>
            <Pencil className="size-4" aria-hidden />
          </Button>
        }
      />
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Mandar «${asset.name}» a la papelera`}
        onClick={() =>
          confirmTrash(`«${asset.name}»`) && exec(() => deleteAssetAction(asset.id), { success: "En la papelera", undo: () => restoreAssetAction(asset.id) })
        }
      >
        <Trash2 className="size-4" aria-hidden />
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------- compras pensadas

export function PurchaseSheet() {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title="Algo que querés comprar"
      description="Anotalo antes de comprarlo: si no es urgente te sugiero unos días de espera y podés sumar alternativas."
      trigger={
        <Trigger variant="secondary" icon={<ShoppingBag className="size-4" aria-hidden />}>
          Compra
        </Trigger>
      }
    >
      <ActionForm action={createPurchaseAction} successMessage="Anotada" onSuccess={() => setOpen(false)}>
        <TextField label="¿Qué?" name="title" id="purchase-title" required maxLength={200} placeholder="Ej.: Notebook nueva" />
        <div className="grid gap-3 md:grid-cols-2">
          <TextField label="Precio" name="price" id="purchase-price" required inputMode="decimal" />
          <SelectField label="Moneda" name="currency" id="purchase-currency" defaultValue="ARS" options={CURRENCIES} />
          <SelectField
            label="¿Cuánto la necesitás?"
            name="priority"
            id="purchase-priority"
            defaultValue="2"
            options={[
              { value: "1", label: "La necesito" },
              { value: "2", label: "Me haría bien" },
              { value: "3", label: "Me gustaría" },
            ]}
          />
          <TextField label="Para cuándo (opcional)" name="wantBy" id="purchase-wantby" type="date" />
        </div>
        <TextAreaField
          label="Alternativas (opcional)"
          name="alternatives"
          id="purchase-alts"
          rows={3}
          maxLength={3000}
          placeholder={"Una por línea, con precio si querés:\nUsada — 900.000\nReparar la que tengo"}
        />
        <SubmitButton>Anotar</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

export function AlternativeForm({ id }: { id: string }) {
  const fid = `alt-${id.slice(0, 8)}`;
  return (
    <ActionForm action={addAlternativeAction.bind(null, id)} resetOnSuccess className="grid gap-2 md:grid-cols-[1fr_10rem_auto] md:items-end">
      <TextField label="Otra alternativa" name="title" id={`${fid}-title`} required maxLength={200} />
      <TextField label="Precio (opcional)" name="price" id={`${fid}-price`} inputMode="decimal" />
      <SubmitButton variant="secondary">Sumar</SubmitButton>
    </ActionForm>
  );
}

export function RemoveAlternative({ id, altId, title }: { id: string; altId: string; title: string }) {
  const { exec } = useAction();
  return (
    <Button variant="ghost" size="sm" aria-label={`Quitar «${title}»`} onClick={() => exec(() => removeAlternativeAction(id, altId))}>
      <X className="size-4" aria-hidden />
    </Button>
  );
}

export function PurchaseActions({ id, title, status }: { id: string; title: string; status: string }) {
  const { exec } = useAction();
  return (
    <div className="flex shrink-0 flex-wrap gap-1">
      {status === "thinking" ? (
        <>
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              exec(() => setPurchaseStatusAction(id, "bought"), {
                success: "Anotado: la comprás. Cargá el gasto en Finanzas cuando pagues.",
                undo: () => setPurchaseStatusAction(id, "thinking"),
              })
            }
          >
            La compro
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => exec(() => setPurchaseStatusAction(id, "dropped"), { success: "Descartada", undo: () => setPurchaseStatusAction(id, "thinking") })}
          >
            No la compro
          </Button>
        </>
      ) : (
        <Button variant="ghost" size="sm" onClick={() => exec(() => setPurchaseStatusAction(id, "thinking"), { success: "Otra vez para pensar" })}>
          <RotateCcw className="size-4" aria-hidden /> Repensar
        </Button>
      )}
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Mandar «${title}» a la papelera`}
        onClick={() =>
          confirmTrash("esta compra") && exec(() => deletePurchaseAction(id), { success: "En la papelera", undo: () => restorePurchaseAction(id) })
        }
      >
        <Trash2 className="size-4" aria-hidden />
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------- ¿me lo puedo permitir?

const VERDICT_TONE = { yes: "success", tight: "warning", no: "danger", unknown: "neutral" } as const;

export function AffordForm() {
  const [res, setRes] = useState<AffordResult | null>(null);
  return (
    <div className="flex flex-col gap-3">
      <ActionForm
        action={affordAction}
        onSuccess={(d: { result: AffordResult }) => setRes(d.result)}
        className="grid gap-3 md:grid-cols-[1fr_8rem_7rem_auto] md:items-end"
      >
        <TextField label="Precio" name="price" id="afford-price" required inputMode="decimal" placeholder="Ej.: 450.000" />
        <SelectField label="Moneda" name="currency" id="afford-currency" defaultValue="ARS" options={CURRENCIES} />
        <TextField label="Cuotas" name="installments" id="afford-installments" type="number" inputMode="numeric" min={1} max={48} defaultValue="1" />
        <SubmitButton>Calcular</SubmitButton>
      </ActionForm>
      {res ? (
        <div className="rounded-md border border-border bg-surface-2 p-3" aria-live="polite">
          <div className="mb-1.5">
            <Badge tone={VERDICT_TONE[res.verdict]}>{res.headline}</Badge>
          </div>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-[14px] text-text-muted">
            {res.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          <p className="mt-2 text-[12px] text-text-faint">Sale de tus movimientos del libro Personal. Es una guía, no una orden.</p>
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- simulador

/** Montos: «1.500.000» o «1500000,50». Porcentajes: «2,5» o «2.5». */
const parseMoney = (s: string) => Number(s.replace(/[\s.$]/g, "").replace(",", ".")) || 0;
const parsePct = (s: string) => Number(s.replace(",", ".")) || 0;

export function SavingsSimulator({ start, monthly, target }: { start: number; monthly: number; target?: number }) {
  const [v, setV] = useState({
    start: String(Math.round(start)),
    monthly: String(Math.round(monthly)),
    ret: "2",
    inf: "2,5",
    target: target ? String(Math.round(target)) : "",
  });
  const series = simulateSavings({
    start: parseMoney(v.start),
    monthly: parseMoney(v.monthly),
    months: 24,
    returnPct: parsePct(v.ret),
    inflationPct: parsePct(v.inf),
  });
  const last = series.at(-1);
  const goal = parseMoney(v.target);
  const reach = goal > 0 ? reachMonth(series, goal) : null;
  const field = (k: keyof typeof v, label: string, hint?: string) => (
    <TextField
      label={label}
      name={k}
      id={`sim-${k}`}
      inputMode="decimal"
      value={v[k]}
      onChange={(e) => setV({ ...v, [k]: e.currentTarget.value })}
      hint={hint}
    />
  );
  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 md:grid-cols-2">
        {field("start", "Hoy tenés")}
        {field("monthly", "Ahorrás por mes")}
        {field("ret", "Rinde % por mes", "Ej.: lo que paga un plazo fijo")}
        {field("inf", "Inflación % por mes")}
        {field("target", "Quiero llegar a (opcional)")}
      </div>
      <Card className="p-3">
        <SectionLabel className="mb-2">En 24 meses</SectionLabel>
        <Sparkline values={series.map((p) => p.real)} className="h-12 w-full" />
        <p className="mt-2 text-[14px] text-text">
          {formatMoney(last?.nominal ?? 0, "ARS", { decimals: false })}{" "}
          <span className="text-text-muted">· en pesos de hoy {formatMoney(last?.real ?? 0, "ARS", { decimals: false })}</span>
        </p>
        <p className="text-[13px] text-text-muted">Pusiste {formatMoney(last?.contributed ?? 0, "ARS", { decimals: false })} de tu bolsillo.</p>
        {goal > 0 ? (
          <p className="mt-1 text-[13px] text-text">
            {reach === null
              ? `Con estos números no llegás a ${formatMoney(goal, "ARS", { decimals: false })} en 24 meses.`
              : reach === 0
                ? "Ya tenés esa plata."
                : `Llegás a ${formatMoney(goal, "ARS", { decimals: false })} en ${reach} ${reach === 1 ? "mes" : "meses"}.`}
          </p>
        ) : null}
        <p className="mt-2 text-[12px] text-text-faint">Son tus supuestos, no una promesa. La línea muestra el saldo en pesos de hoy.</p>
      </Card>
    </div>
  );
}
