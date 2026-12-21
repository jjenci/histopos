import { describe, expect, it } from "vitest";
import { partirNivelCodigo } from "@/lib/core/ambito";
import { urlResolverHist, urlsFichaEntidad } from "@/lib/dominios/historico/fichaEntidad";

describe("partirNivelCodigo: el valor `nivel:codigo` del selector de comparación", () => {
  it("parte por el primer separador y deja los dos puntos del código", () => {
    expect(partirNivelCodigo("ccaa:09")).toEqual({ nivel: "ccaa", codigo: "09" });
    expect(partirNivelCodigo("pais:entidad:id:12")).toEqual({ nivel: "pais", codigo: "entidad:id:12" });
  });

  it("sin nivel o sin código, null", () => {
    for (const s of ["", "ccaa", "ccaa:", ":09"]) expect(partirNivelCodigo(s), s).toBeNull();
  });
});

// Antes, `urlFichaHist` (la ficha propia del histórico, `/api/hist/polity`); desde la fase 6 (H8),
// la entidad por el resolvedor y sus facetas en la fecha del mapa.
describe("la ficha de un código del mapa histórico (fase 6, H8)", () => {
  it("el año viaja como fecha al resolvedor y como asOf a las facetas: desempata un ISO-3 (YUG) y fija las relaciones", () => {
    expect(urlResolverHist("YUG", "1980")).toBe("/api/agentes/resolver?codigo=YUG&fecha=1980");
    expect(urlResolverHist("entidad:id:12", "-44")).toBe("/api/agentes/resolver?codigo=entidad%3Aid%3A12&fecha=-44");
    expect(urlsFichaEntidad("entidad:id:12", "-44").relaciones).toBe("/api/agentes/entidad%3Aid%3A12/relaciones?asOf=-44");
  });

  it("sin año: el resolvedor sin fecha y las facetas con asOf vacío (en fecha, sin día: sin relaciones)", () => {
    expect(urlResolverHist("YUG", null)).toBe("/api/agentes/resolver?codigo=YUG");
    expect(urlsFichaEntidad("entidad:id:12", null).ficha).toBe("/api/agentes/entidad%3Aid%3A12/ficha?asOf=");
  });
});
