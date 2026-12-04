import { addDays, addMonths, endOfMonth } from "./dates";
import { formatPct } from "./invest";

/**
 * Divisas: motor puro (sin base ni red) para entender el dólar en Argentina.
 * Todos los porcentajes van en puntos (2.5 = 2,5 %). Es orientativo: explica con datos, no recomienda operaciones.
 */

export const DOLLAR_KEYS = ["oficial", "mayorista", "bolsa", "contadoconliqui", "blue", "cripto", "tarjeta"] as const;
export type DollarKey = (typeof DOLLAR_KEYS)[number];
export const isDollarKey = (k: string): k is DollarKey => (DOLLAR_KEYS as readonly string[]).includes(k);

export type DollarInfo = {
  key: DollarKey;
  name: string;
  /** Una línea: qué es. */
  short: string;
  what: string;
  how: string;
  costs: string;
  pros: string[];
  cons: string[];
  useFor: string;
  /** Se puede comprar como persona (el mayorista y el tarjeta no). */
  buyable: boolean;
  legal: boolean;
  color: string;
  slug: string;
};

export const DOLLAR_INFO: Record<DollarKey, DollarInfo> = {
  oficial: {
    key: "oficial",
    slug: "oficial",
    name: "Oficial",
    short: "El que venden los bancos a las personas.",
    what: "Es el precio al que los bancos le venden y le compran dólares a la gente. Sigue al mayorista con un margen que pone cada banco.",
    how: "Desde el home banking o la app de tu banco, con una caja de ahorro en dólares. Se acredita al instante.",
    costs: "La diferencia entre compra y venta (si comprás y vendés enseguida, perdés esa diferencia). Cada banco tiene su precio.",
    pros: ["Legal y simple, sin intermediarios.", "Los dólares quedan en tu cuenta y los podés usar para pagar la tarjeta."],
    cons: ["La diferencia entre compra y venta suele ser de las más altas.", "Según el momento puede tener límites o condiciones; consultá a tu banco."],
    useFor: "Ahorrar, pagar el resumen de la tarjeta en dólares o una compra puntual.",
    buyable: true,
    legal: true,
    color: "#2F7D6B",
  },
  mayorista: {
    key: "mayorista",
    slug: "mayorista",
    name: "Mayorista",
    short: "El de los bancos y las empresas entre sí.",
    what: "Es el precio entre bancos, exportadores e importadores. Es el que mira el Banco Central y con el que se liquidan las exportaciones y las importaciones.",
    how: "Una persona no lo puede comprar: es una referencia.",
    costs: "—",
    pros: ["Es la referencia de todo lo demás: si se mueve el mayorista, se mueve el oficial."],
    cons: ["No está al alcance de una persona."],
    useFor: "Entender hacia dónde va el oficial y cuánto cobran los exportadores.",
    buyable: false,
    legal: true,
    color: "#5F6B7A",
  },
  bolsa: {
    key: "bolsa",
    slug: "mep",
    name: "MEP",
    short: "El de la bolsa, legal, comprando y vendiendo un bono.",
    what: "Se consigue comprando un bono en pesos (por ejemplo AL30 o GD30) y vendiéndolo en dólares dentro de la bolsa argentina. Los dólares quedan en tu cuenta.",
    how: "Con una cuenta en un broker (ALyC) o en los bancos y apps que ofrecen «dólar MEP» con un botón.",
    costs: "La comisión del broker (suele ser chica) y la diferencia entre compra y venta, que es baja.",
    pros: ["Legal y sin el margen grande del banco.", "Suele costar parecido o menos que el blue."],
    cons: ["Necesitás cuenta en un broker (o un banco que lo ofrezca).", "Según la normativa del momento puede haber plazos mínimos o restricciones."],
    useFor: "Ahorrar en dólares legales a buen precio y pasar de pesos a dólares sin efectivo.",
    buyable: true,
    legal: true,
    color: "#3B6EA5",
  },
  contadoconliqui: {
    key: "contadoconliqui",
    slug: "ccl",
    name: "CCL",
    short: "Como el MEP, pero los dólares quedan afuera.",
    what: "El contado con liquidación funciona como el MEP, pero los dólares terminan en una cuenta del exterior. Lo usan empresas e inversores para girar dólares afuera. Los CEDEARs siguen este precio.",
    how: "Desde un broker, comprando un activo en pesos y vendiéndolo en dólares en una cuenta del exterior.",
    costs: "Comisiones del broker y, si los traés o los sacás, los costos de la cuenta de afuera.",
    pros: ["Dólares fuera de Argentina.", "Te dice cuánto «valen» tus CEDEARs en pesos."],
    cons: ["Más trámite; pensado para montos grandes.", "Suele ser el más caro de los legales."],
    useFor: "Mandar dólares afuera e invertir en CEDEARs o acciones del exterior.",
    buyable: true,
    legal: true,
    color: "#7A5AA6",
  },
  blue: {
    key: "blue",
    slug: "blue",
    name: "Blue",
    short: "El informal, en efectivo.",
    what: "Es el mercado paralelo: dólares billete que se compran en «cuevas» o con «arbolitos», fuera del sistema.",
    how: "En efectivo y de forma informal. No queda registrado.",
    costs: "La diferencia entre compra y venta y el riesgo: billetes falsos, robos o estafas.",
    pros: ["Efectivo en mano en el momento."],
    cons: ["No es legal ni queda registrado: después no podés justificar esos dólares.", "Riesgo de billetes falsos, robos y estafas."],
    useFor: "Sirve como termómetro: cuando el blue se separa mucho del oficial hay tensión.",
    buyable: true,
    legal: false,
    color: "#2E5EAA",
  },
  cripto: {
    key: "cripto",
    slug: "cripto",
    name: "Cripto",
    short: "Dólares digitales (USDT, USDC) en exchanges.",
    what: "Es el precio de las monedas digitales atadas al dólar (stablecoins como USDT o USDC) en los exchanges que operan en Argentina. Se mueve todos los días, a toda hora.",
    how: "Desde una app de exchange (con tu CUIT), pagando con pesos por transferencia.",
    costs: "Comisión del exchange y la diferencia entre compra y venta; para pasarlo a dólares billete o a un banco hay pasos y costos extra.",
    pros: ["Funciona 24/7, también fines de semana y feriados.", "Fácil desde el celular."],
    cons: ["Dependés de la plataforma y de la stablecoin (no es un dólar en un banco).", "Suele ser de los más caros."],
    useFor: "Mover dólares rápido, cobrar del exterior o como referencia de fin de semana.",
    buyable: true,
    legal: true,
    color: "#B07A1E",
  },
  tarjeta: {
    key: "tarjeta",
    slug: "tarjeta",
    name: "Tarjeta",
    short: "Lo que te cobran en pesos por gastos en dólares con tarjeta.",
    what: "Es el oficial más las percepciones de impuestos a cuenta de Ganancias que te cobran cuando pagás en pesos un gasto en dólares: Netflix, Spotify, apps, viajes, compras afuera.",
    how: "No se compra: es el precio de los consumos en dólares si pagás el resumen en pesos.",
    costs: "Las percepciones se pueden computar en Ganancias o Bienes Personales o pedir que te las devuelvan; si no hacés nada, son un costo.",
    pros: ["Cómodo: pagás todo en pesos."],
    cons: ["Es el más caro de todos.", "Si tenés dólares propios, pagar el resumen en dólares evita la percepción."],
    useFor: "Saber cuánto te cuestan de verdad tus suscripciones y gastos en el exterior.",
    buyable: false,
    legal: true,
    color: "#B0453A",
  },
};

export const dollarBySlug = (slug: string): DollarInfo | null => Object.values(DOLLAR_INFO).find((d) => d.slug === slug) ?? null;

/** Nombres en castellano de las monedas del mundo. */
export const CURRENCY_NAMES: Record<string, string> = {
  USD: "Dólar estadounidense",
  EUR: "Euro",
  BRL: "Real brasileño",
  CLP: "Peso chileno",
  UYU: "Peso uruguayo",
  GBP: "Libra esterlina",
  JPY: "Yen japonés",
  CHF: "Franco suizo",
  CNY: "Yuan chino",
  MXN: "Peso mexicano",
  CAD: "Dólar canadiense",
  AUD: "Dólar australiano",
  NZD: "Dólar neozelandés",
  SEK: "Corona sueca",
  NOK: "Corona noruega",
  DKK: "Corona danesa",
  PLN: "Esloti polaco",
  CZK: "Corona checa",
  HUF: "Forinto húngaro",
  RON: "Leu rumano",
  TRY: "Lira turca",
  ZAR: "Rand sudafricano",
  INR: "Rupia india",
  KRW: "Won surcoreano",
  SGD: "Dólar de Singapur",
  HKD: "Dólar de Hong Kong",
  ILS: "Nuevo séquel israelí",
  THB: "Baht tailandés",
  MYR: "Ringgit malayo",
  PHP: "Peso filipino",
  IDR: "Rupia indonesia",
  ISK: "Corona islandesa",
};
/** Las que más le importan a alguien en Argentina (arriba en la lista). */
export const KEY_CURRENCIES = ["EUR", "BRL", "CLP", "UYU", "GBP", "MXN", "JPY", "CNY", "CHF", "CAD", "AUD"];

export type FxPoint = { day: string; value: number };

/** Último punto en o antes de `day` (la serie viene ordenada por día ascendente). */
export function valueAt(points: FxPoint[], day: string): FxPoint | null {
  let lo = 0;
  let hi = points.length - 1;
  let found: FxPoint | null = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const p = points[mid] as FxPoint;
    if (p.day <= day) {
      found = p;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}

/** Variación en % de `from` a `to` (null si falta algo). */
export const pctChange = (from: number | null | undefined, to: number | null | undefined) =>
  from && to && from > 0 && Number.isFinite(from) && Number.isFinite(to) ? (to / from - 1) * 100 : null;

export type FxChanges = { d1: number | null; d7: number | null; d30: number | null; d365: number | null; ytd: number | null };

/** Variaciones contra el último dato anterior (1 día hábil), 7, 30 y 365 días y en lo que va del año. */
export function changesOf(points: FxPoint[], now: number | null, today: string): FxChanges {
  const prev = points.filter((p) => p.day < today);
  const before = (days: number) => valueAt(prev, addDays(today, -days))?.value ?? null;
  return {
    d1: pctChange(prev[prev.length - 1]?.value, now),
    d7: pctChange(before(7), now),
    d30: pctChange(before(30), now),
    d365: pctChange(before(365), now),
    ytd: pctChange(valueAt(prev, `${Number(today.slice(0, 4)) - 1}-12-31`)?.value, now),
  };
}

/** Brecha en % de un dólar contra otro (por ejemplo el blue contra el oficial). */
export const gapPct = (a: number | null | undefined, b: number | null | undefined) => pctChange(b, a);
/** Diferencia entre compra y venta en % (lo que perdés si comprás y vendés enseguida). */
export const spreadPct = (buy: number | null | undefined, sell: number | null | undefined) => (buy && sell && sell > 0 ? (1 - buy / sell) * 100 : null);

/** Inflación acumulada en % entre dos meses (incluidos), con la serie mensual. */
export function cumulativeInflation(monthly: FxPoint[], fromMonth: string, toMonth: string): number | null {
  const rows = monthly.filter((m) => m.day.slice(0, 7) >= fromMonth && m.day.slice(0, 7) <= toMonth);
  if (!rows.length) return null;
  return (rows.reduce((acc, m) => acc * (1 + m.value / 100), 1) - 1) * 100;
}

/** Inflación de Estados Unidos aproximada (≈ 3 % al año) para comparar el dólar «en términos reales». */
const US_MONTHLY = 0.0025;

export type VsInflation = {
  /** Mes hasta el que hay inflación (YYYY-MM). */
  month: string;
  months: number;
  dollarPct: number;
  inflationPct: number;
  /** El dólar le ganó (+) o perdió (−) contra la inflación, en %. */
  realPct: number;
};

/** El dólar contra la inflación en los últimos N meses con dato de inflación. */
export function dollarVsInflation(points: FxPoint[], monthly: FxPoint[], months = 12): VsInflation | null {
  const last = monthly[monthly.length - 1];
  if (!last) return null;
  const month = last.day.slice(0, 7);
  const end = endOfMonth(`${month}-01`);
  const start = endOfMonth(addMonths(`${month}-01`, -months));
  const a = valueAt(points, start)?.value;
  const b = valueAt(points, end)?.value;
  const inf = cumulativeInflation(monthly, addMonths(`${month}-01`, -months + 1).slice(0, 7), month);
  const dollarPct = pctChange(a, b);
  if (dollarPct === null || inf === null) return null;
  return { month, months, dollarPct, inflationPct: inf, realPct: ((1 + dollarPct / 100) / (1 + inf / 100) - 1) * 100 };
}

export type RealLevel = {
  /** Qué porcentaje de los meses desde `since` el dólar estuvo más barato que hoy (en pesos de hoy). */
  percentile: number;
  since: string;
  /** Hoy expresado contra el promedio histórico en pesos de hoy (−20 = 20 % más barato que el promedio). */
  vsAverage: number;
  /** Lo que costaba hace un año, en pesos de hoy. */
  yearAgoToday: number | null;
  cheapest: { month: string; value: number };
  priciest: { month: string; value: number };
  inflationUntil: string;
};

/**
 * Nivel «real» del dólar: cada fin de mes llevado a pesos de hoy con la inflación argentina (y descontando la de EE. UU.).
 * Sirve para saber si hoy está caro o barato comparado con su propia historia.
 */
export function realLevel(points: FxPoint[], monthly: FxPoint[], now: number, today: string): RealLevel | null {
  if (!points.length || monthly.length < 13 || !(now > 0)) return null;
  const first = points[0]?.day.slice(0, 7) as string;
  const months = monthly.filter((m) => m.day.slice(0, 7) >= first);
  if (months.length < 12) return null;
  // Índice de precios acumulado (base 1 en el primer mes).
  const cpi: { month: string; idx: number }[] = [];
  let idx = 1;
  for (const m of months) {
    idx *= 1 + m.value / 100;
    cpi.push({ month: m.day.slice(0, 7), idx });
  }
  const lastCpi = cpi[cpi.length - 1] as { month: string; idx: number };
  const real = cpi
    .map((c, i) => {
      const v = valueAt(points, endOfMonth(`${c.month}-01`))?.value;
      if (!v) return null;
      const monthsToNow = cpi.length - 1 - i;
      return { month: c.month, value: (v * lastCpi.idx) / c.idx / (1 + US_MONTHLY) ** monthsToNow };
    })
    .filter((r): r is { month: string; value: number } => r !== null);
  if (real.length < 12) return null;
  const cheaper = real.filter((r) => r.value < now).length;
  const avg = real.reduce((a, r) => a + r.value, 0) / real.length;
  const sorted = [...real].sort((a, b) => a.value - b.value);
  const yearAgo = real.find((r) => r.month === addMonths(`${today.slice(0, 7)}-01`, -12).slice(0, 7)) ?? null;
  return {
    percentile: Math.round((cheaper / real.length) * 100),
    since: real[0]?.month as string,
    vsAverage: (now / avg - 1) * 100,
    yearAgoToday: yearAgo?.value ?? null,
    cheapest: sorted[0] as { month: string; value: number },
    priciest: sorted[sorted.length - 1] as { month: string; value: number },
    inflationUntil: lastCpi.month,
  };
}

/** Tasa de plazo fijo a 30 días expresada en % del mes (TNA × 30 / 365). */
export const monthlyFromTna = (tna: number) => (tna * 30) / 365;

export type CarryView = {
  tna: number;
  monthlyPct: number;
  /** A cuánto tiene que llegar el dólar en 30 días para que comprarlo hoy le gane al plazo fijo. */
  breakeven: number;
  /** Últimos 30 días: lo que rindió el plazo fijo contra lo que subió el dólar. */
  last30: { dollarPct: number; plazoFijoPct: number; winner: "pesos" | "dolar" } | null;
  /** Tasa contra la última inflación mensual (+ = le gana). */
  realMonthlyPct: number | null;
};

export function carryView(tna: number | null, dollarNow: number | null, dollar30: number | null, lastInflation: number | null): CarryView | null {
  if (!tna || !dollarNow) return null;
  const m = monthlyFromTna(tna);
  const d30 = pctChange(dollar30, dollarNow);
  return {
    tna,
    monthlyPct: m,
    breakeven: dollarNow * (1 + m / 100),
    last30: d30 === null ? null : { dollarPct: d30, plazoFijoPct: m, winner: m >= d30 ? "pesos" : "dolar" },
    realMonthlyPct: lastInflation === null ? null : ((1 + m / 100) / (1 + lastInflation / 100) - 1) * 100,
  };
}

export type Quote = { key: string; buy: number | null; sell: number | null };

export type Channel = {
  key: DollarKey;
  name: string;
  price: number;
  /** Pesos para el monto pedido. */
  pesos: number;
  /** Cuánto más que la opción legal más barata (en pesos). */
  extra: number;
  spread: number | null;
  legal: boolean;
  note: string;
};

const BUY_NOTES: Partial<Record<DollarKey, string>> = {
  oficial: "En tu banco, al instante.",
  bolsa: "Con un broker o el botón «dólar MEP» de tu banco.",
  cripto: "En un exchange; para tenerlo en el banco hay pasos extra.",
  blue: "Informal y en efectivo: no queda registrado y tiene riesgos.",
};

/** Dónde sale menos comprar dólares hoy (para `usd` dólares). La mejor opción es siempre una legal. */
export function buyChannels(quotes: Quote[], usd = 1000): { best: Channel | null; channels: Channel[] } {
  const keys: DollarKey[] = ["oficial", "bolsa", "cripto", "blue"];
  const list = keys
    .map((k) => {
      const q = quotes.find((x) => x.key === k);
      if (!q?.sell) return null;
      return {
        key: k,
        name: DOLLAR_INFO[k].name,
        price: q.sell,
        pesos: q.sell * usd,
        extra: 0,
        spread: spreadPct(q.buy, q.sell),
        legal: DOLLAR_INFO[k].legal,
        note: BUY_NOTES[k] ?? "",
      };
    })
    .filter((c): c is Channel => c !== null)
    .sort((a, b) => a.price - b.price);
  const best = list.find((c) => c.legal) ?? null;
  for (const c of list) c.extra = best ? c.pesos - best.pesos : 0;
  return { best, channels: list };
}

/** Dónde te pagan más por tus dólares hoy (si necesitás pesos). */
export function sellChannels(quotes: Quote[], usd = 1000): { best: Channel | null; channels: Channel[] } {
  // El CCL no entra: sirve para dólares que ya están afuera.
  const keys: DollarKey[] = ["oficial", "bolsa", "cripto", "blue"];
  const list = keys
    .map((k) => {
      const q = quotes.find((x) => x.key === k);
      if (!q?.buy) return null;
      return {
        key: k,
        name: DOLLAR_INFO[k].name,
        price: q.buy,
        pesos: q.buy * usd,
        extra: 0,
        spread: spreadPct(q.buy, q.sell),
        legal: DOLLAR_INFO[k].legal,
        note: "",
      };
    })
    .filter((c): c is Channel => c !== null)
    .sort((a, b) => b.price - a.price);
  const best = list.find((c) => c.legal) ?? null;
  for (const c of list) c.extra = best ? best.pesos - c.pesos : 0;
  return { best, channels: list };
}

/** Gastos con tarjeta en dólares: pagar en pesos (dólar tarjeta) contra pagar con dólares propios comprados hoy. */
export function cardSavings(quotes: Quote[], usd = 100) {
  const card = quotes.find((q) => q.key === "tarjeta")?.sell ?? null;
  const own = buyChannels(quotes, usd).best;
  if (!card || !own) return null;
  return {
    usd,
    withCard: card * usd,
    withOwn: own.pesos,
    via: own.name,
    savings: card * usd - own.pesos,
    savingsPct: (1 - own.pesos / (card * usd)) * 100,
    surchargePct: (() => {
      const oficial = quotes.find((q) => q.key === "oficial")?.sell;
      return oficial ? (card / oficial - 1) * 100 : null;
    })(),
  };
}

// --- Qué está pasando ---------------------------------------------------------------------------------------------

export type Tone = "up" | "down" | "neutral" | "good" | "warn";
export type Insight = { key: string; tone: Tone; title: string; body: string; why: string };

export type BoardItem = { key: DollarKey; sell: number | null; buy: number | null; changes: FxChanges; gap: number | null; gap30: number | null };

export type FxContext = {
  today: string;
  board: BoardItem[];
  inflation: FxPoint[];
  riskNow: number | null;
  risk30: number | null;
  tna: number | null;
  vsInflation: VsInflation | null;
  real: RealLevel | null;
};

const pct = (v: number, d = 1) => formatPct(v, { decimals: d });
const spct = (v: number, d = 1) => formatPct(v, { sign: true, decimals: d });
const moved = (v: number | null | undefined, limit: number) => v !== null && v !== undefined && Math.abs(v) >= limit;

/** Lectura del momento con datos: qué se movió, por qué importa y cómo se relaciona con el resto. */
export function whatsHappening(c: FxContext): Insight[] {
  const out: Insight[] = [];
  const by = (k: DollarKey) => c.board.find((b) => b.key === k);
  const oficial = by("oficial");
  const mep = by("bolsa");
  const blue = by("blue");
  const ccl = by("contadoconliqui");
  const month = Number(c.today.slice(5, 7));
  const year = Number(c.today.slice(0, 4));

  // 1. Movimiento de la semana y el mes.
  const movers = [oficial, mep, blue].filter((b): b is BoardItem => !!b);
  const weekBig = movers.filter((b) => moved(b.changes.d7, 2));
  if (weekBig.length) {
    const up = weekBig.filter((b) => (b.changes.d7 ?? 0) > 0);
    const names = weekBig.map((b) => `${DOLLAR_INFO[b.key].name} ${spct(b.changes.d7 ?? 0)}`).join(", ");
    out.push({
      key: "semana",
      tone: up.length >= weekBig.length / 2 ? "up" : "down",
      title: up.length >= weekBig.length / 2 ? "Semana de suba" : "Semana de baja",
      body: `En los últimos 7 días: ${names}.`,
      why: "Movimientos de más de 2 % en una semana son grandes para el dólar: suelen trasladarse a los precios de lo importado y de lo que se exporta en las semanas siguientes.",
    });
  } else if (movers.length) {
    const m30 = movers.map((b) => `${DOLLAR_INFO[b.key].name} ${b.changes.d30 === null ? "—" : spct(b.changes.d30)}`).join(", ");
    out.push({
      key: "calma",
      tone: "neutral",
      title: "Semana tranquila",
      body: `Ningún dólar se movió más de 2 % en la semana. En 30 días: ${m30}.`,
      why: "Cuando el dólar está quieto, los precios tienden a acomodarse más despacio y la tasa en pesos suele ganarle al dólar.",
    });
  }

  // 2. Brecha.
  const gapRef = mep?.gap ?? blue?.gap ?? null;
  if (gapRef !== null) {
    const gap30 = mep?.gap30 ?? blue?.gap30 ?? null;
    const widening = gap30 !== null && gapRef - gap30 >= 2;
    const narrowing = gap30 !== null && gap30 - gapRef >= 2;
    const level = Math.abs(gapRef) < 5 ? "mínima" : gapRef < 20 ? "moderada" : gapRef < 50 ? "alta" : "muy alta";
    out.push({
      key: "brecha",
      tone: gapRef >= 20 || widening ? "warn" : "good",
      title: `Brecha ${level}: ${pct(gapRef)}`,
      body: `El MEP está ${gapRef >= 0 ? "arriba" : "abajo"} del oficial un ${pct(Math.abs(gapRef))}${blue?.gap !== null && blue?.gap !== undefined ? ` y el blue un ${pct(blue.gap)}` : ""}.${
        widening ? ` Se abrió desde ${pct(gap30 ?? 0)} hace un mes.` : narrowing ? ` Se cerró desde ${pct(gap30 ?? 0)} hace un mes.` : ""
      }`,
      why:
        gapRef < 5
          ? "Con la brecha chica, los dólares están alineados: no hay gente pagando mucho más por salir del oficial. Es señal de calma cambiaria."
          : "La brecha mide cuánto más se paga por el dólar libre que por el oficial. Si se abre, hay más gente buscando cubrirse y suele anticipar presión sobre el oficial.",
    });
  }

  // 3. Dólar contra inflación.
  if (c.vsInflation) {
    const v = c.vsInflation;
    const behind = v.realPct < -3;
    const ahead = v.realPct > 3;
    out.push({
      key: "inflacion",
      tone: behind ? "warn" : ahead ? "up" : "neutral",
      title: behind ? "Los precios subieron más que el dólar" : ahead ? "El dólar subió más que los precios" : "Dólar y precios parejos",
      body: `En los últimos ${v.months} meses (hasta ${monthYearName(v.month)}) el oficial subió ${pct(v.dollarPct)} y la inflación fue ${pct(v.inflationPct)}.`,
      why: behind
        ? "Si los precios suben más que el dólar, Argentina se encarece en dólares (lo que se llama «atraso cambiario»): viajar afuera e importar conviene, a los que exportan o cobran en dólares les rinde menos, y con el tiempo suele haber presión para que el dólar suba."
        : ahead
          ? "Si el dólar sube más que los precios, Argentina se abarata en dólares: a los que exportan o cobran en dólares les rinde más, y lo importado y los viajes se encarecen."
          : "Cuando dólar e inflación van parejos, el poder de compra del dólar en Argentina se mantiene.",
    });
  }

  // 4. Nivel real histórico.
  if (c.real) {
    const r = c.real;
    const cheap = r.percentile <= 30;
    const pricey = r.percentile >= 70;
    out.push({
      key: "real",
      tone: cheap ? "good" : pricey ? "warn" : "neutral",
      title: cheap
        ? "En términos reales, el dólar está barato"
        : pricey
          ? "En términos reales, el dólar está caro"
          : "En términos reales, el dólar está en un nivel medio",
      body: `Llevado a pesos de hoy, el oficial estuvo más barato que ahora en el ${r.percentile} % de los meses desde ${monthYearName(r.since)} (${spct(r.vsAverage, 0)} contra su promedio).`,
      why: "Comparar el dólar con su propia historia descontando la inflación muestra si «está caro o barato». Que esté barato no garantiza que suba (puede seguir así mucho tiempo), pero históricamente esos momentos fueron mejores para comprar que para vender.",
    });
  }

  // 5. Tasa contra inflación.
  const lastInf = c.inflation[c.inflation.length - 1];
  if (c.tna && lastInf) {
    const m = monthlyFromTna(c.tna);
    const positive = m > lastInf.value;
    out.push({
      key: "tasa",
      tone: positive ? "good" : "warn",
      title: positive ? "La tasa le gana a la inflación" : "La tasa pierde contra la inflación",
      body: `Un plazo fijo paga ${pct(c.tna)} anual (≈ ${pct(m, 2)} por mes) y la última inflación fue ${pct(lastInf.value)} (${monthYearName(lastInf.day.slice(0, 7))}).`,
      why: positive
        ? "Con tasa positiva, quedarse en pesos rinde más que los precios: menos gente corre al dólar y eso le saca presión."
        : "Con tasa negativa, los pesos pierden contra la inflación y más gente busca dólares: eso suele empujar al dólar para arriba.",
    });
  }

  // 6. Riesgo país.
  if (c.riskNow !== null) {
    const ch = c.risk30 ? c.riskNow - c.risk30 : null;
    out.push({
      key: "riesgo",
      tone: ch !== null && ch <= -50 ? "good" : ch !== null && ch >= 50 ? "warn" : "neutral",
      title: `Riesgo país: ${Math.round(c.riskNow)} puntos`,
      body:
        ch === null
          ? "Sin dato de hace un mes para comparar."
          : ch === 0
            ? "Igual que hace un mes."
            : `${ch < 0 ? "Bajó" : "Subió"} ${Math.abs(Math.round(ch))} puntos en un mes.`,
      why: "Mide cuánto más que EE. UU. tiene que pagar Argentina para que le presten. Si baja, entran más dólares (préstamos e inversiones) y eso calma al dólar; si sube, pasa lo contrario.",
    });
  }

  // 7. Canje (CCL contra MEP).
  if (ccl?.sell && mep?.sell) {
    const canje = pctChange(mep.sell, ccl.sell) ?? 0;
    if (canje >= 3)
      out.push({
        key: "canje",
        tone: "neutral",
        title: `El CCL está ${pct(canje)} arriba del MEP`,
        body: "Los dólares afuera cuestan más que los de adentro.",
        why: "Esa diferencia («canje») aparece cuando hay más demanda para sacar dólares del país. Afecta a quien compra CEDEARs: siguen al CCL.",
      });
  }

  // 8. Estacionalidad.
  const season = seasonOf(month, year);
  if (season) out.push(season);
  return out;
}

function seasonOf(month: number, year: number): Insight | null {
  if (month === 12 || month === 1 || month === 2)
    return {
      key: "temporada",
      tone: "neutral",
      title: "Temporada de verano",
      body: "Diciembre trae aguinaldo y fiestas; enero y febrero, vacaciones.",
      why: "Históricamente en estos meses sube la demanda de dólares (para ahorrar el aguinaldo y para viajar) y la oferta del campo es baja hasta la cosecha.",
    };
  if (month >= 4 && month <= 7)
    return {
      key: "temporada",
      tone: "good",
      title: "Temporada de cosecha",
      body: "Entre abril y julio el campo liquida la cosecha gruesa (soja y maíz).",
      why: "Es cuando más dólares entran por exportaciones: suele ser una época de más calma para el dólar. En junio y julio el aguinaldo y las vacaciones de invierno suman demanda.",
    };
  if (year % 2 === 1 && month >= 8 && month <= 10)
    return {
      key: "temporada",
      tone: "warn",
      title: "Época electoral",
      body: "Los años impares hay elecciones nacionales.",
      why: "Antes de las elecciones mucha gente se cubre comprando dólares por la incertidumbre: históricamente la brecha y la volatilidad suben en esos meses.",
    };
  return null;
}

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
/** «2026-10» → «octubre 2026». */
export function monthYearName(ym: string) {
  const [y, m] = ym.split("-");
  return `${MONTHS[Number(m) - 1] ?? m} ${y}`;
}

// --- Qué conviene (orientativo) ----------------------------------------------------------------------------------

export type Advice = { key: string; title: string; body: string; points: string[] };

/** Ideas según tu situación, con los datos de hoy. Nunca es una recomendación personalizada. */
export function fxAdvice(c: FxContext, quotes: Quote[], carry: CarryView | null): Advice[] {
  const buy = buyChannels(quotes, 1000);
  const card = cardSavings(quotes, 100);
  const out: Advice[] = [];
  const money = (n: number) => `$ ${Math.round(n).toLocaleString("es-AR")}`;

  const save: string[] = [];
  if (buy.best) {
    save.push(`Hoy la opción legal más barata es el ${buy.best.name}: USD 1.000 te salen ${money(buy.best.pesos)}.`);
    const second = buy.channels.find((x) => x.legal && x.key !== buy.best?.key);
    if (second && second.extra > 0) save.push(`Por ${second.name} pagarías ${money(second.extra)} más.`);
  }
  save.push("Comprar de a poco (todos los meses una parte) evita adivinar el mejor día y promedia el precio.");
  if (c.real?.percentile !== undefined && c.real.percentile <= 30)
    save.push("En términos reales el dólar está barato contra su historia: es un momento razonable para ir cubriéndote de a poco.");
  if (c.real?.percentile !== undefined && c.real.percentile >= 70)
    save.push("En términos reales el dólar está caro contra su historia: comprar todo de golpe ahora tiene más riesgo; mejor de a poco.");
  out.push({
    key: "ahorrar",
    title: "Si querés ahorrar en dólares",
    body: "Lo que importa es el precio, el costo de entrar y salir y que sea legal.",
    points: save,
  });

  const pesos: string[] = [];
  if (carry) {
    pesos.push(
      `Un plazo fijo a 30 días rinde ≈ ${pct(carry.monthlyPct, 2)}: para que comprar dólar hoy le gane, el dólar tiene que pasar ${money(carry.breakeven)} en 30 días.`,
    );
    if (carry.last30)
      pesos.push(
        carry.last30.winner === "pesos"
          ? `En los últimos 30 días ganó quedarse en pesos (${pct(carry.last30.plazoFijoPct, 2)} contra ${spct(carry.last30.dollarPct)} del dólar).`
          : `En los últimos 30 días ganó el dólar (${spct(carry.last30.dollarPct)} contra ${pct(carry.last30.plazoFijoPct, 2)} del plazo fijo).`,
      );
    if (carry.realMonthlyPct !== null)
      pesos.push(
        carry.realMonthlyPct >= 0
          ? "La tasa le gana a la última inflación."
          : "La tasa pierde contra la última inflación: los pesos quietos pierden poder de compra.",
      );
  }
  pesos.push("Lo que vas a gastar en pesos en los próximos meses conviene dejarlo en pesos rindiendo (plazo fijo, fondo money market o cuenta remunerada).");
  out.push({
    key: "pesos",
    title: "Si tenés pesos que no vas a usar pronto",
    body: "Pesos contra dólares: gana el que rinda más en el período.",
    points: pesos,
  });

  const travel: string[] = [];
  if (card) {
    travel.push(
      `Por cada USD 100 en Netflix, apps o viajes: pagando el resumen en pesos sale ${money(card.withCard)}; con dólares comprados hoy por ${card.via}, ${money(card.withOwn)} (ahorrás ${money(card.savings)}, un ${pct(card.savingsPct, 0)}).`,
    );
    travel.push("Para eso: comprá los dólares antes del vencimiento y elegí pagar el saldo en dólares del resumen.");
  }
  travel.push("Si viajás, llevar parte en efectivo o tarjeta de débito con cuenta en dólares también evita la percepción.");
  out.push({
    key: "viajar",
    title: "Si vas a viajar o pagás cosas en dólares",
    body: "El dólar tarjeta es el más caro: evitalo cuando puedas.",
    points: travel,
  });

  const income: string[] = [
    "Si cobrás en dólares y gastás en pesos, vendé solo lo que necesitás y en el canal que mejor paga.",
    "Cuando los precios suben más que el dólar, tus dólares compran menos acá: revisá tus tarifas si cobrás en dólares a clientes de Argentina.",
  ];
  const sell = sellChannels(quotes, 1000).best;
  if (sell) income.unshift(`Hoy te pagan más por tus dólares en ${sell.name}: ${money(sell.price)} por dólar.`);
  out.push({ key: "cobras", title: "Si cobrás en dólares", body: "La pregunta es cuándo y dónde pasar a pesos.", points: income });

  out.push({
    key: "deudas",
    title: "Si tenés que pagar algo en dólares",
    body: "Deudas, cuotas, alquiler o una compra grande en dólares.",
    points: [
      "Si la fecha es cercana, comprar los dólares con tiempo te saca el riesgo de una suba de último momento.",
      "Si es lejana, comprarlos de a poco hasta la fecha promedia el precio.",
    ],
  });
  return out;
}

// --- Tu exposición -------------------------------------------------------------------------------------------------

export type FxExposure = {
  /** Cuentas en dólares. */
  savingsUsd: number;
  /** Cartera de inversiones valuada en dólares. */
  investUsd: number;
  receivableUsd: number;
  payableUsd: number;
  /** Gastos en dólares por mes (suscripciones o promedio de 3 meses, el mayor). */
  monthlyCostsUsd: number;
  /** Ingresos en dólares por mes (abonos o promedio de 3 meses, el mayor). */
  monthlyIncomeUsd: number;
  /** Cotización para pasar a pesos (MEP; si falta, oficial). */
  rate: number;
  rateLabel: string;
};

export type FxScenario = {
  pct: number;
  netUsd: number;
  /** Cambio en pesos del patrimonio en dólares. */
  wealthArs: number;
  /** Cuánto más (o menos) te cuestan por mes tus gastos en dólares, en pesos. */
  costsArs: number;
  incomeArs: number;
  /** Efecto neto por mes (ingresos − gastos). */
  monthlyArs: number;
  verdict: "gana" | "pierde" | "neutro";
};

export const netUsdOf = (e: FxExposure) => e.savingsUsd + e.investUsd + e.receivableUsd - e.payableUsd;
export const hasExposure = (e: FxExposure) =>
  [e.savingsUsd, e.investUsd, e.receivableUsd, e.payableUsd, e.monthlyCostsUsd, e.monthlyIncomeUsd].some((v) => Math.abs(v) > 0.005);

/** Qué te pasa en pesos si el dólar se mueve `pct` %. */
export function fxScenario(e: FxExposure, pct: number): FxScenario {
  const f = (e.rate * pct) / 100;
  const netUsd = netUsdOf(e);
  const wealthArs = netUsd * f;
  const costsArs = e.monthlyCostsUsd * f;
  const incomeArs = e.monthlyIncomeUsd * f;
  const monthlyArs = incomeArs - costsArs;
  const total = wealthArs + monthlyArs * 6;
  return { pct, netUsd, wealthArs, costsArs, incomeArs, monthlyArs, verdict: Math.abs(total) < 1 ? "neutro" : total > 0 ? "gana" : "pierde" };
}

/** Pasa entre cualquier par de monedas usando pesos como puente. `rates` = pesos por unidad. */
export function convert(amount: number, fromArsPerUnit: number, toArsPerUnit: number) {
  if (!(fromArsPerUnit > 0) || !(toArsPerUnit > 0) || !Number.isFinite(amount)) return null;
  return (amount * fromArsPerUnit) / toArsPerUnit;
}
