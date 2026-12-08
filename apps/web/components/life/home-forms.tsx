"use client";

import {
  DIY_KIND_LABEL,
  DIY_KINDS,
  DIY_LOG_KINDS,
  DIY_LOG_LABEL,
  HOME_ITEM_KIND_LABEL,
  HOME_ITEM_KINDS,
  REPAIR_STATUS,
  REPAIR_STATUS_LABEL,
} from "@agencyos/core/home";
import { Button, Menu, MenuItem, Sheet } from "@agencyos/ui";
import { Check, CircleCheck, Copy, EllipsisVertical, Hammer, Package, Pause, Pencil, Play, Plus, RotateCcw, Trash2, Wrench, X } from "lucide-react";
import { type ReactNode, useOptimistic, useState } from "react";
import {
  addComponentsAction,
  addLinkAction,
  addLogAction,
  addToolAction,
  createDiyAction,
  createItemAction,
  createMaintenanceAction,
  createRepairAction,
  diyStatusAction,
  doMaintenanceAction,
  removeComponentAction,
  removeLinkAction,
  removeLogAction,
  removeToolAction,
  repairStatusAction,
  restoreHomeAction,
  toggleComponentAction,
  toggleProblemAction,
  toggleToolAction,
  trashHomeAction,
  undoMaintenanceAction,
  updateDiyAction,
  updateItemAction,
  updateMaintenanceAction,
  updateRepairAction,
} from "@/app/(app)/vida/home-actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { CheckField, SelectField, TextAreaField, TextField } from "@/components/fields";
import { useAction } from "@/components/use-action";
import { toast } from "@/lib/toast";
import { Trigger, typed } from "./form-bits";

type Opt = { value: string; label: string };
type Kind = "home_item" | "home_maintenance" | "home_repair" | "diy_project";
const CURRENCIES: Opt[] = [
  { value: "ARS", label: "Pesos" },
  { value: "USD", label: "Dólares" },
];

function EditButton({ label }: { label: string }) {
  return (
    <Button variant="ghost" size="sm" aria-label={label}>
      <Pencil className="size-4" aria-hidden />
    </Button>
  );
}

export function TrashButton({ kind, id, label, what }: { kind: Kind; id: string; label: string; what: string }) {
  const { exec } = useAction();
  return (
    <Button
      variant="ghost"
      size="sm"
      aria-label={`Mandar «${label}» a la papelera`}
      onClick={() =>
        confirm(`¿Mandar ${what} a la papelera? Podés recuperarlo durante 30 días.`) &&
        exec(() => trashHomeAction(kind, id), { success: "En la papelera", undo: () => restoreHomeAction(kind, id) })
      }
    >
      <Trash2 className="size-4" aria-hidden />
    </Button>
  );
}

// ---------------------------------------------------------------- inventario

export type ItemValues = {
  id: string;
  name: string;
  kind: string;
  room: string | null;
  brand: string | null;
  model: string | null;
  serial: string | null;
  purchasedOn: string | null;
  price: string | null;
  currency: string;
  store: string | null;
  warrantyUntil: string | null;
  invoiceRef: string | null;
  note: string | null;
};

export function ItemSheet({ item, trigger }: { item?: ItemValues; trigger?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title={item ? "Editar" : "Algo de tu casa"}
      description="Electrodomésticos, dispositivos, herramientas: con la garantía y dónde está la factura, para encontrarla cuando haga falta."
      trigger={
        trigger ?? (
          <Trigger icon={<Package className="size-4" aria-hidden />} variant="secondary">
            Objeto
          </Trigger>
        )
      }
    >
      <ActionForm
        key={item ? `${item.kind}-${item.currency}` : "new"}
        action={item ? updateItemAction.bind(null, item.id) : createItemAction}
        successMessage="Guardado"
        onSuccess={() => setOpen(false)}
      >
        <TextField
          label="Nombre"
          name="name"
          id="item-name"
          required
          maxLength={160}
          defaultValue={item?.name ?? ""}
          placeholder="Ej.: Heladera, Notebook, Taladro"
        />
        <div className="grid gap-3 md:grid-cols-2">
          <SelectField
            label="Tipo"
            name="kind"
            id="item-kind"
            defaultValue={item?.kind ?? "appliance"}
            options={HOME_ITEM_KINDS.map((k) => ({ value: k, label: HOME_ITEM_KIND_LABEL[k] }))}
          />
          <TextField label="Dónde está (opcional)" name="room" id="item-room" maxLength={80} defaultValue={item?.room ?? ""} placeholder="Ej.: Cocina" />
          <TextField label="Marca (opcional)" name="brand" id="item-brand" maxLength={80} defaultValue={item?.brand ?? ""} />
          <TextField label="Modelo (opcional)" name="model" id="item-model" maxLength={80} defaultValue={item?.model ?? ""} />
          <TextField label="Comprado el (opcional)" name="purchasedOn" id="item-bought" type="date" defaultValue={item?.purchasedOn ?? ""} />
          <TextField label="Garantía hasta (opcional)" name="warrantyUntil" id="item-warranty" type="date" defaultValue={item?.warrantyUntil ?? ""} />
          <TextField label="Precio (opcional)" name="price" id="item-price" inputMode="decimal" defaultValue={typed(item?.price)} />
          <SelectField label="Moneda" name="currency" id="item-currency" defaultValue={item?.currency ?? "ARS"} options={CURRENCIES} />
          <TextField label="Comercio (opcional)" name="store" id="item-store" maxLength={120} defaultValue={item?.store ?? ""} />
          <TextField label="N.º de serie (opcional)" name="serial" id="item-serial" maxLength={80} defaultValue={item?.serial ?? ""} />
        </div>
        <TextField
          label="Factura o manual (opcional)"
          name="invoiceRef"
          id="item-invoice"
          maxLength={500}
          defaultValue={item?.invoiceRef ?? ""}
          placeholder="Enlace de Drive, «en el mail de Fravega», «cajón del escritorio»"
        />
        <TextAreaField label="Nota (opcional)" name="note" id="item-note" rows={2} maxLength={2000} defaultValue={item?.note ?? ""} />
        <SubmitButton>Guardar</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

export function ItemActions({ item }: { item: ItemValues }) {
  return (
    <div className="flex shrink-0 gap-1">
      <ItemSheet item={item} trigger={<EditButton label={`Editar «${item.name}»`} />} />
      <TrashButton kind="home_item" id={item.id} label={item.name} what="este objeto" />
    </div>
  );
}

// ---------------------------------------------------------------- mantenimiento

export type MaintenanceValues = { id: string; title: string; itemId: string | null; everyMonths: number; nextDue: string; note: string | null };

export function MaintenanceSheet({ m, items, trigger }: { m?: MaintenanceValues; items: Opt[]; trigger?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title={m ? "Editar mantenimiento" : "Mantenimiento"}
      description="Algo que hay que hacer cada tanto. Cuando lo marcás hecho, la próxima fecha se corre sola."
      trigger={
        trigger ?? (
          <Trigger variant="secondary" icon={<Plus className="size-4" aria-hidden />}>
            Mantenimiento
          </Trigger>
        )
      }
    >
      <ActionForm
        key={m ? `${m.itemId}` : "new"}
        action={m ? updateMaintenanceAction.bind(null, m.id) : createMaintenanceAction}
        successMessage="Guardado"
        onSuccess={() => setOpen(false)}
      >
        <TextField
          label="¿Qué hay que hacer?"
          name="title"
          id="mnt-title"
          required
          maxLength={160}
          defaultValue={m?.title ?? ""}
          placeholder="Ej.: Service del aire, cambiar el filtro"
        />
        <div className="grid gap-3 md:grid-cols-2">
          <TextField
            label="Cada cuántos meses"
            name="everyMonths"
            id="mnt-every"
            required
            inputMode="numeric"
            defaultValue={m ? String(m.everyMonths) : ""}
            placeholder="Ej.: 6"
          />
          <TextField label="Próxima vez" name="nextDue" id="mnt-next" type="date" defaultValue={m?.nextDue ?? ""} hint="Vacío: hoy." />
        </div>
        {items.length ? (
          <SelectField label="De qué (opcional)" name="itemId" id="mnt-item" defaultValue={m?.itemId ?? ""} placeholder="Nada en particular" options={items} />
        ) : null}
        <TextAreaField label="Nota (opcional)" name="note" id="mnt-note" rows={2} maxLength={1000} defaultValue={m?.note ?? ""} />
        <SubmitButton>Guardar</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

export function MaintenanceActions({ m, items }: { m: MaintenanceValues; items: Opt[] }) {
  const { exec } = useAction();
  return (
    <div className="flex shrink-0 gap-1">
      <Button
        variant="secondary"
        size="sm"
        onClick={() => {
          let prev: { lastDone: string | null; nextDue: string } | null = null;
          exec(() => doMaintenanceAction(m.id), {
            success: "Hecho",
            onDone: (d) => {
              prev = d.previous;
            },
            undo: () => (prev ? undoMaintenanceAction(m.id, prev) : Promise.resolve({ ok: true as const, data: null })),
          });
        }}
      >
        <Check className="size-4" aria-hidden /> Hecho
      </Button>
      <MaintenanceSheet m={m} items={items} trigger={<EditButton label={`Editar «${m.title}»`} />} />
      <TrashButton kind="home_maintenance" id={m.id} label={m.title} what="este mantenimiento" />
    </div>
  );
}

// ---------------------------------------------------------------- reparaciones

export type RepairValues = {
  id: string;
  title: string;
  itemId: string | null;
  status: string;
  who: string | null;
  cost: string | null;
  currency: string;
  openedOn: string;
  note: string | null;
};

export function RepairSheet({ r, items, trigger }: { r?: RepairValues; items: Opt[]; trigger?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title={r ? "Editar reparación" : "Algo para arreglar"}
      description="Qué se rompió, quién lo arregla y cuánto salió."
      trigger={
        trigger ?? (
          <Trigger variant="secondary" icon={<Wrench className="size-4" aria-hidden />}>
            Reparación
          </Trigger>
        )
      }
    >
      <ActionForm
        key={r ? `${r.status}-${r.itemId}-${r.currency}` : "new"}
        action={r ? updateRepairAction.bind(null, r.id) : createRepairAction}
        successMessage="Guardado"
        onSuccess={() => setOpen(false)}
      >
        <TextField
          label="¿Qué pasa?"
          name="title"
          id="rep-title"
          required
          maxLength={200}
          defaultValue={r?.title ?? ""}
          placeholder="Ej.: Pierde agua la canilla"
        />
        <div className="grid gap-3 md:grid-cols-2">
          {items.length ? (
            <SelectField
              label="De qué (opcional)"
              name="itemId"
              id="rep-item"
              defaultValue={r?.itemId ?? ""}
              placeholder="Nada en particular"
              options={items}
            />
          ) : null}
          <SelectField
            label="Estado"
            name="status"
            id="rep-status"
            defaultValue={r?.status ?? "open"}
            options={REPAIR_STATUS.map((s) => ({ value: s, label: REPAIR_STATUS_LABEL[s] }))}
          />
          <TextField label="Quién (opcional)" name="who" id="rep-who" maxLength={160} defaultValue={r?.who ?? ""} placeholder="Ej.: Plomero, garantía, yo" />
          <TextField label="Costo (opcional)" name="cost" id="rep-cost" inputMode="decimal" defaultValue={typed(r?.cost)} />
          <SelectField label="Moneda" name="currency" id="rep-currency" defaultValue={r?.currency ?? "ARS"} options={CURRENCIES} />
        </div>
        <TextAreaField label="Nota (opcional)" name="note" id="rep-note" rows={2} maxLength={2000} defaultValue={r?.note ?? ""} />
        <SubmitButton>Guardar</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

export function RepairActions({ r, items }: { r: RepairValues; items: Opt[] }) {
  const { exec } = useAction();
  return (
    <div className="flex shrink-0 gap-1">
      {r.status !== "done" ? (
        <Button
          variant="secondary"
          size="sm"
          onClick={() =>
            exec(() => repairStatusAction(r.id, "done"), { success: "Arreglado", undo: () => repairStatusAction(r.id, r.status as "open" | "waiting") })
          }
        >
          <CircleCheck className="size-4" aria-hidden /> Arreglado
        </Button>
      ) : null}
      <RepairSheet r={r} items={items} trigger={<EditButton label={`Editar «${r.title}»`} />} />
      <TrashButton kind="home_repair" id={r.id} label={r.title} what="esta reparación" />
    </div>
  );
}

// ---------------------------------------------------------------- proyectos DIY

export type DiyValues = { id: string; title: string; kind: string; goal: string | null; budget: string | null; currency: string; skillId: string | null };

export function DiySheet({ p, skills, trigger }: { p?: DiyValues; skills: Opt[]; trigger?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title={p ? "Editar el proyecto" : "Proyecto propio"}
      description="Electrónica, carpintería, algo de la casa: con sus componentes, herramientas, presupuesto y una bitácora de lo que vas resolviendo."
      trigger={trigger ?? <Trigger icon={<Hammer className="size-4" aria-hidden />}>Proyecto</Trigger>}
    >
      <ActionForm
        key={p ? `${p.kind}-${p.currency}-${p.skillId}` : "new"}
        action={p ? updateDiyAction.bind(null, p.id) : createDiyAction}
        successMessage={p ? "Guardado" : "Proyecto creado"}
        onSuccess={() => setOpen(false)}
        redirectTo={p ? undefined : (d) => `/vida/hogar/${(d as { id: string }).id}`}
      >
        <TextField
          label="¿Qué vas a hacer?"
          name="title"
          id="diy-title"
          required
          maxLength={160}
          defaultValue={p?.title ?? ""}
          placeholder="Ej.: Estación meteorológica con Arduino"
        />
        <div className="grid gap-3 md:grid-cols-2">
          <SelectField
            label="Tipo"
            name="kind"
            id="diy-kind"
            defaultValue={p?.kind ?? "electronics"}
            options={DIY_KINDS.map((k) => ({ value: k, label: DIY_KIND_LABEL[k] }))}
          />
          {skills.length ? (
            <SelectField
              label="Habilidad que practicás (opcional)"
              name="skillId"
              id="diy-skill"
              defaultValue={p?.skillId ?? ""}
              placeholder="Ninguna"
              options={skills}
              hint="Cada avance cuenta como práctica en Aprender."
            />
          ) : null}
          <TextField label="Presupuesto (opcional)" name="budget" id="diy-budget" inputMode="decimal" defaultValue={typed(p?.budget)} />
          <SelectField label="Moneda" name="currency" id="diy-currency" defaultValue={p?.currency ?? "ARS"} options={CURRENCIES} />
        </div>
        <TextAreaField label="Para qué / cómo queda terminado (opcional)" name="goal" id="diy-goal" rows={2} maxLength={2000} defaultValue={p?.goal ?? ""} />
        {p ? null : (
          <TextAreaField
            label="Componentes (opcional)"
            name="components"
            id="diy-components"
            rows={3}
            maxLength={8000}
            placeholder={"Uno por línea, con cantidad y precio si querés:\nArduino Nano — 12000\n2 × Sensor DHT22 — 5000"}
          />
        )}
        <SubmitButton>{p ? "Guardar" : "Crear"}</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

export function DiyMenu({ p, status, skills }: { p: DiyValues; status: string; skills: Opt[] }) {
  const { exec } = useAction();
  const set = (s: "idea" | "planning" | "building" | "paused" | "done", msg: string) =>
    exec(() => diyStatusAction(p.id, s), { success: msg, undo: () => diyStatusAction(p.id, status as "idea") });
  return (
    <div className="flex shrink-0 gap-1">
      <DiySheet p={p} skills={skills} trigger={<EditButton label="Editar el proyecto" />} />
      <Menu
        trigger={
          <Button variant="ghost" size="sm" aria-label="Más acciones del proyecto">
            <EllipsisVertical className="size-4" aria-hidden />
          </Button>
        }
      >
        {status !== "building" ? (
          <MenuItem icon={<Play />} onSelect={() => set("building", "A armarlo")}>
            Empezar a armarlo
          </MenuItem>
        ) : null}
        {status !== "paused" && status !== "done" ? (
          <MenuItem icon={<Pause />} onSelect={() => set("paused", "En pausa")}>
            Pausar
          </MenuItem>
        ) : null}
        {status !== "done" ? (
          <MenuItem icon={<CircleCheck />} onSelect={() => set("done", "¡Terminado!")}>
            Lo terminé
          </MenuItem>
        ) : (
          <MenuItem icon={<RotateCcw />} onSelect={() => set("building", "De nuevo en marcha")}>
            Retomar
          </MenuItem>
        )}
        <MenuItem
          icon={<Trash2 />}
          danger
          onSelect={() =>
            confirm("¿Mandar el proyecto a la papelera? Podés recuperarlo durante 30 días.") &&
            exec(() => trashHomeAction("diy_project", p.id), {
              success: "En la papelera",
              undo: () => restoreHomeAction("diy_project", p.id),
              redirectTo: "/vida/hogar",
            })
          }
        >
          Mandar a la papelera
        </MenuItem>
      </Menu>
    </div>
  );
}

export function ComponentRow({
  projectId,
  c,
  price,
}: {
  projectId: string;
  c: { id: string; name: string; qty: number; have: boolean };
  price: string | null;
}) {
  const { exec } = useAction();
  const [have, setHave] = useOptimistic(c.have);
  return (
    <li className="flex min-h-11 items-center gap-2 border-b border-border last:border-0">
      <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3 text-[14px]">
        <input
          type="checkbox"
          className="size-5 shrink-0 accent-[var(--color-accent)]"
          checked={have}
          onChange={() => exec(() => toggleComponentAction(projectId, c.id), { optimistic: () => setHave(!have) })}
        />
        <span className={`min-w-0 truncate ${have ? "text-text-faint line-through" : "text-text"}`}>
          {c.qty > 1 ? `${c.qty} × ` : ""}
          {c.name}
        </span>
      </label>
      {price ? <span className="shrink-0 font-mono text-[12px] text-text-faint">{price}</span> : null}
      <Button variant="ghost" size="sm" aria-label={`Quitar «${c.name}»`} onClick={() => exec(() => removeComponentAction(projectId, c.id))}>
        <X className="size-4" aria-hidden />
      </Button>
    </li>
  );
}

export function AddComponentsForm({ projectId }: { projectId: string }) {
  return (
    <ActionForm action={addComponentsAction.bind(null, projectId)} resetOnSuccess successMessage="Sumados" className="mt-3 gap-2">
      <TextAreaField label="Sumar componentes" name="lines" id="cmp-lines" rows={2} maxLength={8000} required placeholder="Uno por línea: 2 × LED rojo — 100" />
      <SubmitButton variant="secondary" className="self-start">
        Sumar
      </SubmitButton>
    </ActionForm>
  );
}

export function ToolRow({ projectId, t }: { projectId: string; t: { id: string; name: string; have: boolean } }) {
  const { exec } = useAction();
  const [have, setHave] = useOptimistic(t.have);
  return (
    <li className="flex min-h-11 items-center gap-2 border-b border-border last:border-0">
      <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3 text-[14px]">
        <input
          type="checkbox"
          className="size-5 shrink-0 accent-[var(--color-accent)]"
          checked={have}
          onChange={() => exec(() => toggleToolAction(projectId, t.id), { optimistic: () => setHave(!have) })}
        />
        <span className={`min-w-0 truncate ${have ? "text-text-muted" : "text-text"}`}>
          {t.name}
          {have ? "" : " · falta"}
        </span>
      </label>
      <Button variant="ghost" size="sm" aria-label={`Quitar «${t.name}»`} onClick={() => exec(() => removeToolAction(projectId, t.id))}>
        <X className="size-4" aria-hidden />
      </Button>
    </li>
  );
}

export function AddToolForm({ projectId }: { projectId: string }) {
  return (
    <ActionForm action={addToolAction.bind(null, projectId)} resetOnSuccess className="mt-3 gap-2">
      <TextField label="Herramienta" name="name" id="tool-name" required maxLength={120} placeholder="Ej.: Soldador, multímetro" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CheckField label="Ya la tengo" name="have" />
        <SubmitButton variant="secondary">Sumar</SubmitButton>
      </div>
    </ActionForm>
  );
}

export function LinkRow({ projectId, l }: { projectId: string; l: { id: string; title: string; url: string } }) {
  const { exec } = useAction();
  return (
    <li className="flex min-h-11 items-center gap-2">
      <a href={l.url} target="_blank" rel="noopener noreferrer nofollow" className="min-w-0 flex-1 truncate text-[14px] text-text underline">
        {l.title}
      </a>
      <Button variant="ghost" size="sm" aria-label={`Quitar «${l.title}»`} onClick={() => exec(() => removeLinkAction(projectId, l.id))}>
        <X className="size-4" aria-hidden />
      </Button>
    </li>
  );
}

export function AddLinkForm({ projectId }: { projectId: string }) {
  return (
    <ActionForm action={addLinkAction.bind(null, projectId)} resetOnSuccess className="mt-3 gap-2">
      <div className="grid gap-2 md:grid-cols-2">
        <TextField label="Nombre" name="title" id="link-title" required maxLength={160} placeholder="Ej.: Diagrama, fotos, datasheet" />
        <TextField label="Enlace" name="url" id="link-url" required inputMode="url" placeholder="https://…" />
      </div>
      <SubmitButton variant="secondary" className="self-start">
        Sumar
      </SubmitButton>
    </ActionForm>
  );
}

export function LogForm({ projectId, problems, today }: { projectId: string; problems: Opt[]; today: string }) {
  const [kind, setKind] = useState("progress");
  return (
    <ActionForm action={addLogAction.bind(null, projectId)} resetOnSuccess successMessage="Anotado" onSuccess={() => setKind("progress")} className="gap-3">
      <div className="grid gap-3 md:grid-cols-2">
        <SelectField
          label="Qué es"
          name="kind"
          id="log-kind"
          value={kind}
          onChange={(e) => setKind(e.currentTarget.value)}
          options={DIY_LOG_KINDS.map((k) => ({ value: k, label: DIY_LOG_LABEL[k] }))}
        />
        <TextField label="Día" name="day" id="log-day" type="date" defaultValue={today} max={today} />
      </div>
      {kind === "solution" && problems.length ? (
        <SelectField label="Resuelve (opcional)" name="solves" id="log-solves" placeholder="Ninguno en particular" options={problems} />
      ) : null}
      <TextAreaField
        label="Qué pasó"
        name="text"
        id="log-text"
        rows={3}
        maxLength={4000}
        required
        placeholder={kind === "problem" ? "Qué falla y qué probaste" : kind === "solution" ? "Qué lo arregló (para la próxima)" : "Qué avanzaste"}
      />
      <SubmitButton className="self-start">Anotar</SubmitButton>
    </ActionForm>
  );
}

export function LogActions({ projectId, id, kind, resolved }: { projectId: string; id: string; kind: string; resolved: boolean }) {
  const { exec } = useAction();
  return (
    <div className="flex shrink-0 gap-1">
      {kind === "problem" ? (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => exec(() => toggleProblemAction(projectId, id), { success: resolved ? "Abierto otra vez" : "Resuelto" })}
        >
          {resolved ? "Reabrir" : "Resuelto"}
        </Button>
      ) : null}
      <Button
        variant="ghost"
        size="sm"
        aria-label="Borrar esta entrada"
        onClick={() => confirm("¿Borrar esta entrada de la bitácora?") && exec(() => removeLogAction(projectId, id), { success: "Borrada" })}
      >
        <Trash2 className="size-4" aria-hidden />
      </Button>
    </div>
  );
}

export function CopyShopping({ text }: { text: string }) {
  return (
    <Button
      variant="secondary"
      size="sm"
      aria-label="Copiar la lista de compras"
      onClick={() =>
        navigator.clipboard.writeText(text).then(
          () => toast.success("Lista copiada"),
          () => toast.error("No se pudo copiar"),
        )
      }
    >
      <Copy className="size-4" aria-hidden /> Copiar
    </Button>
  );
}
