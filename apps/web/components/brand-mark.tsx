import type { ReactNode } from "react";

type BrandLike = { name: string; initials: string; tagline?: string | null };

/** Marca del negocio hacia los clientes (presupuesto público, portal, invitaciones, legales): iniciales + nombre + frase. */
export function BrandMark({ brand, sub }: { brand: BrandLike; sub?: ReactNode }) {
  const second = sub ?? brand.tagline;
  return (
    <span className="flex min-w-0 items-center gap-3">
      <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-[10px] border border-border-strong font-semibold">
        {brand.initials}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[15px] font-medium leading-tight">{brand.name}</span>
        {second ? <span className="block font-mono text-[12px] text-text-muted">{second}</span> : null}
      </span>
    </span>
  );
}
