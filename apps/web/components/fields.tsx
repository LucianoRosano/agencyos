"use client";

import { Checkbox, Field, Input, Select, Textarea } from "@agencyos/ui";
import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { useFieldError } from "./action-form";

/** `id` por defecto es `name`; pasalo cuando dos formularios de la misma pantalla comparten un nombre de campo. */
type Common = { label: string; name: string; id?: string; hint?: ReactNode; className?: string; required?: boolean };

export function TextField({ label, name, id = name, hint, className, required, ...props }: Common & InputHTMLAttributes<HTMLInputElement>) {
  const error = useFieldError(name);
  return (
    <Field label={label} name={id} error={error} hint={hint} className={className} required={required}>
      <Input id={id} name={name} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined} {...props} />
    </Field>
  );
}

export function TextAreaField({ label, name, id = name, hint, className, required, ...props }: Common & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const error = useFieldError(name);
  return (
    <Field label={label} name={id} error={error} hint={hint} className={className} required={required}>
      <Textarea id={id} name={name} aria-invalid={error ? true : undefined} {...props} />
    </Field>
  );
}

export function SelectField({
  label,
  name,
  id = name,
  hint,
  className,
  required,
  options,
  placeholder,
  ...props
}: Common & SelectHTMLAttributes<HTMLSelectElement> & { options: { value: string; label: string }[]; placeholder?: string }) {
  const error = useFieldError(name);
  return (
    <Field label={label} name={id} error={error} hint={hint} className={className} required={required}>
      <Select id={id} name={name} aria-invalid={error ? true : undefined} {...props}>
        {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </Select>
    </Field>
  );
}

export function CheckField({ label, name, defaultChecked, hint }: { label: string; name: string; defaultChecked?: boolean; hint?: string }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3 py-1 text-sm text-text">
      <Checkbox name={name} defaultChecked={defaultChecked} className="mt-0.5" />
      <span>
        {label}
        {hint ? <span className="block text-[12px] text-text-faint">{hint}</span> : null}
      </span>
    </label>
  );
}
