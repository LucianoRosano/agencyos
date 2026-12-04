"use client";

import { LIFE_AREAS, LP } from "@agencyos/core";
import { Button } from "@agencyos/ui";
import type { ComponentProps, ReactNode } from "react";

export const areaOptions = LIFE_AREAS.map((a) => ({ value: a, label: LP.lifeArea[a] }));
export const typed = (v: string | null | undefined) => (v === null || v === undefined || v === "" ? "" : String(Number(v)).replace(".", ","));

/** Botón que abre una hoja: pasa al Button los props que agrega Sheet (onClick, aria-*, ref). */
export function Trigger({
  children,
  variant = "primary",
  icon,
  ...rest
}: { children: ReactNode; variant?: "primary" | "secondary" | "ghost"; icon?: ReactNode } & ComponentProps<typeof Button>) {
  return (
    <Button variant={variant} size="sm" {...rest}>
      {icon}
      {children}
    </Button>
  );
}
