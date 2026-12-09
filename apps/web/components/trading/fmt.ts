import { PRICE_TYPE_LABEL, PROVIDER_LABEL } from "@agencyos/core/trading/catalog";

const AR = "America/Argentina/Buenos_Aires";
const dt = new Intl.DateTimeFormat("es-AR", {
  timeZone: AR,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const d = new Intl.DateTimeFormat("es-AR", { timeZone: "UTC", day: "2-digit", month: "2-digit", year: "numeric" });

export const fmtNum = (v: number | null | undefined, decimals = 2) =>
  v == null || !Number.isFinite(v) ? "—" : v.toLocaleString("es-AR", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
export const fmtCompact = (v: number | null | undefined) =>
  v == null || !Number.isFinite(v) ? "—" : new Intl.NumberFormat("es-AR", { notation: "compact", maximumFractionDigits: 1 }).format(v);
/** Fracción → «+1,23 %». */
export const fmtPctF = (f: number | null | undefined, decimals = 2) =>
  f == null || !Number.isFinite(f)
    ? "—"
    : `${f > 0 ? "+" : ""}${(f * 100).toLocaleString("es-AR", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })} %`;
/** Instante en hora de Argentina. */
export const fmtAt = (t: number | string | Date | null | undefined) => (t == null ? "—" : `${dt.format(new Date(t))} (AR)`);
/** Día calendario de una vela diaria (UTC). */
export const fmtDayUtc = (t: number | null | undefined) => (t == null ? "—" : d.format(t));
export const toneF = (f: number | null | undefined) => (f == null || Math.abs(f) < 1e-9 ? "text-text-muted" : f > 0 ? "text-success" : "text-danger");
export const providerLabel = (p: string) => PROVIDER_LABEL[p as keyof typeof PROVIDER_LABEL] ?? p;
export const priceTypeLabel = (p: string) => PRICE_TYPE_LABEL[p as keyof typeof PRICE_TYPE_LABEL] ?? p;
