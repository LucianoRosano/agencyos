"use client";

import type { Result } from "@agencyos/core";
import { type RefObject, useActionState, useCallback, useLayoutEffect, useRef } from "react";

type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
const SKIP = new Set(["file", "submit", "button", "reset", "image", "hidden", "password"]);

/**
 * Vuelve a poner en el formulario lo que tenía al enviarse. React 19 vacía los campos no controlados después de cada
 * envío con `<form action>`, también cuando el servidor devolvió un error de validación: sin esto, un dato mal escrito
 * obliga a tipear todo de nuevo. Respeta campos repetidos con el mismo nombre (en orden), casillas y selects múltiples.
 * Las contraseñas no se restauran a propósito.
 */
export function restoreForm(form: HTMLFormElement, fd: FormData) {
  const seen = new Map<string, number>();
  for (const el of Array.from(form.elements)) {
    const f = el as Field;
    if (!f.name || f.disabled || !("value" in f)) continue;
    if (f instanceof HTMLInputElement && SKIP.has(f.type)) continue;
    const values = fd.getAll(f.name).map((v) => (typeof v === "string" ? v : ""));
    if (f instanceof HTMLInputElement && (f.type === "checkbox" || f.type === "radio")) {
      f.checked = values.includes(f.value);
      continue;
    }
    if (f instanceof HTMLSelectElement && f.multiple) {
      for (const o of Array.from(f.options)) o.selected = values.includes(o.value);
      continue;
    }
    const i = seen.get(f.name) ?? 0;
    seen.set(f.name, i + 1);
    const v = values[i];
    if (v !== undefined && f.value !== v) f.value = v;
  }
}

/** `useActionState` que, si el resultado es un error, devuelve al formulario lo que se había escrito. */
export function useKeptActionState<T>(action: (prev: Result<T> | null, fd: FormData) => Promise<Result<T>>, formRef: RefObject<HTMLFormElement | null>) {
  const sent = useRef<FormData | null>(null);
  const wrapped = useCallback(
    (prev: Result<T> | null, fd: FormData) => {
      sent.current = fd;
      return action(prev, fd);
    },
    [action],
  );
  const [state, formAction, pending] = useActionState(wrapped, null);
  useLayoutEffect(() => {
    if (state && !state.ok && sent.current && formRef.current) restoreForm(formRef.current, sent.current);
  }, [state, formRef]);
  return [state, formAction, pending] as const;
}
