import { describe, it, expect } from "vitest";
import { adyacencia } from "@/lib/core/coloreadoPolitico";
import type { GeoFeatureCollection } from "@/lib/types";
import {
  codigosDe,
  direccionDeTecla,
  fueraDeVista,
  masCercana,
  ordenTabla,
  puntosDeNavegacion,
  siguienteEnOrden,
  vecinoEnDireccion,
  type GrafoVecindad,
  type Lugar,
} from "@/lib/map/navegacionTeclado";

// El núcleo del modo «Ubicaciones» del mapa (diseño §9.3, punto 2): a dónde lleva cada
// flecha, el orden de Tab y cuándo mover la cámara. Sin MapLibre.

type Anillo = Array<[number, number]>;
const cuadrado = (x: number, y: number, lado = 1): Anillo => [
  [x, y], [x + lado, y], [x + lado, y + lado], [x, y + lado], [x, y],
];
const feature = (codigo: string, geometry: GeoJSON.Geometry) => ({
  type: "Feature" as const,
  id: codigo,
  properties: { clave: codigo, nombre: codigo },
  geometry,
});
const coleccion = (features: ReturnType<typeof feature>[]) =>
  ({ type: "FeatureCollection", features }) as GeoFeatureCollection;

/**
 * Rejilla 3 × 3 de casillas de 1° junto al ecuador (ahí Mercator apenas deforma):
 *
 *     02 12 22      (norte)
 *     01 11 21
 *     00 10 20      (sur)
 *
 * El código es «columna fila».
 */
function rejilla(): GeoFeatureCollection {
  const fs = [];
  for (let col = 0; col < 3; col++) {
    for (let fila = 0; fila < 3; fila++) {
      fs.push(feature(`${col}${fila}`, { type: "Polygon", coordinates: [cuadrado(col, fila)] }));
    }
  }
  return coleccion(fs);
}

describe("puntosDeNavegacion", () => {
  it("un punto por ubicación, dentro de ella", () => {
    const puntos = puntosDeNavegacion(rejilla());
    expect(puntos.size).toBe(9);
    const [x, y] = puntos.get("11")!;
    expect(x).toBeGreaterThan(1);
    expect(x).toBeLessThan(2);
    expect(y).toBeGreaterThan(1);
    expect(y).toBeLessThan(2);
  });

  it("un archipiélago se navega por su parte mayor, y dos features del mismo código cuentan juntas", () => {
    const fc = coleccion([
      // Islote al oeste y la isla grande al este: el punto, en la grande.
      feature("A", {
        type: "MultiPolygon",
        coordinates: [[cuadrado(0, 0, 0.1)], [cuadrado(10, 0, 4)]],
      }),
      // La misma ubicación en dos features: manda la parte mayor de TODAS.
      feature("B", { type: "Polygon", coordinates: [cuadrado(-20, 0, 0.5)] }),
      feature("B", { type: "Polygon", coordinates: [cuadrado(-30, 0, 3)] }),
      // Sin geometría de área: no se puede ir a ella.
      feature("C", { type: "Point", coordinates: [5, 5] }),
    ]);
    const puntos = puntosDeNavegacion(fc);
    expect(puntos.get("A")![0]).toBeGreaterThan(10);
    expect(puntos.get("B")![0]).toBeLessThan(-27);
    expect(puntos.has("C")).toBe(false);
    expect(codigosDe(fc)).toEqual(["A", "B", "C"]);
  });
});

describe("vecinoEnDireccion", () => {
  const fc = rejilla();
  const puntos = puntosDeNavegacion(fc);
  const grafo = adyacencia(fc);

  it("rejilla 3 × 3: cada flecha lleva a la casilla de al lado", () => {
    expect(grafo.degradado).toBe(false);
    expect(vecinoEnDireccion("11", "derecha", puntos, grafo)).toBe("21");
    expect(vecinoEnDireccion("11", "izquierda", puntos, grafo)).toBe("01");
    expect(vecinoEnDireccion("11", "arriba", puntos, grafo)).toBe("12");
    expect(vecinoEnDireccion("11", "abajo", puntos, grafo)).toBe("10");
    expect(vecinoEnDireccion("00", "arriba", puntos, grafo)).toBe("01");
    expect(vecinoEnDireccion("00", "derecha", puntos, grafo)).toBe("10");
  });

  it("en el borde no hay a dónde ir", () => {
    expect(vecinoEnDireccion("00", "izquierda", puntos, grafo)).toBeNull();
    expect(vecinoEnDireccion("00", "abajo", puntos, grafo)).toBeNull();
    expect(vecinoEnDireccion("22", "arriba", puntos, grafo)).toBeNull();
    expect(vecinoEnDireccion("22", "derecha", puntos, grafo)).toBeNull();
  });

  it("sin origen conocido, nada", () => {
    expect(vecinoEnDireccion("99", "derecha", puntos, grafo)).toBeNull();
  });

  // Puntos sueltos (sin geometría) para medir el cono y los desempates.
  const P = (pares: Record<string, Lugar>) => new Map(Object.entries(pares));

  it("cono de ±45°: el borde entra, lo que queda fuera no", () => {
    const puntos = P({ O: [0, 0], diagonal: [1, 1], fuera: [0.5, 1] });
    // `diagonal` a 45° justos entra; `fuera` (a ~63°) no, aunque esté más cerca.
    expect(vecinoEnDireccion("O", "derecha", puntos)).toBe("diagonal");
    expect(vecinoEnDireccion("O", "izquierda", puntos)).toBeNull();
    expect(vecinoEnDireccion("O", "arriba", puntos)).toBe("fuera");
  });

  it("empates: a igual distancia la mejor alineada, y si no el código menor", () => {
    // Las dos a distancia 1: gana la que está justo a la derecha.
    expect(vecinoEnDireccion("O", "derecha", P({ O: [0, 0], recta: [1, 0], sesgada: [0.8, 0.6] }))).toBe("recta");
    // Simétricas respecto a la dirección: el código menor, siempre el mismo.
    expect(vecinoEnDireccion("O", "derecha", P({ O: [0, 0], b: [1, 1], a: [1, -1] }))).toBe("a");
    expect(vecinoEnDireccion("O", "derecha", P({ O: [0, 0], a: [1, 1], b: [1, -1] }))).toBe("a");
  });

  it("primero las adyacentes en el cono; si no hay ninguna, la más cercana de todas", () => {
    const puntos = P({ O: [0, 0], cerca: [1, 0], vecina: [3, 0], oeste: [-1, 0] });
    const codigos = ["O", "cerca", "oeste", "vecina"];
    const i = (c: string) => codigos.indexOf(c);
    // `vecina` toca a O; `cerca` está más cerca pero no la toca.
    const g: GrafoVecindad = { codigos, vecinos: [[i("vecina"), i("oeste")], [], [i("O")], [i("O")]], degradado: false };
    expect(vecinoEnDireccion("O", "derecha", puntos, g)).toBe("vecina");
    expect(vecinoEnDireccion("O", "izquierda", puntos, g)).toBe("oeste");
    // Sin adyacentes en el cono (una isla): la más cercana en el cono.
    const isla: GrafoVecindad = { codigos, vecinos: [[], [], [], []], degradado: false };
    expect(vecinoEnDireccion("O", "derecha", puntos, isla)).toBe("cerca");
  });

  it("con el grafo degradado solo cuentan los puntos", () => {
    const puntos = P({ O: [0, 0], cerca: [1, 0], vecina: [3, 0] });
    const codigos = ["O", "cerca", "vecina"];
    const g: GrafoVecindad = { codigos, vecinos: [[2], [], [0]], degradado: false };
    expect(vecinoEnDireccion("O", "derecha", puntos, g)).toBe("vecina");
    expect(vecinoEnDireccion("O", "derecha", puntos, { ...g, degradado: true })).toBe("cerca");
    // Y una colección real por encima del tope de vértices sale degradada sin vecinos.
    const degradada = adyacencia(fc, { maxVertices: 1 });
    expect(degradada.degradado).toBe(true);
    expect(vecinoEnDireccion("11", "derecha", puntosDeNavegacion(fc), degradada)).toBe("21");
    expect(vecinoEnDireccion("00", "arriba", puntosDeNavegacion(fc), degradada)).toBe("01");
  });

  it("con el mapa girado, «arriba» es lo que queda arriba en pantalla", () => {
    // Rumbo 90: el este queda arriba.
    expect(vecinoEnDireccion("11", "arriba", puntos, grafo, 90)).toBe("21");
    expect(vecinoEnDireccion("11", "derecha", puntos, grafo, 90)).toBe("10");
  });

  it("las direcciones se miden en Mercator, como se ven", () => {
    // A 60° N un grado de latitud ocupa el doble que uno de longitud: el punto a (1°, 0,8°)
    // está a más de 45° de la horizontal en el mapa, aunque en grados no lo esté.
    const puntos = P({ O: [0, 60], p: [1, 60.8] });
    expect(vecinoEnDireccion("O", "derecha", puntos)).toBeNull();
    expect(vecinoEnDireccion("O", "arriba", puntos)).toBe("p");
  });
});

describe("masCercana y fueraDeVista", () => {
  it("la ubicación más cercana a un punto", () => {
    const puntos = puntosDeNavegacion(rejilla());
    expect(masCercana([2.9, 0.1], puntos)).toBe("20");
    expect(masCercana([1.5, 1.5], puntos)).toBe("11");
    expect(masCercana([0, 0], new Map())).toBeNull();
  });

  it("fuera de vista = fuera del lienzo menos el margen", () => {
    expect(fueraDeVista({ x: 400, y: 300 }, 800, 600)).toBe(false);
    expect(fueraDeVista({ x: 20, y: 300 }, 800, 600)).toBe(true);
    expect(fueraDeVista({ x: 20, y: 300 }, 800, 600, 0)).toBe(false);
    expect(fueraDeVista({ x: 400, y: 590 }, 800, 600)).toBe(true);
    expect(fueraDeVista({ x: -1, y: 300 }, 800, 600, 0)).toBe(true);
  });
});

describe("el orden de Tab", () => {
  const items = [{ clave: "B" }, { clave: "A" }, { clave: "Z" }, { clave: "C" }];
  const enMapa = ["A", "B", "C", "D"];

  it("sin Tabla abierta, el de las filas (la Tabla sin ordenar); lo pintado sin fila, al final", () => {
    // Z tiene fila pero no está pintada: no se puede ir a ella.
    expect(ordenTabla(items, enMapa)).toEqual(["B", "A", "C", "D"]);
  });

  it("con la Tabla abierta, su orden manda", () => {
    expect(ordenTabla(items, enMapa, ["C", "A", "Z", "A"])).toEqual(["C", "A", "B", "D"]);
  });

  it("siguiente y anterior, sin dar la vuelta en los extremos", () => {
    const orden = ["B", "A", "C"];
    expect(siguienteEnOrden(orden, "B", 1)).toBe("A");
    expect(siguienteEnOrden(orden, "A", -1)).toBe("B");
    expect(siguienteEnOrden(orden, "C", 1)).toBeNull();
    expect(siguienteEnOrden(orden, "B", -1)).toBeNull();
    // Sin ubicación (o una que ya no está), se empieza por un extremo.
    expect(siguienteEnOrden(orden, null, 1)).toBe("B");
    expect(siguienteEnOrden(orden, "X", -1)).toBe("C");
    expect(siguienteEnOrden([], null, 1)).toBeNull();
  });
});

describe("direccionDeTecla", () => {
  it("solo las flechas", () => {
    expect(direccionDeTecla("ArrowUp")).toBe("arriba");
    expect(direccionDeTecla("ArrowDown")).toBe("abajo");
    expect(direccionDeTecla("ArrowLeft")).toBe("izquierda");
    expect(direccionDeTecla("ArrowRight")).toBe("derecha");
    expect(direccionDeTecla("Enter")).toBeNull();
  });
});
