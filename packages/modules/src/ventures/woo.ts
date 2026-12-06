import { addDays, todayAR, validation } from "@agencyos/core";
import { type WooOrder, type WooProduct, wooLowStock, wooMonthly, wooTopProducts } from "@agencyos/core/ventures";
import { safeFetch } from "../shared/safe-fetch";

/**
 * Conector WooCommerce (API REST v3, solo lectura): pedidos y productos de la tienda de cada negocio.
 * La clave de consumidor se guarda cifrada en `integration` (provider woocommerce) y solo se usa del lado del servidor.
 * Docs: https://woocommerce.github.io/woocommerce-rest-api-docs/
 */
export type WooFetcher = (url: string, headers: Record<string, string>) => Promise<{ status: number; body: string; headers: Record<string, string> }>;

const realFetcher: WooFetcher = async (url, headers) => {
  const r = await safeFetch(url, { headers, timeoutMs: 20_000, maxBytes: 15 * 1024 * 1024, userAgent: "AGENCYOS/1.0 (+woocommerce)" });
  return { status: r.status, body: r.body.toString("utf8"), headers: r.headers };
};

let fetcher: WooFetcher = realFetcher;
/** Solo para tests: tienda simulada (null restaura la real). */
export function setWooFetcher(f: WooFetcher | null) {
  fetcher = f ?? realFetcher;
}

export function normalizeWooUrl(raw: string): string {
  let s = raw.trim();
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  const u = new URL(s);
  if (u.protocol !== "https:") throw validation("La tienda tiene que usar https (la clave viaja en cada pedido).", { url: "Usá https://" });
  return `${u.origin}${u.pathname.replace(/\/+$/, "")}`;
}

async function get<T>(
  base: string,
  key: string,
  secret: string,
  path: string,
  params: Record<string, string | number>,
): Promise<{ data: T; totalPages: number }> {
  const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
  const auth = Buffer.from(`${key}:${secret}`).toString("base64");
  const r = await fetcher(`${base}/wp-json/wc/v3/${path}?${qs}`, { Authorization: `Basic ${auth}`, Accept: "application/json" });
  if (r.status === 401 || r.status === 403) throw validation("WooCommerce rechazó la clave: revisá que sea de lectura y esté activa.");
  if (r.status === 404) throw validation("No se encontró la API de WooCommerce en esa dirección (¿es la URL de la tienda?).");
  if (r.status >= 400) throw validation(`WooCommerce respondió ${r.status}.`);
  let data: T;
  try {
    data = JSON.parse(r.body) as T;
  } catch {
    throw validation("La tienda no respondió JSON: ¿está bien la URL?");
  }
  return { data, totalPages: Number(r.headers["x-wp-totalpages"] ?? 1) || 1 };
}

/** Probar la conexión con un pedido mínimo. */
export async function wooPing(base: string, key: string, secret: string) {
  await get<unknown[]>(base, key, secret, "orders", { per_page: 1 });
}

/** Trae 13 meses de pedidos (hasta 2.000) y hasta 300 productos; devuelve ventas por mes, más vendidos y stock bajo. */
export async function wooPull(base: string, key: string, secret: string, today = todayAR()) {
  const after = `${addDays(today, -400)}T00:00:00`;
  const orders: WooOrder[] = [];
  for (let page = 1; page <= 20; page++) {
    const r = await get<WooOrder[]>(base, key, secret, "orders", { per_page: 100, page, after, orderby: "date", order: "asc" });
    orders.push(...r.data);
    if (page >= r.totalPages || r.data.length < 100) break;
  }
  const products: WooProduct[] = [];
  for (let page = 1; page <= 3; page++) {
    const r = await get<WooProduct[]>(base, key, secret, "products", { per_page: 100, page, status: "publish" });
    products.push(...r.data);
    if (page >= r.totalPages || r.data.length < 100) break;
  }
  return {
    monthly: wooMonthly(orders),
    top: wooTopProducts(orders, addDays(today, -30)),
    lowStock: wooLowStock(products).slice(0, 30),
    orders: orders.length,
    products: products.length,
  };
}
