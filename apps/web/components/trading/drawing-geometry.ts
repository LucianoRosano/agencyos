/**
 * Geometría de los dibujos del terminal. Cada dibujo guarda puntos en (tiempo ms, precio) para que sobreviva a
 * cambios de zoom, de timeframe o de tamaño; acá se convierten a píxeles con las funciones del gráfico.
 */

export type DPoint = { t: number; p: number };
export type DrawingKind =
  | "tendencia"
  | "horizontal"
  | "vertical"
  | "rayo"
  | "extendida"
  | "canal"
  | "rectangulo"
  | "zona"
  | "fibo_retroceso"
  | "fibo_extension"
  | "pitchfork"
  | "flecha"
  | "texto"
  | "medida"
  | "posicion_larga"
  | "posicion_corta";

export type DrawingStyle = { color?: string; width?: number; dash?: boolean; fill?: string; text?: string };
export type Drawing = {
  id: string;
  kind: DrawingKind;
  points: DPoint[];
  style: DrawingStyle;
  groupName: string;
  label: string | null;
  hidden: boolean;
  tf: string | null;
};

export const DRAWING_TOOLS: { kind: DrawingKind; label: string; points: number; hint: string }[] = [
  { kind: "tendencia", label: "Línea de tendencia", points: 2, hint: "Tocá el inicio y el final." },
  { kind: "horizontal", label: "Línea horizontal", points: 1, hint: "Tocá el precio." },
  { kind: "vertical", label: "Línea vertical", points: 1, hint: "Tocá el momento." },
  { kind: "rayo", label: "Rayo", points: 2, hint: "Tocá el origen y un segundo punto: sigue hacia adelante." },
  { kind: "extendida", label: "Línea extendida", points: 2, hint: "Dos puntos: se extiende a ambos lados." },
  { kind: "canal", label: "Canal paralelo", points: 3, hint: "Dos puntos para la línea base y un tercero para el ancho." },
  { kind: "rectangulo", label: "Rectángulo", points: 2, hint: "Dos esquinas opuestas." },
  { kind: "zona", label: "Zona (soporte/resistencia, oferta/demanda)", points: 2, hint: "Precio de arriba y de abajo; se extiende a la derecha." },
  { kind: "fibo_retroceso", label: "Fibonacci: retroceso", points: 2, hint: "Del inicio al fin del movimiento." },
  { kind: "fibo_extension", label: "Fibonacci: extensión", points: 3, hint: "Inicio, fin del impulso y fin del retroceso." },
  { kind: "pitchfork", label: "Pitchfork (Andrews)", points: 3, hint: "Pivote y los dos extremos siguientes." },
  { kind: "flecha", label: "Flecha", points: 2, hint: "Desde dónde y hacia dónde." },
  { kind: "texto", label: "Texto", points: 1, hint: "Tocá dónde va el texto." },
  { kind: "medida", label: "Medir (precio, % y velas)", points: 2, hint: "Dos puntos." },
  { kind: "posicion_larga", label: "Posición larga (riesgo/beneficio)", points: 3, hint: "Entrada, stop y objetivo." },
  { kind: "posicion_corta", label: "Posición corta (riesgo/beneficio)", points: 3, hint: "Entrada, stop y objetivo." },
];
export const TOOL_BY_KIND = new Map(DRAWING_TOOLS.map((t) => [t.kind, t]));

export const FIB_RETRACEMENT = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
export const FIB_EXTENSION = [0, 0.618, 1, 1.272, 1.618, 2, 2.618];

/** Riesgo/beneficio de una herramienta de posición (los precios son los del dibujo, no una orden). */
export function positionStats(kind: "posicion_larga" | "posicion_corta", pts: DPoint[]) {
  const [e, s, t] = pts as [DPoint, DPoint, DPoint];
  const risk = kind === "posicion_larga" ? e.p - s.p : s.p - e.p;
  const reward = kind === "posicion_larga" ? t.p - e.p : e.p - t.p;
  return {
    risk,
    reward,
    rr: risk > 0 ? reward / risk : null,
    riskPct: e.p ? (100 * risk) / e.p : null,
    rewardPct: e.p ? (100 * reward) / e.p : null,
    valid: risk > 0 && reward > 0,
  };
}

/** Línea que pasa por a y b recortada a [x0, x1] (para rayos y líneas extendidas). */
export function extendLine(a: { x: number; y: number }, b: { x: number; y: number }, x0: number, x1: number, both: boolean) {
  if (Math.abs(b.x - a.x) < 1e-6) return { x1: a.x, y1: -1e5, x2: a.x, y2: 1e5 };
  const m = (b.y - a.y) / (b.x - a.x);
  const yAt = (x: number) => a.y + m * (x - a.x);
  const right = b.x >= a.x ? x1 : x0;
  const start = both ? (b.x >= a.x ? x0 : x1) : a.x;
  return { x1: start, y1: yAt(start), x2: right, y2: yAt(right) };
}
