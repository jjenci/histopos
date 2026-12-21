import { describe, it, expect } from "vitest";
import { etiquetaIndicador, etiquetaExpresion, claveDimensiones } from "@/lib/core/etiquetaIndicador";

const PIB: { codigo: string; nombre: string; expresiones: { label: string; dimensiones: Record<string, string> }[] } = {
  codigo: "pib",
  nombre: "PIB",
  expresiones: [
    {
      label: "Total · tipo de cambio de mercado · precios corrientes · US$",
      dimensiones: { normalizacion: "total", conversion: "mercado", precios: "corrientes", moneda: "USD" },
    },
    {
      label: "Per cápita · PPA · precios corrientes · int$",
      dimensiones: { normalizacion: "per_capita", conversion: "ppa", precios: "corrientes", moneda: "int$" },
    },
    {
      label: "Total · PPA · precios constantes · base 2011 · int$",
      dimensiones: { normalizacion: "total", conversion: "ppa", precios: "constantes", anyo_base: "2011", moneda: "int$" },
    },
  ],
};

describe("core/etiquetaIndicador — cómo se llama una columna de PIB", () => {
  it("sin expresión, o con la expresión por defecto, es el nombre del catálogo", () => {
    expect(etiquetaIndicador(PIB, undefined)).toBe("PIB");
    expect(etiquetaIndicador(PIB, null)).toBe("PIB");
    expect(etiquetaIndicador(PIB, {})).toBe("PIB");
    expect(etiquetaIndicador(PIB, PIB.expresiones[0].dimensiones)).toBe("PIB");
  });

  it("si la expresión es un atajo, usa la etiqueta del atajo", () => {
    expect(etiquetaIndicador(PIB, PIB.expresiones[1].dimensiones)).toBe("PIB PPA per cápita");
    // El orden de las claves no importa.
    expect(etiquetaIndicador(PIB, { moneda: "USD", precios: "corrientes", conversion: "mercado", normalizacion: "per_capita" }))
      .toBe("PIB per cápita");
  });

  it("si no hay atajo, nombre y rótulo de la expresión del catálogo", () => {
    expect(etiquetaIndicador(PIB, PIB.expresiones[2].dimensiones))
      .toBe("PIB · Total · PPA · precios constantes · base 2011 · int$");
  });

  it("una expresión que el catálogo no conoce no rompe: nombre a secas", () => {
    expect(etiquetaIndicador({ codigo: "pib", nombre: "PIB" }, { moneda: "LCU" })).toBe("PIB");
  });

  it("las opciones del selector prefieren el atajo al rótulo largo", () => {
    expect(etiquetaExpresion("pib", PIB.expresiones[1])).toBe("PIB PPA per cápita");
    expect(etiquetaExpresion("pib", PIB.expresiones[2])).toBe(PIB.expresiones[2].label);
  });

  it("la clave de dimensiones es canónica", () => {
    expect(claveDimensiones({ b: "2", a: "1" })).toBe(claveDimensiones({ a: "1", b: "2" }));
    expect(claveDimensiones(undefined)).toBe("");
  });
});
