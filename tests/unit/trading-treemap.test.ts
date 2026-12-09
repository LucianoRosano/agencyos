import { describe, expect, it } from "vitest";
import { squarify } from "../../apps/web/components/trading/treemap";

describe("squarify (treemap)", () => {
  it("las áreas son proporcionales a los pesos y llenan el contenedor sin solaparse", () => {
    const w = [6, 6, 4, 3, 2, 2, 1];
    const r = squarify(w, 600, 400);
    const total = w.reduce((a, b) => a + b, 0);
    r.forEach((x, i) => {
      expect(x.w * x.h).toBeCloseTo(((w[i] as number) / total) * 600 * 400, 6);
      expect(x.x).toBeGreaterThanOrEqual(-1e-9);
      expect(x.y).toBeGreaterThanOrEqual(-1e-9);
      expect(x.x + x.w).toBeLessThanOrEqual(600 + 1e-9);
      expect(x.y + x.h).toBeLessThanOrEqual(400 + 1e-9);
    });
    for (let i = 0; i < r.length; i++)
      for (let j = i + 1; j < r.length; j++) {
        const a = r[i] as (typeof r)[number];
        const b = r[j] as (typeof r)[number];
        const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        expect(ox > 1e-6 && oy > 1e-6).toBe(false);
      }
  });
  it("pesos nulos o negativos quedan sin área; sin pesos no hay nada", () => {
    const r = squarify([0, -1, 5], 100, 100);
    expect(r[0]?.w).toBe(0);
    expect(r[1]?.w).toBe(0);
    expect((r[2]?.w ?? 0) * (r[2]?.h ?? 0)).toBeCloseTo(10_000, 6);
    expect(squarify([], 10, 10)).toEqual([]);
  });
});
