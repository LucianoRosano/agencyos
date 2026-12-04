import { parseSignature, SIGNATURE_MIN_INK, shortHash, signatureInk, signaturePath, signatureSvg } from "@agencyos/core";
import { describe, expect, it } from "vitest";

describe("firma dibujada", () => {
  it("valida, redondea y recorta los trazos al lienzo", () => {
    expect(parseSignature("")).toBeNull();
    expect(parseSignature("[]")).toBeNull();
    expect(parseSignature("[[[10.4,20.6],[1200,-5]]]")).toEqual([
      [
        [10, 21],
        [1000, 0],
      ],
    ]);
    expect(() => parseSignature("{}")).toThrow("no se pudo leer");
    expect(() => parseSignature('[[["a",1]]]')).toThrow("no se pudo leer");
    expect(() => parseSignature(JSON.stringify(Array.from({ length: 61 }, () => [[1, 1]])))).toThrow("demasiados trazos");
    expect(() => parseSignature(JSON.stringify([Array.from({ length: 5001 }, () => [1, 1])]))).toThrow("demasiado grande");
  });

  it("mide la tinta y arma el SVG con curvas suaves", () => {
    const s = parseSignature("[[[0,0],[300,400],[600,0]]]") ?? [];
    expect(signatureInk(s)).toBe(1000);
    expect(signatureInk(s)).toBeGreaterThan(SIGNATURE_MIN_INK);
    expect(signaturePath(s)).toBe("M0 0Q300 400 450 200L600 0");
    expect(signatureSvg(s, { label: 'Firma de "Ana" <x>' })).toContain('aria-label="Firma de Ana x"');
    expect(signaturePath([[[5, 5]]])).toBe("M5 5l0.1 0");
  });

  it("huella corta legible", () => {
    expect(shortHash("a1b2c3d4e5f6a7b8c9d0")).toBe("a1b2 c3d4 e5f6 a7b8");
    expect(shortHash(null)).toBe("");
  });
});
