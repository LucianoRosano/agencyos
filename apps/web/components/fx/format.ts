/** Formatos de Divisas (sirven en el servidor y en el cliente). */

const nf = new Map<string, Intl.NumberFormat>();
const fmt = (min: number, max: number) => {
  const k = `${min}-${max}`;
  let f = nf.get(k);
  if (!f) {
    f = new Intl.NumberFormat("es-AR", { minimumFractionDigits: min, maximumFractionDigits: max });
    nf.set(k, f);
  }
  return f;
};

/** Pesos: «$ 1.656,50»; los montos chicos (monedas como el peso chileno) con más decimales. */
export function ars(v: number | null | undefined, opts: { round?: boolean } = {}) {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  const abs = Math.abs(v);
  if (opts.round || abs >= 100_000) return `$ ${fmt(0, 0).format(Math.round(v))}`;
  if (abs < 10) return `$ ${fmt(2, 4).format(v)}`;
  return `$ ${fmt(Number.isInteger(v) ? 0 : 2, 2).format(v)}`;
}

/** Cualquier moneda con su código: «US$ 100», «EUR 12,50». */
export function money(v: number | null | undefined, code: string) {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  if (code === "ARS") return ars(v);
  const prefix = code === "USD" ? "US$" : code;
  const abs = Math.abs(v);
  return `${prefix} ${fmt(abs >= 1000 ? 0 : 2, abs < 1 ? 6 : 2).format(v)}`;
}

/** Porcentaje con signo (los del motor vienen en puntos: 2,5 = 2,5 %). */
export function pct(v: number | null | undefined, opts: { sign?: boolean; decimals?: number } = {}) {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  const d = opts.decimals ?? 1;
  const sign = v < 0 ? "-" : opts.sign && v !== 0 ? "+" : "";
  return `${sign}${fmt(d, d).format(Math.abs(v))} %`;
}

export const toneOf = (v: number | null | undefined) =>
  v === null || v === undefined || Math.abs(v) < 0.005 ? "text-text-muted" : v > 0 ? "text-success" : "text-danger";

/** Para el dólar, que suba no es «bueno» ni «malo»: se usa un color neutro con flecha. */
export const arrow = (v: number | null | undefined) => (v === null || v === undefined || Math.abs(v) < 0.005 ? "=" : v > 0 ? "▲" : "▼");
