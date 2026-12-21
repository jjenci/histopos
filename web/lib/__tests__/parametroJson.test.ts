import { describe, expect, it } from "vitest";
import { esObjetoDeTextos } from "@/lib/core/parametroJson";

describe("esObjetoDeTextos", () => {
  it("acepta objetos planos de textos, también el vacío", () => {
    expect(esObjetoDeTextos({})).toBe(true);
    expect(esObjetoDeTextos({ sexo: "mujeres", normalizacion: "per_capita" })).toBe(true);
  });

  it("rechaza arrays, que también son typeof object", () => {
    expect(esObjetoDeTextos([1])).toBe(false);
    expect(esObjetoDeTextos([])).toBe(false);
    expect(esObjetoDeTextos(["a"])).toBe(false);
  });

  it("rechaza lo que no es un objeto", () => {
    for (const v of [null, 1, "a", true, undefined]) expect(esObjetoDeTextos(v)).toBe(false);
  });

  it("rechaza valores que no son texto", () => {
    expect(esObjetoDeTextos({ sexo: 1 })).toBe(false);
    expect(esObjetoDeTextos({ sexo: null })).toBe(false);
    expect(esObjetoDeTextos({ sexo: { a: "b" } })).toBe(false);
  });
});
