import { beforeEach, describe, expect, it } from "vitest";
import type { Map as MapaMapLibre } from "maplibre-gl";
import { CAPA_FONDO_RESERVA, estiloReserva } from "@/lib/map/estilo";
import { OPACIDAD_LINEAS_BASE, esCapaBase, tintarEstiloBase, type CapaEstilo } from "@/lib/map/tinteBase";
import { TOKENS_POR_DEFECTO } from "@/lib/map/tokensMapa";

const CLARO = TOKENS_POR_DEFECTO.claro;
const OSCURO = TOKENS_POR_DEFECTO.oscuro;

type Capa = CapaEstilo & { source?: string; layout?: Record<string, unknown> };

const vector = (id: string, type: string, sourceLayer: string, paint: Record<string, unknown>, layout?: Record<string, unknown>): Capa => ({
  id,
  type,
  source: "openmaptiles",
  "source-layer": sourceLayer,
  paint,
  ...(layout ? { layout } : {}),
});

/** Un Positron sintético: capas reales del estilo publicado (ids, tipos y `paint` copiados de
 *  https://tiles.openfreemap.org/styles/positron), una o dos de cada clase. */
const positron = (): Capa[] => [
  { id: "background", type: "background", paint: { "background-color": "rgb(242,243,240)" } },
  vector("park", "fill", "park", { "fill-color": "rgb(230, 233, 229)" }),
  vector("water", "fill", "water", { "fill-antialias": true, "fill-color": "rgb(194, 200, 202)" }),
  vector("landcover_glacier", "fill", "landcover", {
    "fill-color": "hsl(0,0%,98%)",
    "fill-opacity": ["interpolate", ["linear"], ["zoom"], 0, 1, 8, 0.5],
  }),
  vector("landuse_residential", "fill", "landuse", { "fill-color": "rgb(234, 234, 230)" }),
  vector("waterway", "line", "waterway", { "line-color": "hsl(195,17%,78%)" }),
  vector("building", "fill", "building", {
    "fill-antialias": true,
    "fill-color": "rgb(234, 234, 229)",
    "fill-outline-color": "rgb(219, 219, 218)",
  }),
  vector("highway_minor", "line", "transportation", {
    "line-color": "hsl(0,0%,88%)",
    "line-opacity": 0.9,
    "line-width": ["interpolate", ["exponential", 1.55], ["zoom"], 13, 1.8, 20, 20],
  }),
  vector("highway_motorway_inner", "line", "transportation", {
    "line-color": ["interpolate", ["linear"], ["zoom"], 5.8, "hsla(0,0%,85%,0.53)", 6, "#fff"],
    "line-width": ["interpolate", ["exponential", 1.4], ["zoom"], 4, 2, 6, 1.3, 20, 30],
  }),
  vector("boundary_2", "line", "boundary", {
    "line-color": "hsl(0,0%,70%)",
    "line-opacity": ["interpolate", ["linear"], ["zoom"], 0, 0.4, 4, 1],
  }),
  vector("water_name_point_label", "symbol", "water_name", {
    "text-color": "#495e91",
    "text-halo-color": "rgba(255,255,255,0.7)",
    "text-halo-width": 1.5,
  }),
  vector("highway-shield-non-us", "symbol", "transportation_name", {}, {
    "icon-image": ["concat", "road_", ["get", "ref_length"]],
    "text-field": ["to-string", ["get", "ref"]],
  }),
  vector("label_city", "symbol", "place", {
    "text-color": "#000",
    "text-halo-blur": 1,
    "text-halo-color": "#fff",
    "text-halo-width": 1,
  }),
];

/** Las capas que pone la app (GeoJSON, sin `source-layer`), con sus prefijos reales. */
const propias = (): Capa[] => [
  { id: "world-paises-fill", type: "fill", source: "world-paises", paint: { "fill-color": "#dde2e8", "fill-opacity": 0.35 } },
  { id: "world-paises-line", type: "line", source: "world-paises", paint: { "line-color": "#151c28" } },
  { id: "world-paises-label", type: "symbol", source: "world-paises", paint: { "text-color": "#4f5967" } },
  { id: "ambitos-fill", type: "fill", source: "ambitos", paint: { "fill-color": "rgba(0,0,0,0)" } },
  { id: "group-fill-g1", type: "fill", source: "ambitos", paint: { "fill-color": "#2a78d6" } },
  { id: "ambitos-line", type: "line", source: "ambitos", paint: { "line-color": "#151c28", "line-opacity": 0.55 } },
  { id: "grupo-contornos-line", type: "line", source: "grupo-contornos", paint: { "line-color": ["get", "color"] } },
  { id: "padres-line", type: "line", source: "padres", paint: { "line-color": "#151c28" } },
  { id: "ambitos-rotulo", type: "symbol", source: "ambitos-rotulos", paint: { "text-color": "#151c28" } },
  { id: "asentamientos-circle", type: "circle", source: "asentamientos", paint: { "circle-color": ["get", "color"] } },
  // Una capa propia que aún no existe (un PR futuro): GeoJSON, sin prefijo conocido.
  { id: "capa-nueva-de-la-app", type: "line", source: "otra", paint: { "line-color": "#123456" } },
];

/** Un MapLibre de pega: guarda `paint` y, como el de verdad, `undefined` devuelve la propiedad
 *  a su valor por defecto (la quita del `paint`). Lleva la cuenta de las escrituras. */
class MapaFalso {
  capas: Capa[];
  escrituras = 0;
  constructor(capas: Capa[]) {
    this.capas = capas;
  }
  getStyle() {
    return { layers: this.capas };
  }
  getLayer(id: string) {
    return this.capas.find((c) => c.id === id);
  }
  getPaintProperty(id: string, prop: string) {
    return this.getLayer(id)?.paint?.[prop];
  }
  setPaintProperty(id: string, prop: string, valor: unknown) {
    const capa = this.getLayer(id);
    if (!capa) throw new Error(`setPaintProperty sin capa: ${id}`);
    const paint = { ...capa.paint };
    if (valor === undefined || valor === null) delete paint[prop];
    else paint[prop] = valor;
    capa.paint = paint;
    this.escrituras++;
  }
  /** Copia profunda de todos los `paint`, para comparar antes y después. */
  foto() {
    return JSON.parse(JSON.stringify(this.capas.map((c) => [c.id, c.paint ?? {}])));
  }
}

const mapaCon = (capas: Capa[]) => new MapaFalso(capas);
const tinta = (m: MapaFalso, t = OSCURO) => tintarEstiloBase(m as unknown as MapaMapLibre, t);
const pinta = (m: MapaFalso, id: string, prop: string) => m.getPaintProperty(id, prop);

describe("esCapaBase: lista positiva por estructura", () => {
  it("el fondo y las capas de teselas vectoriales son del mapa base", () => {
    for (const capa of positron()) expect(esCapaBase(capa), capa.id).toBe(true);
  });

  it("nada de lo que pone la app: GeoJSON sin `source-layer`, con o sin prefijo conocido", () => {
    for (const capa of propias()) expect(esCapaBase(capa), capa.id).toBe(false);
  });

  it("los prefijos propios mandan aunque la capa fuera de teselas vectoriales", () => {
    for (const id of ["ambitos-x", "world-x", "group-line-x", "grupo-x", "padres-x", "asentamientos-x"]) {
      expect(esCapaBase({ id, type: "line", "source-layer": "propia" }), id).toBe(false);
    }
  });
});

describe("tintarEstiloBase en oscuro: cada tipo recibe su color", () => {
  let m: MapaFalso;
  beforeEach(() => {
    m = mapaCon(positron());
    tinta(m);
  });

  it("la tierra en --map-fuera y el mar en --map-fondo, como §4.2", () => {
    expect(pinta(m, "background", "background-color")).toBe(OSCURO.fuera);
    expect(pinta(m, "water", "fill-color")).toBe(OSCURO.fondo);
    expect(pinta(m, "waterway", "line-color")).toBe(OSCURO.fondo);
    expect(OSCURO.fondo).not.toBe(OSCURO.fuera);
  });

  it("landcover, landuse, parques y edificios en --map-fuera, sin tocar su opacidad", () => {
    for (const id of ["park", "landcover_glacier", "landuse_residential", "building"]) {
      expect(pinta(m, id, "fill-color"), id).toBe(OSCURO.fuera);
    }
    expect(pinta(m, "landcover_glacier", "fill-opacity")).toEqual(["interpolate", ["linear"], ["zoom"], 0, 1, 8, 0.5]);
    expect(pinta(m, "building", "fill-outline-color")).toBe(OSCURO.border);
    expect(pinta(m, "building", "fill-antialias")).toBe(true);
  });

  it("carreteras y límites en --border a 0,5, con su grosor de siempre", () => {
    for (const id of ["highway_minor", "highway_motorway_inner", "boundary_2"]) {
      expect(pinta(m, id, "line-color"), id).toBe(OSCURO.border);
      expect(pinta(m, id, "line-opacity"), id).toBe(OPACIDAD_LINEAS_BASE);
    }
    expect(OPACIDAD_LINEAS_BASE).toBe(0.5);
    expect(pinta(m, "highway_minor", "line-width")).toEqual(["interpolate", ["exponential", 1.55], ["zoom"], 13, 1.8, 20, 20]);
  });

  it("rótulos en --fg-subtle con halo --surface-0; los escudos de carretera, como estaban", () => {
    for (const id of ["water_name_point_label", "label_city"]) {
      expect(pinta(m, id, "text-color"), id).toBe(OSCURO.fgSubtle);
      expect(pinta(m, id, "text-halo-color"), id).toBe(OSCURO.surface0);
    }
    expect(pinta(m, "label_city", "text-halo-width")).toBe(1);
    expect(m.getLayer("highway-shield-non-us")!.paint).toEqual({});
  });
});

describe("tintarEstiloBase: las capas propias no se tocan", () => {
  it("ni en oscuro ni al volver a claro, estén encima o debajo del mapa base", () => {
    const capas = [...propias().slice(0, 3), ...positron(), ...propias().slice(3)];
    const m = mapaCon(capas);
    const ids = propias().map((c) => c.id);
    const antes = m.foto().filter(([id]: [string]) => ids.includes(id));
    tinta(m, OSCURO);
    tinta(m, CLARO);
    tinta(m, OSCURO);
    expect(m.foto().filter(([id]: [string]) => ids.includes(id))).toEqual(antes);
    expect(pinta(m, "background", "background-color")).toBe(OSCURO.fuera);
  });
});

describe("tintarEstiloBase: cambiar de tema y volver deja el mapa como estaba", () => {
  it("claro → oscuro → claro devuelve el `paint` original, también lo que Positron no fijaba", () => {
    const m = mapaCon(positron());
    const original = m.foto();
    tinta(m, CLARO);
    expect(m.escrituras).toBe(0); // un mapa que nace en claro no recibe ni una escritura
    tinta(m, OSCURO);
    expect(m.foto()).not.toEqual(original);
    // Positron no fija la opacidad de `highway_motorway_inner`: el tinte la pone…
    expect(pinta(m, "highway_motorway_inner", "line-opacity")).toBe(OPACIDAD_LINEAS_BASE);
    tinta(m, CLARO);
    // …y al volver se quita (vuelve al valor por defecto de MapLibre), no se deja en 0,5.
    expect(m.getLayer("highway_motorway_inner")!.paint).not.toHaveProperty("line-opacity");
    expect(m.foto()).toEqual(original);
  });

  it("varias idas y vueltas, empezando en oscuro, tampoco acumulan nada", () => {
    const m = mapaCon(positron());
    const original = m.foto();
    tinta(m, OSCURO);
    const oscuro = m.foto();
    for (let i = 0; i < 3; i++) {
      tinta(m, CLARO);
      expect(m.foto()).toEqual(original);
      tinta(m, OSCURO);
      expect(m.foto()).toEqual(oscuro);
    }
  });

  it("una capa que ya no lleva lo del tinte (un estilo nuevo con el mismo id) no recibe el original viejo", () => {
    const m = mapaCon(positron());
    tinta(m, OSCURO);
    // Llega otro estilo y su `water` trae su propio color.
    m.getLayer("water")!.paint = { "fill-color": "rgb(1, 2, 3)" };
    tinta(m, CLARO);
    expect(pinta(m, "water", "fill-color")).toBe("rgb(1, 2, 3)");
    // Y su color pasa a ser el original de la siguiente ida y vuelta.
    tinta(m, OSCURO);
    expect(pinta(m, "water", "fill-color")).toBe(OSCURO.fondo);
    tinta(m, CLARO);
    expect(pinta(m, "water", "fill-color")).toBe("rgb(1, 2, 3)");
  });

  it("cada mapa guarda sus propios originales", () => {
    const a = mapaCon(positron());
    const b = mapaCon(positron());
    b.getLayer("background")!.paint = { "background-color": "rgb(9, 9, 9)" };
    tinta(a, OSCURO);
    tinta(b, OSCURO);
    tinta(a, CLARO);
    tinta(b, CLARO);
    expect(pinta(a, "background", "background-color")).toBe("rgb(242,243,240)");
    expect(pinta(b, "background", "background-color")).toBe("rgb(9, 9, 9)");
  });
});

describe("tintarEstiloBase: idempotencia", () => {
  it("con el mismo tema, la segunda vez no escribe nada", () => {
    const m = mapaCon([...positron(), ...propias()]);
    tinta(m, OSCURO);
    expect(m.escrituras).toBeGreaterThan(0);
    const foto = m.foto();
    const escrituras = m.escrituras;
    tinta(m, OSCURO);
    expect(m.escrituras).toBe(escrituras);
    expect(m.foto()).toEqual(foto);
    tinta(m, CLARO);
    const enClaro = m.escrituras;
    tinta(m, CLARO);
    expect(m.escrituras).toBe(enClaro);
  });

  it("sin estilo (aún no cargado) no hace nada", () => {
    const m = { getStyle: () => undefined, getPaintProperty: () => undefined, setPaintProperty: () => { throw new Error("no"); } };
    expect(() => tintarEstiloBase(m as unknown as MapaMapLibre, OSCURO)).not.toThrow();
  });
});

describe("tintarEstiloBase: el estilo de reserva", () => {
  it("nace con --map-fondo y su fondo sigue a --map-fondo en los dos temas", () => {
    const estilo = estiloReserva(OSCURO.fondo);
    expect(estilo.layers).toHaveLength(1);
    expect(estilo.layers[0]).toMatchObject({ id: CAPA_FONDO_RESERVA, type: "background" });
    const m = mapaCon(JSON.parse(JSON.stringify(estilo.layers)));
    expect(pinta(m, CAPA_FONDO_RESERVA, "background-color")).toBe(OSCURO.fondo);
    tinta(m, OSCURO);
    expect(m.escrituras).toBe(0);
    tinta(m, CLARO);
    expect(pinta(m, CAPA_FONDO_RESERVA, "background-color")).toBe(CLARO.fondo);
    tinta(m, OSCURO);
    expect(pinta(m, CAPA_FONDO_RESERVA, "background-color")).toBe(OSCURO.fondo);
  });
});
