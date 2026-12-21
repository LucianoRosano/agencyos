"use client";

import type { Result } from "@agencyos/core";
import { Button, Checkbox, Field, Input, SignaturePad, Textarea } from "@agencyos/ui";
import { PenLine, Type } from "lucide-react";
import { useActionState, useState } from "react";

type Action = (prev: Result<unknown> | null, fd: FormData) => Promise<Result<unknown>>;

/**
 * Respuesta del cliente a un presupuesto (enlace público y portal, misma regla — ADR 0010).
 * Para aceptar: nombre, firma dibujada (o, como alternativa accesible, el nombre escrito como firma) y conformidad.
 */
export function ClientDecisionForm({ action: decide, defaultName = "", contact }: { action: Action; defaultName?: string; contact?: string }) {
  const [state, action, pending] = useActionState(decide, null);
  const [decision, setDecision] = useState<"accepted" | "rejected">("accepted");
  const [kind, setKind] = useState<"drawn" | "typed">("drawn");
  const [name, setName] = useState(defaultName);
  if (state?.ok) {
    const d = (state.data as { decision: string }).decision;
    return (
      <p className="mt-3 text-[15px]" role="status">
        {d === "accepted"
          ? `¡Listo! El presupuesto quedó aceptado y firmado. ${contact ? `${contact} se va a comunicar` : "Te vamos a contactar"} para arrancar.`
          : "Registramos tu respuesta. Gracias por avisar."}
      </p>
    );
  }
  const err = state && !state.ok ? state.error : null;
  return (
    <form action={action} className="mt-4 flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Respuesta">
        {(["accepted", "rejected"] as const).map((d) => (
          <label
            key={d}
            className={`flex h-11 cursor-pointer items-center justify-center rounded-[10px] border text-[14px] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent ${decision === d ? "border-accent bg-accent-soft" : "border-border text-text-muted"}`}
          >
            <input type="radio" name="decision" value={d} checked={decision === d} onChange={() => setDecision(d)} className="sr-only" />
            {d === "accepted" ? "Acepto" : "No, gracias"}
          </label>
        ))}
      </div>
      <Field label="Tu nombre y apellido" name="signerName" error={err?.fields?.signerName}>
        <Input
          id="signerName"
          name="signerName"
          required
          autoComplete="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="text-base md:text-sm"
        />
      </Field>
      {decision === "accepted" ? (
        <div className="flex flex-col gap-2">
          <input type="hidden" name="signatureKind" value={kind} />
          {kind === "drawn" ? (
            <SignaturePad name="signature" label="Tu firma" hint="Firmá con el dedo, el lápiz o el mouse." error={err?.fields?.signature} />
          ) : (
            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] font-medium text-text-muted">Tu firma</span>
              <div className="grid aspect-[5/2] max-h-40 w-full place-items-center rounded-[10px] border border-border bg-bg-elevated px-4">
                <span className="truncate font-serif text-[28px] italic text-text">{name.trim() || "Tu nombre"}</span>
              </div>
              <p className="text-[12px] text-text-faint">Tu nombre escrito vale como firma electrónica.</p>
            </div>
          )}
          <Button
            type="button"
            variant="ghost"
            className="self-start"
            aria-pressed={kind === "typed"}
            onClick={() => setKind(kind === "drawn" ? "typed" : "drawn")}
          >
            {kind === "drawn" ? <Type className="size-4" aria-hidden /> : <PenLine className="size-4" aria-hidden />}
            {kind === "drawn" ? "Prefiero firmar escribiendo mi nombre" : "Prefiero dibujar mi firma"}
          </Button>
        </div>
      ) : null}
      <Field label={decision === "accepted" ? "Comentario (opcional)" : "¿Nos contás por qué? (opcional)"} name="comment">
        <Textarea id="comment" name="comment" rows={3} className="text-base md:text-sm" />
      </Field>
      {decision === "accepted" ? (
        <label className="flex min-h-11 items-start gap-3 text-[14px]">
          <Checkbox name="agree" className="mt-0.5" required />
          <span>Leí el presupuesto y acepto el alcance, los plazos y las condiciones de pago.</span>
        </label>
      ) : null}
      {err ? (
        <p className="text-[13px] text-danger" role="alert">
          {err.message}
        </p>
      ) : null}
      <Button type="submit" variant="primary" loading={pending} className="self-start">
        {decision === "accepted" ? "Aceptar presupuesto" : "Enviar respuesta"}
      </Button>
    </form>
  );
}
