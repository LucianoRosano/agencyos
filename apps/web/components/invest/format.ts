import { formatMoney, fromDec, toDec } from "@agencyos/core";

/** Color por tipo de activo (siempre acompañado del nombre: el color no transmite información solo). */
export const KIND_COLORS: Record<string, string> = {
  crypto: "#C2703D",
  cedear: "#7A4E7E",
  stock_ar: "#4F7A52",
  stock_us: "#5F7FA0",
  etf: "#2F6F6A",
  bond: "#B7791F",
  fci: "#8C6A4F",
  fixed_term: "#9C6B5A",
  cash: "#857B70",
  other: "#5F574D",
};

/** Dólares con o sin decimales según el tamaño. */
export const usd = (n: number | null | undefined) =>
  n === null || n === undefined || !Number.isFinite(n) ? "—" : formatMoney(n.toFixed(2), "USD", { decimals: Math.abs(n) < 1000 });
export const money = (v: string | number | null | undefined, currency: string) =>
  v === null || v === undefined || v === "" ? "—" : formatMoney(Number(v).toFixed(2), currency, { decimals: Math.abs(Number(v)) < 1000 });
export const signed = (v: string | number | null | undefined, currency: string) => {
  if (v === null || v === undefined || v === "") return "—";
  const n = Number(v);
  return `${n > 0 ? "+" : ""}${money(n, currency)}`;
};
export const signedUsd = (n: number | null | undefined) => (n === null || n === undefined ? "—" : `${n > 0 ? "+" : ""}${usd(n)}`);
/** Clase de color para ganancias (verde) y pérdidas (rojo); siempre con signo en el texto. */
export const tone = (n: number | null | undefined) => (n === null || n === undefined || n === 0 ? "text-text-muted" : n > 0 ? "text-success" : "text-danger");
/** Número guardado («60000.0000000000») como se escribe en un campo («60000», «0,0025»). */
export const typed = (v: string | null | undefined) => (v === null || v === undefined || v === "" ? "" : fromDec(toDec(v)).replace(".", ","));
