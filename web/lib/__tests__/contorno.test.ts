import { describe, it, expect } from "vitest";
import { contornoDeFeatures, contornosDeGrupos, type Punto } from "@/lib/core/contorno";
import type { GeoFeatureCollection } from "@/lib/types";

type GeoFeature = GeoFeatureCollection["features"][number];

/** Cuadrado unidad con esquina inferior izquierda en (x, y). */
const cuadrado = (codigo: string, x: number, y: number): GeoFeature => ({
  type: "Feature",
  id: codigo,
  properties: { clave: codigo, nombre: codigo },
  geometry: {
    type: "Polygon",
    coordinates: [
      [
        [x, y],
        [x + 1, y],
        [x + 1, y + 1],
        [x, y + 1],
        [x, y],
      ],
    ],
  },
});

const fc = (features: GeoFeature[]): GeoFeatureCollection => ({
  type: "FeatureCollection",
  features,
});

/** Segmentos de un camino, normalizados y ordenados, para comparar sin depender del
 *  punto de arranque ni del sentido del recorrido. */
function segmentos(caminos: Punto[][]): string[] {
  const out: string[] = [];
  for (const c of caminos) {
    for (let i = 0; i < c.length - 1; i++) {
      const a = c[i].join(",");
      const b = c[i + 1].join(",");
      out.push(a < b ? `${a}|${b}` : `${b}|${a}`);
    }
  }
  return out.sort();
}

const cerrado = (camino: Punto[]) =>
  camino.length > 3 &&
  camino[0][0] === camino[camino.length - 1][0] &&
  camino[0][1] === camino[camino.length - 1][1];

describe("contornoDeFeatures", () => {
  it("una sola unidad: su propio borde", () => {
    const caminos = contornoDeFeatures([cuadrado("A", 0, 0)]);
    expect(caminos).toHaveLength(1);
    expect(cerrado(caminos[0])).toBe(true);
    expect(segmentos(caminos)).toHaveLength(4);
  });

  it("dos unidades vecinas: un único perímetro SIN la frontera interior", () => {
    // A = [0,1]x[0,1], B = [1,2]x[0,1] → comparten el borde x=1.
    const caminos = contornoDeFeatures([cuadrado("A", 0, 0), cuadrado("B", 1, 0)]);
    expect(caminos).toHaveLength(1);
    expect(cerrado(caminos[0])).toBe(true);
    const segs = segmentos(caminos);
    // 8 segmentos (4+4) menos los 2 del borde compartido = 6.
    expect(segs).toHaveLength(6);
    expect(segs).not.toContain("1,0|1,1");
    // El perímetro exterior sí está entero.
    expect(segs).toContain("0,0|1,0");
    expect(segs).toContain("1,0|2,0");
  });

  it("cuatro unidades en cuadrícula: un anillo exterior, sin cruces interiores", () => {
    const caminos = contornoDeFeatures([
      cuadrado("A", 0, 0),
      cuadrado("B", 1, 0),
      cuadrado("C", 0, 1),
      cuadrado("D", 1, 1),
    ]);
    expect(caminos).toHaveLength(1);
    expect(cerrado(caminos[0])).toBe(true);
    expect(segmentos(caminos)).toHaveLength(8); // 16 bordes − 4 interiores × 2
  });

  it("unidades no contiguas: un camino cerrado por isla", () => {
    const caminos = contornoDeFeatures([cuadrado("A", 0, 0), cuadrado("B", 5, 5)]);
    expect(caminos).toHaveLength(2);
    expect(caminos.every(cerrado)).toBe(true);
  });

  it("un hueco interior (unidad rodeada que no está en el grupo) sale como anillo propio", () => {
    // Anillo 3x3 sin el centro: 8 unidades alrededor de (1,1).
    const alrededor: GeoFeature[] = [];
    for (let x = 0; x < 3; x++) {
      for (let y = 0; y < 3; y++) {
        if (x === 1 && y === 1) continue;
        alrededor.push(cuadrado(`${x}${y}`, x, y));
      }
    }
    const caminos = contornoDeFeatures(alrededor);
    expect(caminos).toHaveLength(2); // borde exterior + borde del hueco
    expect(caminos.every(cerrado)).toBe(true);
    const segs = segmentos(caminos);
    expect(segs).toHaveLength(16); // 12 exteriores + 4 del hueco
  });

  it("MultiPolygon: trata cada polígono como una parte más", () => {
    const multi: GeoFeature = {
      type: "Feature",
      id: "M",
      properties: { clave: "M", nombre: "M" },
      geometry: {
        type: "MultiPolygon",
        coordinates: [
          (cuadrado("a", 0, 0).geometry as GeoJSON.Polygon).coordinates,
          (cuadrado("b", 4, 4).geometry as GeoJSON.Polygon).coordinates,
        ],
      },
    };
    const caminos = contornoDeFeatures([multi]);
    expect(caminos).toHaveLength(2);
  });

  it("geometría no poligonal: sin contorno (no revienta)", () => {
    const punto: GeoFeature = {
      type: "Feature",
      id: "P",
      properties: { clave: "P", nombre: "P" },
      geometry: { type: "Point", coordinates: [0, 0] },
    };
    expect(contornoDeFeatures([punto])).toEqual([]);
  });
});

describe("contornosDeGrupos", () => {
  const geom = fc([cuadrado("A", 0, 0), cuadrado("B", 1, 0), cuadrado("C", 5, 5)]);

  it("una feature MultiLineString por grupo, con su color", () => {
    const out = contornosDeGrupos(geom, [
      { id: "g1", color: "#123456", codigos: ["A", "B"] },
    ]);
    expect(out.features).toHaveLength(1);
    expect(out.features[0].properties).toEqual({ grupoId: "g1", color: "#123456" });
    expect(out.features[0].geometry.type).toBe("MultiLineString");
    const coords = (out.features[0].geometry as GeoJSON.MultiLineString).coordinates;
    expect(coords).toHaveLength(1); // A y B son vecinas → un solo perímetro
  });

  it("solo cuenta los códigos del grupo que están en la geometría pintada", () => {
    const out = contornosDeGrupos(geom, [
      { id: "g1", color: "#123456", codigos: ["A", "ZZ"] },
    ]);
    const coords = (out.features[0].geometry as GeoJSON.MultiLineString).coordinates;
    expect(coords).toHaveLength(1);
    expect(coords[0]).toHaveLength(5); // el cuadrado A y nada más
  });

  it("grupos vacíos o sin miembros visibles no producen feature", () => {
    const out = contornosDeGrupos(geom, [
      { id: "vacio", color: "#000000", codigos: [] },
      { id: "fuera", color: "#000000", codigos: ["XX"] },
      { id: "ok", color: "#000000", codigos: ["C"] },
    ]);
    expect(out.features.map((f) => f.properties?.grupoId)).toEqual(["ok"]);
  });

  it("sin geometría cargada devuelve una colección vacía", () => {
    expect(contornosDeGrupos(null, [{ id: "g", color: "#000", codigos: ["A"] }]).features).toEqual(
      [],
    );
  });
});
