"use server";

import { ok, type Result, toResultError } from "@agencyos/core";
import { type DemoRequestResult, requestDemo } from "@agencyos/modules/product/demo";
import { clientIp, RATE_LIMIT_MESSAGE, RATE_RULES, rateLimit } from "@agencyos/modules/shared/rate-limit";
import { headers } from "next/headers";
import { productPageEnabled } from "./enabled";

/** Acción pública (sin sesión): con límite por IP y trampa para robots. Solo existe si la página está prendida. */
export async function demoAction(_prev: Result<DemoRequestResult> | null, fd: FormData): Promise<Result<DemoRequestResult>> {
  try {
    if (!productPageEnabled()) return { ok: false, error: { code: "NOT_FOUND", message: "Esta página no está disponible." } };
    const h = await headers();
    if (!(await rateLimit(RATE_RULES.publicDemo, clientIp(h))).ok) return { ok: false, error: { code: "RATE_LIMITED", message: RATE_LIMIT_MESSAGE } };
    return ok(await requestDemo(Object.fromEntries(fd)));
  } catch (e) {
    return toResultError(e);
  }
}
