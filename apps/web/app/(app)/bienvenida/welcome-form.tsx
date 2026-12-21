"use client";

import { cn } from "@agencyos/ui";
import { useState } from "react";
import { ActionForm, SubmitButton, useFieldError } from "@/components/action-form";
import { CheckField, TextField } from "@/components/fields";
import { completeOnboardingAction } from "./actions";

type Profile = { key: string; label: string; description: string; count: number };
type Defaults = {
  agencyName: string;
  agencyTagline: string;
  contactName: string;
  agencyEmail: string;
  agencyPhone: string;
  agencyCity: string;
  agencyWebsite: string;
  profile: string;
  personal: boolean;
};

function ProfilePicker({ profiles, initial }: { profiles: Profile[]; initial: string }) {
  const [value, setValue] = useState(initial);
  const error = useFieldError("profile");
  return (
    <fieldset className="flex flex-col gap-2.5">
      <legend className="mb-2 text-[15px] font-medium text-text">¿Cómo vas a usar AGENCYOS?</legend>
      <p className="-mt-1 mb-1 text-[13px] text-text-muted">Es un punto de partida: después prendés o apagás cada sección en Configuración → Módulos.</p>
      <div className="grid gap-2.5 md:grid-cols-3">
        {profiles.map((p) => (
          <label
            key={p.key}
            className={cn(
              "flex min-h-11 cursor-pointer flex-col gap-1 rounded-[10px] border p-3.5 transition-colors has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-accent",
              value === p.key ? "border-accent bg-accent-soft" : "border-border hover:border-border-strong",
            )}
          >
            <input type="radio" name="profile" value={p.key} checked={value === p.key} onChange={() => setValue(p.key)} className="sr-only" />
            <span className="text-[14px] font-medium text-text">{p.label}</span>
            <span className="text-[12px] text-text-muted">{p.description}</span>
            <span className="mt-1 font-mono text-[11px] text-text-faint">{p.count} secciones</span>
          </label>
        ))}
      </div>
      {error ? (
        <p className="text-[13px] text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

export function WelcomeForm({ profiles, defaults, again }: { profiles: Profile[]; defaults: Defaults; again: boolean }) {
  return (
    <ActionForm action={completeOnboardingAction} successMessage={again ? "Listo, guardado" : "¡Listo! Ya podés empezar"} redirectTo="/hoy">
      <section className="flex flex-col gap-4">
        <h2 className="text-[15px] font-medium text-text">Tu negocio</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <TextField
            label="Nombre del negocio"
            name="agencyName"
            defaultValue={defaults.agencyName}
            required
            maxLength={120}
            autoComplete="organization"
            hint="Sale en los presupuestos, el portal y los emails."
          />
          <TextField
            label="A qué se dedica (opcional)"
            name="agencyTagline"
            defaultValue={defaults.agencyTagline}
            maxLength={80}
            placeholder="Ej.: Diseño web y tiendas online"
          />
          <TextField
            label="Tu nombre"
            name="contactName"
            defaultValue={defaults.contactName}
            required
            maxLength={80}
            autoComplete="name"
            hint="Así te nombramos ante tus clientes («Ana te va a contactar»)."
          />
          <TextField label="Email de contacto (opcional)" name="agencyEmail" type="email" defaultValue={defaults.agencyEmail} autoComplete="email" />
          <TextField
            label="Teléfono o WhatsApp (opcional)"
            name="agencyPhone"
            type="tel"
            defaultValue={defaults.agencyPhone}
            placeholder="11 1234-5678"
            autoComplete="tel"
          />
          <TextField label="Ciudad (opcional)" name="agencyCity" defaultValue={defaults.agencyCity} placeholder="Ej.: Rosario, Santa Fe" maxLength={120} />
          <TextField
            label="Sitio web (opcional)"
            name="agencyWebsite"
            type="url"
            defaultValue={defaults.agencyWebsite}
            placeholder="https://tunegocio.com"
            className="md:col-span-2"
          />
        </div>
      </section>
      <div className="my-2 h-px bg-border" />
      <ProfilePicker profiles={profiles} initial={defaults.profile} />
      <CheckField
        name="personal"
        label="Sumar también lo personal: inversiones, trading, divisas, vida y facultad"
        hint="Solo lo ves vos, como dueño de la cuenta. Tu equipo y tus clientes nunca lo ven."
        defaultChecked={defaults.personal}
      />
      {again ? (
        <p className="text-[13px] text-text-muted">
          Ojo: al guardar, las secciones quedan como el perfil elegido. Si apagaste o prendiste alguna a mano, revisala después.
        </p>
      ) : null}
      <SubmitButton className="self-start">{again ? "Guardar" : "Empezar"}</SubmitButton>
    </ActionForm>
  );
}
