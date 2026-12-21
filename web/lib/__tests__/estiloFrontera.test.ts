import { describe, it, expect } from "vitest";
import {
  ANCHO_BORDE,
  FACTOR_POLITICO,
  ZOOMS_BORDE,
  estamparRangos,
  expresionAnchoBorde,
  expresionSortKeyBorde,
  rangoBorde,
  rangoDeNivel,
} from "@/lib/core/estiloFrontera";
import { buildHierarchy } from "@/lib/core/hierarchy";
import { conCircunscripciones } from "./_circunscripciones";
import type { GeoFeatureCollection, HierarchyData } from "@/lib/types";
import { conDivisiones } from "./_nivelesServidos";
import { comoServida } from "./_jerarquia";

// El grosor sale de la PROFUNDIDAD declarada de cada nivel (fase 3, C2b): la del catálogo,
// relativa a la raíz (`jerarquiaDeUbicaciones`), y la de los niveles servidos (su clave).
const HDATA: HierarchyData = {
  niveles: [
    { key: "subregion", depth: -2, entityType: "subregion", labelSing: "Subregión", labelPlur: "Subregiones" },
    { key: "nacion", depth: -1, entityType: "nacion", labelSing: "País", labelPlur: "Países" },
    { key: "ccaa", depth: 0, entityType: "ca", labelSing: "Comunidad autónoma", labelPlur: "Comunidades" },
    { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Provincia", labelPlur: "Provincias" },
    { key: "municipio", depth: 2, entityType: "municipio", labelSing: "Municipio", labelPlur: "Municipios" },
    { key: "seccion", depth: 3, entityType: "seccion", labelSing: "Sección", labelPlur: "Secciones" },
  ],
  edges: [
    ["08", "09"], ["17", "09"], ["25", "09"], ["43", "09"],
  ].map(([p, c]) => ({ hijoCodigo: p, hijoNivel: "provincia", padreCodigo: c, padreNivel: "ccaa" })),
  raiz: { codigo: "ES", nombre: "España", nivel: "nacion" },
};
const h = buildHierarchy(conDivisiones(HDATA));

describe("core/estiloFrontera — rango por feature", () => {
  it("la unidad base lleva el rango de su nivel", () => {
    expect(rangoBorde("08", {}, "provincia", h)).toBe(2);
    expect(rangoBorde("08001", {}, "municipio", h)).toBe(3);
    expect(rangoBorde("CA:09", {}, "ccaa", h)).toBe(1);
  });
  it("un hijo desplegado dice su nivel con nivel_hijo", () => {
    expect(rangoBorde("08001", { nivel_hijo: "municipio" }, "provincia", h)).toBe(3);
  });
  it("una unidad de un nivel servido dice su profundidad: el rango es clamp(profundidad, 0, 4)", () => {
    expect(rangoBorde("id:1", { profundidad: 1 }, "2", h)).toBe(1);
    expect(rangoBorde("id:2", { profundidad: 3 }, "1", h)).toBe(3);
    // El cambio aprobado (§ E.3 del plan): las de profundidad 4 y 5 pasan del 3 al 4.
    expect(rangoBorde("id:4", { profundidad: 4 }, "3", h)).toBe(4);
    expect(rangoBorde("id:5", { profundidad: 5 }, "4", h)).toBe(4);
    // Aunque la jerarquía aún no conozca su nivel (llegan antes las hijas que los niveles del país).
    const sinNiveles = buildHierarchy(comoServida(HDATA));
    expect(rangoBorde("id:5", { profundidad: 5 }, "pais", sinNiveles)).toBe(4);
    expect(rangoBorde("id:2", { profundidad: 2 }, "pais", sinNiveles)).toBe(2);
    // Sin la propiedad, la del nivel servido.
    expect(rangoBorde("id:9", {}, "2", h)).toBe(2);
    expect(rangoBorde("id:9", {}, "5", h)).toBe(4);
  });
  it("el mismo grosor que el `switch` de antes en los niveles del catálogo, sin nombrarlos", () => {
    expect(rangoDeNivel("pais", h)).toBe(0);
    expect(rangoDeNivel("subregion", h)).toBe(0);
    expect(rangoDeNivel("ccaa", h)).toBe(1);
    expect(rangoDeNivel("provincia", h)).toBe(2);
    expect(rangoDeNivel("municipio", h)).toBe(3);
    expect(rangoDeNivel("seccion", h)).toBe(4);
  });
  it("un nivel sin profundidad declarada (las circunscripciones) se queda en el 3, como antes", () => {
    const hc = buildHierarchy(conCircunscripciones(comoServida(HDATA), ["DEU"]));
    expect(rangoDeNivel("circunscripcion", hc)).toBeNull();
    expect(rangoBorde("12", {}, "circunscripcion", hc)).toBe(3);
    // Su feature tampoco la declara (la cartografía electoral la sirve con `profundidad: null`, C13).
    expect(rangoBorde("12", { profundidad: null, padre: "L1" }, "circunscripcion", hc)).toBe(3);
  });
  it("una sección es el rango más fino (la de la capa del zoom dice su nivel: `nivel_hijo`, fase 3, C8)", () => {
    expect(rangoBorde("id:300001", { nivel_hijo: "seccion", padre: "id:801" }, "provincia", h)).toBe(4);
  });
  it("el agregado colapsado de la vista lleva el rango del nivel superior", () => {
    expect(rangoBorde("AGG:provincia:08", {}, "municipio", h)).toBe(2);
  });
  it("una fusión cae en el rango del nivel de la vista; sin jerarquía, en el 3", () => {
    expect(rangoBorde("FUS:abc", {}, "provincia", h)).toBe(2);
    expect(rangoBorde("FUS:abc", {}, "desconocido", h)).toBe(3);
    expect(rangoDeNivel(null, h)).toBeNull();
  });
});

describe("core/estiloFrontera — estampado", () => {
  const fc: GeoFeatureCollection = {
    type: "FeatureCollection",
    features: [
      { type: "Feature", properties: { clave: "CA:09" }, geometry: { type: "Point", coordinates: [0, 0] } } as never,
      { type: "Feature", properties: { clave: "08", nivel_hijo: "provincia" }, geometry: { type: "Point", coordinates: [0, 0] } } as never,
      { type: "Feature", properties: { clave: "08001", nivel_hijo: "municipio" }, geometry: { type: "Point", coordinates: [0, 0] } } as never,
    ],
  };
  it("no muta la entrada y se recuerda por identidad", () => {
    const antes = JSON.stringify(fc);
    const a = estamparRangos(fc, "ccaa", h);
    expect(JSON.stringify(fc)).toBe(antes);
    expect(estamparRangos(fc, "ccaa", h)).toBe(a);
  });
  it("España: CCAA colapsada, provincias y municipios hijos, tres rangos distintos", () => {
    const rangos = estamparRangos(fc, "ccaa", h).features.map((f) => f.properties.rango_borde);
    expect(rangos).toEqual([1, 2, 3]);
  });
});

describe("core/estiloFrontera — tabla de grosores", () => {
  it("decrece estrictamente por rango con razón ≥ 1,4 entre contiguos, en cada zoom", () => {
    for (let c = 0; c < ZOOMS_BORDE.length; c++) {
      for (let r = 0; r + 1 < ANCHO_BORDE.length; r++) {
        const a = ANCHO_BORDE[r][c];
        const b = ANCHO_BORDE[r + 1][c];
        expect(a).toBeGreaterThan(b);
        expect(a / b).toBeGreaterThanOrEqual(1.4 - 1e-9);
      }
    }
  });
  it("no adelgaza al acercarse", () => {
    for (const fila of ANCHO_BORDE) for (let c = 0; c + 1 < fila.length; c++) expect(fila[c + 1]).toBeGreaterThanOrEqual(fila[c]);
  });
  it("el político es más grueso que el normal", () => {
    expect(FACTOR_POLITICO).toBeGreaterThan(1);
    const num = (e: unknown[]) => (e[4] as unknown[]).filter((x) => typeof x === "number") as number[];
    const n = num(expresionAnchoBorde(false));
    const p = num(expresionAnchoBorde(true));
    n.forEach((v, i) => expect(p[i]).toBeGreaterThanOrEqual(v));
  });
  it("la expresión tiene el zoom en la raíz y un match con valor por defecto", () => {
    const e = expresionAnchoBorde(false);
    expect(e.slice(0, 3)).toEqual(["interpolate", ["linear"], ["zoom"]]);
    for (let i = 3; i < e.length; i += 2) {
      const m = e[i + 1] as unknown[];
      expect(m[0]).toBe("match");
      expect(m.length % 2).toBe(1); // entrada, pares y valor por defecto
      expect(typeof m[m.length - 1]).toBe("number");
    }
    expect(expresionSortKeyBorde()[0]).toBe("coalesce");
  });
});
