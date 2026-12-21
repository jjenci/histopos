// @vitest-environment node
//
// La atribución del mapa base (`lib/map/atribucion.ts`) y el crédito del basemap en los
// créditos de la vista: «© OpenStreetMap contributors» con el enlace que exige la ODbL.

import { describe, expect, it } from "vitest";
import { ATRIBUCIONES_MAPA, ATRIBUCION_OPENFREEMAP, ATRIBUCION_OSM } from "@/lib/map/atribucion";
import { CREDITO_BASEMAP, componerCreditos } from "@/lib/core/linaje";
import { URL_OSM_COPYRIGHT } from "@/lib/core/identidad";

describe("atribución del mapa base", () => {
  it("el control de MapLibre lleva OSM con su página de derechos y OpenFreeMap", () => {
    expect(ATRIBUCION_OSM).toContain("OpenStreetMap contributors");
    expect(ATRIBUCION_OSM).toContain(`href="${URL_OSM_COPYRIGHT}"`);
    expect(ATRIBUCION_OSM).toContain('rel="noopener noreferrer"');
    expect(ATRIBUCION_OPENFREEMAP).toContain("OpenFreeMap");
    expect(ATRIBUCIONES_MAPA).toEqual([ATRIBUCION_OSM, ATRIBUCION_OPENFREEMAP]);
  });
  it("el crédito del basemap nombra a OpenStreetMap, la ODbL y el relieve", () => {
    expect(CREDITO_BASEMAP).toContain("© OpenStreetMap contributors");
    expect(CREDITO_BASEMAP).toContain("ODbL");
    expect(CREDITO_BASEMAP).toContain("OpenFreeMap");
    expect(CREDITO_BASEMAP).toContain("Natural Earth");
    expect(componerCreditos({}).at(-1)).toBe(CREDITO_BASEMAP);
  });
});
