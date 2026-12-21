import { describe, it, expect } from "vitest";
import { multiPoligonoDeFeatures, poligonoDeFeatures } from "@/lib/core/contorno";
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

/** Vértices distintos de un anillo (sin repetir el de cierre), ordenados. */
function vertices(anillo: number[][]): string[] {
  return [...new Set(anillo.map((p) => p.join(",")))].sort();
}

describe("poligonoDeFeatures — el polígono de una ubicación fusionada", () => {
  it("funde dos ubicaciones adyacentes en UN rectángulo, sin la costura interior", () => {
    const mp = poligonoDeFeatures([cuadrado("A", 0, 0), cuadrado("B", 1, 0)]);
    expect(mp).not.toBeNull();
    expect(mp!.type).toBe("MultiPolygon");
    expect(mp!.coordinates).toHaveLength(1); // una sola pieza
    expect(mp!.coordinates[0]).toHaveLength(1); // sin huecos
    // Las esquinas del rectángulo 2×1; los vértices de la costura (1,0)-(1,1) SÍ están
    // en el recorrido, pero el borde entre ellos no: lo que importa es que no haya un
    // segundo polígono ni un anillo interior.
    expect(vertices(mp!.coordinates[0][0])).toEqual(
      expect.arrayContaining(["0,0", "2,0", "2,1", "0,1"]),
    );
  });

  it("deja como HUECO la ubicación que no es miembro pero está rodeada", () => {
    // Anillo 3×3 de cuadrados con el del centro (1,1) fuera de la fusión.
    const miembros: GeoFeature[] = [];
    for (let x = 0; x < 3; x++) {
      for (let y = 0; y < 3; y++) {
        if (x === 1 && y === 1) continue;
        miembros.push(cuadrado(`${x}${y}`, x, y));
      }
    }
    const mp = poligonoDeFeatures(miembros);
    expect(mp).not.toBeNull();
    expect(mp!.coordinates).toHaveLength(1);
    // Exterior + un anillo interior: el agujero del centro.
    expect(mp!.coordinates[0]).toHaveLength(2);
    expect(vertices(mp!.coordinates[0][1])).toEqual(["1,1", "1,2", "2,1", "2,2"]);
  });

  it("dos piezas separadas dan un MultiPolygon de dos polígonos", () => {
    const mp = poligonoDeFeatures([cuadrado("A", 0, 0), cuadrado("B", 10, 10)]);
    expect(mp).not.toBeNull();
    expect(mp!.coordinates).toHaveLength(2);
  });

  it("orienta el exterior antihorario y el hueco horario (RFC 7946)", () => {
    const miembros: GeoFeature[] = [];
    for (let x = 0; x < 3; x++) {
      for (let y = 0; y < 3; y++) {
        if (x === 1 && y === 1) continue;
        miembros.push(cuadrado(`${x}${y}`, x, y));
      }
    }
    const [exterior, hueco] = poligonoDeFeatures(miembros)!.coordinates[0];
    const area = (r: number[][]) => {
      let a = 0;
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        a += (r[j][0] - r[i][0]) * (r[j][1] + r[i][1]);
      }
      return a / 2;
    };
    expect(area(exterior)).toBeLessThan(0); // antihorario
    expect(area(hueco)).toBeGreaterThan(0); // horario
  });

  it("sin features no hay polígono", () => {
    expect(poligonoDeFeatures([])).toBeNull();
  });

  it("la reserva concatena los polígonos de los miembros sin disolver", () => {
    const mp = multiPoligonoDeFeatures([cuadrado("A", 0, 0), cuadrado("B", 1, 0)]);
    expect(mp.coordinates).toHaveLength(2);
  });
});
