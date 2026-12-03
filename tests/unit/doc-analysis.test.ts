import { isValidCuit } from "@agencyos/core";
import { countWords, extractFacts, parseAmount, sentencesOf, summarize } from "@agencyos/modules/brain/doc-analysis";
import { describe, expect, it } from "vitest";

const CONTRACT = `Contrato de mantenimiento web - Panadería La Espiga

El presente contrato regula el mantenimiento mensual del sitio de la Panadería La Espiga.
El servicio incluye actualizaciones de WordPress, copias de seguridad semanales y soporte por WhatsApp.
El abono mensual del mantenimiento es de $ 85.000 y se ajusta cada tres meses por inflación.
La Panadería La Espiga, CUIT 30-71234567-1, designa como contacto a Marta Gómez.
Email de contacto: marta@laespiga.com.ar · Tel. +54 9 11 5555-1234 · Web: https://laespiga.com.ar

El contrato comienza el 01/02/2027 y vence el 31 de enero de 2028.
La renovación del dominio se paga antes del 15/03/2027 y cuesta USD 25.
Número de cliente 20123456789 (no es un CUIT válido) y código 12/34/2027 (no es una fecha).`;

describe("Documentos del Cerebro: lectura", () => {
  it("cuenta palabras con acentos y separa oraciones legibles", () => {
    expect(countWords("Panadería La Espiga: año 2027, señal ok")).toBe(6);
    const s = sentencesOf(CONTRACT);
    expect(s.some((x) => x.startsWith("El abono mensual del mantenimiento"))).toBe(true);
    expect(s.every((x) => x.length >= 40)).toBe(true);
  });

  it("resume con las oraciones más características, en su orden", () => {
    const sum = summarize(CONTRACT, 3);
    expect(sum).toHaveLength(3);
    expect(sum.join(" ")).toMatch(/mantenimiento/);
    const idx = sum.map((x) => CONTRACT.indexOf(x.slice(0, 30)));
    expect([...idx].sort((a, b) => a - b)).toEqual(idx);
    expect(summarize("Texto corto.")).toEqual(["Texto corto."]);
    expect(summarize("")).toEqual([]);
  });

  it("convierte montos argentinos y extranjeros", () => {
    expect(parseAmount("85.000")).toBe("85000.00");
    expect(parseAmount("1.234.567,89")).toBe("1234567.89");
    expect(parseAmount("1,234.50")).toBe("1234.50");
    expect(parseAmount("25")).toBe("25.00");
    expect(parseAmount("abc")).toBeNull();
  });

  it("detecta fechas, montos, CUIT válidos, emails, teléfonos y webs sin falsos positivos", () => {
    expect(isValidCuit("30712345671")).toBe(true);
    const f = extractFacts(CONTRACT);
    const by = (k: string) => f.filter((x) => x.kind === k).map((x) => x.value);
    expect(by("date")).toEqual(["2027-02-01", "2028-01-31", "2027-03-15"]);
    expect(f.find((x) => x.kind === "date")?.label).toBe("01/02/2027");
    expect(by("money")).toEqual(["85000.00", "25.00"]);
    expect(f.filter((x) => x.kind === "money").map((x) => x.iso)).toEqual(["ARS", "USD"]);
    expect(by("cuit")).toEqual(["30712345671"]);
    expect(f.find((x) => x.kind === "cuit")?.label).toBe("30-71234567-1");
    expect(by("email")).toEqual(["marta@laespiga.com.ar"]);
    expect(by("phone")).toEqual(["5491155551234"]);
    expect(by("url")).toEqual(["https://laespiga.com.ar"]);
    // en orden por tipo
    expect(f.map((x) => x.kind)).toEqual(["date", "date", "date", "money", "money", "cuit", "email", "phone", "url"]);
  });

  it("no repite datos y respeta el máximo por tipo", () => {
    const many = Array.from({ length: 30 }, (_, i) => `Pago ${i + 1}: $ ${i + 1}.000 el ${String((i % 28) + 1).padStart(2, "0")}/05/2027.`).join("\n");
    const f = extractFacts(`${many}\n${many}`);
    expect(f.filter((x) => x.kind === "money")).toHaveLength(12);
    expect(f.filter((x) => x.kind === "date")).toHaveLength(12);
  });
});
