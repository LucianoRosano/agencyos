/** Treemap «squarified» (Bruls, Huizing y van Wijk, 2000): rectángulos lo más cuadrados posible, áreas proporcionales al peso. */
export type Rect = { x: number; y: number; w: number; h: number };

function worst(row: number[], side: number): number {
  const s = row.reduce((a, b) => a + b, 0);
  if (s <= 0 || side <= 0) return Number.POSITIVE_INFINITY;
  const max = Math.max(...row);
  const min = Math.min(...row);
  return Math.max((side * side * max) / (s * s), (s * s) / (side * side * min));
}

/** Devuelve un rectángulo (en unidades del contenedor `w`×`h`) por cada peso, en el mismo orden de entrada. */
export function squarify(weights: number[], w: number, h: number): Rect[] {
  const total = weights.reduce((a, b) => a + Math.max(0, b), 0);
  const out: Rect[] = weights.map(() => ({ x: 0, y: 0, w: 0, h: 0 }));
  if (total <= 0 || w <= 0 || h <= 0) return out;
  const scale = (w * h) / total;
  const items = weights.map((v, i) => ({ i, a: Math.max(0, v) * scale })).filter((x) => x.a > 0);
  items.sort((a, b) => b.a - a.a);
  let free: Rect = { x: 0, y: 0, w, h };
  let row: typeof items = [];
  const layout = (r: typeof items) => {
    const s = r.reduce((a, b) => a + b.a, 0);
    if (free.w >= free.h) {
      const cw = s / free.h;
      let y = free.y;
      for (const it of r) {
        const ch = it.a / cw;
        out[it.i] = { x: free.x, y, w: cw, h: ch };
        y += ch;
      }
      free = { x: free.x + cw, y: free.y, w: free.w - cw, h: free.h };
    } else {
      const ch = s / free.w;
      let x = free.x;
      for (const it of r) {
        const cw = it.a / ch;
        out[it.i] = { x, y: free.y, w: cw, h: ch };
        x += cw;
      }
      free = { x: free.x, y: free.y + ch, w: free.w, h: free.h - ch };
    }
  };
  for (const it of items) {
    const side = Math.min(free.w, free.h);
    const next = [...row, it];
    if (
      !row.length ||
      worst(
        next.map((x) => x.a),
        side,
      ) <=
        worst(
          row.map((x) => x.a),
          side,
        )
    )
      row = next;
    else {
      layout(row);
      row = [it];
    }
  }
  if (row.length) layout(row);
  return out;
}
