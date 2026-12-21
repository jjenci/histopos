import { describe, it, expect } from "vitest";
import { metricaDeValor, valorDeMetrica } from "@/lib/core/datoValor";
import { useAppStore } from "@/lib/store";

/**
 * Los selectores de «Dato» (gestor y ficha) escriben la métrica SIN expresión
 * (`metricaDeValor`), porque la expresión activa vive aparte, en `dato.dimensiones`.
 * Eso solo es inocuo si `setDato` decide bien qué hacer con ella al cambiar de dato.
 */
describe("setDato · la expresión es del indicador para el que se eligió", () => {
  const PC = { normalizacion: "per_capita", conversion: "mercado", precios: "corrientes", moneda: "USD" };
  const elegir = (valor: string) =>
    useAppStore.getState().setDato({ metrica: metricaDeValor(valor, []) });

  it("elegir OTRO indicador en el selector no arrastra la expresión del anterior", () => {
    useAppStore.getState().setDato({ metrica: { kind: "indicador", codigo: "pib" }, dimensiones: PC });
    elegir("ind:poblacion");
    expect(useAppStore.getState().dato.metrica).toEqual({ kind: "indicador", codigo: "poblacion" });
    expect(useAppStore.getState().dato.dimensiones).toBeNull();
  });

  it("pasar a una métrica electoral tampoco la deja colgando", () => {
    useAppStore.getState().setDato({ metrica: { kind: "indicador", codigo: "pib" }, dimensiones: PC });
    elegir("met:censo");
    expect(useAppStore.getState().dato.dimensiones).toBeNull();
  });

  it("el valor del selector no pierde la expresión del indicador que ya se mira", () => {
    useAppStore.getState().setDato({ metrica: { kind: "indicador", codigo: "pib" }, dimensiones: PC });
    // Lo que el selector enseña y lo que escribiría si se «eligiera» lo mismo.
    elegir(valorDeMetrica(useAppStore.getState().dato.metrica));
    expect(useAppStore.getState().dato.dimensiones).toEqual(PC);
  });

  it("quien fija indicador y expresión a la vez manda", () => {
    useAppStore.getState().setDato({ metrica: { kind: "indicador", codigo: "pib" }, dimensiones: PC });
    useAppStore.getState().setDato({
      metrica: { kind: "indicador", codigo: "co2" },
      dimensiones: { normalizacion: "per_capita" },
    });
    expect(useAppStore.getState().dato.dimensiones).toEqual({ normalizacion: "per_capita" });
  });
});
