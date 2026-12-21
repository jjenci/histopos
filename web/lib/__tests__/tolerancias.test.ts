// Las tolerancias por nivel de `/api/geom/efectiva` (la del nivel del dato de la ubicación, cuando el
// cliente no manda la de su capa): las que servía `/api/geom` por nivel, para que el contorno unido
// case con las líneas vecinas.

import { describe, expect, it } from "vitest";
import { SIMPLIFY_MIN_MUNDO, TOLERANCIA_NIVEL, simplifyDivisiones, tolerancia } from "@/lib/core/tolerancias";

describe("tolerancias por nivel", () => {
  it("la tabla es la que servía /api/geom en línea", () => {
    expect(TOLERANCIA_NIVEL).toEqual({
      nacion: 0.02,
      ccaa: 0.01,
      provincia: 0.005,
      municipio: 0.0008,
      seccion: 0.0002,
      pais: 0.05,
      subregion: 0.05,
    });
  });

  it("las divisiones bajan a la mitad por nivel", () => {
    expect([1, 2, 3, 4, 5].map(simplifyDivisiones)).toEqual([0.01, 0.005, 0.0025, 0.00125, 0.000625]);
    expect(tolerancia("adm1")).toBe(0.01);
    expect(tolerancia("adm2")).toBe(0.005);
    expect(tolerancia("adm5")).toBe(0.000625);
  });

  it("tolerancia(nivel) resuelve cada nivel y devuelve null para uno sin geometría", () => {
    expect(tolerancia("ccaa")).toBe(0.01);
    expect(tolerancia("provincia")).toBe(0.005);
    expect(tolerancia("municipio")).toBe(0.0008);
    expect(tolerancia("nacion")).toBe(0.02);
    expect(tolerancia("pais")).toBe(0.05);
    expect(tolerancia("subregion")).toBe(0.05);
    expect(tolerancia("mesa")).toBeNull();
    // `in` sobre un objeto no debe colar propiedades heredadas.
    expect(tolerancia("toString")).toBeNull();
  });

  // Qué niveles no bajan del mínimo ya no es una lista de aquí (fase 3, C10, API-59): en el contorno
  // efectivo lo dice el dato de cada cartografía (`contornoEfectivoCalculo.test.ts`). La de la ruta
  // vieja de `/api/geom` (`politicaGeom`) se fue con ella (C14a).
  it("el mínimo del mundo, y la tolerancia por defecto de sus niveles no baja de él", () => {
    expect(SIMPLIFY_MIN_MUNDO).toBe(0.01);
    for (const n of ["pais", "subregion", "adm1"]) expect(tolerancia(n)!).toBeGreaterThanOrEqual(SIMPLIFY_MIN_MUNDO);
  });
});
