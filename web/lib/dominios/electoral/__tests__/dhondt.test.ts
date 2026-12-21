import { describe, expect, it } from "vitest";
import { apportion, type Votos } from "../motor/apportion";

/**
 * Paridad con `ingest/datamaps_ingest/dhondt.py` (repo de ingesta), que precomputa los escaños
 * guardados en la BD: D'Hondt con la barrera del 3 % sobre votos válidos, por circunscripción. El
 * reparto de la app es `apportion` con el método `dhondt` (el envoltorio que había, sin llamantes
 * en producción, se borró en la fase 2: ELL-44).
 */
const dhondt = (votos: Votos, escanos: number, validos: number) =>
  apportion(votos, escanos, validos, "dhondt", 0.03);

describe("D'Hondt (paridad con la ingesta)", () => {
  it("reparte 0 escaños cuando escanos=0", () => {
    expect(dhondt({ A: 1000, B: 500 }, 0, 1500)).toEqual({ A: 0, B: 0 });
  });

  it("filtra por umbral del 3 % sobre votos válidos", () => {
    // 50 votos sobre 2000 válidos = 2.5 % → bajo umbral.
    const r = dhondt({ A: 1200, B: 750, C: 50 }, 5, 2000);
    expect(r.C).toBe(0);
    expect(r.A + r.B).toBe(5);
  });

  it("la barrera quita un escaño que el reparto sí le daría", () => {
    // 37 escaños, 100.000 válidos. D tiene el 2,8 %: sin barrera saca 1 (A 15, B 11, C 10, D 1);
    // con ella no entra y ese escaño va a A (su 16.º cociente, 2.518,75, frente a 2.491,67 del
    // 12.º de B: sin empates en el corte).
    const votos = { A: 40300, B: 29900, C: 27000, D: 2800 };
    expect(apportion(votos, 37, 100000, "dhondt", 0)).toEqual({ A: 15, B: 11, C: 10, D: 1 });
    expect(dhondt(votos, 37, 100000)).toEqual({ A: 16, B: 11, C: 10, D: 0 });
  });

  it("Wikipedia: A=340k B=280k C=160k D=60k, 10 escaños", () => {
    // Verificado a mano: cocientes top-10 dan A:4, B:4, C:2, D:0
    // (D=60k tiene mejor cociente que el 11º elegible, pero todos sus
    // divisores quedan por debajo de los 10 más altos).
    const r = dhondt({ A: 340000, B: 280000, C: 160000, D: 60000 }, 10, 840000);
    expect(r).toEqual({ A: 4, B: 4, C: 2, D: 0 });
  });

  it("Madrid Generales 23J 2023: reproduce el reparto guardado en la DB", () => {
    // Votos por candidatura nacional (federaciones agregadas — incluye
    // PSOE de Madrid en PSOE, etc.), datos reales de nuestro ingest.
    const votos = {
      PP:    1463183,
      PSOE:  1004599,
      SUMAR:  557780,
      VOX:    506164,
      PACMA:   21742,   // < 3 % → bajo umbral
    };
    const validos = 3608673;
    // 37 escaños asignados a la circunscripción de Madrid (LOREG).
    const r = dhondt(votos, 37, validos);
    expect(r).toEqual({ PP: 16, PSOE: 10, SUMAR: 6, VOX: 5, PACMA: 0 });
    expect(Object.values(r).reduce((s, v) => s + v, 0)).toBe(37);
  });
});
