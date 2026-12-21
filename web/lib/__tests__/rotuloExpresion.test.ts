import { describe, it, expect } from "vitest";
import {
  fragmentoValor,
  nombreAusencia,
  nombreEje,
  nombreValor,
  ordenarEjes,
  rotuloExpresion,
  rotulosExpresiones,
} from "@/lib/core/rotuloExpresion";
import { PIB, POBLACION, VOCABULARIO } from "./_catalogoPibPoblacion";

const rotuloDe = (ind: typeof PIB, dims: Record<string, string>) => {
  const k = JSON.stringify(dims, Object.keys(dims).sort());
  return ind.expresiones.find((e) => JSON.stringify(e.dimensiones, Object.keys(e.dimensiones).sort()) === k)?.label;
};

describe("core/rotuloExpresion — los textos salen del vocabulario de la BD", () => {
  it("ningún rótulo se repite dentro de un indicador", () => {
    for (const ind of [PIB, POBLACION]) {
      const rotulos = ind.expresiones.map((e) => e.label);
      expect(new Set(rotulos).size).toBe(rotulos.length);
    }
  });

  it("la población de Maddison no se llama igual que la oficial", () => {
    expect(rotuloDe(POBLACION, { normalizacion: "total" })).toBe("Total · ambos sexos");
    expect(rotuloDe(POBLACION, { normalizacion: "total", metodo: "estimacion_historica" }))
      .toBe("Total · estimación histórica · ambos sexos");
    expect(rotuloDe(POBLACION, { normalizacion: "total", metodo: "estimacion_historica", referencia: "epoca" }))
      .toBe("Total · estimación histórica · fronteras de la época · ambos sexos");
  });

  it("los rótulos del PIB son los de siempre (la 145 copia los fragmentos de antes)", () => {
    expect(rotuloDe(PIB, { normalizacion: "total", conversion: "mercado", precios: "corrientes", moneda: "USD" }))
      .toBe("Total · tipo de cambio de mercado · precios corrientes · US$");
    expect(rotuloDe(PIB, { normalizacion: "per_capita", conversion: "ppa", precios: "constantes", anyo_base: "2011", moneda: "int$" }))
      .toBe("Per cápita · PPA · precios constantes · base 2011 · int$");
    expect(rotuloDe(PIB, { normalizacion: "total", conversion: "ninguna", precios: "constantes", anyo_base: "por_pais", moneda: "LCU" }))
      .toBe("Total · sin convertir · precios constantes · año base según el país · moneda local");
    expect(rotuloDe(PIB, { normalizacion: "indice", precios: "encadenados", frecuencia: "trimestral" }))
      .toBe("Índice de volumen · precios encadenados · trimestral");
  });

  it("el PIB de Maddison con y sin fronteras de la época se distinguen", () => {
    const base = { normalizacion: "total", conversion: "ppa", precios: "constantes", anyo_base: "2011", moneda: "int$" };
    expect(rotuloDe(PIB, base)).toBe("Total · PPA · precios constantes · base 2011 · int$");
    expect(rotuloDe(PIB, { ...base, referencia: "epoca" }))
      .toBe("Total · PPA · precios constantes · base 2011 · int$ · fronteras de la época");
  });

  it("una clave que el vocabulario no conoce no se omite: va al final, cruda", () => {
    expect(rotuloExpresion({ zzz: "raro", normalizacion: "total", aaa: "otro" }, VOCABULARIO))
      .toBe("Total · otro · raro");
    expect(ordenarEjes(["zzz", "moneda", "normalizacion", "aaa"], VOCABULARIO))
      .toEqual(["normalizacion", "moneda", "aaa", "zzz"]);
  });

  it("sin vocabulario (una BD sin él) los rótulos siguen siendo únicos, con valores crudos", () => {
    const rotulos = rotulosExpresiones(PIB.expresiones.map((e) => e.dimensiones), []);
    expect(new Set(rotulos).size).toBe(rotulos.length);
    // Sin orden del vocabulario, alfabético por clave: conversion, moneda, normalizacion, precios.
    expect(rotulos[0]).toBe("Mercado · USD · total · corrientes");
  });

  it("«ambos sexos» solo se nombra si el indicador tiene expresiones por sexo", () => {
    expect(rotulosExpresiones([{ normalizacion: "total" }, { normalizacion: "por_km2" }], VOCABULARIO))
      .toEqual(["Total", "Por km²"]);
    expect(rotulosExpresiones([{}, { sexo: "mujeres" }], VOCABULARIO)).toEqual(["Ambos sexos", "Mujeres"]);
  });

  it("nombres de eje, de valor y de ausencia para el selector", () => {
    expect(nombreEje("conversion", VOCABULARIO)).toBe("Conversión");
    expect(nombreValor("conversion", "ppa", VOCABULARIO)).toBe("Paridad de poder adquisitivo");
    expect(fragmentoValor("conversion", "ppa", VOCABULARIO)).toBe("PPA");
    expect(nombreAusencia("sexo", VOCABULARIO)).toBe("ambos sexos");
    expect(nombreEje("desconocido", VOCABULARIO)).toBe("desconocido");
    expect(nombreValor("moneda", "JPY", VOCABULARIO)).toBe("JPY");
  });
});
