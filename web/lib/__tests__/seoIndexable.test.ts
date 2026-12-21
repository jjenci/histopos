import { describe, expect, it } from "vitest";
import {
  POLITICA_INDEXABLE,
  codigoCanonico,
  esIndexable,
  esquemasIndexables,
  esquemasQueExigenFrontera,
  esquemasQueExigenSerie,
  urnCanonicoPorPolitica,
} from "@/lib/seo/indexable";

describe("política de indexado", () => {
  it("los parámetros de las consultas salen de la lista, sin duplicarla", () => {
    expect(esquemasIndexables()).toEqual(POLITICA_INDEXABLE.map((r) => r.esquema));
    expect(esquemasQueExigenSerie()).toEqual(["ine_municipio"]);
    expect(esquemasQueExigenFrontera()).toEqual(["hist_polity"]);
  });

  it("España tiene alpha2 y alpha3: manda el de mayor prioridad de la política", () => {
    const codigos = [
      { esquema: "iso_3166_1_alpha2", codigo: "ES" },
      { esquema: "iso_3166_1_alpha3", codigo: "ESP" },
    ];
    expect(codigoCanonico(codigos)).toEqual({ esquema: "iso_3166_1_alpha3", codigo: "ESP" });
    expect(urnCanonicoPorPolitica(codigos)).toBe("entidad:iso_3166_1_alpha3:ESP");
  });

  it("una polity sin código primario se nombra por su código de política", () => {
    expect(urnCanonicoPorPolitica([{ esquema: "hist_polity", codigo: "0b1c" }])).toBe("entidad:hist_polity:0b1c");
  });

  it("sin ningún código de la política no hay canónico ni indexado", () => {
    const codigos = [{ esquema: "world_admin_area", codigo: "123" }];
    expect(urnCanonicoPorPolitica(codigos)).toBeNull();
    expect(esIndexable(codigos, { tieneSerie: true, tieneFrontera: true })).toBe(false);
    expect(esIndexable([], { tieneSerie: true, tieneFrontera: true })).toBe(false);
  });

  it("el municipio exige serie y la polity exige frontera", () => {
    const mun = [{ esquema: "ine_municipio", codigo: "28079" }];
    expect(esIndexable(mun, { tieneSerie: true, tieneFrontera: false })).toBe(true);
    expect(esIndexable(mun, { tieneSerie: false, tieneFrontera: true })).toBe(false);
    const pol = [{ esquema: "hist_polity", codigo: "x" }];
    expect(esIndexable(pol, { tieneSerie: false, tieneFrontera: true })).toBe(true);
    expect(esIndexable(pol, { tieneSerie: true, tieneFrontera: false })).toBe(false);
  });

  it("país, CCAA y provincia no piden nada más", () => {
    const sin = { tieneSerie: false, tieneFrontera: false };
    expect(esIndexable([{ esquema: "iso_3166_1_alpha3", codigo: "ESP" }], sin)).toBe(true);
    expect(esIndexable([{ esquema: "ine_ccaa", codigo: "09" }], sin)).toBe(true);
    expect(esIndexable([{ esquema: "ine_provincia", codigo: "28" }], sin)).toBe(true);
  });
});
