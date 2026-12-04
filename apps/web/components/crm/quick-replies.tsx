"use client";

import { fillVariables, firstName, L, REPLY_VARIABLES, type ReplyVars, variablesIn } from "@agencyos/core";
import { Badge, Button, Checkbox, Select, Sheet, Textarea } from "@agencyos/ui";
import { Copy, Mail, MessageCircle, MessageSquareText, Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useId, useMemo, useState } from "react";
import {
  createQuickReplyAction,
  deleteQuickReplyAction,
  recordReplyUseAction,
  replyPanelAction,
  restoreQuickReplyAction,
  updateQuickReplyAction,
} from "@/app/(app)/crm/actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { SelectField, TextAreaField, TextField } from "@/components/fields";
import { useAction } from "@/components/use-action";
import { toast } from "@/lib/toast";
import { waHref } from "./shared";

export type ReplyChannel = "any" | "whatsapp" | "email";
export type QuickReplyRow = { id: string; title: string; body: string; channel: ReplyChannel; useCount: number };

/** Inserta una variable donde está el cursor del textarea (o al final). */
function insertAtCursor(id: string, text: string) {
  const el = document.getElementById(id) as HTMLTextAreaElement | null;
  if (!el) return;
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? el.value.length;
  el.setRangeText(text, start, end, "end");
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.focus();
}

export function QuickReplySheet({ reply, trigger }: { reply?: QuickReplyRow; trigger: ReactNode }) {
  const [open, setOpen] = useState(false);
  const action = reply ? updateQuickReplyAction.bind(null, reply.id) : createQuickReplyAction;
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      wide
      title={reply ? "Editar respuesta" : "Nueva respuesta rápida"}
      description="Se completa con los datos del cliente al usarla desde su ficha."
      trigger={trigger}
    >
      <ActionForm action={action} successMessage={reply ? "Respuesta guardada" : "Respuesta creada"} onSuccess={() => setOpen(false)} resetOnSuccess={!reply}>
        <TextField label="Título" name="title" required maxLength={80} defaultValue={reply?.title ?? ""} placeholder="Ej.: Recordatorio de pago" />
        <SelectField
          label="Canal"
          name="channel"
          defaultValue={reply?.channel ?? "any"}
          options={(Object.keys(L.replyChannel) as ReplyChannel[]).map((k) => ({ value: k, label: L.replyChannel[k] }))}
        />
        <TextAreaField
          label="Texto"
          name="body"
          required
          rows={8}
          maxLength={4000}
          defaultValue={reply?.body ?? ""}
          placeholder="Hola {{nombre}}, …"
          hint="Tocá una variable para agregarla donde está el cursor."
        />
        <div className="-mt-1 flex flex-wrap gap-1.5" role="group" aria-label="Variables">
          {REPLY_VARIABLES.map((v) => (
            <button
              key={v.key}
              type="button"
              title={v.hint}
              onClick={() => insertAtCursor("body", `{{${v.key}}}`)}
              className="inline-flex min-h-9 items-center rounded-md border border-border bg-bg-elevated px-2.5 font-mono text-[12px] text-text-muted hover:border-border-strong hover:text-text"
            >
              {`{{${v.key}}}`}
            </button>
          ))}
        </div>
        <div className="flex justify-end">
          <SubmitButton>{reply ? "Guardar" : "Crear respuesta"}</SubmitButton>
        </div>
      </ActionForm>
    </Sheet>
  );
}

export function NewReplyButton({ variant = "primary" }: { variant?: "primary" | "secondary" }) {
  return (
    <QuickReplySheet
      trigger={
        <Button variant={variant}>
          <Plus className="size-4" /> Nueva respuesta
        </Button>
      }
    />
  );
}

export function ReplyActions({ reply }: { reply: QuickReplyRow }) {
  const { exec } = useAction();
  return (
    <div className="flex items-center gap-1">
      <QuickReplySheet
        reply={reply}
        trigger={
          <Button size="icon" variant="ghost" className="max-md:size-11" aria-label={`Editar «${reply.title}»`}>
            <Pencil className="size-4" />
          </Button>
        }
      />
      <Button
        size="icon"
        variant="ghost"
        className="max-md:size-11"
        aria-label={`Eliminar «${reply.title}»`}
        onClick={() => {
          if (!confirm(`¿Mandar «${reply.title}» a la papelera?`)) return;
          exec(() => deleteQuickReplyAction(reply.id), { success: "Respuesta en la papelera", undo: () => restoreQuickReplyAction(reply.id) });
        }}
      >
        <Trash2 className="size-4" />
      </Button>
    </div>
  );
}

type Contact = { id: string; name: string; email: string | null; phone: string | null; whatsapp: string | null; isPrimary: boolean };
type Panel = { replies: QuickReplyRow[]; contacts: Contact[]; base: ReplyVars };

const varsFor = (base: ReplyVars, c: Contact | undefined): ReplyVars => ({
  ...base,
  contacto: c?.name ?? base.cliente ?? "",
  nombre: c ? firstName(c.name) : (base.cliente ?? ""),
});

/**
 * Hoja de la ficha del cliente: elegir respuesta y contacto, ver el texto completo (editable) y mandarlo por WhatsApp o
 * email, o copiarlo. Si se marca, queda registrado en Conversaciones.
 */
export function SendReplySheet({
  clientId,
  clientName,
  openWith,
  initialOpen = false,
}: {
  clientId: string;
  clientName: string;
  openWith?: "pago";
  initialOpen?: boolean;
}) {
  // Desde la salud del cliente («Mandale un recordatorio de pago») la hoja se abre sola con esa respuesta elegida.
  const [open, setOpenState] = useState(Boolean(openWith) || initialOpen);
  const setOpen = (v: boolean) => {
    setOpenState(v);
    if (!v && openWith) window.history.replaceState(null, "", window.location.pathname);
  };
  const [panel, setPanel] = useState<Panel | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [replyId, setReplyId] = useState<string>("");
  const [contactId, setContactId] = useState<string>("");
  const [text, setText] = useState("");
  const [register, setRegister] = useState(true);
  const router = useRouter();
  const ids = { contact: useId(), text: useId(), register: useId() };

  useEffect(() => {
    if (!open || panel) return;
    let alive = true;
    replyPanelAction(clientId).then((r) => {
      if (!alive) return;
      if (!r.ok) return setLoadError(r.error.message);
      const data = r.data as Panel;
      setPanel(data);
      const first = data.contacts[0];
      if (first) setContactId(first.id);
      if (openWith === "pago") {
        const pay = data.replies.find((x) => x.title === "Recordatorio de pago") ?? data.replies.find((x) => /pago/i.test(x.title));
        if (pay) setReplyId(pay.id);
      }
    });
    return () => {
      alive = false;
    };
  }, [open, panel, clientId, openWith]);

  const contact = panel?.contacts.find((c) => c.id === contactId);
  const reply = panel?.replies.find((r) => r.id === replyId);
  const vars = useMemo(() => (panel ? varsFor(panel.base, contact) : {}), [panel, contact]);

  // Al elegir respuesta o contacto, se rearma el texto (lo editado a mano se reemplaza).
  useEffect(() => {
    if (reply) setText(fillVariables(reply.body, vars));
  }, [reply, vars]);

  const empty = reply ? variablesIn(reply.body).filter((k) => k in vars && !(vars as Record<string, string>)[k]) : [];
  const wa = waHref(contact?.whatsapp ?? contact?.phone);
  const waLink = wa && text ? `${wa}?text=${encodeURIComponent(text)}` : null;
  const mailLink = contact?.email && text ? `mailto:${contact.email}?subject=${encodeURIComponent(reply?.title ?? "")}&body=${encodeURIComponent(text)}` : null;

  async function used(channel: "whatsapp" | "email" | "copy") {
    if (!reply) return;
    const r = await recordReplyUseAction(reply.id, { clientId, contactId: contact?.id ?? null, channel, text, register });
    if (!r.ok) return toast.error(r.error.message);
    if (register) {
      toast.success("Mensaje registrado en Conversaciones");
      router.refresh();
    }
    setOpen(false);
  }

  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      wide
      title="Respuesta rápida"
      description={`Elegí un mensaje guardado: se completa con los datos de ${clientName}.`}
      trigger={
        <Button variant="secondary">
          <MessageSquareText className="size-4" /> Respuesta rápida
        </Button>
      }
    >
      <div className="flex flex-col gap-4" data-testid="send-reply">
        {loadError ? <p className="text-[14px] text-danger">{loadError}</p> : null}
        {!panel && !loadError ? <p className="text-[14px] text-text-muted">Cargando respuestas…</p> : null}
        {panel ? (
          panel.replies.length ? (
            <>
              {panel.contacts.length > 1 ? (
                <div className="flex flex-col gap-1.5">
                  <label htmlFor={ids.contact} className="text-[13px] font-medium text-text-muted">
                    Para
                  </label>
                  <Select id={ids.contact} value={contactId} onChange={(e) => setContactId(e.target.value)}>
                    {panel.contacts.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                        {c.isPrimary ? " (principal)" : ""}
                      </option>
                    ))}
                  </Select>
                </div>
              ) : null}
              <fieldset className="flex flex-col gap-1.5">
                <legend className="mb-1.5 text-[13px] font-medium text-text-muted">Mensaje guardado</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {panel.replies.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      aria-pressed={r.id === replyId}
                      onClick={() => setReplyId(r.id)}
                      className={
                        r.id === replyId
                          ? "flex min-h-11 items-center justify-between gap-2 rounded-[var(--radius-control)] border border-accent/50 bg-accent-soft px-3 py-2 text-left text-[14px] text-text"
                          : "flex min-h-11 items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-bg-elevated px-3 py-2 text-left text-[14px] text-text-muted hover:text-text"
                      }
                    >
                      <span className="min-w-0 truncate">{r.title}</span>
                      {r.channel !== "any" ? <Badge className="shrink-0">{L.replyChannel[r.channel]}</Badge> : null}
                    </button>
                  ))}
                </div>
              </fieldset>
              {reply ? (
                <>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor={ids.text} className="text-[13px] font-medium text-text-muted">
                      Texto (podés retocarlo antes de mandarlo)
                    </label>
                    <Textarea id={ids.text} rows={7} value={text} onChange={(e) => setText(e.target.value)} className="text-base md:text-sm" />
                    {empty.length ? (
                      <p className="text-[12px] text-warning" role="status">
                        Sin dato para {empty.map((k) => `{{${k}}}`).join(", ")}: revisá el texto antes de mandarlo.
                      </p>
                    ) : null}
                  </div>
                  <label htmlFor={ids.register} className="flex min-h-11 cursor-pointer items-center gap-3 text-[14px] text-text">
                    <Checkbox id={ids.register} checked={register} onChange={(e) => setRegister(e.target.checked)} />
                    Registrar en Conversaciones del cliente
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {waLink ? (
                      <Button asChild variant="primary">
                        <a href={waLink} target="_blank" rel="noopener noreferrer" onClick={() => used("whatsapp")}>
                          <MessageCircle className="size-4" /> Abrir WhatsApp
                        </a>
                      </Button>
                    ) : null}
                    {mailLink ? (
                      <Button asChild variant="secondary">
                        <a href={mailLink} onClick={() => used("email")}>
                          <Mail className="size-4" /> Abrir email
                        </a>
                      </Button>
                    ) : null}
                    <Button
                      variant="secondary"
                      onClick={async () => {
                        await navigator.clipboard.writeText(text);
                        toast.success("Copiado");
                        await used("copy");
                      }}
                    >
                      <Copy className="size-4" /> Copiar
                    </Button>
                  </div>
                  {!waLink && !mailLink ? (
                    <p className="text-[12px] text-text-faint">
                      {contact ? `${contact.name} no tiene WhatsApp ni email cargado: copiá el texto.` : "El cliente no tiene contactos: copiá el texto."}
                    </p>
                  ) : null}
                </>
              ) : null}
            </>
          ) : (
            <p className="text-[14px] text-text-muted">
              No hay respuestas guardadas.{" "}
              <a href="/crm/respuestas" className="text-accent-text underline underline-offset-2">
                Crear una
              </a>
            </p>
          )
        ) : null}
      </div>
    </Sheet>
  );
}
