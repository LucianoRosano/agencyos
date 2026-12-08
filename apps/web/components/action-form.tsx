"use client";

import type { Result } from "@agencyos/core";
import { Button, type ButtonProps, cn } from "@agencyos/ui";
import { useRouter } from "next/navigation";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { toast } from "@/lib/toast";
import { useKeptActionState } from "./kept-action-state";

type FieldErrors = Record<string, string> | undefined;
const ErrorsCtx = createContext<FieldErrors>(undefined);

/** Error inline de un campo, leído del último resultado del formulario. */
export function useFieldError(name: string): string | undefined {
  return useContext(ErrorsCtx)?.[name];
}

export function ActionForm<T>({
  action,
  children,
  className,
  successMessage,
  redirectTo,
  onSuccess,
  resetOnSuccess,
  id,
}: {
  action: (prev: Result<T> | null, fd: FormData) => Promise<Result<T>>;
  children: ReactNode;
  className?: string;
  successMessage?: string | ((data: T) => string);
  redirectTo?: string | ((data: T) => string);
  onSuccess?: (data: T) => void;
  resetOnSuccess?: boolean;
  id?: string;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const msgRef = useRef(successMessage);
  msgRef.current = successMessage;
  const toRef = useRef(redirectTo);
  toRef.current = redirectTo;
  const router = useRouter();
  // El aviso y la navegación salen apenas responde el servidor, no en un efecto: si al revalidar la pantalla cambia
  // (p. ej. de «vacío» a la lista) y este formulario se desmonta, igual se ve el aviso y se llega a destino.
  const notified = useCallback(
    async (prev: Result<T> | null, fd: FormData) => {
      const r = await action(prev, fd);
      if (r.ok) {
        const msg = typeof msgRef.current === "function" ? msgRef.current(r.data) : msgRef.current;
        if (msg) toast.success(msg);
        const to = typeof toRef.current === "function" ? toRef.current(r.data) : toRef.current;
        if (to) router.push(to);
      } else toast.error(r.error.message);
      return r;
    },
    [action, router],
  );
  // Con error, lo escrito vuelve al formulario (React 19 lo vacía después de cada envío).
  const [state, formAction] = useKeptActionState(notified, ref);
  const last = useRef<unknown>(null);

  useEffect(() => {
    if (!state || last.current === state) return;
    last.current = state;
    if (state.ok) {
      if (resetOnSuccess) ref.current?.reset();
      onSuccess?.(state.data);
    } else {
      if (state.error.fields) {
        const first = Object.keys(state.error.fields)[0];
        if (first) ref.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
      }
    }
  }, [state, onSuccess, resetOnSuccess]);

  const errors = state && !state.ok ? state.error.fields : undefined;
  return (
    <ErrorsCtx.Provider value={errors}>
      <form
        id={id}
        ref={ref}
        action={formAction}
        className={cn("flex flex-col gap-4", className)}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === "Enter") ref.current?.requestSubmit();
        }}
        noValidate
      >
        {children}
      </form>
    </ErrorsCtx.Provider>
  );
}

export function SubmitButton({ children, variant = "primary", ...props }: ButtonProps) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant={variant} loading={pending} {...props}>
      {children}
    </Button>
  );
}
