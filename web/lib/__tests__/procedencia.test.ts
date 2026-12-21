import { describe, it, expect } from "vitest";
import {
  OBSERVADO,
  cobertura,
  combinarProcedencia,
  describirProcedencia,
  esReconstruido,
  reconstruido,
} from "@/lib/core/procedencia";

describe("core/procedencia", () => {
  it("distingue observado de reconstruido", () => {
    expect(esReconstruido(OBSERVADO)).toBe(false);
    expect(esReconstruido(null)).toBe(false);
    expect(esReconstruido(undefined)).toBe(false);
    expect(
      esReconstruido(reconstruido({ nivelOrigen: "provincia", nHijos: 2, nHijosTotal: 2 })),
    ).toBe(true);
  });

  it("la cobertura ponderada gana a la de recuento cuando se conoce", () => {
    const soloRecuento = reconstruido({ nivelOrigen: "provincia", nHijos: 2, nHijosTotal: 5 });
    expect(cobertura(soloRecuento)).toBeCloseTo(0.4);
    // 2 de 5 provincias pueden ser el 80 % de la población: manda el peso.
    const conPeso = reconstruido({
      nivelOrigen: "provincia",
      nHijos: 2,
      nHijosTotal: 5,
      coberturaPeso: 0.8,
    });
    expect(cobertura(conPeso)).toBeCloseTo(0.8);
    expect(cobertura(OBSERVADO)).toBeNull();
  });

  it("describe la procedencia en español, con el nivel en plural", () => {
    const texto = describirProcedencia(
      reconstruido({ nivelOrigen: "provincia", nHijos: 3, nHijosTotal: 5, coberturaPeso: 0.62 }),
    );
    expect(texto).toContain("3 de 5 provincias");
    expect(texto).toContain("62 %");
    // Un valor observado no tiene nada que explicar.
    expect(describirProcedencia(OBSERVADO)).toBeUndefined();
  });

  it("el nombre de los niveles, el que sirve la jerarquía (C9c, NIV-74): en minúscula en la frase; si no lo nombra, el de siempre", () => {
    const p = reconstruido({ nivelOrigen: "arc_comarca", nHijos: 2, nHijosTotal: 3 });
    const servida = (n: string) => (n === "arc_comarca" ? "Comarcas" : n === "provincia" ? "Provincias servidas" : null);
    expect(describirProcedencia(p, "es", servida)).toContain("2 de 3 comarcas");
    expect(describirProcedencia(reconstruido({ nivelOrigen: "provincia", nHijos: 1, nHijosTotal: 2 }), "es", servida)).toContain(
      "1 de 2 provincias servidas",
    );
    // Sin la de la jerarquía, la tabla de respaldo o la clave.
    expect(describirProcedencia(reconstruido({ nivelOrigen: "municipio", nHijos: 1, nHijosTotal: 2 }), "es", servida)).toContain(
      "1 de 2 municipios",
    );
    expect(describirProcedencia(p)).toContain("2 de 3 arc_comarca");
  });

  it("combinar marca el agregado con el nivel de sus miembros", () => {
    const p = combinarProcedencia({ nivelMiembros: "municipio", nHijos: 51, nHijosTotal: 51 });
    expect(p).toEqual({
      tipo: "reconstruido",
      nivelOrigen: "municipio",
      nHijos: 51,
      nHijosTotal: 51,
    });
  });

  it("nHijosTotal nunca queda por debajo de los hijos vistos", () => {
    // El llamante puede no saber cuántos existen; lo que sí sabe es lo que ha sumado.
    const p = combinarProcedencia({ nivelMiembros: "provincia", nHijos: 4, nHijosTotal: 0 });
    expect(esReconstruido(p) && p.nHijosTotal).toBe(4);
  });
});
