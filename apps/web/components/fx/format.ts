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
  // El signo va antes del símbolo: «-$ 1.200», no «$ -1.200».
  const neg = v < 0 && (opts.round || abs >= 100_000 ? Math.round(abs) > 0 : abs >= 0.0001) ? "-" : "";
  if (opts.round || abs >= 100_000) return `${neg}$ ${fmt(0, 0).format(Math.round(abs))}`;
  if (abs < 10) return `${neg}$ ${fmt(2, 4).format(abs)}`;
  return `${neg}$ ${fmt(Number.isInteger(abs) ? 0 : 2, 2).format(abs)}`;
}

/** Cualquier moneda con su código: «US$ 100», «EUR 12,50». */
export function money(v: number | null | undefined, code: string) {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  if (code === "ARS") return ars(v);
  const prefix = code === "USD" ? "US$" : code;
  const abs = Math.abs(v);
  // Montos chicos con los decimales justos: «US$ 0,08», y más solo si no llega a un centavo.
  return `${prefix} ${fmt(abs >= 1000 ? 0 : 2, abs > 0 && abs < 0.01 ? 6 : 2).format(v)}`;
}

/** Porcentaje con signo (los del motor vienen en puntos: 2,5 = 2,5 %). */
export function pct(v: number | null | undefined, opts: { sign?: boolean; decimals?: number } = {}) {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  const d = opts.decimals ?? 1;
  const shown = fmt(d, d).format(Math.abs(v));
  // Sin «-0,0 %»: si redondeado da cero, va sin signo.
  const zero = Number(shown.replace(/\./g, "").replace(",", ".")) === 0;
  const sign = zero ? "" : v < 0 ? "-" : opts.sign ? "+" : "";
  return `${sign}${shown} %`;
}

export const toneOf = (v: number | null | undefined) =>
  v === null || v === undefined || Math.abs(v) < 0.005 ? "text-text-muted" : v > 0 ? "text-success" : "text-danger";

/** Para el dólar, que suba no es «bueno» ni «malo»: se usa un color neutro con flecha. */
export const arrow = (v: number | null | undefined) => (v === null || v === undefined || Math.abs(v) < 0.005 ? "=" : v > 0 ? "▲" : "▼");
