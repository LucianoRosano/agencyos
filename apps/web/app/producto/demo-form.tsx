"use client";

import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { TextAreaField, TextField } from "@/components/fields";
import { demoAction } from "./actions";

export function DemoForm() {
  const [sent, setSent] = useState(false);
  if (sent)
    return (
      <p role="status" className="rounded-[10px] border border-accent bg-accent-soft p-4 text-[15px] text-text">
        ¡Gracias! Recibimos tu pedido. Te vamos a escribir para coordinar la demo.
      </p>
    );
  return (
    <ActionForm action={demoAction} onSuccess={() => setSent(true)}>
      <div className="grid gap-4 md:grid-cols-2">
        <TextField label="Tu nombre" name="name" required maxLength={80} autoComplete="name" />
        <TextField label="Tu negocio (opcional)" name="business" maxLength={120} autoComplete="organization" placeholder="Ej.: Estudio Norte" />
        <TextField label="Email" name="email" type="email" autoComplete="email" hint="Email o teléfono: con uno alcanza." />
        <TextField label="Teléfono o WhatsApp" name="phone" type="tel" autoComplete="tel" placeholder="11 1234-5678" />
        <TextAreaField
          label="¿Qué te gustaría resolver? (opcional)"
          name="message"
          rows={3}
          maxLength={1000}
          className="md:col-span-2"
          placeholder="Ej.: perdemos presupuestos en el WhatsApp y no sabemos qué nos deben."
        />
      </div>
      {/* Trampa para robots: oculta para las personas y para los lectores de pantalla. */}
      <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label>
          No completar
          <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <SubmitButton className="self-start">Pedir una demo</SubmitButton>
      <p className="text-[12px] text-text-muted">Usamos tus datos solo para responderte. No te sumamos a ninguna lista.</p>
    </ActionForm>
  );
}
