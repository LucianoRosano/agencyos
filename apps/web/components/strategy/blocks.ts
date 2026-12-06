/**
 * Piezas para armar una estrategia sin código: cada una es una frase con números para elegir y se convierte en una
 * condición de las reglas (y al revés, para editar unas reglas que ya existen). Puro y chico: lo usa el cliente.
 */

type Ind =
  | { k: "precio" | "macd" | "macd_senal" }
  | { k: "sma" | "ema" | "rsi" | "roc" | "max" | "min" | "vol"; n: number }
  | { k: "boll_sup" | "boll_inf"; n: number; d: number }
  | { k: "valor"; v: number };
export type BlockCond = { a: Ind; op: "mayor" | "menor" | "cruza_arriba" | "cruza_abajo"; b: Ind };

const MA = [5, 8, 10, 13, 15, 20, 25, 30, 40, 50, 60, 80, 100, 120, 150, 200];
const RSI_N = [2, 3, 4, 5, 7, 9, 14, 21];
const RSI_V = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95];
const CHAN = [5, 10, 15, 20, 30, 40, 55, 80, 100];
const ROC_N = [5, 10, 20, 40, 60, 90, 126, 180, 252];
const PCT = [0, 2, 5, 10, 15, 20];
const BOLL_N = [10, 15, 20, 30, 50];
const VOL_V = [10, 15, 20, 25, 30, 40, 50, 60, 80];

/** Una frase: textos fijos intercalados con números elegibles (`{0}`, `{1}`…). */
export type Block = {
  key: string;
  /** Frase con huecos: "El precio está arriba de la media de {0} días". */
  text: string;
  params: { options: number[]; def: number; suffix?: string }[];
  to: (p: number[]) => BlockCond;
  from: (c: BlockCond) => number[] | null;
  /** Para qué lado suele usarse (para ordenar el menú). */
  use: "comprar" | "vender" | "ambos";
};

const P = { k: "precio" } as const;
const n = (i: Ind) => ("n" in i ? i.n : null);
const v = (i: Ind) => (i.k === "valor" ? i.v : null);
const only = (ok: boolean, p: (number | null)[]) => (ok && p.every((x) => x !== null) ? (p as number[]) : null);

export const BLOCKS: Block[] = [
  {
    key: "sobre_media",
    text: "El precio está arriba de la media de {0} días",
    params: [{ options: MA, def: 200 }],
    to: ([x]) => ({ a: P, op: "mayor", b: { k: "sma", n: x as number } }),
    from: (c) => only(c.a.k === "precio" && c.op === "mayor" && c.b.k === "sma", [n(c.b)]),
    use: "ambos",
  },
  {
    key: "bajo_media",
    text: "El precio está debajo de la media de {0} días",
    params: [{ options: MA, def: 200 }],
    to: ([x]) => ({ a: P, op: "menor", b: { k: "sma", n: x as number } }),
    from: (c) => only(c.a.k === "precio" && c.op === "menor" && c.b.k === "sma", [n(c.b)]),
    use: "ambos",
  },
  {
    key: "cruza_media",
    text: "El precio cruza hacia arriba la media de {0} días",
    params: [{ options: MA, def: 50 }],
    to: ([x]) => ({ a: P, op: "cruza_arriba", b: { k: "sma", n: x as number } }),
    from: (c) => only(c.a.k === "precio" && c.op === "cruza_arriba" && c.b.k === "sma", [n(c.b)]),
    use: "comprar",
  },
  {
    key: "cruza_media_abajo",
    text: "El precio cruza hacia abajo la media de {0} días",
    params: [{ options: MA, def: 50 }],
    to: ([x]) => ({ a: P, op: "cruza_abajo", b: { k: "sma", n: x as number } }),
    from: (c) => only(c.a.k === "precio" && c.op === "cruza_abajo" && c.b.k === "sma", [n(c.b)]),
    use: "vender",
  },
  {
    key: "medias_arriba",
    text: "La media de {0} días está arriba de la de {1} días",
    params: [
      { options: MA, def: 50 },
      { options: MA, def: 200 },
    ],
    to: ([x, y]) => ({ a: { k: "sma", n: x as number }, op: "mayor", b: { k: "sma", n: y as number } }),
    from: (c) => only(c.a.k === "sma" && c.op === "mayor" && c.b.k === "sma", [n(c.a), n(c.b)]),
    use: "comprar",
  },
  {
    key: "medias_abajo",
    text: "La media de {0} días está debajo de la de {1} días",
    params: [
      { options: MA, def: 50 },
      { options: MA, def: 200 },
    ],
    to: ([x, y]) => ({ a: { k: "sma", n: x as number }, op: "menor", b: { k: "sma", n: y as number } }),
    from: (c) => only(c.a.k === "sma" && c.op === "menor" && c.b.k === "sma", [n(c.a), n(c.b)]),
    use: "vender",
  },
  {
    key: "ema_arriba",
    text: "La media exponencial de {0} días está arriba de la de {1} días",
    params: [
      { options: MA, def: 10 },
      { options: MA, def: 30 },
    ],
    to: ([x, y]) => ({ a: { k: "ema", n: x as number }, op: "mayor", b: { k: "ema", n: y as number } }),
    from: (c) => only(c.a.k === "ema" && c.op === "mayor" && c.b.k === "ema", [n(c.a), n(c.b)]),
    use: "comprar",
  },
  {
    key: "ema_abajo",
    text: "La media exponencial de {0} días está debajo de la de {1} días",
    params: [
      { options: MA, def: 10 },
      { options: MA, def: 30 },
    ],
    to: ([x, y]) => ({ a: { k: "ema", n: x as number }, op: "menor", b: { k: "ema", n: y as number } }),
    from: (c) => only(c.a.k === "ema" && c.op === "menor" && c.b.k === "ema", [n(c.a), n(c.b)]),
    use: "vender",
  },
  {
    key: "maximo",
    text: "El precio supera el máximo de los {0} días anteriores",
    params: [{ options: CHAN, def: 55 }],
    to: ([x]) => ({ a: P, op: "cruza_arriba", b: { k: "max", n: x as number } }),
    from: (c) => only(c.a.k === "precio" && (c.op === "cruza_arriba" || c.op === "mayor") && c.b.k === "max", [n(c.b)]),
    use: "comprar",
  },
  {
    key: "minimo",
    text: "El precio pierde el mínimo de los {0} días anteriores",
    params: [{ options: CHAN, def: 20 }],
    to: ([x]) => ({ a: P, op: "cruza_abajo", b: { k: "min", n: x as number } }),
    from: (c) => only(c.a.k === "precio" && (c.op === "cruza_abajo" || c.op === "menor") && c.b.k === "min", [n(c.b)]),
    use: "vender",
  },
  {
    key: "rsi_bajo",
    text: "El RSI de {0} días está debajo de {1}",
    params: [
      { options: RSI_N, def: 2 },
      { options: RSI_V, def: 10 },
    ],
    to: ([x, y]) => ({ a: { k: "rsi", n: x as number }, op: "menor", b: { k: "valor", v: y as number } }),
    from: (c) => only(c.a.k === "rsi" && c.op === "menor" && c.b.k === "valor", [n(c.a), v(c.b)]),
    use: "comprar",
  },
  {
    key: "rsi_alto",
    text: "El RSI de {0} días está arriba de {1}",
    params: [
      { options: RSI_N, def: 14 },
      { options: RSI_V, def: 70 },
    ],
    to: ([x, y]) => ({ a: { k: "rsi", n: x as number }, op: "mayor", b: { k: "valor", v: y as number } }),
    from: (c) => only(c.a.k === "rsi" && c.op === "mayor" && c.b.k === "valor", [n(c.a), v(c.b)]),
    use: "vender",
  },
  {
    key: "boll_abajo",
    text: "El precio está debajo de la banda de Bollinger de abajo ({0} días)",
    params: [{ options: BOLL_N, def: 20 }],
    to: ([x]) => ({ a: P, op: "menor", b: { k: "boll_inf", n: x as number, d: 2 } }),
    from: (c) => only(c.a.k === "precio" && c.op === "menor" && c.b.k === "boll_inf" && c.b.d === 2, [n(c.b)]),
    use: "comprar",
  },
  {
    key: "boll_arriba",
    text: "El precio está arriba de la banda de Bollinger de arriba ({0} días)",
    params: [{ options: BOLL_N, def: 20 }],
    to: ([x]) => ({ a: P, op: "mayor", b: { k: "boll_sup", n: x as number, d: 2 } }),
    from: (c) => only(c.a.k === "precio" && c.op === "mayor" && c.b.k === "boll_sup" && c.b.d === 2, [n(c.b)]),
    use: "vender",
  },
  {
    key: "macd_arriba",
    text: "El MACD cruza hacia arriba su señal",
    params: [],
    to: () => ({ a: { k: "macd" }, op: "cruza_arriba", b: { k: "macd_senal" } }),
    from: (c) => (c.a.k === "macd" && c.op === "cruza_arriba" && c.b.k === "macd_senal" ? [] : null),
    use: "comprar",
  },
  {
    key: "macd_abajo",
    text: "El MACD cruza hacia abajo su señal",
    params: [],
    to: () => ({ a: { k: "macd" }, op: "cruza_abajo", b: { k: "macd_senal" } }),
    from: (c) => (c.a.k === "macd" && c.op === "cruza_abajo" && c.b.k === "macd_senal" ? [] : null),
    use: "vender",
  },
  {
    key: "subio",
    text: "Subió más de {1} % en los últimos {0} días",
    params: [
      { options: ROC_N, def: 126 },
      { options: PCT, def: 0 },
    ],
    to: ([x, y]) => ({ a: { k: "roc", n: x as number }, op: "mayor", b: { k: "valor", v: y as number } }),
    from: (c) => only(c.a.k === "roc" && c.op === "mayor" && c.b.k === "valor" && (v(c.b) ?? -1) >= 0, [n(c.a), v(c.b)]),
    use: "ambos",
  },
  {
    key: "cayo",
    text: "Cayó más de {1} % en los últimos {0} días",
    params: [
      { options: ROC_N, def: 20 },
      { options: PCT.filter((x) => x > 0), def: 10 },
    ],
    to: ([x, y]) => ({ a: { k: "roc", n: x as number }, op: "menor", b: { k: "valor", v: -(y as number) } }),
    from: (c) => only(c.a.k === "roc" && c.op === "menor" && c.b.k === "valor" && (v(c.b) ?? 1) < 0, [n(c.a), -(v(c.b) ?? 0)]),
    use: "ambos",
  },
  {
    key: "vol_baja",
    text: "La volatilidad de {0} días está debajo de {1} % (mercado tranquilo)",
    params: [
      { options: [10, 20, 40, 60], def: 20 },
      { options: VOL_V, def: 25 },
    ],
    to: ([x, y]) => ({ a: { k: "vol", n: x as number }, op: "menor", b: { k: "valor", v: y as number } }),
    from: (c) => only(c.a.k === "vol" && c.op === "menor" && c.b.k === "valor", [n(c.a), v(c.b)]),
    use: "comprar",
  },
];

export type Piece = { block: string; params: number[] } | { cond: BlockCond; text: string };

/** Unas condiciones → piezas (las que no encajan en ninguna frase quedan fijas, con su texto). */
export function toPieces(conds: BlockCond[], textOf: (c: BlockCond) => string): Piece[] {
  return conds.map((c) => {
    for (const b of BLOCKS) {
      const p = b.from(c);
      if (p?.every((x, i) => b.params[i]?.options.includes(x))) return { block: b.key, params: p };
    }
    return { cond: c, text: textOf(c) };
  });
}

export const pieceCond = (p: Piece): BlockCond => {
  if ("cond" in p) return p.cond;
  const b = BLOCKS.find((x) => x.key === p.block) as Block;
  return b.to(p.params);
};

export const RISK_OPTIONS = {
  stop: [3, 5, 7, 10, 15, 20, 25, 30],
  target: [5, 10, 15, 20, 30, 50, 100],
  trail: [5, 8, 10, 15, 20, 25, 30],
  maxDays: [3, 5, 10, 20, 40, 60, 120, 250],
};
