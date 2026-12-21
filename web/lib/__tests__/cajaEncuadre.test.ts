// La caja de encuadre del mapa (`lib/core/cajaEncuadre.ts`, fase 3, C11b): la de lo que pinta, y a
// través del antimeridiano cuando la geometría lo cruza (EE. UU., Rusia, Fiyi, Nueva Zelanda).

import { describe, expect, it } from "vitest";
import { cajaDeEncuadre, cruzaElAntimeridiano } from "@/lib/core/cajaEncuadre";

type Anillo = [number, number][];
const rect = (o: number, s: number, e: number, n: number): Anillo => [[o, s], [e, s], [e, n], [o, n], [o, s]];
const poligono = (...anillos: Anillo[]) => ({ type: "Polygon" as const, coordinates: anillos });
const multi = (...piezas: Anillo[]) => ({ type: "MultiPolygon" as const, coordinates: piezas.map((a) => [a]) });
const fc = (...geometrias: GeoJSON.Geometry[]) => ({ features: geometrias.map((geometry) => ({ geometry })) });

describe("la caja de lo que pinta", () => {
  it("España: el mínimo y el máximo, como siempre", () => {
    const espana = fc(multi(rect(-9.3, 36, 3.3, 43.8), rect(-18.2, 27.6, -13.4, 29.4)), poligono(rect(1.2, 38.6, 4.3, 40.1)));
    expect(cajaDeEncuadre(espana)).toEqual([[-18.2, 27.6], [4.3, 43.8]]);
  });

  it("Francia con ultramar: la de siempre (no cruza el antimeridiano aunque ocupe medio mundo)", () => {
    // La metrópoli, la Guayana (−54) y la Reunión (55): 109° de ancho, menos de 180.
    const francia = fc(multi(rect(-5, 42, 8, 51), rect(-54.6, 2.1, -51.6, 5.8), rect(55.2, -21.4, 55.8, -20.9)));
    expect(cajaDeEncuadre(francia)).toEqual([[-54.6, -21.4], [55.8, 51]]);
  });

  it("el mundo entero no se estrecha: la portada se encuadra como siempre", () => {
    const mundo = fc(multi(rect(-180, -85, -30, 83), rect(-25, 35, 180, 80), rect(-10, -35, 52, 37), rect(112, -44, 180, -10)));
    expect(cajaDeEncuadre(mundo)).toEqual([[-180, -85], [180, 83]]);
  });

  it("sin coordenadas, nada", () => {
    expect(cajaDeEncuadre(fc())).toBeNull();
    expect(cajaDeEncuadre({ features: [{ geometry: null }] })).toBeNull();
  });

  it("recorre también una GeometryCollection", () => {
    const g: GeoJSON.Geometry = { type: "GeometryCollection", geometries: [poligono(rect(0, 0, 1, 1)), poligono(rect(2, 2, 3, 3))] };
    expect(cajaDeEncuadre(fc(g))).toEqual([[0, 0], [3, 3]]);
  });
});

describe("a través del antimeridiano", () => {
  it("EE. UU.: las Aleutianas al otro lado no lo centran en Mali; el este pasa de 180", () => {
    const eeuu = fc(
      multi(rect(-124.7, 24.5, -66.9, 49.4), rect(-179.2, 51.2, -129.9, 71.4), rect(-160.2, 18.9, -154.8, 22.2)),
      poligono(rect(172.4, 52.4, 179.8, 53.1)),
    );
    const caja = cajaDeEncuadre(eeuu)!;
    expect(caja).toEqual([[172.4, 18.9], [293.1, 71.4]]);
    // El centro, en el Pacífico norte frente a Canadá (−126°), no en el meridiano 0.
    const centro = (caja[0][0] + caja[1][0]) / 2 - 360;
    expect(centro).toBeCloseTo(-127.25, 2);
  });

  it("Rusia: Chukotka en −169…−180 y el resto hasta 180", () => {
    const rusia = fc(multi(rect(19.6, 41.2, 180, 81.9), rect(-180, 64.3, -169, 71.6)));
    expect(cajaDeEncuadre(rusia)).toEqual([[19.6, 41.2], [191, 81.9]]);
  });

  it("Fiyi y Nueva Zelanda (las Chatham): unos pocos grados, no la vuelta entera", () => {
    const fiyi = fc(multi(rect(177.2, -19.2, 180, -16), rect(-180, -17.1, -178.2, -16.0)));
    expect(cajaDeEncuadre(fiyi)).toEqual([[177.2, -19.2], [181.8, -16]]);
    const nz = fc(multi(rect(166.4, -47.3, 178.6, -34.4), rect(-176.9, -44.4, -176.2, -43.7)));
    expect(cajaDeEncuadre(nz)).toEqual([[166.4, -47.3], [183.8, -34.4]]);
  });

  it("el umbral es la media vuelta, ni un grado más: una caja de 182° que desplazada mide 179° cruza", () => {
    // Una pieza en −100…−99 y otra en 82: la normal mide 182°; desplazada (260…261 y 82), 179°.
    const justo = fc(multi(rect(-100, 0, -99, 1), rect(82, 0, 82.000001, 1)));
    const caja = cajaDeEncuadre(justo)!;
    expect(caja[1][0] - caja[0][0]).toBeCloseTo(179, 6);
    expect(caja[1][0]).toBeGreaterThan(180);
  });

  it("y la desplazada no puede pasar de media vuelta: 300° normales y 181° desplazados se quedan como están", () => {
    // −150…−149 y 30…150: la normal mide 300°; desplazada (210…211 y 30…150), 181°.
    const ancha = fc(multi(rect(-150, 0, -149, 1), rect(30, 0, 150, 1)));
    expect(cajaDeEncuadre(ancha)).toEqual([[-150, 0], [150, 1]]);
  });

  it("un país ancho que no cruza no se desplaza: Canadá; Chile con la isla de Pascua", () => {
    const canada = fc(multi(rect(-141, 41.7, -52.6, 83.1), rect(-60, 43.4, -59.7, 44)));
    expect(cajaDeEncuadre(canada)).toEqual([[-141, 41.7], [-52.6, 83.1]]);
    const chile = fc(multi(rect(-75.6, -55.9, -66.4, -17.5), rect(-109.5, -27.2, -109.2, -27.0), rect(-80.8, -33.8, -78.8, -33.6)));
    expect(cajaDeEncuadre(chile)).toEqual([[-109.5, -55.9], [-66.4, -17.5]]);
  });

  it("Kiribati, de 169° E a 150° W: cruza", () => {
    const kiribati = fc(multi(rect(169, -11, 180, 4), rect(-180, -11, -150, 4)));
    expect(cajaDeEncuadre(kiribati)).toEqual([[169, -11], [210, 4]]);
  });

  it("solo si la normal pasa de media vuelta y la desplazada no", () => {
    expect(cruzaElAntimeridiano(359, 120)).toBe(true);
    expect(cruzaElAntimeridiano(359, 180)).toBe(true);
    expect(cruzaElAntimeridiano(182, 179)).toBe(true);
    expect(cruzaElAntimeridiano(180, 10)).toBe(false);
    expect(cruzaElAntimeridiano(300, 181)).toBe(false);
    expect(cruzaElAntimeridiano(170, 20)).toBe(false);
    expect(cruzaElAntimeridiano(360, 360)).toBe(false);
    // El mundo con pocos vértices cerca de Greenwich: la desplazada sale algo más estrecha, pero no se
    // centra en el Pacífico.
    expect(cruzaElAntimeridiano(360, 298)).toBe(false);
  });
});
