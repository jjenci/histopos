import { describe, it, expect } from "vitest";
import { nombreDeClave, nombreMetrica } from "@/lib/core/nombreMetrica";
import { claveEfectiva } from "@/lib/core/claveIndicador";
import { PIB, POBLACION } from "./_catalogoPibPoblacion";

const CATALOGO = [PIB, POBLACION];
const PIB_PPA_PC = { normalizacion: "per_capita", conversion: "ppa", precios: "corrientes", moneda: "int$" };
const MADDISON = { normalizacion: "total", metodo: "estimacion_historica" };

describe("core/nombreMetrica — la leyenda, la ficha y el CSV nombran el dato con su expresión", () => {
  it("un indicador con expresión se llama como su atajo, no «Indicador pib»", () => {
    expect(nombreMetrica({ kind: "indicador", codigo: "pib", dimensiones: PIB_PPA_PC }, CATALOGO)).toBe("PIB PPA per cápita");
  });

  it("sin atajo, nombre del catálogo y rótulo de la expresión", () => {
    expect(nombreMetrica({ kind: "indicador", codigo: "poblacion", dimensiones: MADDISON }, CATALOGO))
      .toBe("Población · Total · estimación histórica · ambos sexos");
  });

  it("la expresión por defecto es el nombre a secas", () => {
    expect(nombreMetrica({ kind: "indicador", codigo: "pib" }, CATALOGO)).toBe("PIB");
  });

  it("un indicador que el catálogo no conoce, o una métrica electoral, caen a la etiqueta genérica", () => {
    expect(nombreMetrica({ kind: "indicador", codigo: "raro" }, CATALOGO)).toBe("Indicador raro");
    expect(nombreMetrica({ kind: "participacion" }, CATALOGO)).toBe("Participación");
  });

  it("por clave efectiva, igual; null si el catálogo no lo conoce", () => {
    expect(nombreDeClave(claveEfectiva("pib", PIB_PPA_PC), CATALOGO)).toBe("PIB PPA per cápita");
    expect(nombreDeClave("pib", CATALOGO)).toBe("PIB");
    expect(nombreDeClave("raro#x=y", CATALOGO)).toBeNull();
  });
});
