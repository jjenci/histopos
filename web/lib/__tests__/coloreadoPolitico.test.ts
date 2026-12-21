import { describe, it, expect } from "vitest";
import {
  PALETA_POLITICA,
  adyacencia,
  colorearGrafo,
  colorearUnidades,
  coloreadoPolitico,
  hashCodigo,
  puntoRotulo,
  semillaDe,
  unidadPolitica,
} from "@/lib/core/coloreadoPolitico";
import { COLORES_PAIS } from "@/lib/core/coloresPais";
import {
  PALETA_POLITICA_OSCURA,
  UMBRAL_VECINOS,
  colorDependencia,
  colorEnTema,
  deltaEOk,
} from "@/lib/core/paletaPolitica";
import { oklchDe } from "@/lib/map/rampas";
import type { TemaMapa } from "@/lib/map/tokensMapa";
import { coloresMatchExpression, NO_DATA } from "@/lib/colors";
import type { GeoFeatureCollection } from "@/lib/types";
import reales from "./fixtures/paisesReales.json";
import { conBd } from "./_soberaniaBd";

type GeoFeature = GeoFeatureCollection["features"][number];
type Anillo = Array<[number, number]>;

const poligono = (codigo: string, ...anillos: Anillo[]): GeoFeature => ({
  type: "Feature",
  id: codigo,
  properties: { clave: codigo, nombre: `Nombre ${codigo}` },
  geometry: { type: "Polygon", coordinates: anillos },
});

const rect = (x0: number, y0: number, x1: number, y1: number): Anillo => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
  [x0, y0],
];

/** Cuadrado de lado `l` con esquina inferior izquierda en (x, y). */
const cuadrado = (codigo: string, x: number, y: number, l = 1): GeoFeature =>
  poligono(codigo, rect(x, y, x + l, y + l));

/** La colección como la sirve el servidor desde la 189: cada feature con su `soberano` y su `paisActual`
 *  (`_soberaniaBd`, la foto de la BD), salvo los que ya traiga. */
const fc = (features: GeoFeature[]): GeoFeatureCollection => ({
  type: "FeatureCollection",
  features: features.map((f) => ({ ...f, properties: conBd(f.properties) })),
});

/** Rejilla n×n de cuadrados unidad, con código `c<fila><columna>`. */
const rejilla = (n: number): GeoFeature[] => {
  const out: GeoFeature[] = [];
  for (let f = 0; f < n; f++) for (let c = 0; c < n; c++) out.push(cuadrado(`c${f}${c}`, c, f));
  return out;
};

function sonVecinos(col: GeoFeatureCollection, a: string, b: string, opts?: { celda?: number }): boolean {
  const g = adyacencia(col, opts);
  const i = g.codigos.indexOf(a);
  const j = g.codigos.indexOf(b);
  return g.vecinos[i].includes(j) && g.vecinos[j].includes(i);
}

function colorDe(col: GeoFeatureCollection): Map<string, string> {
  return new Map(coloreadoPolitico(col).colores.map((c) => [c.clave, c.color]));
}

/** Ningún par de vecinos del grafo comparte color. */
function sinChoques(col: GeoFeatureCollection): boolean {
  const g = adyacencia(col);
  const color = colorDe(col);
  return g.vecinos.every((vs, i) =>
    vs.every((j) => color.get(g.codigos[i]) !== color.get(g.codigos[j])),
  );
}

describe("coloreadoPolitico: vecindad", () => {
  it("un lado compartido hace vecinos; estar lejos, no", () => {
    const col = fc(rejilla(3));
    expect(sonVecinos(col, "c00", "c01")).toBe(true);
    expect(sonVecinos(col, "c00", "c10")).toBe(true);
    expect(sonVecinos(col, "c00", "c22")).toBe(false);
    expect(sonVecinos(col, "c00", "c02")).toBe(false);
  });

  it("los vecinos lo son aunque su linde común no comparta ni un vértice", () => {
    // Lo que pasa con países simplificados cada uno por su cuenta: el borde común
    // está muestreado en puntos distintos y no casa exactamente.
    const a = poligono("A", [[0, 0], [1, 0], [1, 0.5], [1, 1], [0, 1], [0, 0]]);
    const b = poligono("B", [[1.004, 0], [2, 0], [2, 1], [1.004, 1], [1.004, 0.3], [1.004, 0.7], [1.004, 0]]);
    expect(sonVecinos(fc([a, b]), "A", "B")).toBe(true);
  });

  it("separados por varias celdas no son vecinos", () => {
    expect(sonVecinos(fc([cuadrado("A", 0, 0), cuadrado("B", 1.3, 0)]), "A", "B")).toBe(false);
  });

  it("un polígono anidado en otro, sin tocarle el borde, es su vecino", () => {
    // Una concesión dentro de un país: polígonos solapados, no un agujero.
    const col = fc([cuadrado("GRANDE", 0, 0, 10), cuadrado("DENTRO", 4, 4, 1)]);
    expect(sonVecinos(col, "GRANDE", "DENTRO")).toBe(true);
    const color = colorDe(col);
    expect(color.get("GRANDE")).not.toBe(color.get("DENTRO"));
  });

  it("varias features con el mismo código son un solo nodo", () => {
    const g = adyacencia(fc([cuadrado("A", 0, 0), cuadrado("A", 5, 5), cuadrado("B", 1, 0)]));
    expect(g.codigos).toEqual(["A", "B"]);
    expect(g.vecinos).toEqual([[1], [0]]);
  });

  it("la celda se adapta a la escala: unidades diminutas y separadas no se funden", () => {
    // Con una celda fija de 0,1° estas dos serían vecinas; son 50 veces su tamaño de lejos.
    const col = fc([cuadrado("A", 0, 0, 0.001), cuadrado("B", 0.05, 0, 0.001)]);
    expect(sonVecinos(col, "A", "B")).toBe(false);
    expect(sonVecinos(col, "A", "B", { celda: 0.1 })).toBe(true);
  });
});

describe("coloreadoPolitico: colores", () => {
  it("ningún par de vecinos comparte color en una rejilla", () => {
    const col = fc(rejilla(6));
    expect(coloreadoPolitico(col).conflictos).toBe(0);
    expect(sinChoques(col)).toBe(true);
  });

  it("una unidad rodeada por nueve vecinas encuentra color con diez", () => {
    // Centro + nueve gajos que lo tocan todos (y se tocan entre contiguos).
    const centro = cuadrado("CENTRO", 0, 0, 9);
    const gajos = Array.from({ length: 9 }, (_, i) => poligono(`G${i}`, rect(i, 9, i + 1, 10)));
    const col = fc([centro, ...gajos]);
    const g = adyacencia(col);
    expect(g.vecinos[g.codigos.indexOf("CENTRO")]).toHaveLength(9);
    expect(coloreadoPolitico(col).conflictos).toBe(0);
    expect(sinChoques(col)).toBe(true);
  });

  it("si los vecinos agotan la paleta, cuenta el conflicto en vez de lanzar", () => {
    // Clique de 11: todos vecinos de todos.
    const n = 11;
    const codigos = Array.from({ length: n }, (_, i) => `n${i}`);
    const vecinos = codigos.map((_, i) => codigos.map((__, j) => j).filter((j) => j !== i));
    const r = colorearGrafo(codigos, vecinos, codigos.map((_, i) => i), 10);
    expect(r.conflictos).toBe(1);
    expect(r.color.every((c) => c >= 0 && c < 10)).toBe(true);
  });

  it("solo usa colores de la paleta, uno por código", () => {
    const col = fc(rejilla(4));
    const r = coloreadoPolitico(col);
    expect(r.colores).toHaveLength(16);
    expect(r.colores.every((c) => PALETA_POLITICA.includes(c.color))).toBe(true);
  });

  it("no depende del orden en que lleguen las features", () => {
    const base = rejilla(5);
    const barajada = [...base].reverse();
    [barajada[3], barajada[11]] = [barajada[11], barajada[3]];
    expect(colorDe(fc(barajada))).toEqual(colorDe(fc(base)));
  });

  it("sin vecinos que lo impidan, el color sale del hash del código", () => {
    const col = fc([cuadrado("P01", 0, 0), cuadrado("P02", 50, 50)]);
    const color = colorDe(col);
    expect(color.get("P01")).toBe(PALETA_POLITICA[hashCodigo("P01") % PALETA_POLITICA.length]);
    expect(color.get("P02")).toBe(PALETA_POLITICA[hashCodigo("P02") % PALETA_POLITICA.length]);
  });

  it("un código conserva su color entre dos mapas distintos (otro año, otra fuente)", () => {
    // Mismo país con otra forma y otros vecinos lejanos: lo que cambia entre 1900 y 1901.
    const hoy = fc([cuadrado("FRA", 0, 0), cuadrado("ESP", 0, -1), cuadrado("BRA", 40, 40)]);
    const antes = fc([cuadrado("FRA", 0, 0, 1.2), cuadrado("ESP", 0, -1), cuadrado("AZT", 80, 10)]);
    expect(colorDe(antes).get("FRA")).toBe(colorDe(hoy).get("FRA"));
    expect(colorDe(antes).get("ESP")).toBe(colorDe(hoy).get("ESP"));
  });

  it("añadir una unidad lejana no mueve el color de las demás", () => {
    const base = rejilla(4);
    const antes = colorDe(fc(base));
    const despues = colorDe(fc([...base, cuadrado("LEJOS", 100, 100)]));
    for (const [codigo, color] of antes) expect(despues.get(codigo)).toBe(color);
  });

  it("produce una expresión `match` de MapLibre que acaba en «sin datos»", () => {
    const expr = coloresMatchExpression(coloreadoPolitico(fc(rejilla(2))).colores) as unknown[];
    expect(expr[0]).toBe("match");
    expect(expr).toHaveLength(2 + 4 * 2 + 1);
    expect(expr[expr.length - 1]).toBe(NO_DATA);
  });
});

describe("coloreadoPolitico: degradado y memoria", () => {
  it("por encima del tope de vértices colorea solo por hash y lo declara", () => {
    const col = fc(rejilla(3));
    const r = coloreadoPolitico(col, { maxVertices: 10 });
    expect(r.degradado).toBe(true);
    for (const c of r.colores) {
      expect(c.color).toBe(PALETA_POLITICA[hashCodigo(c.clave) % PALETA_POLITICA.length]);
    }
    expect(coloreadoPolitico(col).degradado).toBe(false);
  });

  it("la misma colección devuelve el mismo objeto (principal, espejo y leyenda comparten cálculo)", () => {
    const col = fc(rejilla(3));
    expect(coloreadoPolitico(col)).toBe(coloreadoPolitico(col));
  });

  it("una colección vacía no rompe", () => {
    const r = coloreadoPolitico(fc([]));
    expect(r.colores).toEqual([]);
    expect(r.rotulos.features).toEqual([]);
    expect(coloresMatchExpression(r.colores)).toBe(NO_DATA);
  });
});

describe("coloreadoPolitico: rótulos y orden de pintado", () => {
  const dentro = (p: [number, number], x0: number, y0: number, x1: number, y1: number) =>
    p[0] > x0 && p[0] < x1 && p[1] > y0 && p[1] < y1;

  it("el punto de rótulo de un cuadrado es su centro", () => {
    expect(puntoRotulo(cuadrado("A", 0, 0, 2).geometry)).toEqual([1, 1]);
  });

  it("en una forma de C cae dentro de la forma, no en el hueco", () => {
    const c = poligono("C", [[0, 0], [3, 0], [3, 1], [1, 1], [1, 2], [3, 2], [3, 3], [0, 3], [0, 0]]);
    const p = puntoRotulo(c.geometry)!;
    // El hueco de la C es x∈(1,3), y∈(1,2).
    expect(dentro(p, 1, 1, 3, 2)).toBe(false);
    expect(dentro(p, 0, 0, 3, 3)).toBe(true);
  });

  it("con un agujero en el centro cae en el macizo, no en el agujero", () => {
    const rosquilla = poligono("R", rect(0, 0, 9, 9), rect(3, 3, 6, 6));
    const p = puntoRotulo(rosquilla.geometry)!;
    expect(dentro(p, 3, 3, 6, 6)).toBe(false);
    expect(dentro(p, 0, 0, 9, 9)).toBe(true);
  });

  it("en un multipolígono elige la parte mayor", () => {
    const g: GeoJSON.Geometry = {
      type: "MultiPolygon",
      coordinates: [[rect(0, 0, 1, 1)], [rect(10, 10, 15, 15)], [rect(30, 0, 31, 1)]],
    };
    expect(puntoRotulo(g)).toEqual([12.5, 12.5]);
  });

  it("una geometría que no es un polígono no tiene punto de rótulo", () => {
    expect(puntoRotulo({ type: "Point", coordinates: [0, 0] })).toBeNull();
    expect(puntoRotulo(null)).toBeNull();
  });

  it("hay un rótulo por código, con su nombre, aunque tenga varias partes o features", () => {
    const r = coloreadoPolitico(fc([cuadrado("A", 0, 0), cuadrado("A", 5, 5, 3), cuadrado("B", 1, 0)]));
    expect(r.rotulos.features.map((f) => f.properties?.clave)).toEqual(["A", "B"]);
    expect(r.rotulos.features[0].properties?.nombre).toBe("Nombre A");
    // El de A va en su parte mayor (el cuadrado de lado 3).
    expect(r.rotulos.features[0].geometry.coordinates).toEqual([6.5, 6.5]);
  });

  it("el orden de pintado va de mayor a menor área: lo pequeño queda encima", () => {
    const r = coloreadoPolitico(fc([cuadrado("DENTRO", 4, 4, 1), cuadrado("GRANDE", 0, 0, 10), cuadrado("MEDIO", 20, 0, 3)]));
    expect(new Map(r.ordenPintado)).toEqual(new Map([["GRANDE", 0], ["MEDIO", 1], ["DENTRO", 2]]));
    const orden = new Map(r.rotulos.features.map((f) => [f.properties?.clave, f.properties?.orden]));
    expect(orden.get("GRANDE")).toBe(0);
    expect(orden.get("DENTRO")).toBe(2);
  });
});


describe("coloreadoPolitico: por soberano", () => {
  /** Un cuadrado que dependía de `principal` (la propiedad que sirve el mapa histórico). */
  const dependiente = (codigo: string, principal: string, x: number, y: number, l = 1): GeoFeature => {
    const f = cuadrado(codigo, x, y, l);
    return { ...f, properties: { ...f.properties, principal } };
  };
  const propio = (codigo: string) => PALETA_POLITICA[hashCodigo(codigo) % PALETA_POLITICA.length];

  it("una colonia lleva un color de la familia del de su metrópoli, sin línea propia", () => {
    const r = coloreadoPolitico(fc([cuadrado("M1", 0, 0, 5), dependiente("C1", "M1", 30, 0), dependiente("C2", "M1", 60, 0)]));
    const c = new Map(r.colores.map((x) => [x.clave, x.color]));
    const m = c.get("M1") as string;
    expect(PALETA_POLITICA).toContain(m);
    expect(c.get("C1")).toBe(colorDependencia(m, [], "claro"));
    expect(c.get("C2")).toBe(c.get("C1"));
    expect(c.get("C1")).not.toBe(m);
    expect([...r.dependencias].sort()).toEqual(["C1", "C2"]);
    expect(r).not.toHaveProperty("bordesDependencia");
  });

  it("la colonia no comparte color con un vecino que no es su metrópoli", () => {
    // La metrópoli, lejos; la colonia, pegada a otro país. Se colorean como un solo nodo
    // con la vecindad de los dos, así que el vecino de la colonia no puede tener su color.
    // El vecino PREFIERE el color de la metrópoli: sin fundirlas, nada se lo impediría.
    const vecino = Array.from({ length: 200 }, (_, i) => `V${i}`).find((v) => propio(v) === propio("M1"));
    expect(vecino).toBeDefined();
    const c = colorDe(fc([cuadrado("M1", 0, 0, 5), dependiente("C1", "M1", 30, 0), cuadrado(vecino as string, 31, 0)]));
    expect(c.get(vecino as string)).not.toBe(c.get("M1"));
    expect(deltaEOk(c.get(vecino as string)!, c.get("C1")!)).toBeGreaterThanOrEqual(UMBRAL_VECINOS);
  });

  it("un principal que no está en el mapa no presta color", () => {
    const r = coloreadoPolitico(fc([dependiente("C1", "M1", 0, 0), cuadrado("X1", 10, 0)]));
    expect(r.dependencias).toEqual([]);
    expect(r.colores.find((x) => x.clave === "C1")?.color).toBe(propio("C1"));
  });

  it("sube la cadena si el principal dibujado depende a su vez de otro", () => {
    const r = coloreadoPolitico(
      fc([cuadrado("M1", 0, 0, 5), dependiente("RAJ", "M1", 20, 0, 4), dependiente("HYD", "RAJ", 40, 0)]),
    );
    const c = new Map(r.colores.map((x) => [x.clave, x.color]));
    const familia = colorDependencia(c.get("M1") as string, [], "claro");
    expect(c.get("HYD")).toBe(familia);
    expect(c.get("RAJ")).toBe(familia);
  });

  it("un ciclo de dependencias no hereda nada ni deja a nadie sin color", () => {
    const r = coloreadoPolitico(fc([dependiente("A", "B", 0, 0), dependiente("B", "A", 1, 0)]));
    expect(r.dependencias).toEqual([]);
    const c = new Map(r.colores.map((x) => [x.clave, x.color]));
    expect(PALETA_POLITICA).toContain(c.get("A"));
    expect(c.get("A")).not.toBe(c.get("B"));
  });

  it("se puede apagar: cada unidad vuelve a su propio color", () => {
    const r = coloreadoPolitico(fc([cuadrado("M1", 0, 0, 5), dependiente("C1", "M1", 30, 0)]), {
      porSoberano: false,
    });
    expect(r.dependencias).toEqual([]);
    expect(r.colores.find((x) => x.clave === "C1")?.color).toBe(propio("C1"));
  });

  for (const tema of ["claro", "oscuro"] as TemaMapa[]) {
    it(`una colonia que linda con su metrópoli se distingue de ella y es de su familia (${tema})`, () => {
      // España y, pegada, una colonia suya: sin línea discontinua, la separan la frontera
      // normal y la diferencia de color.
      const r = coloreadoPolitico(fc([cuadrado("ESP", 0, 0, 5), dependiente("entidad:id:9", "ESP", 5, 0)]), { tema });
      const c = new Map(r.colores.map((x) => [x.clave, x.color]));
      const esp = c.get("ESP") as string;
      const col = c.get("entidad:id:9") as string;
      expect(esp).toBe(colorEnTema(COLORES_PAIS.ESP, tema));
      expect(deltaEOk(esp, col)).toBeGreaterThanOrEqual(UMBRAL_VECINOS);
      const [, , he] = oklchDe(esp)!;
      const [, , hc] = oklchDe(col)!;
      expect(Math.abs(he - hc)).toBeLessThan(10);
      expect(r.dependencias).toEqual(["entidad:id:9"]);
    });

    it(`dos colonias contiguas de la misma metrópoli no salen iguales (${tema})`, () => {
      const r = coloreadoPolitico(
        fc([cuadrado("FRA", 0, 0, 5), dependiente("K1", "FRA", 20, 0, 2), dependiente("K2", "FRA", 22, 0)]),
        { tema },
      );
      const c = new Map(r.colores.map((x) => [x.clave, x.color]));
      expect(deltaEOk(c.get("K1")!, c.get("K2")!)).toBeGreaterThanOrEqual(UMBRAL_VECINOS);
      for (const k of ["K1", "K2"]) expect(deltaEOk(c.get(k)!, c.get("FRA")!)).toBeGreaterThanOrEqual(UMBRAL_VECINOS);
    });
  }

  it("un territorio de hoy (Groenlandia) es dependencia de su soberano si está en el mapa", () => {
    const r = coloreadoPolitico(fc([cuadrado("DNK", 0, 0, 2), cuadrado("GRL", 10, 0, 8)]));
    const c = new Map(r.colores.map((x) => [x.clave, x.color]));
    expect(r.dependencias).toEqual(["GRL"]);
    expect(c.get("DNK")).toBe(COLORES_PAIS.DNK);
    expect(c.get("GRL")).toBe(colorDependencia(COLORES_PAIS.DNK, [], "claro"));
    // Sin Dinamarca en el mapa, sigue siendo de su familia, sin ser dependencia de nadie.
    const solo = coloreadoPolitico(fc([cuadrado("GRL", 10, 0, 8)]));
    expect(solo.dependencias).toEqual([]);
    expect(solo.colores[0].color).toBe(colorDependencia(COLORES_PAIS.DNK, [], "claro"));
  });

  /** Una feature nombrada por su clave (`id:N`, C3) con su ISO-3 para mostrar. */
  const porClave = (clave: string, a3: string | null, x: number, y: number, l = 1, extra: Record<string, unknown> = {}): GeoFeature => {
    const f = cuadrado(clave, x, y, l);
    return { ...f, properties: { ...f.properties, ...(a3 ? { codigo: a3, esquema: "iso_3166_1_alpha3" } : {}), ...extra } };
  };

  it("con los países por su clave, un territorio de hoy encuentra a su soberano por su país (C3)", () => {
    // Groenlandia dice su soberano por ISO-3 (`DNK`) y Dinamarca se nombra por su clave: solo el
    // respaldo por país de hoy (`porAtlas`) los une.
    for (const tema of ["claro", "oscuro"] as TemaMapa[]) {
      const r = coloreadoPolitico(fc([porClave("id:281554", "DNK", 0, 0, 2), porClave("id:281600", "GRL", 10, 0, 8)]), { tema });
      const c = new Map(r.colores.map((x) => [x.clave, x.color]));
      expect(r.dependencias).toEqual(["id:281600"]);
      expect(c.get("id:281600")).toBe(colorDependencia(c.get("id:281554") as string, [], tema));
    }
  });

  it("soberanía y país de hoy de la BD (fase 6, H11): sin las propiedades no hay atlas por QID ni dependencia; las excepciones a mano, siempre", () => {
    const crudo = (features: GeoFeature[]): GeoFeatureCollection => ({ type: "FeatureCollection", features });
    // Groenlandia sin `soberano` no es dependencia de nadie; el Imperio ruso sin `paisActual`, por grafo.
    const r = coloreadoPolitico(crudo([porClave("id:281554", "DNK", 0, 0, 2), porClave("id:281600", "GRL", 10, 0, 8)]));
    expect(r.dependencias).toEqual([]);
    const ru = coloreadoPolitico(crudo([porClave("id:282703", null, 0, 0, 6, { qid: "Q34266" })]));
    expect(ru.conAtlas).toBe(0);
    // Las Antillas Neerlandesas (sin entidad en la BD) y Kosovo (`XKS`), con la propiedad a null.
    const ant = coloreadoPolitico(fc([porClave("id:1", "NLD", 0, 0, 2), porClave("id:2", "ANT", 10, 0, 1, { soberano: null })]));
    expect(ant.dependencias).toEqual(["id:2"]);
    const kos = coloreadoPolitico(fc([porClave("id:3", "XKS", 0, 0, 1, { paisActual: null })]));
    expect(kos.colores[0].color).toBe(COLORES_PAIS.XKX);
  });

  it("en el mapa histórico, un `principal` por ISO-3 encuentra a la metrópoli que se dibuja sin él (por su QID)", () => {
    // El Imperio ruso no lleva ISO-3 (su QID lo hace Rusia) y una dependencia suya dice su soberano
    // por el ISO-3 de la polity soberana (`RUS`): la encuentra por su país de hoy.
    const rusia = porClave("id:282703", null, 0, 0, 6, { qid: "Q34266" });
    const colonia = porClave("id:9", null, 30, 0, 1, { principal: "RUS" });
    for (const tema of ["claro", "oscuro"] as TemaMapa[]) {
      const r = coloreadoPolitico(fc([rusia, colonia]), { tema });
      const c = new Map(r.colores.map((x) => [x.clave, x.color]));
      expect(r.dependencias).toEqual(["id:9"]);
      expect(c.get("id:9")).toBe(colorDependencia(c.get("id:282703") as string, [], tema));
    }
  });
});

describe("coloreadoPolitico: colores de atlas a nivel país", () => {
  it("cada país lleva su color de atlas (y en oscuro, su variante oscura)", () => {
    const col = fc([cuadrado("ESP", 0, 0, 5), cuadrado("PRT", -2, 0, 2), cuadrado("FRA", 0, 5, 5), cuadrado("JPN", 80, 20, 2)]);
    for (const tema of ["claro", "oscuro"] as TemaMapa[]) {
      const r = coloreadoPolitico(col, { tema });
      const c = new Map(r.colores.map((x) => [x.clave, x.color]));
      for (const a3 of ["ESP", "PRT", "FRA", "JPN"]) expect(c.get(a3), `${tema} ${a3}`).toBe(colorEnTema(COLORES_PAIS[a3], tema));
      expect(r.conAtlas).toBe(4);
      expect(r.conflictos).toBe(0);
    }
  });

  it("un país nombrado por su clave (`id:N`, C3) se colorea igual que con su ISO-3: atlas por su código, grafo por su semilla", () => {
    // Siete países que se tocan en fila, con uno sin color de atlas (`ZZZ`): su color sale del
    // hash de su código para mostrar, no de la clave.
    const isos = ["ESP", "PRT", "FRA", "ZZZ", "AND", "MAR", "ITA"];
    const porIso = fc(isos.map((a3, i) => cuadrado(a3, i * 2, 0, 2)));
    const porClave = fc(
      isos.map((a3, i) => {
        const f = cuadrado(`id:${1000 + i}`, i * 2, 0, 2);
        return { ...f, properties: { ...f.properties, codigo: a3, esquema: "iso_3166_1_alpha3" } };
      }),
    );
    for (const tema of ["claro", "oscuro"] as TemaMapa[]) {
      const a = new Map(coloreadoPolitico(porIso, { tema }).colores.map((x) => [x.clave, x.color]));
      const b = new Map(coloreadoPolitico(porClave, { tema }).colores.map((x) => [x.clave, x.color]));
      isos.forEach((a3, i) => expect(b.get(`id:${1000 + i}`), `${tema} ${a3}`).toBe(a.get(a3)));
      expect(coloreadoPolitico(porClave, { tema }).conAtlas).toBe(6);
    }
  });

  // La decisión del usuario: el mapa político no cambia de colores. Una unidad que pasa a nombrarse
  // por su clave (`id:N`) se colorea con la grafía con que se nombraba antes (`GRAFIA_ANTERIOR`, por
  // el esquema de su código). C4, C2b y C5a la perdieron sin que nadie lo viera (la instantánea del
  // comparador no lleva colores): aquí cae si vuelve a ser la entidad.
  describe("la semilla de una unidad por su clave es su grafía de antes (C2b, C4, C5a, C6a, C7 y C8)", () => {
    const CASOS: Array<{ capa: string; esquema: string; antes: (c: string) => string; codigos: string[] }> = [
      { capa: "comunidades (C5a)", esquema: "ine_ccaa", antes: (c) => `CA:${c}`, codigos: ["01", "02", "07", "09", "13", "17"] },
      { capa: "provincias (C6a)", esquema: "ine_provincia", antes: (c) => c, codigos: ["01", "09", "26", "34", "42", "48"] },
      // Los municipios, su INE de cinco cifras (el de antes de C7: prod-a879f59).
      { capa: "municipios (C7)", esquema: "ine_municipio", antes: (c) => c, codigos: ["09001", "09059", "09109", "01001", "01059", "28079"] },
      // Las secciones, su código INE de diez cifras (el de antes de C8: prod-46bd341).
      {
        capa: "secciones (C8)",
        esquema: "ine_seccion",
        antes: (c) => c,
        codigos: ["0905901001", "0905901002", "0905902001", "0905902002", "2807901001", "2807901002"],
      },
      { capa: "subregiones (C4)", esquema: "un_m49", antes: (c) => `AGG:subregion:${c}`, codigos: ["013", "021", "039", "155", "151", "145"] },
      { capa: "divisiones (C2b)", esquema: "world_admin_area", antes: (c) => `ADM:${c}`, codigos: ["503", "495", "493", "490", "488", "486"] },
    ];
    for (const caso of CASOS) {
      it(`${caso.capa}: los mismos colores que con su código de antes, en los dos temas`, () => {
        // Seis unidades que se tocan en fila: por su código de antes y por su clave con su código.
        const antes = fc(caso.codigos.map((c, i) => cuadrado(caso.antes(c), i * 2, 0, 2)));
        const ahora = fc(
          caso.codigos.map((c, i) => {
            const f = cuadrado(`id:${283000 + i}`, i * 2, 0, 2);
            return { ...f, properties: { ...f.properties, codigo: c, esquema: caso.esquema } };
          }),
        );
        for (const tema of ["claro", "oscuro"] as TemaMapa[]) {
          const a = new Map(coloreadoPolitico(antes, { tema }).colores.map((x) => [x.clave, x.color]));
          const b = new Map(coloreadoPolitico(ahora, { tema }).colores.map((x) => [x.clave, x.color]));
          caso.codigos.forEach((c, i) => expect(b.get(`id:${283000 + i}`), `${tema} ${c}`).toBe(a.get(caso.antes(c))));
        }
        expect(semillaDe({ codigo: caso.codigos[2], esquema: caso.esquema }, "id:283101")).toBe(caso.antes(caso.codigos[2]));
      });
    }

    it("agrupada entre las de otro nivel, la de su código de antes (`CA:07`, `AGG:subregion:039`)", () => {
      expect(semillaDe({ codigo: "07", esquema: "ine_ccaa" }, "AGG:ccaa:id:283077")).toBe("CA:07");
      expect(semillaDe({ codigo: "039", esquema: "un_m49" }, "AGG:subregion:id:281382")).toBe("AGG:subregion:039");
    });

    it("nunca la entidad: sin código, o con un esquema que no se nombraba de otra forma, la de siempre", () => {
      // La Antártida no tiene M49 en la BD: su clave (con su profundidad, la de un nivel servido).
      expect(semillaDe({ codigo: null, esquema: null, profundidad: -1 }, "id:281395")).toBe("id:281395");
      expect(semillaDe({ codigo: "07", esquema: "ine_ccaa" }, "id:283077")).not.toMatch(/id:/);
      expect(semillaDe({ codigo: "09", esquema: "ine_provincia" }, "id:283101")).not.toMatch(/id:/);
      expect(semillaDe({ codigo: "09059", esquema: "ine_municipio" }, "id:283955")).toBe("09059");
      // Una sección por su clave, su código de antes (C8); un código que no es una clave no se toca.
      expect(semillaDe({ codigo: "0905901001", esquema: "ine_seccion" }, "id:298610")).toBe("0905901001");
      expect(semillaDe({ codigo: "0905901001", esquema: "ine_seccion" }, "0905901001")).toBe("0905901001");
      // Un país, por su ISO-3, como en C3.
      expect(semillaDe({ codigo: "ESP", esquema: "iso_3166_1_alpha3" }, "id:281531")).toBe("ESP");
    });
  });

  it("una entidad histórica sin ISO-3 nombrada por su clave conserva el color de grafo de su urn (C3)", () => {
    const urn = (c: string, x: number) => ({ ...cuadrado(c, x, 0, 2), properties: { clave: c, nombre: c, qid: "Q1" } });
    for (const tema of ["claro", "oscuro"] as TemaMapa[]) {
      const antes = coloreadoPolitico(fc([cuadrado("ESP", 0, 0, 2), urn("entidad:id:9", 2), urn("entidad:id:10", 4)]), { tema });
      const ahora = coloreadoPolitico(fc([cuadrado("ESP", 0, 0, 2), urn("id:9", 2), urn("id:10", 4)]), { tema });
      const a = new Map(antes.colores.map((x) => [x.clave, x.color]));
      const b = new Map(ahora.colores.map((x) => [x.clave, x.color]));
      expect(b.get("id:9")).toBe(a.get("entidad:id:9"));
      expect(b.get("id:10")).toBe(a.get("entidad:id:10"));
    }
  });

  it("una entidad histórica que es un país de hoy, por su QID; la que no, por grafo y sin chocar", () => {
    // Otra linda con España (x = 5) y con el Imperio ruso (x = 7).
    const rusia = { ...cuadrado("entidad:id:282703", 7, 0, 6), properties: { clave: "entidad:id:282703", nombre: "Российская империя", qid: "Q34266" } };
    const otra = { ...cuadrado("entidad:id:9", 5, 0, 2), properties: { clave: "entidad:id:9", nombre: "Otra", qid: "Q1" } };
    for (const tema of ["claro", "oscuro"] as TemaMapa[]) {
      const r = coloreadoPolitico(fc([cuadrado("ESP", 0, 0, 5), otra, rusia]), { tema });
      const c = new Map(r.colores.map((x) => [x.clave, x.color]));
      expect(c.get("entidad:id:282703")).toBe(colorEnTema(COLORES_PAIS.RUS, tema));
      const resto = c.get("entidad:id:9") as string;
      expect(PALETA_POLITICA.map((p) => colorEnTema(p, tema))).toContain(resto);
      for (const v of ["ESP", "entidad:id:282703"]) expect(deltaEOk(resto, c.get(v)!)).toBeGreaterThanOrEqual(UMBRAL_VECINOS);
      expect(r.conAtlas).toBe(2);
    }
  });

  it("dos vecinos con el mismo color: el MENOR cambia de claridad, el mayor conserva el suyo", () => {
    // La RDA (DDR → Alemania) junto a la RFA: el mismo gris de partida.
    const base = [cuadrado("DEU", 0, 0, 3), cuadrado("DDR", 3, 0, 2)];
    for (const tema of ["claro", "oscuro"] as TemaMapa[]) {
      const c = new Map(coloreadoPolitico(fc(base), { tema }).colores.map((x) => [x.clave, x.color]));
      const gris = colorEnTema(COLORES_PAIS.DEU, tema);
      expect(c.get("DEU")).toBe(gris);
      expect(deltaEOk(c.get("DDR")!, gris)).toBeGreaterThanOrEqual(UMBRAL_VECINOS);
      expect(oklchDe(c.get("DDR")!)![1]).toBeLessThan(0.02); // sigue gris
      // Determinista y sin depender del orden de las features.
      const otra = new Map(coloreadoPolitico(fc([...base].reverse()), { tema }).colores.map((x) => [x.clave, x.color]));
      expect(otra).toEqual(c);
    }
  });

  it("niveles subnacionales: el coloreado por grafo de siempre, con la paleta oscura en oscuro", () => {
    const col = fc(rejilla(5));
    const g = adyacencia(col);
    const orden = g.codigos.map((_, i) => i);
    const idx = colorearGrafo(g.codigos, g.vecinos, orden, PALETA_POLITICA.length).color;
    const claro = coloreadoPolitico(col);
    const oscuro = coloreadoPolitico(col, { tema: "oscuro" });
    expect(claro.colores.map((c) => c.color)).toEqual(idx.map((i) => PALETA_POLITICA[i]));
    expect(oscuro.colores.map((c) => c.color)).toEqual(idx.map((i) => PALETA_POLITICA_OSCURA[i]));
    expect(claro.conAtlas).toBe(0);
  });

  it("se recuerda por colección y tema: cada tema, su objeto", () => {
    const col = fc([cuadrado("ESP", 0, 0, 5), cuadrado("FRA", 0, 5, 5)]);
    const oscuro = coloreadoPolitico(col, { tema: "oscuro" });
    expect(coloreadoPolitico(col, { tema: "oscuro" })).toBe(oscuro);
    expect(coloreadoPolitico(col)).toBe(coloreadoPolitico(col, { tema: "claro" }));
    expect(coloreadoPolitico(col)).not.toBe(oscuro);
  });
});

describe("coloreadoPolitico: vecinos reales distinguibles", () => {
  type Unidad = [codigo: string, qid: string | null, area: number];
  const GRAFOS = reales.grafos as unknown as Record<string, { unidades: Unidad[]; pares: [number, number][] }>;

  function colorear(nombre: string, tema: TemaMapa) {
    const g = GRAFOS[nombre];
    const unidades = g.unidades.map(([codigo, qid, area]) => unidadPolitica(conBd({ clave: codigo, qid }), area));
    const vecinos = g.unidades.map(() => [] as number[]);
    for (const [i, j] of g.pares) {
      vecinos[i].push(j);
      vecinos[j].push(i);
    }
    const r = colorearUnidades(unidades, vecinos, { tema });
    const color = new Map(g.unidades.map(([codigo], i) => [codigo, r.color[i]]));
    const vecinas = (a: string, b: string) => {
      const i = g.unidades.findIndex(([c]) => c === a);
      const j = g.unidades.findIndex(([c]) => c === b);
      return g.pares.some(([x, y]) => (x === i && y === j) || (x === j && y === i));
    };
    return { r, color, vecinas, g };
  }

  for (const tema of ["claro", "oscuro"] as TemaMapa[]) {
    it(`España–Portugal, Francia–Bélgica, Alemania–Austria y Rusia con sus vecinos (CGAZ, ${tema})`, () => {
      const { color, vecinas } = colorear("geoboundaries_cgaz", tema);
      const casos: Array<[string, string]> = [
        ["ESP", "PRT"],
        ["FRA", "BEL"],
        ["DEU", "AUT"],
        ...["NOR", "FIN", "EST", "LVA", "LTU", "BLR", "UKR", "POL", "GEO", "AZE", "KAZ", "CHN", "MNG", "PRK"].map(
          (v) => ["RUS", v] as [string, string],
        ),
      ];
      for (const [a, b] of casos) {
        expect(vecinas(a, b), `${a}–${b} son vecinos en CGAZ`).toBe(true);
        expect(deltaEOk(color.get(a)!, color.get(b)!), `${a}–${b}`).toBeGreaterThanOrEqual(UMBRAL_VECINOS);
      }
      // Y nadie de esos tuvo que cambiar: cada uno con su color de atlas.
      for (const a3 of ["ESP", "PRT", "FRA", "BEL", "DEU", "AUT", "RUS"]) {
        expect(color.get(a3), a3).toBe(colorEnTema(COLORES_PAIS[a3], tema));
      }
    });

    it(`en todas las fuentes y años, ningún par de vecinos queda por debajo del umbral (${tema})`, () => {
      for (const nombre of Object.keys(GRAFOS)) {
        const { r, g } = colorear(nombre, tema);
        const choques = g.pares
          .filter(([i, j]) => deltaEOk(r.color[i], r.color[j]) < UMBRAL_VECINOS)
          .map(([i, j]) => `${g.unidades[i][0]}–${g.unidades[j][0]}`);
        expect(choques, nombre).toEqual([]);
        expect(r.conflictos, nombre).toBe(0);
      }
    });
  }
});
