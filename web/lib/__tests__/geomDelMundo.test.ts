// @vitest-environment node
// La vista de los países: la frontera del mundo (un país desplegado, una subregión agrupada) tiene
// precedencia sobre el recorte a la subregión en la que se ha entrado; sin frontera, sus países; sin las dos,
// todos (fase 3, C9f: el hueco que dejó C9d; antes, una mutación que quitaba la precedencia sobrevivía).
import { describe, expect, it } from "vitest";
import { filasDelMundo, firmaColeccion, geomDelMundo } from "@/lib/query/useTerritoryData";
import type { Fila } from "@/lib/core/fila";
import type { GeoFeatureCollection } from "@/lib/types";

const feature = (codigo: string) => ({
  type: "Feature" as const,
  properties: { clave: codigo, nombre: codigo },
  geometry: { type: "Polygon" as const, coordinates: [] },
});
const PAISES = { type: "FeatureCollection", features: ["id:1", "id:2", "id:3"].map(feature) } as unknown as GeoFeatureCollection;
const FILAS: Fila[] = ["id:1", "id:2", "id:3"].map((c, i) => ({ id: i, clave: c, nombre: c }));
/** La frontera: el país 1 desplegado en sus dos regiones (los otros, tal cual). */
const FRONTERA = {
  features: ["id:11", "id:12", "id:2", "id:3"].map(feature),
  items: ["id:11", "id:12", "id:2", "id:3"].map((c, i) => ({ id: i, clave: c, nombre: c })),
} as unknown as { features: GeoFeatureCollection["features"]; items: Fila[] };
/** La subregión en la que se ha entrado: la de los países 1 y 2. */
const EN_SUBREGION = (codigo: string) => codigo === "id:1" || codigo === "id:2";
const codigos = (xs: ReadonlyArray<{ clave: string }> | undefined) => (xs ?? []).map((x) => x.clave);

describe("la vista de los países: frontera del mundo y subregión", () => {
  it("con frontera, la frontera manda aunque se haya entrado en una subregión (con el envoltorio de los países)", () => {
    const g = geomDelMundo(PAISES, FRONTERA, EN_SUBREGION)!;
    expect(codigos(g.features.map((f) => f.properties))).toEqual(["id:11", "id:12", "id:2", "id:3"]);
    expect(g.type).toBe("FeatureCollection");
    expect(codigos(filasDelMundo(FILAS, FRONTERA, EN_SUBREGION))).toEqual(["id:11", "id:12", "id:2", "id:3"]);
  });

  it("sin frontera, solo los países de la subregión; sin subregión, todos (la MISMA colección)", () => {
    expect(codigos(geomDelMundo(PAISES, null, EN_SUBREGION)!.features.map((f) => f.properties))).toEqual(["id:1", "id:2"]);
    expect(codigos(filasDelMundo(FILAS, null, EN_SUBREGION))).toEqual(["id:1", "id:2"]);
    expect(geomDelMundo(PAISES, null, null)).toBe(PAISES);
    expect(filasDelMundo(FILAS, null, null)).toBe(FILAS);
  });

  it("sin los países aún, nada que pintar", () => {
    expect(geomDelMundo(undefined, FRONTERA, EN_SUBREGION)).toBeUndefined();
  });
});

describe("firmaColeccion (fase 3, C9g)", () => {
  const f = (c: string) => ({ type: "Feature", id: c, properties: { clave: c, nombre: c }, geometry: null }) as never;
  it("firma por la identidad de cada feature, en su orden, y por lo demás que lleve la colección", () => {
    const a = f("a");
    const b = f("b");
    const fc = (features: unknown[], extra = {}) => ({ type: "FeatureCollection", features, ...extra }) as never;
    expect(firmaColeccion(fc([a, b]))).toBe(firmaColeccion(fc([a, b])));
    expect(firmaColeccion(fc([a, b]))).not.toBe(firmaColeccion(fc([b, a])));
    // Las mismas propiedades en otro objeto son otra feature: se pintaría de nuevo.
    expect(firmaColeccion(fc([a, b]))).not.toBe(firmaColeccion(fc([a, f("b")])));
    expect(firmaColeccion(fc([a], { tolerancia: 0.01 }))).not.toBe(firmaColeccion(fc([a], { tolerancia: 0.02 })));
    expect(firmaColeccion(undefined)).not.toBe(firmaColeccion(null));
  });
});
