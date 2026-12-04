import "server-only";
import { can } from "@agencyos/core";
import { redirect } from "next/navigation";
import { requireCtx } from "@/lib/session";

/** «¿Conviene?» es del dueño y los administradores (no de los colaboradores). */
export async function evalCtx() {
  const ctx = await requireCtx();
  if (!can(ctx, "read", "evaluation")) redirect("/hoy");
  return ctx;
}

export const VERDICT_BADGE = {
  good: "border-success/50 text-success",
  doubt: "border-warning/50 text-warning",
  bad: "border-danger/50 text-danger",
} as const;
