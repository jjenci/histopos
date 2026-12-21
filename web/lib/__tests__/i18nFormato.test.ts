// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  compararTexto,
  conPorcentaje,
  formatearFijo,
  formatearNumero,
  formatearPorcentaje,
  parsearNumero,
} from "@/lib/i18n/formato";

describe("formato por idioma", () => {
  it("español por defecto, como hasta ahora", () => {
    expect(formatearFijo(12.345, 1)).toBe("12,3");
    expect(formatearPorcentaje(0.125)).toBe("12,5 %");
    expect(conPorcentaje("3")).toBe("3 %");
    expect(formatearNumero(1234567.5)).toBe("1.234.567,5");
  });
  it("en inglés, punto decimal y % pegado", () => {
    expect(formatearFijo(12.345, 1, "en")).toBe("12.3");
    expect(formatearPorcentaje(0.125, "en")).toBe("12.5%");
    expect(formatearPorcentaje(0.125, "en", 0)).toBe("13%");
    expect(conPorcentaje("3", "en")).toBe("3%");
    expect(formatearNumero(1234567.5, undefined, "en")).toBe("1,234,567.5");
  });
  it("redondea igual que toFixed en los dos", () => {
    expect(formatearFijo(1.005, 2)).toBe((1.005).toFixed(2).replace(".", ","));
    expect(formatearFijo(1.005, 2, "en")).toBe((1.005).toFixed(2));
  });
  it("ordena con el alfabeto del idioma", () => {
    expect(["Zamora", "Ávila"].sort((a, b) => compararTexto(a, b))).toEqual(["Ávila", "Zamora"]);
    expect(["Zamora", "Ávila"].sort((a, b) => compararTexto(a, b, "en"))).toEqual(["Ávila", "Zamora"]);
  });
});

describe("parsearNumero", () => {
  it.each([
    ["1.234", 1234],
    ["1.234,5", 1234.5],
    ["1.234.567", 1234567],
    ["1234,5", 1234.5],
    ["1234.5", 1234.5],
    ["0,5", 0.5],
    ["0.5", 0.5],
    ["1,234.5", 1234.5],
    ["-2,5", -2.5],
    [" 1 234 ", 1234],
  ])("en español, %s → %s", (texto, valor) => {
    expect(parsearNumero(texto)).toBe(valor);
  });
  it.each([
    ["1,234", 1234],
    ["1,234.5", 1234.5],
    ["1,234,567", 1234567],
    ["1234.5", 1234.5],
    ["1234,5", 1234.5],
    ["1.234,5", 1234.5],
    ["0.5", 0.5],
  ])("en inglés, %s → %s", (texto, valor) => {
    expect(parsearNumero(texto, "en")).toBe(valor);
  });
  it("la ambigüedad la decide el idioma", () => {
    expect(parsearNumero("1.234", "es")).toBe(1234);
    expect(parsearNumero("1.234", "en")).toBe(1.234);
    expect(parsearNumero("1,234", "es")).toBe(1.234);
    expect(parsearNumero("1,234", "en")).toBe(1234);
  });
  it("lo que no es un número da null", () => {
    for (const t of ["", "abc", "1.2.3", "1,2,3", "--1"]) {
      expect(parsearNumero(t), t).toBeNull();
      expect(parsearNumero(t, "en"), t).toBeNull();
    }
  });
});
