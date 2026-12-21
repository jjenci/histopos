// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { FichaSeo, ResultadoFichaSeo } from "@/lib/agentes/seo";
import { urnRedireccion } from "@/lib/seo/redireccion";

function entidad(urnCanonico: string | null): ResultadoFichaSeo {
  return { tipo: "entidad", ficha: { urnCanonico } as unknown as FichaSeo };
}
const ESP = entidad("entidad:iso_3166_1_alpha3:ESP");

describe("urnRedireccion", () => {
  it("la forma canónica no redirige, con los dos puntos legibles o codificados", () => {
    expect(urnRedireccion("entidad:iso_3166_1_alpha3:ESP", ESP)).toBeNull();
    expect(urnRedireccion("entidad%3Aiso_3166_1_alpha3%3AESP", ESP)).toBeNull();
  });

  it("un código secundario redirige al canónico", () => {
    expect(urnRedireccion("entidad:iso_3166_1_alpha2:ES", ESP)).toBe("/explorador/entidad:iso_3166_1_alpha3:ESP");
    expect(urnRedireccion("entidad%3Aiso_3166_1_alpha2%3AES", ESP)).toBe("/explorador/entidad:iso_3166_1_alpha3:ESP");
  });

  it("mayúsculas y minúsculas del código redirigen", () => {
    expect(urnRedireccion("entidad:iso_3166_1_alpha3:esp", ESP)).toBe("/explorador/entidad:iso_3166_1_alpha3:ESP");
  });

  it("entidad:id:N no redirige (los enlaces internos llevan query)", () => {
    expect(urnRedireccion("entidad:id:1", ESP)).toBeNull();
    expect(urnRedireccion("entidad%3Aid%3A1", ESP)).toBeNull();
  });

  it("sin urn canónico, otro tipo o urn inexistente: null", () => {
    expect(urnRedireccion("entidad:ine_seccion:1", entidad(null))).toBeNull();
    expect(urnRedireccion("raw_source:source_id:x", { tipo: "otro", urn: "raw_source:source_id:x" })).toBeNull();
    expect(urnRedireccion("entidad:ine_provincia:99", { tipo: "no_encontrada" })).toBeNull();
    expect(urnRedireccion("basura", { tipo: "invalida" })).toBeNull();
  });

  it("un código con caracteres especiales sale codificado en el destino", () => {
    const r = entidad("entidad:hist_polity:Sacro Imperio/1");
    expect(urnRedireccion("entidad:hist_polity:otro", r)).toBe("/explorador/entidad:hist_polity:Sacro%20Imperio%2F1");
  });

  it("el destino, pedido tal cual, ya no redirige (sin bucle)", () => {
    const r = entidad("entidad:hist_polity:Sacro Imperio/1");
    const destino = urnRedireccion("entidad:hist_polity:otro", r) as string;
    expect(urnRedireccion(destino.replace("/explorador/", ""), r)).toBeNull();
  });

  it("un %% suelto no lanza", () => {
    expect(urnRedireccion("entidad:iso_3166_1_alpha2:%zz", ESP)).toBe("/explorador/entidad:iso_3166_1_alpha3:ESP");
  });
});
