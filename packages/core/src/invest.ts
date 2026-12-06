/**
 * Inversiones: decimales exactos (BigInt con 10 decimales) y cálculo de posiciones por precio promedio ponderado.
 * Puro y seguro en el cliente (la vista previa de una operación usa las mismas cuentas que el servidor).
 *
 * Convenciones:
 * - Cantidades y precios: strings con punto decimal y hasta 10 decimales («0.0025», «52349.12»).
 * - Montos (costo, valor, ganancias): strings con 2 decimales, en la moneda de cotización del activo.
 * - `pricePer`: el precio se expresa cada N unidades (bonos y ONs: cada 100 nominales).
 */

export const DEC = 10;
const S = 10n ** BigInt(DEC);

const DEC_RE = /^-?\d+(\.\d+)?$/;

/** «123.45» → 1234500000000n (escala 10^10). Redondea si trae más de 10 decimales. */
export function toDec(v: string | number | null | undefined): bigint {
  if (v === null || v === undefined || v === "") return 0n;
  const s = typeof v === "number" ? v.toFixed(DEC) : v.trim();
  if (!DEC_RE.test(s)) throw new Error(`Número inválido: ${s}`);
  const neg = s.startsWith("-");
  const [int = "0", frac = ""] = s.replace("-", "").split(".");
  const padded = (frac + "0".repeat(DEC + 1)).slice(0, DEC + 1);
  let n = BigInt(int) * S + BigInt(padded.slice(0, DEC));
  if (Number(padded[DEC]) >= 5) n += 1n;
  return neg ? -n : n;
}

/** Escala 10^10 → string sin ceros de más («0.0025», «12»). `decimals` limita (con redondeo). */
export function fromDec(d: bigint, decimals = DEC): string {
  let v = d;
  if (decimals < DEC) {
    const unit = 10n ** BigInt(DEC - decimals);
    v = v >= 0n ? ((v + unit / 2n) / unit) * unit : ((v - unit / 2n) / unit) * unit;
  }
  const neg = v < 0n;
  const abs = neg ? -v : v;
  const int = abs / S;
  const frac = (abs % S).toString().padStart(DEC, "0").replace(/0+$/, "");
  const s = frac ? `${int}.${frac}` : `${int}`;
  return neg && s !== "0" ? `-${s}` : s;
}

/** Monto con 2 decimales fijos («1234.50»). */
export const fromDecMoney = (d: bigint) => {
  const s = fromDec(d, 2);
  const [i, f = ""] = s.split(".");
  return `${i}.${f.padEnd(2, "0")}`;
};

const roundDiv = (a: bigint, b: bigint) => {
  if (b === 0n) throw new Error("División por cero");
  const neg = a < 0n !== b < 0n;
  const aa = a < 0n ? -a : a;
  const bb = b < 0n ? -b : b;
  const q = (aa + bb / 2n) / bb;
  return neg ? -q : q;
};
export const mulDec = (a: bigint, b: bigint) => roundDiv(a * b, S);
export const divDec = (a: bigint, b: bigint) => roundDiv(a * S, b);

/**
 * Número escrito por una persona en Argentina → string normalizado, o null si no se entiende.
 * «0,0025» · «1.234,5» · «1.250.000» · «45.000» (miles) · «0.005» y «1.5» (decimales) · «US$ 1.200».
 * Un solo punto con exactamente tres cifras detrás y sin cero adelante se toma como miles («1.500» = 1500).
 */
export function parseDecimalInput(raw: unknown): string | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? fromDec(toDec(raw)) : null;
  if (typeof raw !== "string") return null;
  let s = raw
    .trim()
    .replace(/^(US\$|U\$S|USD|ARS|\$)\s*/i, "")
    .replace(/\s/g, "");
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3}){2,}$/.test(s) || /^[1-9]\d{0,2}\.\d{3}$/.test(s)) s = s.replace(/\./g, "");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const frac = s.split(".")[1] ?? "";
  if (frac.length > DEC) return null;
  return fromDec(toDec(s));
}

const nfCache = new Map<string, Intl.NumberFormat>();
const nf = (min: number, max: number) => {
  const k = `${min}:${max}`;
  let f = nfCache.get(k);
  if (!f) {
    f = new Intl.NumberFormat("es-AR", { minimumFractionDigits: min, maximumFractionDigits: max });
    nfCache.set(k, f);
  }
  return f;
};

/** Cantidad en es-AR con los decimales que tenga (hasta 8): «0,0025», «1.500». */
export function formatQty(v: string | null | undefined): string {
  if (v === null || v === undefined || v === "") return "—";
  return nf(0, 8).format(Number(fromDec(toDec(v), 8)));
}

/** Precio con decimales según su tamaño: «US$ 52.349», «US$ 1,23», «US$ 0,000012». */
export function formatPrice(v: string | null | undefined, currency: string): string {
  if (v === null || v === undefined || v === "") return "—";
  const n = Number(v);
  const abs = Math.abs(n);
  const max = abs >= 1000 ? 2 : abs >= 1 ? 2 : abs >= 0.01 ? 4 : 8;
  const min = abs >= 1000 && Number.isInteger(n) ? 0 : Math.min(2, max);
  const prefix = currency === "ARS" ? "$" : currency === "USD" ? "US$" : currency;
  return `${n < 0 ? "-" : ""}${prefix} ${nf(min, max).format(abs)}`;
}

/** «12,3 %»; con `sign`: «+12,3 %» / «-4,0 %». */
export function formatPct(v: number | null | undefined, opts: { sign?: boolean; decimals?: number } = {}): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  const d = opts.decimals ?? 1;
  const r = Number(v.toFixed(d)) || 0; // sin «-0,0 %» cuando redondea a cero
  const s = nf(d, d).format(Math.abs(r));
  const sign = r < 0 ? "-" : opts.sign && r !== 0 ? "+" : "";
  return `${sign}${s} %`;
}

// --- Operaciones y posición ---

export const INVEST_KINDS = ["crypto", "cedear", "stock_ar", "stock_us", "etf", "bond", "fci", "fixed_term", "cash", "other"] as const;
export type InvestKind = (typeof INVEST_KINDS)[number];
export const INVEST_TX_KINDS = ["buy", "sell", "dividend", "interest", "fee", "reward", "split"] as const;
export type InvestTxKind = (typeof INVEST_TX_KINDS)[number];
/** Operaciones que mueven cantidad (necesitan cantidad); las demás son montos. */
export const TX_WITH_QTY: InvestTxKind[] = ["buy", "sell", "reward", "split"];

export type InvestTx = {
  id?: string;
  date: string;
  kind: InvestTxKind | string;
  quantity?: string | null;
  price?: string | null;
  fee?: string | null;
  amount?: string | null;
};

export type Position = {
  /** Cantidad que tenés hoy. */
  quantity: string;
  /** Precio promedio de compra (en las unidades del precio: por 1 o por 100). Null si no tenés. */
  avgCost: string | null;
  /** Lo que te costó lo que tenés (con comisiones). */
  costBasis: string;
  /** Valor a precio actual (null sin precio). */
  marketValue: string | null;
  /** Ganancia no realizada (valor − costo) y en %. */
  unrealized: string | null;
  unrealizedPct: number | null;
  /** Ganancia realizada en ventas (neta de comisiones). */
  realized: string;
  /** Dividendos, rentas e intereses cobrados. */
  income: string;
  /** Comisiones y gastos pagados (incluidos los de compra y venta). */
  fees: string;
  /** Total puesto en compras (bruto, con comisiones). */
  invested: string;
  /** Resultado total: realizado + no realizado + rentas. */
  totalReturn: string | null;
  firstDate: string | null;
  realizedByYear: Record<string, string>;
  incomeByYear: Record<string, string>;
  /** Primera venta que deja la cantidad en negativo (dato mal cargado), si la hay. */
  oversold: { date: string; quantity: string } | null;
};

const order = (a: InvestTx, b: InvestTx) => a.date.localeCompare(b.date) || (a.kind === "sell" ? 1 : 0) - (b.kind === "sell" ? 1 : 0);

/**
 * Posición a partir de las operaciones (método de precio promedio ponderado, el habitual en Argentina):
 * compra suma cantidad y costo (con comisión); venta realiza (precio − promedio) × cantidad − comisión;
 * recompensa (staking, airdrop) suma cantidad a costo cero; split multiplica la cantidad (no cambia el costo).
 */
export function computePosition(txs: InvestTx[], opts: { pricePer?: number; lastPrice?: string | null } = {}): Position {
  const per = BigInt(opts.pricePer ?? 1) * S;
  let qty = 0n;
  let cost = 0n;
  let realized = 0n;
  let income = 0n;
  let fees = 0n;
  let invested = 0n;
  let firstDate: string | null = null;
  let oversold: Position["oversold"] = null;
  const ry = new Map<string, bigint>();
  const iy = new Map<string, bigint>();
  const bump = (m: Map<string, bigint>, date: string, v: bigint) => m.set(date.slice(0, 4), (m.get(date.slice(0, 4)) ?? 0n) + v);

  for (const t of [...txs].sort(order)) {
    const q = toDec(t.quantity);
    const p = toDec(t.price);
    const fee = toDec(t.fee);
    const amount = toDec(t.amount);
    fees += fee;
    switch (t.kind) {
      case "buy": {
        const gross = divDec(mulDec(q, p), per) + fee;
        qty += q;
        cost += gross;
        invested += gross;
        firstDate ??= t.date;
        break;
      }
      case "sell": {
        if (q > qty && !oversold) oversold = { date: t.date, quantity: fromDec(qty) };
        const sold = q > qty ? qty : q;
        const avgPart = qty > 0n ? divDec(mulDec(cost, sold), qty) : 0n;
        const proceeds = divDec(mulDec(q, p), per) - fee;
        const r = proceeds - avgPart;
        realized += r;
        bump(ry, t.date, r);
        cost -= avgPart;
        qty -= sold;
        if (qty === 0n) cost = 0n;
        break;
      }
      case "reward":
        qty += q;
        firstDate ??= t.date;
        break;
      case "split":
        if (q > 0n) qty = mulDec(qty, q);
        break;
      case "dividend":
      case "interest":
        income += amount - fee;
        bump(iy, t.date, amount - fee);
        break;
      case "fee":
        realized -= amount + fee;
        fees += amount;
        bump(ry, t.date, -(amount + fee));
        break;
    }
  }

  const last = opts.lastPrice ? toDec(opts.lastPrice) : null;
  const mv = last !== null ? divDec(mulDec(qty, last), per) : null;
  const unreal = mv !== null ? mv - cost : null;
  const toRec = (m: Map<string, bigint>) => Object.fromEntries([...m].sort().map(([y, v]) => [y, fromDecMoney(v)]));
  return {
    quantity: fromDec(qty),
    avgCost: qty > 0n ? fromDec(divDec(mulDec(cost, per), qty), 8) : null,
    costBasis: fromDecMoney(cost),
    marketValue: mv !== null ? fromDecMoney(mv) : null,
    unrealized: unreal !== null ? fromDecMoney(unreal) : null,
    unrealizedPct: unreal !== null && cost > 0n ? Number((unreal * 10000n) / cost) / 100 : null,
    realized: fromDecMoney(realized),
    income: fromDecMoney(income),
    fees: fromDecMoney(fees),
    invested: fromDecMoney(invested),
    totalReturn: unreal !== null ? fromDecMoney(unreal + realized + income) : null,
    firstDate,
    realizedByYear: toRec(ry),
    incomeByYear: toRec(iy),
    oversold,
  };
}

/** Cantidad que tenías al final de un día (para valuar al 31/12). */
export function quantityAt(txs: InvestTx[], date: string): string {
  return computePosition(txs.filter((t) => t.date <= date)).quantity;
}

/**
 * Rendimiento anual equivalente (TIR, «XIRR») de una serie de flujos: aportes negativos, retiros y valor final
 * positivos. Devuelve la tasa anual (0.12 = 12 %) o null si no converge o no tiene sentido (menos de 30 días).
 * Solo para mostrar: no se guarda.
 */
export function xirr(flows: { date: string; amount: number }[]): number | null {
  const fs = flows.filter((f) => f.amount !== 0).sort((a, b) => a.date.localeCompare(b.date));
  if (fs.length < 2 || !fs.some((f) => f.amount < 0) || !fs.some((f) => f.amount > 0)) return null;
  const t0 = Date.parse(fs[0]?.date ?? "");
  const span = (Date.parse(fs[fs.length - 1]?.date ?? "") - t0) / 86_400_000;
  if (span < 30) return null;
  const years = fs.map((f) => (Date.parse(f.date) - t0) / (365 * 86_400_000));
  const npv = (r: number) => fs.reduce((s, f, i) => s + f.amount / (1 + r) ** (years[i] ?? 0), 0);
  // Bisección entre -99 % y +10.000 % anual: robusta y suficiente para mostrar.
  let lo = -0.99;
  let hi = 100;
  let flo = npv(lo);
  const fhi = npv(hi);
  if (!Number.isFinite(flo) || !Number.isFinite(fhi) || flo * fhi > 0) return null;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    const fm = npv(mid);
    if (Math.abs(fm) < 1e-7) return mid;
    if (fm * flo < 0) hi = mid;
    else {
      lo = mid;
      flo = fm;
    }
  }
  return (lo + hi) / 2;
}

/** Flujos de una posición para la TIR (en la moneda del activo), con el valor actual como cierre. */
export function positionFlows(txs: InvestTx[], opts: { pricePer?: number; marketValue: string | null; today: string }) {
  const per = BigInt(opts.pricePer ?? 1) * S;
  const flows: { date: string; amount: number }[] = [];
  for (const t of txs) {
    const q = toDec(t.quantity);
    const p = toDec(t.price);
    const fee = toDec(t.fee);
    if (t.kind === "buy") flows.push({ date: t.date, amount: -Number(fromDec(divDec(mulDec(q, p), per) + fee, 2)) });
    else if (t.kind === "sell") flows.push({ date: t.date, amount: Number(fromDec(divDec(mulDec(q, p), per) - fee, 2)) });
    else if (t.kind === "dividend" || t.kind === "interest") flows.push({ date: t.date, amount: Number(fromDec(toDec(t.amount) - fee, 2)) });
    else if (t.kind === "fee") flows.push({ date: t.date, amount: -Number(fromDec(toDec(t.amount) + fee, 2)) });
  }
  if (opts.marketValue && Number(opts.marketValue) > 0) flows.push({ date: opts.today, amount: Number(opts.marketValue) });
  return flows;
}

/**
 * Rebalanceo: con la distribución objetivo (en %) y los valores actuales (misma moneda), cuánto sumar (+) o
 * restar (−) a cada grupo para llegar al objetivo sin vender nada más que lo necesario. Solo grupos con objetivo.
 */
export function rebalance(current: Record<string, number>, targets: Record<string, number>) {
  const total = Object.values(current).reduce((a, b) => a + b, 0);
  const keys = [...new Set([...Object.keys(current), ...Object.keys(targets)])];
  return keys
    .map((k) => {
      const value = current[k] ?? 0;
      const pct = total > 0 ? (value / total) * 100 : 0;
      const target = targets[k];
      return {
        key: k,
        value,
        pct,
        target: target ?? null,
        /** Diferencia en puntos porcentuales (actual − objetivo). */
        drift: target !== undefined ? pct - target : null,
        /** Monto para llegar al objetivo (positivo = comprar). */
        move: target !== undefined ? (total * target) / 100 - value : null,
      };
    })
    .sort((a, b) => b.value - a.value);
}
