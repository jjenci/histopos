import { describe, it, expect } from "vitest";
import {
  anexarAPadre,
  featureVirtual,
  geometriaEfectiva,
  redisolverPadre,
  type CambioPadre,
} from "@/lib/core/reasignacionGeom";
import type { GeoFeatureCollection, UbicacionVirtual } from "@/lib/types";

type GeoFeature = GeoFeatureCollection["features"][number];

const cuadrado = (codigo: string, x: number, y: number): GeoFeature => ({
  type: "Feature",
  id: codigo,
  properties: { clave: codigo, nombre: codigo },
  geometry: {
    type: "Polygon",
    coordinates: [[[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1], [x, y]]],
  },
});

const sinGeometria = (codigo: string): GeoFeature => ({
  type: "Feature",
  id: codigo,
  properties: { clave: codigo, nombre: codigo },
  geometry: { type: "Point", coordinates: [0, 0] } as GeoJSON.Geometry,
});

const virtual = {
  id: "v1",
  nivel: "ccaa",
  label: "Nueva",
  color: "#f00",
  padre: { nivel: "pais", codigo: "ES" },
} as unknown as UbicacionVirtual;

const padre = cuadrado("P", 10, 10);

/** Un contorno «servido» (unido en PostGIS): cualquier MultiPolygon reconocible. */
const SERVIDA: GeoJSON.MultiPolygon = {
  type: "MultiPolygon",
  coordinates: [[[[0, 0], [7, 0], [7, 7], [0, 7], [0, 0]]]],
};

describe("redisolverPadre", () => {
  it("disuelve dos hijos adyacentes en un solo anillo y conserva id/properties", () => {
    const r = redisolverPadre(padre, [cuadrado("A", 0, 0), cuadrado("B", 1, 0)])!;
    expect(r.id).toBe("P");
    expect(r.properties).toEqual(padre.properties);
    const g = r.geometry as GeoJSON.MultiPolygon;
    expect(g.type).toBe("MultiPolygon");
    expect(g.coordinates).toHaveLength(1);
    expect(g.coordinates[0]).toHaveLength(1);
    // Sin costura: el vértice (1,0) no enlaza con (1,1) en el anillo exterior.
    const anillo = g.coordinates[0][0].map((p) => p.join(","));
    const i = anillo.indexOf("1,0");
    expect([anillo[i - 1], anillo[i + 1]]).not.toContain("1,1");
  });
  it("sin hijos es null", () => {
    expect(redisolverPadre(padre, [])).toBeNull();
  });
});

describe("anexarAPadre", () => {
  it("suma las partes y conserva propiedades", () => {
    const r = anexarAPadre(padre, [cuadrado("X", 0, 0), cuadrado("Y", 5, 5)]);
    expect(r.properties).toEqual(padre.properties);
    expect(r.id).toBe("P");
    expect((r.geometry as GeoJSON.MultiPolygon).coordinates).toHaveLength(3);
  });
});

describe("featureVirtual", () => {
  it("pone clave/nombre y disuelve los hijos", () => {
    const f = featureVirtual(virtual, "VIR:v1", [cuadrado("A", 0, 0), cuadrado("B", 1, 0)])!;
    expect(f.properties.clave).toBe("VIR:v1");
    expect(f.properties.nombre).toBe("Nueva");
    expect(f.id).toBe("VIR:v1");
    expect((f.geometry as GeoJSON.MultiPolygon).coordinates).toHaveLength(1);
  });
  it("null sin hijos con geometría", () => {
    expect(featureVirtual(virtual, "VIR:v1", [])).toBeNull();
    expect(featureVirtual(virtual, "VIR:v1", [sinGeometria("Z")])).toBeNull();
  });
  it("la geometría servida manda sobre los hijos; `null` servido es «sin feature»", () => {
    const f = featureVirtual(virtual, "CA:VIR:v1", [cuadrado("A", 0, 0), cuadrado("B", 1, 0)], SERVIDA)!;
    expect(f.geometry).toBe(SERVIDA);
    expect(f.properties).toEqual({ clave: "CA:VIR:v1", nombre: "Nueva" });
    // Sin hijos cargados también: la servida no los necesita.
    expect(featureVirtual(virtual, "VIR:v1", [], SERVIDA)?.geometry).toBe(SERVIDA);
    expect(featureVirtual(virtual, "VIR:v1", [cuadrado("A", 0, 0)], null)).toBeNull();
  });
});

describe("geometriaEfectiva", () => {
  const padres = [cuadrado("P", 10, 10), cuadrado("Q", 20, 20)];

  it("es la identidad (mismo array) sin cambios ni extras", () => {
    expect(geometriaEfectiva(padres, new Map())).toBe(padres);
  });
  it("quitar elimina el padre", () => {
    const r = geometriaEfectiva(padres, new Map<string, CambioPadre>([["P", { quitar: true }]]));
    expect(r.map((f) => f.properties.clave)).toEqual(["Q"]);
  });
  it("redisolverCon sustituye la geometría", () => {
    const r = geometriaEfectiva(
      padres,
      new Map<string, CambioPadre>([
        ["P", { redisolverCon: [cuadrado("A", 0, 0), cuadrado("B", 1, 0)] }],
      ]),
    );
    expect((r[0].geometry as GeoJSON.MultiPolygon).coordinates[0][0]).toContainEqual([2, 0]);
    expect(r[1]).toBe(padres[1]);
  });
  it("redisolverCon cae al padre original si la disolución falla", () => {
    const r = geometriaEfectiva(
      padres,
      new Map<string, CambioPadre>([["P", { redisolverCon: [sinGeometria("Z")] }]]),
    );
    expect(r[0]).toBe(padres[0]);
  });
  it("anexar concatena las piezas", () => {
    const r = geometriaEfectiva(
      padres,
      new Map<string, CambioPadre>([["Q", { anexar: [cuadrado("X", 0, 0)] }]]),
    );
    expect((r[1].geometry as GeoJSON.MultiPolygon).coordinates).toHaveLength(2);
    expect(r[1].properties.clave).toBe("Q");
  });
  it("`geometria` (servida) manda sobre redisolverCon/anexar/quitar y conserva id/properties", () => {
    const r = geometriaEfectiva(
      padres,
      new Map<string, CambioPadre>([
        ["P", { geometria: SERVIDA, redisolverCon: [cuadrado("A", 0, 0)], quitar: true }],
        ["Q", { geometria: SERVIDA, anexar: [cuadrado("X", 0, 0)] }],
      ]),
    );
    expect(r.map((f) => f.geometry)).toEqual([SERVIDA, SERVIDA]);
    expect(r[0].id).toBe("P");
    expect(r[0].properties).toEqual(padres[0].properties);
  });
  it("`geometria: null` (el servidor dice que no queda nada) quita el padre", () => {
    const r = geometriaEfectiva(
      padres,
      new Map<string, CambioPadre>([["P", { geometria: null, redisolverCon: [cuadrado("A", 0, 0)] }]]),
    );
    expect(r.map((f) => f.properties.clave)).toEqual(["Q"]);
  });
  it("añade los extras al final", () => {
    const extra = cuadrado("VIR:v1", 0, 0);
    const r = geometriaEfectiva(padres, new Map(), [extra]);
    expect(r).toHaveLength(3);
    expect(r[2]).toBe(extra);
  });
});
