import "server-only";
import { can } from "@agencyos/core";
import { redirect } from "next/navigation";
import { requireCtx } from "@/lib/session";

/** Trading es personal: solo lo ve el dueño del espacio. */
export async function tradingCtx() {
  const ctx = await requireCtx();
  if (!can(ctx, "read", "trading")) redirect("/hoy");
  return ctx;
}
