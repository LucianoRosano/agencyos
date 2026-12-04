import type { Ctx, ReportBrand } from "@agencyos/core";
import { schema } from "@agencyos/db";
import { eq } from "drizzle-orm";
import { brandFromSettings } from "../quotes/queries";
import { getDb } from "./db";

/** Marca para los informes internos (la misma papelería que los presupuestos). */
export async function reportBrand(ctx: Ctx): Promise<ReportBrand> {
  const [w] = await getDb().select({ settings: schema.workspace.settings }).from(schema.workspace).where(eq(schema.workspace.id, ctx.workspaceId));
  const b = brandFromSettings(w?.settings as never);
  return { name: b.name, initials: b.initials, email: b.email, phone: b.phone, website: b.website, city: b.city };
}
