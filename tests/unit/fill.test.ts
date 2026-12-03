import { fillVariables, firstName, variablesIn } from "@agencyos/core";
import { describe, expect, it } from "vitest";

describe("variables de respuestas rápidas", () => {
  it("completa {{variable}} con o sin espacios, sin importar mayúsculas ni acentos", () => {
    const t = "Hola {{nombre}}, debés {{ saldo }} desde el {{VENCE}}. {{Firma}}";
    expect(fillVariables(t, { nombre: "Marta", saldo: "$ 85.000", vence: "01/11/2026", firma: "Luciano" })).toBe(
      "Hola Marta, debés $ 85.000 desde el 01/11/2026. Luciano",
    );
  });

  it("una variable conocida sin dato queda vacía; una desconocida queda tal cual", () => {
    expect(fillVariables("Hola {{nombre}} {{proyecto}}", { nombre: "Ana" })).toBe("Hola Ana ");
    expect(fillVariables("Hola {{nombr}}", { nombre: "Ana" })).toBe("Hola {{nombr}}");
  });

  it("lista las variables usadas, sin repetir", () => {
    expect(variablesIn("{{nombre}} {{saldo}} {{ nombre }} {{Proyecto}}")).toEqual(["nombre", "saldo", "proyecto"]);
    expect(variablesIn("sin variables")).toEqual([]);
  });

  it("nombre de pila: simple o compuesto común", () => {
    expect(firstName("Luciano Rosano")).toBe("Luciano");
    expect(firstName("María José Pérez")).toBe("María José");
    expect(firstName("Juan Pablo Gómez")).toBe("Juan Pablo");
    expect(firstName("Ana de la Fuente")).toBe("Ana");
    expect(firstName("  ")).toBe("");
    expect(firstName(null)).toBe("");
  });
});
